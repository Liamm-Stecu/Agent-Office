import type { CSSProperties } from 'react'
import type { Room } from '../../data'

/**
 * The office floor is painted with percentages of each room zone, so the scene
 * scales with the dashboard instead of depending on a fixed canvas size.
 */

const ROOM_STYLE: Record<string, { accent: string; tint: string }> = {
  'planning-studio': { accent: '#f59e0b', tint: '#fff8eb' },
  shipyard: { accent: '#10b981', tint: '#f0fdf7' },
  'systems-bay': { accent: '#3b82f6', tint: '#eff6ff' },
  commons: { accent: '#ec4899', tint: '#fdf2f8' },
  'signal-room': { accent: '#8b5cf6', tint: '#f5f3ff' },
}

function fallbackStyle() {
  return { accent: '#0ea5e9', tint: '#f0f9ff' }
}

function box(x: number, y: number, w: number, h: number): CSSProperties {
  return { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }
}

function Desk({ x, y, w = 19, h = 26, flip = false, tone }: {
  x: number
  y: number
  w?: number
  h?: number
  flip?: boolean
  tone?: string
}) {
  return (
    <div className={`office-desk ${flip ? 'is-flipped' : ''}`} style={{ ...box(x, y, w, h), ['--desk-tone' as string]: tone }} aria-hidden="true">
      <span className="office-monitor"><i /></span>
      <span className="office-keyboard" />
      <span className="office-mug" />
      <span className="office-chair" />
    </div>
  )
}

function Plant({ x, y, size = 9 }: { x: number; y: number; size?: number }) {
  return (
    <div className="office-plant" style={box(x, y, size, size * 1.25)} aria-hidden="true">
      <span className="plant-leaf leaf-a" />
      <span className="plant-leaf leaf-b" />
      <span className="plant-leaf leaf-c" />
      <span className="plant-pot" />
    </div>
  )
}

function Rug({ x, y, w, h, tone }: { x: number; y: number; w: number; h: number; tone: string }) {
  return <div className="office-rug" style={{ ...box(x, y, w, h), ['--rug-tone' as string]: tone }} aria-hidden="true" />
}

