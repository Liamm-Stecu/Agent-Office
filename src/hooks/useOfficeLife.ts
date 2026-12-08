import { useEffect, useMemo, useRef, useState } from 'react'
import type { Room } from '../data'
import type { OfficeAgent } from '../office-provider'

/** A visual behaviour the office is currently showing. */
export type ScenePhase = 'meet' | 'work' | 'discuss' | 'rest' | 'alert'
export type SceneDirection = 'north' | 'south' | 'east' | 'west'

export interface SceneState {
  agentId: string
  xPct: number
  yPct: number
  roomId: string
  phase: ScenePhase
  direction: SceneDirection
  moving: boolean
  bubble?: { text: string; tone: string }
}

export interface OfficeBeat {
  id: string
  label: string
  hint: string
  phase: 'meet' | 'work' | 'discuss' | 'rest'
  duration: number
}

export const OFFICE_BEATS: OfficeBeat[] = [
  { id: 'standup', label: 'Daily standup', hint: 'Planning Studio · scoping the next slice', phase: 'meet', duration: 17000 },
  { id: 'build', label: 'Heads-down build', hint: 'Shipyard · writing and testing the release', phase: 'work', duration: 24000 },
  { id: 'review', label: 'Pair review', hint: 'Commons · design critique + code review', phase: 'discuss', duration: 16000 },
  { id: 'polish', label: 'Polish pass', hint: 'Rooms · finishing details before ship', phase: 'work', duration: 20000 },
  { id: 'break', label: 'Coffee break', hint: 'Commons · recharge and swap notes', phase: 'rest', duration: 15000 },
]

const CYCLE_MS = OFFICE_BEATS.reduce((total, beat) => total + beat.duration, 0)

const MEET_LINES = [
  'Let’s scope the landing page.',
  'Hero first, pricing after.',
  'I’ll own the design tokens.',
  'API contract by noon?',
  'Small slices, green tests.',
  'Who takes the waitlist flow?',
  'Ship after one review pass.',
]

const DISCUSS_LINES = [
  'Can you review this?',
  'Tests are green.',
  'Splitting it in two.',
  'Spacing needs work.',
  'Pushed a fix.',
  'Looks good to me.',
]

const REST_LINES = ['Coffee?', 'Back in five.', 'Good build today.']
const WORK_LINES = ['Heads down for 20.', 'Wiring the API.', 'Running the test gate…']

const PAIR_SEATS: Array<[number, number]> = [
  [18, 30],
  [40, 24],
  [62, 30],
  [84, 24],
  [26, 58],
  [50, 64],
  [74, 58],
  [88, 74],
]

const REST_SPOTS: Array<[number, number]> = [
  [14, 26],
  [36, 26],
  [58, 26],
  [80, 26],
  [24, 66],
  [50, 66],
  [76, 66],
  [90, 46],
]

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function beatAt(elapsed: number): { beat: OfficeBeat; index: number; progress: number } {
  let cursor = ((elapsed % CYCLE_MS) + CYCLE_MS) % CYCLE_MS
  for (let index = 0; index < OFFICE_BEATS.length; index += 1) {
    const beat = OFFICE_BEATS[index]
    if (cursor < beat.duration) return { beat, index, progress: cursor / beat.duration }
    cursor -= beat.duration
  }
  return { beat: OFFICE_BEATS[0], index: 0, progress: 0 }
}

function roomFor(rooms: Room[], id: string): Room | undefined {
  return rooms.find(room => room.id === id)
}

function phaseFor(agent: OfficeAgent, beatPhase: OfficeBeat['phase'], withinWorkday: boolean): ScenePhase {
  if (!withinWorkday) return 'rest'
  switch (agent.effectivePresence) {
    case 'blocked':
      return 'alert'
    case 'active':
      return 'work'
    case 'in_meeting':
      return 'meet'
    case 'paused':
    case 'off_hours':
      return 'rest'
    default:
      return beatPhase
  }
}

function directionFor(phase: ScenePhase, index: number): SceneDirection {
  switch (phase) {
    case 'work':
      return index % 2 === 0 ? 'east' : 'south'
    case 'meet':
      return index % 2 === 0 ? 'west' : 'east'
    case 'discuss':
      return index % 2 === 0 ? 'south' : 'north'
    case 'rest':
      return 'south'
    default:
      return 'south'
  }
}

