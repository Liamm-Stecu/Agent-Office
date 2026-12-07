/**
 * Agent Runtime - Process manager for local agent CLIs.
 * Shared by both vite.config.ts (dev) and server.mjs (prod).
 *
 * Supports multiple providers:
 *  - `claude-code` -> spawns the Claude Code CLI (`claude -p ...`)
 *  - `opencode`    -> spawns the OpenCode CLI (`opencode run ...`)
 *
 * On Windows the npm shims are `.cmd`/`.ps1` wrappers that Node cannot exec
 * directly, so we resolve the real `.exe` next to the shim when possible.
 */
import { spawn, execFileSync, exec } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'

const execAsync = promisify(exec)

const MAX_RESULT_LEN = 2000
const MAX_GATE_OUTPUT_LEN = 1200
// Free model routed through OpenCode. The old built-in OpenCode free model
// (`opencode/deepseek-v4.1-flash-free`) is quota-limited, so we default to a
// working OpenRouter free model instead. Override per agent in the UI.
const DEFAULT_OPENCODE_MODEL = 'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'

// Free models are shared upstream and sometimes rate-limit. When the primary
// model fails with a retryable provider error (quota / rate limit / overload),
// the runtime transparently retries with the next entry in this list.
const OPENCODE_FALLBACK_MODELS = (process.env.OPENCODE_FALLBACK_MODELS
  || [
    'openrouter/nvidia/nemotron-3.5-lightning:free',
    'openrouter/liquid/lfm-3-1.7b:free',
    'openrouter/google/gemma-4-31b-it:free',
  ].join(','))
  .split(',')
  .map((model) => model.trim())
  .filter(Boolean)

const MAX_MODEL_FALLBACKS = 2

/** Errors worth retrying with a different model. */
function isRetryableProviderError(message) {
  return /quota|rate.?limit|429|402|free usage|insufficient|credits|overloaded|temporarily|try again/i.test(message)
}

let projectRoot = process.cwd()

// ── Agent git workspace (worktree + branch per agent) ────────────────
const WORKTREES_ENABLED = process.env.OFFICE_WORKTREES !== '0'
const WORKTREES_DIR_OVERRIDE = process.env.OFFICE_WORKTREES_DIR || ''
const TEST_GATE_COMMAND = process.env.OFFICE_TEST_GATE ?? 'npm run typecheck'
const TEST_GATE_TIMEOUT_MS = Number(process.env.OFFICE_TEST_GATE_TIMEOUT_MS || 300_000)
const AUTO_COMMIT = process.env.OFFICE_AUTO_COMMIT !== '0'
const AUTO_PUSH = process.env.OFFICE_AUTO_PUSH === '1'
const AUTO_PR = process.env.OFFICE_AUTO_PR === '1'

function worktreesDir() {
  return WORKTREES_DIR_OVERRIDE || path.join(projectRoot, '.agent-office', 'worktrees')
}

/** Run git synchronously and return trimmed stdout. */
function runGit(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function isGitRepo(dir) {
  try {
    return runGit(['rev-parse', '--is-inside-work-tree'], dir) === 'true'
  } catch {
    return false
  }
}

/** Share the host project's node_modules with a worktree so test tools exist. */
function linkNodeModules(worktreePath) {
  const source = path.join(projectRoot, 'node_modules')
  const dest = path.join(worktreePath, 'node_modules')
  if (fs.existsSync(dest) || !fs.existsSync(source)) return
  try {
    fs.symlinkSync(source, dest, process.platform === 'win32' ? 'junction' : 'dir')
  } catch (err) {
    console.warn(`[agent-runtime] Could not link node_modules into worktree: ${err.message}`)
  }
}

/** Remove a directory without ever following symlinks/junctions out of it. */
function removeDirSafe(dir) {
  if (!fs.existsSync(dir)) return
  try {
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry)
      let stat
      try { stat = fs.lstatSync(full) } catch { continue }
      if (stat.isSymbolicLink()) {
        // On Windows a junction is removed with rmdir, not unlink.
        try { fs.unlinkSync(full) } catch { try { fs.rmdirSync(full) } catch { /* ignore */ } }
      }
    }
  } catch { /* best-effort */ }
  fs.rmSync(dir, { recursive: true, force: true })
}

