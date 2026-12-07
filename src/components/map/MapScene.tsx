import type { CSSProperties } from 'react'
import type { Room } from '../../data'
import { roomAccent } from './room-theme'

/**
 * Hand-laid pixel-art office floor plan.
 *
 * The scene is authored in the map's native 640x800 coordinate space and every
 * element is positioned with percentages, so it scales cleanly with the map
 * zoom controls. Furniture comes from `assets/characters/free-office-pixel-art`
 * while the larger built-ins (rugs, sofas, server racks, screen walls) are drawn
 * with CSS so the whole scene stays crisp at any zoom level.
 */

const MAP_W = 640
const MAP_H = 800
const A = '/assets/characters/free-office-pixel-art'

const pctX = (value: number) => `${(value / MAP_W) * 100}%`
const pctY = (value: number) => `${(value / MAP_H) * 100}%`

function box(x: number, y: number, w: number, h: number): CSSProperties {
  return { left: pctX(x), top: pctY(y), width: pctX(w), height: pctY(h) }
}

function spot(x: number, y: number, w: number): CSSProperties {
  return { left: pctX(x), top: pctY(y), width: pctX(w) }
}

function Decor({ src, x, y, w, flip = false, className = '' }: {
  src: string
  x: number
  y: number
  w: number
  flip?: boolean
  className?: string
}) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`scene-decor ${className}`}
      style={{ ...spot(x, y, w), transform: flip ? 'scaleX(-1)' : undefined }}
    />
  )
}

const screenPoints = [
  '0,20 8,14 16,17 24,9 32,12 40,5 48,8 56,2',
  '0,4 8,9 16,7 24,15 32,12 40,19 48,16 56,24',
  '0,24 8,20 16,22 24,14 32,17 40,10 48,13 56,6',
  '0,15 8,11 16,18 24,16 32,22 40,17 48,21 56,14',
  '0,8 8,16 16,12 24,20 32,15 40,23 48,18 56,26',
  '0,22 8,18 16,10 24,13 32,6 40,11 48,4 56,9',
]
const screenColors = ['#6fe8ff', '#8ef2c0', '#ffcf7a', '#c39bff', '#ff9fb8', '#7fd4ff']

const statusRows = [
  { label: 'BUILD', pct: 82, tone: '#8ef2c0' },
  { label: 'DEPLOY', pct: 64, tone: '#6fd4ff' },
  { label: 'QUEUE', pct: 38, tone: '#ffcf7a' },
  { label: 'INCIDENT', pct: 12, tone: '#ff9fb8' },
]