export function useOfficeLife({
  agents,
  rooms,
  seats,
  withinWorkday,
  paused,
}: {
  agents: OfficeAgent[]
  rooms: Room[]
  seats: Record<string, { xPct: number; yPct: number }>
  withinWorkday: boolean
  paused: boolean
}) {
  const startRef = useRef(Date.now())
  const pauseStartedRef = useRef<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const lastBeatRef = useRef<string>('')
  const [bubbleMap, setBubbleMap] = useState<Map<string, { text: string; tone: string; expiresAt: number }>>(new Map())
  const prevPositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const movingUntilRef = useRef<Map<string, number>>(new Map())
  const directionRef = useRef<Map<string, SceneDirection>>(new Map())

  // Pause the office clock without losing the current beat.
  useEffect(() => {
    if (paused) {
      if (pauseStartedRef.current == null) pauseStartedRef.current = Date.now()
      return
    }
    if (pauseStartedRef.current != null) {
      startRef.current += Date.now() - pauseStartedRef.current
      pauseStartedRef.current = null
    }
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [paused])

  const elapsed = (paused ? pauseStartedRef.current ?? now : now) - startRef.current
  const { beat, index: beatIndex, progress } = beatAt(elapsed)

  // Show short conversations whenever the office moves to a new beat.
  useEffect(() => {
    if (lastBeatRef.current === beat.id) return
    lastBeatRef.current = beat.id
    const stamp = Date.now()
    const next = new Map<string, { text: string; tone: string; expiresAt: number }>()
    const available = agents.filter(agent => agent.effectivePresence === 'available')
    const speak = (agent: OfficeAgent, text: string, tone: string) => {
      next.set(agent.id, { text, tone, expiresAt: stamp + 7000 })
    }

    if (beat.phase === 'meet') {
      available.slice(0, 3).forEach((agent, index) => speak(agent, MEET_LINES[index % MEET_LINES.length], '#8b5cf6'))
    } else if (beat.phase === 'discuss') {
      const speakers = available.filter((_, index) => index % 2 === 0).slice(0, 3)
      speakers.forEach((agent, index) => speak(agent, DISCUSS_LINES[index % DISCUSS_LINES.length], '#0ea5e9'))
    } else if (beat.phase === 'rest') {
      available.slice(0, 2).forEach((agent, index) => speak(agent, REST_LINES[index % REST_LINES.length], '#f59e0b'))
    } else {
      available.slice(0, 2).forEach((agent, index) => speak(agent, WORK_LINES[index % WORK_LINES.length], '#10b981'))
    }

    setBubbleMap(next)
  }, [beat.id, beat.phase, agents])

  const scene = useMemo(() => {
    const map = new Map<string, SceneState>()
    const planning = roomFor(rooms, 'planning-studio') ?? rooms[0]
    const commons = roomFor(rooms, 'commons') ?? rooms[0]
    const meetingCount = Math.max(agents.length, 1)

    const availableIds = agents.filter(agent => agent.effectivePresence === 'available').map(agent => agent.id)

    agents.forEach((agent, index) => {
      const phase = phaseFor(agent, beat.phase, withinWorkday)
      const ownRoom = roomFor(rooms, agent.roomId) ?? rooms[0]
      let xPct = ownRoom.zone.x + ownRoom.zone.w / 2
      let yPct = ownRoom.zone.y + ownRoom.zone.h / 2
      let targetRoomId = ownRoom.id
      let direction = directionFor(phase, index)

      if (phase === 'meet') {
        const angle = -Math.PI / 2 + (index / meetingCount) * Math.PI * 2
        xPct = planning.zone.x + planning.zone.w / 2 + Math.cos(angle) * planning.zone.w * 0.3
        yPct = planning.zone.y + planning.zone.h / 2 + Math.sin(angle) * planning.zone.h * 0.3
        targetRoomId = planning.id
        direction = Math.cos(angle) >= 0 ? 'east' : 'west'
      } else if (phase === 'work') {
        const seat = seats[agent.id]
        if (seat) {
          xPct = ownRoom.zone.x + (seat.xPct / 100) * ownRoom.zone.w
          yPct = ownRoom.zone.y + (seat.yPct / 100) * ownRoom.zone.h
        } else {
          xPct = ownRoom.zone.x + ownRoom.zone.w * (0.3 + (index % 2) * 0.4)
          yPct = ownRoom.zone.y + ownRoom.zone.h * (0.42 + (index % 3) * 0.14)
        }
      } else if (phase === 'discuss') {
        const slot = Math.max(0, availableIds.indexOf(agent.id))
        const spot = PAIR_SEATS[slot % PAIR_SEATS.length]
        xPct = commons.zone.x + (commons.zone.w * spot[0]) / 100
        yPct = commons.zone.y + (commons.zone.h * spot[1]) / 100
        targetRoomId = commons.id
        direction = slot % 2 === 0 ? 'south' : 'north'
      } else if (phase === 'rest') {
        const slot = index % REST_SPOTS.length
        const spot = REST_SPOTS[slot]
        xPct = commons.zone.x + (commons.zone.w * spot[0]) / 100
        yPct = commons.zone.y + (commons.zone.h * spot[1]) / 100
        targetRoomId = commons.id
        direction = 'south'
      } else {
        xPct = ownRoom.zone.x + ownRoom.zone.w / 2
        yPct = ownRoom.zone.y + ownRoom.zone.h * 0.55
      }

      xPct = clamp(xPct, 4, 96)
      yPct = clamp(yPct, 3, 97)

      // Keep the last facing while standing still; use travel direction when moving.
      const previous = prevPositionsRef.current.get(agent.id)
      if (previous) {
        const dx = xPct - previous.x
        const dy = yPct - previous.y
        if (Math.abs(dx) + Math.abs(dy) > 0.4) {
          direction = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north')
          directionRef.current.set(agent.id, direction)
          movingUntilRef.current.set(agent.id, now + 2600)
        } else {
          direction = directionRef.current.get(agent.id) ?? direction
        }
      }
      prevPositionsRef.current.set(agent.id, { x: xPct, y: yPct })

      const activeBubble = bubbleMap.get(agent.id)
      map.set(agent.id, {
        agentId: agent.id,
        xPct,
        yPct,
        roomId: targetRoomId,
        phase,
        direction,
        moving: (movingUntilRef.current.get(agent.id) ?? 0) > now,
        bubble: activeBubble && activeBubble.expiresAt > now
          ? { text: activeBubble.text, tone: activeBubble.tone }
          : undefined,
      })
    })

    return map
  }, [agents, rooms, seats, beat.phase, withinWorkday, now, bubbleMap])

  const liveCounts = useMemo(() => {
    const counts = { meet: 0, work: 0, discuss: 0, rest: 0, alert: 0 }
    for (const state of scene.values()) counts[state.phase] += 1
    return counts
  }, [scene])

  return { scene, beat, beatIndex, beatProgress: progress, liveCounts }
}