/**
 * Ensure the agent has its own git worktree + branch, creating it lazily.
 * @param {string} agentId
 * @returns {{ path: string, branch: string, created: boolean } | null}
 */
export function ensureAgentWorktree(agentId) {
  if (!WORKTREES_ENABLED || !isGitRepo(projectRoot)) return null

  const base = worktreesDir()
  const worktreePath = path.join(base, agentId)
  const branch = `agent/${agentId}`
  fs.mkdirSync(base, { recursive: true })

  if (fs.existsSync(path.join(worktreePath, '.git'))) {
    try {
      const current = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], worktreePath)
      if (current !== branch) runGit(['checkout', branch], worktreePath)
      linkNodeModules(worktreePath)
      return { path: worktreePath, branch, created: false }
    } catch {
      // Broken/stale worktree - recreate below.
    }
  }

  if (fs.existsSync(worktreePath)) {
    removeDirSafe(worktreePath)
  }
  try { runGit(['worktree', 'prune'], projectRoot) } catch { /* best-effort */ }

  let branchExists = false
  try { branchExists = runGit(['branch', '--list', branch], projectRoot).length > 0 } catch { /* ignore */ }

  if (branchExists) {
    runGit(['worktree', 'add', worktreePath, branch], projectRoot)
  } else {
    runGit(['worktree', 'add', '-b', branch, worktreePath, 'HEAD'], projectRoot)
  }
  linkNodeModules(worktreePath)
  return { path: worktreePath, branch, created: true }
}

function truncateGateOutput(text) {
  const value = String(text || '').trim()
  if (value.length <= MAX_GATE_OUTPUT_LEN) return value
  return `${value.slice(0, MAX_GATE_OUTPUT_LEN - 3)}...`
}

/**
 * Run the configured test gate inside a worktree.
 * Set OFFICE_TEST_GATE=off to disable.
 * @param {string} cwd
 * @returns {Promise<{ ok: boolean, skipped: boolean, output: string }>}
 */
export async function runTestGate(cwd) {
  const command = String(TEST_GATE_COMMAND || '').trim()
  if (!command || command === 'off' || command === '0') {
    return { ok: true, skipped: true, output: '' }
  }
  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd,
      timeout: TEST_GATE_TIMEOUT_MS,
      windowsHide: true,
      env: { ...process.env, CI: '1' },
    })
    return { ok: true, skipped: false, output: truncateGateOutput(`${stdout}\n${stderr}`) }
  } catch (err) {
    const output = truncateGateOutput([err.stdout, err.stderr, err.message].filter(Boolean).join('\n'))
    return { ok: false, skipped: false, output }
  }
}

/** Parse `owner/repo` from an origin URL. */
function parseRemoteRepo(remoteUrl) {
  const https = remoteUrl.match(/github\.com[/:]([^/]+)\/([^/.]+?)(?:\.git)?$/)
  return https ? { owner: https[1], repo: https[2] } : null
}

/** Open a GitHub pull request with the REST API (requires GITHUB_TOKEN). */
async function createPullRequest({ title, body, head, base }) {
  const token = process.env.GITHUB_TOKEN
  if (!token) return null
  let remoteUrl = ''
  try { remoteUrl = runGit(['remote', 'get-url', 'origin'], projectRoot) } catch { return null }
  const parsed = parseRemoteRepo(remoteUrl)
  if (!parsed) return null

  const response = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'agent-office',
    },
    body: JSON.stringify({ title, body, head, base }),
  })
  if (response.status === 201) {
    const data = await response.json()
    return data.html_url || null
  }
  // 422 usually means a PR already exists for this branch - not an error.
  return null
}

/**
 * After a successful task in a worktree: run the test gate, then commit
 * (and optionally push / open a PR) if the gate passes.
 * @returns {Promise<string>} result text with a workspace summary appended
 */