export function MapScene({ rooms }: { rooms: Room[] }) {
  return (
    <div className="map-bg map-scene" role="presentation">
      <div className="scene-corridor" />
      <div className="scene-grid" />
      <div className="scene-vignette" />

      {rooms.map(room => (
        <div
          key={room.id}
          className={`scene-room scene-room-${room.id}`}
          style={{
            left: `${room.zone.x}%`,
            top: `${room.zone.y}%`,
            width: `${room.zone.w}%`,
            height: `${room.zone.h}%`,
            ['--room-accent' as string]: roomAccent(room.id),
          }}
        >
          <div className="scene-room-floor" />
          <div className="scene-room-glow" />
          <div className="scene-room-sign" aria-hidden="true">{room.name}</div>
        </div>
      ))}

      {/* ── Top marquee ─────────────────────────────── */}
      <div className="scene-marquee">
        <span className="scene-marquee-dot" />
        AGENT OFFICE
        <span className="scene-marquee-sub">FLOOR 04</span>
        <span className="scene-marquee-dot" />
      </div>

      {/* ── Planning Studio ─────────────────────────── */}
      <div className="scene-rug scene-rug-planning" style={box(230, 102, 180, 96)} />
      <div className="scene-table scene-table-round" style={box(258, 120, 124, 62)} />
      <div className="scene-whiteboard" style={box(236, 40, 168, 34)}>
        <i className="sticky sticky-a" />
        <i className="sticky sticky-b" />
        <i className="sticky sticky-c" />
        <i className="sticky sticky-d" />
        <span className="whiteboard-line" />
      </div>
      <Decor src={`${A}/cabinet.png`} x={174} y={42} w={46} />
      <Decor src={`${A}/printer.png`} x={424} y={44} w={44} />
      <Decor src={`${A}/coffee-maker.png`} x={424} y={116} w={30} />
      <Decor src={`${A}/Chair.png`} x={240} y={132} w={22} />
      <Decor src={`${A}/Chair.png`} x={378} y={132} w={22} flip />
      <Decor src={`${A}/Chair.png`} x={296} y={104} w={22} />
      <Decor src={`${A}/Chair.png`} x={334} y={104} w={22} flip />
      <Decor src={`${A}/Chair.png`} x={296} y={174} w={22} flip />
      <Decor src={`${A}/Chair.png`} x={334} y={174} w={22} />
      <Decor src={`${A}/plant.png`} x={176} y={196} w={38} />
      <Decor src={`${A}/plant.png`} x={432} y={196} w={38} />
      <div className="scene-floor-lamp" style={box(450, 144, 18, 54)} />

      {/* ── Shipyard ────────────────────────────────── */}
      <div className="scene-pegboard" style={box(42, 272, 150, 16)}>
        <i /><i /><i /><i /><i /><i />
      </div>
      <div className="scene-window" style={box(210, 270, 46, 18)} />
      <div className="scene-window scene-window-b" style={box(266, 270, 46, 18)} />
      {[44, 112, 180, 248].map(x => (
        <Decor key={`ship-desk-a-${x}`} src={`${A}/desk-with-pc.png`} x={x} y={300} w={58} />
      ))}
      {[64, 132, 200, 268].map(x => (
        <Decor key={`ship-chair-a-${x}`} src={`${A}/Chair.png`} x={x} y={342} w={20} />
      ))}
      {[44, 112, 180, 248].map(x => (
        <Decor key={`ship-desk-b-${x}`} src={`${A}/desk-with-pc.png`} x={x} y={392} w={58} />
      ))}
      {[64, 132, 200, 268].map(x => (
        <Decor key={`ship-chair-b-${x}`} src={`${A}/Chair.png`} x={x} y={434} w={20} />
      ))}
      {[106, 174, 242].map(x => (
        <div key={`ship-divider-${x}`} className="scene-divider" style={box(x, 302, 4, 52)} />
      ))}
      {[106, 174, 242].map(x => (
        <div key={`ship-divider-b-${x}`} className="scene-divider" style={box(x, 394, 4, 52)} />
      ))}
      <Decor src={`${A}/cabinet.png`} x={14} y={276} w={40} />
      <Decor src={`${A}/cabinet.png`} x={14} y={356} w={40} />
      <Decor src={`${A}/printer.png`} x={330} y={272} w={46} />
      <div className="scene-kanban" style={box(326, 356, 46, 66)}>
        <i /><i /><i /><i />
      </div>
      <Decor src={`${A}/writing-table.png`} x={204} y={452} w={60} />
      <Decor src={`${A}/water-cooler.png`} x={348} y={450} w={16} />
      <Decor src={`${A}/plant.png`} x={16} y={466} w={38} />
      <Decor src={`${A}/Trash.png`} x={368} y={468} w={12} />
      <div className="scene-hazard" style={box(28, 490, 300, 6)} />
      <div className="scene-cable" style={box(30, 486, 300, 2)} />

      {/* ── Systems Bay ─────────────────────────────── */}
      <div className="scene-rack" style={box(408, 276, 40, 58)} />
      <div className="scene-rack" style={box(452, 276, 40, 58)} />
      <div className="scene-rack" style={box(496, 276, 40, 58)} />
      <div className="scene-rack scene-rack-tall" style={box(578, 276, 34, 116)} />
      <div className="scene-cable" style={box(402, 344, 216, 2)} />
      <Decor src={`${A}/desk-with-pc.png`} x={430} y={362} w={58} />
      <Decor src={`${A}/Chair.png`} x={450} y={404} w={20} />
      <Decor src={`${A}/printer.png`} x={558} y={358} w={42} />
      <Decor src={`${A}/plant.png`} x={406} y={404} w={32} />
      <Decor src={`${A}/plant.png`} x={584} y={404} w={34} />

      {/* ── Commons ─────────────────────────────────── */}
      <div className="scene-rug scene-rug-commons" style={box(48, 590, 296, 158)} />
      <div className="scene-sofa" style={box(110, 584, 168, 54)}>
        <i className="sofa-cushion" />
        <i className="sofa-cushion" />
        <i className="sofa-cushion" />
      </div>
      <div className="scene-table scene-table-low" style={box(146, 656, 104, 44)}>
        <i className="table-mug" />
        <i className="table-mug table-mug-b" />
      </div>
      <div className="scene-sofa scene-sofa-arm" style={box(58, 650, 52, 46)} />
      <div className="scene-sofa scene-sofa-arm" style={box(262, 650, 52, 46)} />
      <div className="scene-pouf" style={box(88, 722, 44, 32)} />
      <div className="scene-pouf scene-pouf-b" style={box(208, 722, 44, 32)} />
      <div className="scene-counter" style={box(296, 556, 72, 44)} />
      <Decor src={`${A}/coffee-maker.png`} x={304} y={544} w={38} />
      <Decor src={`${A}/water-cooler.png`} x={350} y={552} w={16} />
      <Decor src={`${A}/sink.png`} x={18} y={552} w={44} />
      <Decor src={`${A}/plant.png`} x={348} y={592} w={30} />
      <Decor src={`${A}/plant.png`} x={20} y={718} w={38} />
      <Decor src={`${A}/plant.png`} x={328} y={722} w={34} />
      <Decor src={`${A}/Trash.png`} x={362} y={744} w={12} />
      <div className="scene-vending" style={box(18, 610, 38, 66)}>
        <i /><i /><i />
      </div>
      <div className="scene-floor-lamp" style={box(322, 636, 18, 54)} />

      {/* ── Signal Room ─────────────────────────────── */}
      <div className="scene-screen-wall" style={box(410, 496, 190, 86)}>
        {screenPoints.map((points, index) => (
          <div
            key={points}
            className="scene-screen"
            style={{ color: screenColors[index] }}
          >
            <svg viewBox="0 0 56 34" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
            <span className="scene-screen-scan" />
          </div>
        ))}
      </div>
      <div className="scene-statusboard" style={box(410, 600, 152, 74)}>
        <div className="scene-status-title">OPS / LIVE</div>
        {statusRows.map(row => (
          <div key={row.label} className="scene-status-row">
            <span>{row.label}</span>
            <b><i style={{ width: `${row.pct}%`, background: row.tone }} /></b>
          </div>
        ))}
      </div>
      <div className="scene-cable" style={box(406, 690, 212, 2)} />
      <Decor src={`${A}/desk-with-pc.png`} x={414} y={700} w={56} />
      <Decor src={`${A}/desk-with-pc.png`} x={486} y={700} w={56} />
      <Decor src={`${A}/desk-with-pc.png`} x={558} y={700} w={56} />
      <Decor src={`${A}/Chair.png`} x={434} y={738} w={20} />
      <Decor src={`${A}/Chair.png`} x={506} y={738} w={20} />
      <Decor src={`${A}/Chair.png`} x={578} y={738} w={20} />
      <Decor src={`${A}/cabinet.png`} x={590} y={610} w={30} />
      <Decor src={`${A}/plant.png`} x={596} y={744} w={34} />
      <Decor src={`${A}/Trash.png`} x={414} y={748} w={12} />

      {/* ── Corridor connections ────────────────────── */}
      <div className="scene-door" style={box(292, 236, 48, 28)} />
      <div className="scene-door" style={box(160, 500, 44, 44)} />
      <div className="scene-door" style={box(500, 436, 44, 44)} />
      <div className="scene-corridor-light" style={box(300, 240, 32, 16)} />
      <div className="scene-corridor-light" style={box(168, 508, 28, 28)} />
      <div className="scene-corridor-light" style={box(508, 444, 28, 28)} />
    </div>
  )
}
