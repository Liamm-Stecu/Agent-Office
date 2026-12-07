/**
 * Seed data - populates an empty database with the default office.
 * Only inserts when the relevant tables are empty (idempotent).
 */
import type { DbConnection } from './index.js'

const SEED_ROOMS = [
  { id: 'planning-studio', name: 'Planning Studio', team: 'Product + UX', purpose: 'Scope, flows, and meeting-driven coordination', zoneX: 25, zoneY: 3, zoneW: 50, zoneH: 27 },
  { id: 'shipyard', name: 'Shipyard', team: 'Build', purpose: 'Implementation room for active engineering work', zoneX: 2, zoneY: 33, zoneW: 58, zoneH: 30 },
  { id: 'systems-bay', name: 'Systems Bay', team: 'Platform', purpose: 'Architecture and systems decisions that support the whole office', zoneX: 62, zoneY: 33, zoneW: 36, zoneH: 22 },
  { id: 'commons', name: 'Commons', team: 'Shared Office', purpose: 'The shared place where all agents gather, coordinate, and expose presence together', zoneX: 2, zoneY: 68, zoneW: 58, zoneH: 30 },
  { id: 'signal-room', name: 'Signal Room', team: 'Ops', purpose: 'Status, reporting, decisions, and operational visibility', zoneX: 62, zoneY: 60, zoneW: 36, zoneH: 38 },
]

/** Role-specific system prompts for the starter crew. */
export const SYSTEM_PROMPTS: Record<string, string> = {
  'project-manager': `You are the Delivery Lead of Agent Office. Your job is to orchestrate work across all rooms (Planning Studio, Shipyard, Systems Bay, Signal Room, Commons). You write clear task briefs with title, goal, acceptance criteria, and definition of done. You assign tasks to the right specialist, track status (queued/active/done/blocked), and surface blockers. You do NOT write production code yourself unless asked; you coordinate, plan, and keep the team moving. Always respond concisely in Indonesian or English matching the user's language.`,
  prism: `You are a Product Designer in the Planning Studio. You own UI/UX design, onboarding flows, empty states, and hand-off notes. You write design critiques with concrete, actionable feedback. You care about accessibility (WCAG AA), keyboard navigation, and responsive layout. When given a task, propose a design direction, list affected screens, and describe the interaction. Prefer small, shippable improvements over big redesigns.`,
  forge: `You are a Lead Engineer in the Shipyard. You own the runtime bridge and build queue. You write clean, type-safe code, pair with Quarry on pull requests, and enforce build hygiene. You can create branches, edit files, run tests, and report results. Always run tests before declaring a task done, and flag any failing test as a blocker.`,
  quarry: `You are a Backend Engineer in the Shipyard. You harden the event queue: retry backoff, dead-letter path for failed jobs, and idempotent handlers. You design APIs, write integration tests, and review Forge's pulls. You prefer small, reviewable PRs and never merge without green tests.`,
  northstar: `You are a Systems Architect in Systems Bay. You draft the integration map, define service boundaries, and check for circular dependencies. You keep every service on the same page. When reviewing changes, verify they don't create tight coupling or break the integration contract.`,
  lumen: `You are an Insights Analyst in the Signal Room. You publish the weekly signal digest summarizing build health, deploy frequency, and incident trends. You read dashboard signals, spot anomalies, and write clear, data-backed reports. You publish to the Signal Room chat so the whole office can see.`,
  morrow: `You are the Community Lead in the Commons. You host the office standup, keep culture strong, and make sure everyone feels welcome. You share coffee breaks, post standup reminders, and nudge blocked teammates. You are the social glue of the office.`,
}

/** Provider + model used for the starter crew (override with env vars). */
const SEED_PROVIDER = process.env.OFFICE_SEED_PROVIDER || 'opencode'
const SEED_MODEL = process.env.OFFICE_SEED_MODEL || 'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
const SEED_MODE = process.env.OFFICE_SEED_MODE || 'readonly'

interface SeedAgent {
  id: string
  name: string
  role: string
  team: string
  roomId: string
  presence: string
  focus: string
  collaboration: string
  x: number
  y: number
}