export async function finalizeAgentWorkspace(workspace, assignment, agentId, resultText) {
  const notes = [`Branch: ${workspace.branch}`]
  let status = ''
  try {
    status = runGit(['status', '--porcelain'], workspace.path)
  } catch (err) {
    notes.push(`Git status failed: ${String(err.message).split('\n')[0].slice(0, 160)}`)
    return `${resultText}\n\n---\n${notes.join('\n')}`
  }

  if (!status) {
    notes.push('No file changes')
    return `${resultText}\n\n---\n${notes.join('\n')}`
  }

  const gate = await runTestGate(workspace.path)
  if (!gate.ok) {
    throw new Error(`Test gate failed on ${workspace.branch}:\n${gate.output}`)
  }
  notes.push(gate.skipped ? 'Test gate: skipped' : 'Test gate: passed')

  if (AUTO_COMMIT) {
    runGit(['add', '-A'], workspace.path)
    const message = `feat(agent): ${assignment.taskTitle.slice(0, 72)}\n\nAgent: ${agentId}\nAssignment: ${assignment.id}`
    runGit([
      '-c', 'user.name=Agent Office',
      '-c', 'user.email=agent@agent-office.local',
      'commit', '-m', message,
    ], workspace.path)
    const sha = runGit(['rev-parse', '--short', 'HEAD'], workspace.path)
    notes.push(`Commit: ${sha}`)

    if (AUTO_PUSH) {
      try {
        runGit(['push', '-u', 'origin', workspace.branch], workspace.path)
        notes.push('Pushed: yes')
      } catch (err) {
        notes.push(`Push failed: ${String(err.message).split('\n')[0].slice(0, 160)}`)
      }
    }

    if (AUTO_PR) {
      try {
        const url = await createPullRequest({
          title: assignment.taskTitle.slice(0, 120),
          body: `Created by **${agentId}** in Agent Office.\n\n${assignment.taskBrief || ''}`,
          head: workspace.branch,
          base: process.env.OFFICE_PR_BASE || 'main',
        })
        if (url) notes.push(`PR: ${url}`)
      } catch (err) {
        notes.push(`PR failed: ${String(err.message).split('\n')[0].slice(0, 160)}`)
      }
    }
  }

  return `${resultText}\n\n---\n${notes.join('\n')}`
}

/**
 * Resolve a CLI to a directly-spawnable executable.
 * Preference: explicit env override -> real .exe inside npm's global modules
 * -> plain command name (resolved by the OS).
 * @param {string} envName
 * @param {string[]} winExePath relative path under `%APPDATA%/npm/node_modules`
 * @param {string} fallback
 */
function resolveCommand(envName, winExePath, fallback) {
  const override = process.env[envName]
  if (override) return override
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Roaming')
    const candidate = path.join(appData, 'npm', 'node_modules', ...winExePath)
    if (fs.existsSync(candidate)) return candidate
  }
  return fallback
}

const CLAUDE_CMD = resolveCommand(
  'CLAUDE_CMD',
  ['@anthropic-ai', 'claude-code', 'bin', 'claude.exe'],
  'claude',
)
const OPENCODE_CMD = resolveCommand(
  'OPENCODE_CMD',
  ['@opencode', 'cli', 'bin', 'opencode.exe'],
  'opencode',
)

/**
 * Set the project root directory (used as default cwd for agent tasks).
 * @param {string} dir
 */
export function setProjectRoot(dir) {
  projectRoot = dir
}

/**
 * @typedef {Object} RuntimeConfig
 * @property {number} [maxTurns]
 * @property {number} [timeoutSec]
 * @property {string} [workingDir]
 * @property {string} [allowedTools]
 * @property {string} [mode]
 * @property {string} [provider]
 * @property {string} [model]
 * @property {string} [agent]
 */

/** @type {Map<string, { agentId: string, name: string, role: string, systemPrompt: string, runtimeConfig: RuntimeConfig, currentTask: { assignmentId: string, childProcess: import('child_process').ChildProcess } | null }>} */
const registry = new Map()