function Chair({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return <span className={`office-loose-chair ${flip ? 'is-flipped' : ''}`} style={box(x, y, 7, 10)} aria-hidden="true" />
}

function RoundTable({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div className="office-table" style={box(x, y, w, h)} aria-hidden="true">
      <span className="table-line" />
      <span className="table-cup cup-a" />
      <span className="table-cup cup-b" />
      <span className="table-notes" />
    </div>
  )
}

function Sofa({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div className="office-sofa" style={box(x, y, w, h)} aria-hidden="true">
      <span /><span /><span />
    </div>
  )
}

function ServerRack({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div className="office-rack" style={box(x, y, w, h)} aria-hidden="true">
      <i /><i /><i /><i /><i />
    </div>
  )
}

function ScreenWall({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div className="office-screenwall" style={box(x, y, w, h)} aria-hidden="true">
      <span className="office-screen screen-a"><i /></span>
      <span className="office-screen screen-b"><i /></span>
      <span className="office-screen screen-c"><i /></span>
    </div>
  )
}

function StatusBoard({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const rows = [
    { label: 'BUILD', width: '82%', tone: '#10b981' },
    { label: 'DEPLOY', width: '64%', tone: '#0ea5e9' },
    { label: 'QUEUE', width: '38%', tone: '#f59e0b' },
    { label: 'INCIDENT', width: '12%', tone: '#ef4444' },
  ]
  return (
    <div className="office-statusboard" style={box(x, y, w, h)} aria-hidden="true">
      <span className="statusboard-title">OPS / LIVE</span>
      {rows.map(row => (
        <span key={row.label} className="statusboard-row">
          <b>{row.label}</b>
          <i><em style={{ width: row.width, background: row.tone }} /></i>
        </span>
      ))}
    </div>
  )
}

function PlanningRoom() {
  return (
    <>
      <Rug x={14} y={30} w={72} h={58} tone="#f7dfa8" />
      <RoundTable x={31} y={36} w={38} h={38} />
      <Chair x={27} y={34} />
      <Chair x={27} y={62} flip />
      <Chair x={43} y={28} />
      <Chair x={43} y={66} flip />
      <Chair x={60} y={34} flip />
      <Chair x={60} y={62} />
      <div className="office-whiteboard" style={box(4, 16, 27, 20)} aria-hidden="true">
        <span className="board-line" />
        <i className="board-sticky sticky-yellow" />
        <i className="board-sticky sticky-pink" />
        <i className="board-sticky sticky-blue" />
      </div>
      <div className="office-sideboard" style={box(78, 8, 17, 24)} aria-hidden="true">
        <span className="sideboard-cup" />
        <span className="sideboard-pot" />
      </div>
      <Plant x={90} y={36} size={8} />
      <Plant x={4} y={66} size={8} />
      <span className="office-lamp" style={box(86, 70, 7, 9)} aria-hidden="true" />
    </>
  )
}

function ShipyardRoom() {
  return (
    <>
      <div className="office-shelf" style={box(36, 5, 24, 8)} aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <Desk x={6} y={20} w={20} h={30} tone="#dcfce7" />
      <Desk x={38} y={20} w={20} h={30} tone="#d1fae5" />
      <Desk x={70} y={20} w={20} h={30} tone="#dcfce7" />
      <Desk x={6} y={58} w={20} h={30} tone="#d1fae5" flip />
      <Desk x={38} y={58} w={20} h={30} tone="#dcfce7" flip />
      <Desk x={70} y={58} w={20} h={30} tone="#d1fae5" flip />
      <div className="office-kanban" style={box(92, 34, 6, 26)} aria-hidden="true"><i /><i /><i /></div>
      <Plant x={33} y={74} size={7} />
      <Plant x={88} y={8} size={7} />
      <span className="office-cable" style={box(6, 52, 84, 1)} aria-hidden="true" />
    </>
  )
}

function SystemsRoom() {
  return (
    <>
      <ServerRack x={6} y={20} w={15} h={38} />
      <ServerRack x={25} y={20} w={15} h={38} />
      <ServerRack x={44} y={20} w={15} h={38} />
      <ServerRack x={80} y={16} w={13} h={54} />
      <div className="office-cable" style={box(6, 60, 87, 1)} aria-hidden="true" />
      <Desk x={24} y={66} w={30} h={26} tone="#dbeafe" />
      <Plant x={68} y={70} size={7} />
      <span className="office-terminal" style={box(66, 16, 10, 24)} aria-hidden="true"><i /><i /><i /></span>
    </>
  )
}

function CommonsRoom() {
  return (
    <>
      <Rug x={8} y={28} w={76} h={62} tone="#fbcfe8" />
      <Sofa x={13} y={24} w={34} h={20} />
      <div className="office-lowtable" style={box(22, 50, 18, 17)} aria-hidden="true">
        <span className="lowtable-cup" />
        <span className="lowtable-book" />
      </div>
      <span className="office-pouf pouf-a" style={box(44, 52, 8, 11)} aria-hidden="true" />
      <span className="office-pouf pouf-b" style={box(12, 60, 8, 11)} aria-hidden="true" />
      <div className="office-counter" style={box(60, 16, 34, 15)} aria-hidden="true">
        <span className="counter-machine" />
        <span className="counter-cup" />
        <span className="counter-plant" />
      </div>
      <Plant x={92} y={38} size={7} />
      <Plant x={4} y={82} size={7} />
      <span className="office-lamp" style={box(56, 74, 7, 9)} aria-hidden="true" />
    </>
  )
}

function SignalRoom() {
  return (
    <>
      <ScreenWall x={8} y={12} w={84} h={28} />
      <StatusBoard x={8} y={40} w={48} h={22} />
      <div className="office-note" style={box(62, 40, 30, 22)} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <Desk x={8} y={68} w={22} h={26} tone="#ede9fe" />
      <Desk x={40} y={68} w={22} h={26} tone="#ede9fe" />
      <Desk x={72} y={68} w={20} h={26} tone="#ede9fe" />
      <Plant x={93} y={60} size={6} />
    </>
  )
}

function RoomFurniture({ id }: { id: string }) {
  switch (id) {
    case 'planning-studio':
      return <PlanningRoom />
    case 'shipyard':
      return <ShipyardRoom />
    case 'systems-bay':
      return <SystemsRoom />
    case 'commons':
      return <CommonsRoom />
    case 'signal-room':
      return <SignalRoom />
    default:
      return <Plant x={80} y={70} size={8} />
  }
}

export function MapScene({ rooms }: { rooms: Room[] }) {
  return (
    <div className="map-bg map-scene" role="presentation">
      <div className="scene-grid" aria-hidden="true" />
      <svg className="scene-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M50 30 L50 50" />
        <path d="M30 50 L70 50" />
        <path d="M30 50 L30 68" />
        <path d="M70 50 L70 60" />
        <path d="M61 53 L61 68" />
      </svg>

      {rooms.map(room => {
        const style = ROOM_STYLE[room.id] ?? fallbackStyle()
        return (
          <div
            key={room.id}
            className={`scene-room scene-room-${room.id}`}
            style={{
              left: `${room.zone.x}%`,
              top: `${room.zone.y}%`,
              width: `${room.zone.w}%`,
              height: `${room.zone.h}%`,
              ['--room-accent' as string]: style.accent,
              ['--room-tint' as string]: style.tint,
            }}
          >
            <div className="scene-room-floor" />
            <div className="scene-room-label">
              <span className="scene-room-dot" aria-hidden="true" />
              <span className="scene-room-name">{room.name}</span>
            </div>
            <RoomFurniture id={room.id} />
          </div>
        )
      })}
    </div>
  )
}
