import type { Room } from '../../data'
import { roomAccent } from './room-theme'

export function RoomOverlay({ room, highlight, agentCount, onClick }: {
  room: Room
  highlight: boolean
  agentCount: number
  onClick: () => void
}) {
  return (
    <div
      className={`room-overlay ${highlight ? 'highlight' : ''}`}
      style={{
        left: `${room.zone.x}%`,
        top: `${room.zone.y}%`,
        width: `${room.zone.w}%`,
        height: `${room.zone.h}%`,
        ['--room-accent' as string]: roomAccent(room.id)
      }}
      role="button"
      tabIndex={0}
      aria-label={`${room.name}, ${agentCount} agent${agentCount !== 1 ? 's' : ''}`}
      onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
    >
      {agentCount > 0 && <span className="room-count">{agentCount}</span>}
      <span className="room-corners" aria-hidden="true" />
    </div>
  )
}