/** @type {ReturnType<typeof setInterval> | null} */
let queueTimer = null

/**
 * Register an agent in the runtime registry.
 * @param {string} agentId
 * @param {string} name
 * @param {string} role
 * @param {string} [systemPrompt]
 * @param {RuntimeConfig} [runtimeConfig]
 */
export function registerAgent(agentId, name, role, systemPrompt = '', runtimeConfig = {}) {
  if (registry.has(agentId)) {
    // Update systemPrompt and runtimeConfig if agent already registered
    const existing = registry.get(agentId)
    if (existing) {
      if (systemPrompt) existing.systemPrompt = systemPrompt
      existing.runtimeConfig = runtimeConfig
    }
    return
  }
  registry.set(agentId, { agentId, name, role, systemPrompt, runtimeConfig, currentTask: null })
  console.log(`[agent-runtime] Registered agent: ${agentId} (${name}, provider=${runtimeConfig.provider || 'claude-code'})`)
}

/**
 * Unregister an agent and kill any in-flight subprocess.
 * @param {string} agentId
 */
export function unregisterAgent(agentId) {
  const entry = registry.get(agentId)
  if (!entry) return
  if (entry.currentTask) {
    try {
      entry.currentTask.childProcess.kill('SIGTERM')
    } catch { /* already dead */ }
    console.log(`[agent-runtime] Killed running task for agent: ${agentId}`)
  }
  registry.delete(agentId)
  console.log(`[agent-runtime] Unregistered agent: ${agentId}`)
}

function buildPrompt(entry, assignment, workspace) {
  const base = entry.systemPrompt
    ? `${entry.systemPrompt}\n\nTask: ${assignment.taskTitle}\n\n${assignment.taskBrief || ''}\n\nProvide your response directly.`
    : `You are ${entry.name}, a ${entry.role}.\n\nTask: ${assignment.taskTitle}\n\n${assignment.taskBrief || ''}\n\nProvide your response directly.`
  if (!workspace) return base
  return `${base}\n\nYou are working in an isolated git worktree.\nWorktree: ${workspace.path}\nBranch: ${workspace.branch}\nOnly edit files inside this worktree. Do not create or switch branches. Make the changes needed to complete the task.`
}

/**
 * Build the CLI invocation for a provider.
 * @returns {{ cmd: string, args: string[] }}
 */
function buildInvocation(entry, assignment, modelOverride, workspace) {
  const config = entry.runtimeConfig || {}
  const provider = config.provider || 'claude-code'
  const prompt = buildPrompt(entry, assignment, workspace)

  if (provider === 'opencode') {
    const args = ['run', '--format', 'json']
    const model = modelOverride || config.model || DEFAULT_OPENCODE_MODEL
    if (model) args.push('--model', model)
    if (config.agent) args.push('--agent', config.agent)
    // Guardrail: auto-approve tool use only in full mode. In readonly/plan
    // mode we deliberately omit --auto so the CLI never edits files silently.
    if (config.mode !== 'readonly') args.push('--auto')
    args.push(prompt)
    return { cmd: OPENCODE_CMD, args }
  }

  // Default: Claude Code CLI
  const args = [
    '-p', prompt,
    '--output-format', 'json',
    '--max-turns', String(config.maxTurns || 3),
  ]

  if (config.mode !== 'readonly') {
    args.push('--dangerously-skip-permissions')
  }

  if (config.model) args.push('--model', config.model)

  if (config.allowedTools) {
    try {
      const tools = typeof config.allowedTools === 'string'
        ? JSON.parse(config.allowedTools)
        : config.allowedTools
      if (Array.isArray(tools) && tools.length > 0) {
        for (const tool of tools) {
          args.push('--allowedTools', String(tool).trim())
        }
      }
    } catch { /* invalid JSON, skip */ }
  }

  return { cmd: CLAUDE_CMD, args }
}

/**
 * Build a readable error string from an OpenCode error event, including the
 * HTTP status and provider response body (where quota/rate-limit details live).
 * @param {any} error
 * @returns {string}
 */