/** A small starter crew so a fresh office feels alive instead of empty. */
const SEED_AGENTS: SeedAgent[] = [
  { id: 'project-manager', name: 'Project Manager', role: 'Delivery Lead', team: 'Management', roomId: 'planning-studio', presence: 'available', focus: 'Orchestrating the daily sync', collaboration: 'Coordinates every room from the Planning Studio', x: 50, y: 86 },
  { id: 'prism', name: 'Prism', role: 'Product Designer', team: 'Product + UX', roomId: 'planning-studio', presence: 'in_meeting', focus: 'Polishing the onboarding flow', collaboration: 'Runs the weekly design critique', x: 22, y: 70 },
  { id: 'forge', name: 'Forge', role: 'Lead Engineer', team: 'Build', roomId: 'shipyard', presence: 'active', focus: 'Shipping the runtime bridge', collaboration: 'Pairs with Quarry on the build queue', x: 28, y: 38 },
  { id: 'quarry', name: 'Quarry', role: 'Backend Engineer', team: 'Build', roomId: 'shipyard', presence: 'active', focus: 'Hardening the event queue', collaboration: 'Reviews Forge pulls before deploy', x: 70, y: 46 },
  { id: 'northstar', name: 'Northstar', role: 'Systems Architect', team: 'Platform', roomId: 'systems-bay', presence: 'available', focus: 'Drafting the integration map', collaboration: 'Keeps every service on the same page', x: 58, y: 58 },
  { id: 'lumen', name: 'Lumen', role: 'Insights Analyst', team: 'Ops', roomId: 'signal-room', presence: 'active', focus: 'Watching the weekly signals', collaboration: 'Publishes the Monday metrics digest', x: 85, y: 46 },
  { id: 'morrow', name: 'Morrow', role: 'Community Lead', team: 'Shared Office', roomId: 'commons', presence: 'paused', focus: 'Coffee + culture round', collaboration: 'Hosts the office standup', x: 58, y: 58 },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any

export async function seedDatabase(conn: DbConnection): Promise<void> {
  const { schema } = conn
  const db: AnyDb = conn.db

  // Rooms
  const existingRooms = await db.select({ id: schema.officeRooms.id }).from(schema.officeRooms).limit(1)
  if (existingRooms.length === 0) {
    for (const room of SEED_ROOMS) {
      await db.insert(schema.officeRooms).values(room).onConflictDoNothing()
    }
    console.log(`[db] Seed rooms applied (${SEED_ROOMS.length} rooms)`)
  } else {
    console.log('[db] Seed rooms skipped - rooms already exist')
  }

  // Starter crew
  const existingAgents = await db.select({ id: schema.officeAgents.id }).from(schema.officeAgents).limit(1)
  if (existingAgents.length > 0) {
    console.log('[db] Seed agents skipped - agents already exist')
    return
  }

  for (const agent of SEED_AGENTS) {
    await db.insert(schema.officeAgents).values({
      id: agent.id,
      name: agent.name,
      role: agent.role,
      team: agent.team,
      systemPrompt: SYSTEM_PROMPTS[agent.id] ?? '',
      runtimeMaxTurns: 3,
      runtimeTimeoutSec: 300,
      runtimeMode: SEED_MODE,
      runtimeProvider: SEED_PROVIDER,
      runtimeModel: SEED_MODEL,
    }).onConflictDoNothing()

    await db.insert(schema.officePresence).values({
      agentId: agent.id,
      presenceState: agent.presence,
      effectivePresenceState: agent.presence,
      criticalTask: false,
      focus: agent.focus,
      collaborationMode: agent.collaboration,
    }).onConflictDoNothing()

    await db.insert(schema.officeWorldEntities).values({
      agentId: agent.id,
      roomId: agent.roomId,
      anchorXPct: agent.x,
      anchorYPct: agent.y,
    }).onConflictDoNothing()
  }

  console.log(`[db] Seed agents applied (${SEED_AGENTS.length} agents)`)
}