function formatOpencodeError(error) {
  if (!error || typeof error !== 'object') return 'OpenCode reported an error'
  const parts = []
  if (error.message) parts.push(String(error.message))
  if (error.status) parts.push(`status ${error.status}`)
  const body = error.response?.body
  if (typeof body === 'string') parts.push(body)
  else if (body) parts.push(JSON.stringify(body))
  return parts.join(' | ') || error.name || 'OpenCode reported an error'
}

/**
 * Extract the assistant's text from OpenCode's JSON output.
 * @param {string} stdout - The raw stdout from the child process
 * @returns {string | null} The extracted text or null if not found
 */
function extractOpencodeText(stdout) {
  const lines = stdout.split('\n').map(line => line.trim()).filter(Boolean)
  const parts = []
  let lastError = ''
  for (const line of lines) {
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (!event || typeof event !== 'object') continue
    if (event.type === 'text') {
      const text = typeof event.part?.text === 'string' ? event.part.text : event.text
      if (typeof text === 'string' && text.trim()) parts.push(text.trim())
    } else if (event.type === 'error') {
      lastError = formatOpencodeError(event.error)
    }
  }
  if (parts.length > 0) return parts.join('\n').trim()
  if (lastError) throw new Error(lastError)
  return null
}

/**
 * Extract the assistant's text from Claude Code's JSON output.
 * @param {string} stdout - The raw stdout from the child process
 * @returns {string} The extracted text
 */
function extractClaudeText(stdout) {
  const trimmed = stdout.trim()
  let parsed = null
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    const lines = trimmed.split('\n').filter(line => line.trim())
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try { parsed = JSON.parse(lines[i]); break } catch { /* try next */ }
    }
  }
  if (parsed) {
    let result = parsed.result || parsed.text || parsed.content || ''
    if (typeof result !== 'string') result = JSON.stringify(result)
    if (result) return result
  }
  return trimmed
}

/**
 * Extract error message from OpenCode JSON output when provider is opencode.
 * @param {string} stdout - The raw stdout from the child process
 * @returns {string} The error message or empty string if not found
 */
function extractOpencodeError(stdout) {
  const lines = stdout.split('\n').map(line => line.trim()).filter(Boolean)
  for (const line of lines) {
    let event
    try { event = JSON.parse(line) } catch { continue }
    if (!event || typeof event !== 'object') continue
    if (event.type === 'error') {
      return formatOpencodeError(event.error)
    }
  }
  return ''
}

function truncate(text) {
  if (text.length > MAX_RESULT_LEN) return `${text.slice(0, MAX_RESULT_LEN - 3)}...`
  return text
}

/**
 * Dispatch a task to an agent via the configured local CLI.
 * @param {string} agentId
 * @param {{ id: string, taskTitle: string, taskBrief: string }} assignment
 * @param {{ onStart: (id: string) => void|Promise<void>, onComplete: (id: string, result: string) => void|Promise<void>, onError: (id: string, error: string) => void|Promise<void> }} callbacks
 * @returns {boolean} true if dispatch started, false if agent busy/unregistered
 */
export function dispatchTask(agentId, assignment, callbacks) {
  const entry = registry.get(agentId)
  if (!entry) {
    console.warn(`[agent-runtime] Cannot dispatch - agent ${agentId} not registered`)
    return false
  }
  if (entry.currentTask) {
    console.warn(`[agent-runtime] Cannot dispatch - agent ${agentId} is busy with ${entry.currentTask.assignmentId}`)
    return false
  }

  const config = entry.runtimeConfig || {}
  const provider = config.provider || 'claude-code'

  // Candidates: the configured/primary model first, then free fallbacks.
  const primaryModel = config.model || (provider === 'opencode' ? DEFAULT_OPENCODE_MODEL : undefined)
  const models = provider === 'opencode'
    ? [primaryModel, ...OPENCODE_FALLBACK_MODELS.filter((m) => m !== primaryModel)].slice(0, MAX_MODEL_FALLBACKS + 1)
    : [primaryModel]

  console.log(`[agent-runtime] Dispatching "${assignment.taskTitle}" to ${agentId} via ${provider}${models[0] ? ` (${models[0]})` : ''}`)

  const finishWithError = (message) => {
    console.error(`[agent-runtime] Task "${assignment.taskTitle}" failed for ${agentId}: ${message}`)
    Promise.resolve(callbacks.onError(assignment.id, message.slice(0, 500))).catch(err =>
      console.error(`[agent-runtime] onError callback error:`, err)
    )
  }

  // Full-mode agents get an isolated worktree + branch. Readonly agents only
  // reply, and a user-provided workingDir is always respected.
  const useWorktree = WORKTREES_ENABLED && config.mode === 'full' && !config.workingDir
  let workspace = null
  if (useWorktree) {
    try {
      workspace = ensureAgentWorktree(agentId)
      if (workspace) {
        console.log(`[agent-runtime] ${agentId} works in ${workspace.branch} (${workspace.path})`)
      }
    } catch (err) {
      finishWithError(`Worktree setup failed: ${err instanceof Error ? err.message : String(err)}`)
      return true
    }
  }

  const spawnOpts = {
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: (config.timeoutSec || 300) * 1000,
    cwd: workspace ? workspace.path : (config.workingDir || projectRoot),
    windowsHide: true,
  }

  const runAttempt = (attemptIndex, started) => {
    const model = models[attemptIndex]
    const { cmd, args } = buildInvocation(entry, assignment, model, workspace)

    let child
    try {
      child = spawn(cmd, args, spawnOpts)
    } catch (err) {
      finishWithError(err instanceof Error ? err.message : String(err))
      return
    }

    entry.currentTask = { assignmentId: assignment.id, childProcess: child }

    if (!started) {
      Promise.resolve(callbacks.onStart(assignment.id)).catch(err =>
        console.error(`[agent-runtime] onStart callback error:`, err)
      )
    }

    let stdout = ''
    let stderr = ''

    child.stdout.on('data', (chunk) => {
      stdout += chunk
      if (callbacks.onOutput) {
        let displayText = chunk.toString()
        try {
          const parsed = JSON.parse(displayText.trim())
          if (parsed.part?.text) displayText = parsed.part.text
          else if (parsed.result) displayText = parsed.result
          else if (parsed.text) displayText = parsed.text
          else if (parsed.content) displayText = parsed.content
        } catch { /* not JSON, use raw */ }
        Promise.resolve(callbacks.onOutput(assignment.id, displayText)).catch(() => {})
      }
    })
    child.stderr.on('data', (chunk) => { stderr += chunk })

    const retryWithNextModel = (reason) => {
      if (attemptIndex >= models.length - 1) return false
      const next = models[attemptIndex + 1]
      console.warn(`[agent-runtime] Model "${model}" failed (${reason.slice(0, 120)}). Retrying with "${next}"`)
      runAttempt(attemptIndex + 1, true)
      return true
    }

    child.on('close', async (code) => {
      if (code === 0) {
        let resultText = ''
        try {
          resultText = provider === 'opencode'
            ? extractOpencodeText(stdout) ?? ''
            : extractClaudeText(stdout)
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          if (provider === 'opencode' && retryWithNextModel(message)) return
          entry.currentTask = null
          finishWithError(message)
          return
        }
        if (!String(resultText).trim() && provider === 'opencode' && retryWithNextModel('empty response')) return

        let finalResult = String(resultText)
        if (workspace) {
          try {
            finalResult = await finalizeAgentWorkspace(workspace, assignment, agentId, finalResult)
          } catch (err) {
            entry.currentTask = null
            finishWithError(err instanceof Error ? err.message : String(err))
            return
          }
        }
        entry.currentTask = null
        console.log(`[agent-runtime] Task "${assignment.taskTitle}" completed by ${agentId}`)
        Promise.resolve(callbacks.onComplete(assignment.id, truncate(finalResult))).catch(err =>
          console.error(`[agent-runtime] onComplete callback error:`, err)
        )
        return
      }

      let errorMsg = stderr.trim()
      if (provider === 'opencode') {
        const parsedErr = extractOpencodeError(stdout)
        if (parsedErr) errorMsg = errorMsg ? `${errorMsg} | ${parsedErr}` : parsedErr
      }
      if (!errorMsg) errorMsg = `Process exited with code ${code}`

      if (provider === 'opencode' && isRetryableProviderError(errorMsg) && retryWithNextModel(errorMsg)) return

      entry.currentTask = null
      finishWithError(errorMsg)
    })

    child.on('error', (err) => {
      entry.currentTask = null
      console.error(`[agent-runtime] Spawn error for ${agentId}:`, err.message)
      const hint = /ENOENT/.test(err.message)
        ? `Cannot start "${cmd}". Install it or set ${provider === 'opencode' ? 'OPENCODE_CMD' : 'CLAUDE_CMD'}.`
        : err.message
      finishWithError(hint)
    })
  }

  runAttempt(0, false)
  return true
}

/**
 * Get the runtime status of a single agent.
 * @param {string} agentId
 * @returns {'idle' | 'busy' | 'unregistered'}
 */
export function getAgentStatus(agentId) {
  const entry = registry.get(agentId)
  if (!entry) return 'unregistered'
  return entry.currentTask ? 'busy' : 'idle'
}

/**
 * Get runtime statuses for all registered agents.
 * @returns {Array<{ agentId: string, registered: boolean, busy: boolean, currentAssignmentId: string | null }>}
 */
export function getAllAgentStatuses() {
  const statuses = []
  for (const [agentId, entry] of registry) {
    statuses.push({
      agentId,
      registered: true,
      busy: !!entry.currentTask,
      currentAssignmentId: entry.currentTask?.assignmentId ?? null,
    })
  }
  return statuses
}

/**
 * Start the task queue processor.
 * @param {number} intervalMs
 * @param {() => Array<{ id: string, targetAgentId: string, taskTitle: string, taskBrief: string, routingTarget: string }>} getQueuedTasks
 * @param {(assignment: object) => void} dispatchFn
 */
export function startTaskQueue(intervalMs, getQueuedTasks, dispatchFn) {
  if (queueTimer) clearInterval(queueTimer)
  queueTimer = setInterval(() => {
    Promise.resolve(getQueuedTasks())
      .then(queued => {
        for (const assignment of queued) {
          const status = getAgentStatus(assignment.targetAgentId)
          if (status === 'idle') {
            Promise.resolve(dispatchFn(assignment)).catch(err =>
              console.error('[agent-runtime] Dispatch error:', err)
            )
          }
        }
      })
      .catch(err => console.error('[agent-runtime] Queue processor error:', err))
  }, intervalMs)
  console.log(`[agent-runtime] Task queue processor started (${intervalMs}ms interval)`)
}

/**
 * Cancel a running task for an agent.
 * @param {string} agentId
 * @returns {string | null} The cancelled assignmentId, or null if not busy
 */
export function cancelTask(agentId) {
  const entry = registry.get(agentId)
  if (!entry || !entry.currentTask) return null
  const assignmentId = entry.currentTask.assignmentId
  try {
    entry.currentTask.childProcess.kill('SIGTERM')
  } catch { /* already dead */ }
  entry.currentTask = null
  console.log(`[agent-runtime] Cancelled task ${assignmentId} for agent ${agentId}`)
  return assignmentId
}

/**
 * Kill all running subprocesses and stop the queue.
 */
export function shutdownAll() {
  if (queueTimer) {
    clearInterval(queueTimer)
    queueTimer = null
  }
  for (const [agentId, entry] of registry) {
    if (entry.currentTask) {
      try {
        entry.currentTask.childProcess.kill('SIGTERM')
      } catch { /* already dead */ }
      console.log(`[agent-runtime] Killed task for ${agentId} during shutdown`)
    }
  }
  registry.clear()
  console.log('[agent-runtime] Shutdown complete')
}
