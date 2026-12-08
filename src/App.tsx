import { useState, useEffect, useCallback, useRef } from 'react'
import { type PresenceState, defaultPresenceColors } from './data'
import { useOffice } from './office-provider'
import { WelcomeOnboarding } from './WelcomeOnboarding'
import { ThreeColumnLayout } from './components/layout/ThreeColumnLayout'
import { LeftSidebar } from './components/layout/LeftSidebar'
import { RightSidebar } from './components/layout/RightSidebar'
import { MapScene } from './components/map/MapScene'
import { RoomOverlay } from './components/map/RoomOverlay'
import { AgentSprite } from './components/map/AgentSprite'
import { ToastContainer } from './components/shared/ToastContainer'
import { CommandPalette } from './components/shared/CommandPalette'
import { OFFICE_BEATS, useOfficeLife, type ScenePhase } from './hooks/useOfficeLife'

const MAP_NATIVE_W = 640
const MAP_NATIVE_H = 720

const PHASE_META: Record<ScenePhase, { label: string; tone: string }> = {
  meet: { label: 'In meeting', tone: '#8b5cf6' },
  work: { label: 'Building', tone: '#10b981' },
  discuss: { label: 'Reviewing', tone: '#0ea5e9' },
  rest: { label: 'Resting', tone: '#f59e0b' },
  alert: { label: 'Blocked', tone: '#ef4444' },
}

function useIsMobile(breakpoint = 1024) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < breakpoint)
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    setIsMobile(mq.matches)
    return () => mq.removeEventListener('change', handler)
  }, [breakpoint])
  return isMobile
}

export function App() {
  const office = useOffice()
  const {
    agents, rooms, officeSettings, activity, assignments,
    agentRuntimeStatuses, decisions, messages, toasts,
    selectedAgentId, selectAgent, berlinTimeLabel, withinWorkday,
    dataSource, connectionError, deleteAgent, cancelTask, createDecision,
    updateDecision, sendMessage, dismissToast, updateAgentPosition,
  } = office

  const presenceColors: Record<PresenceState, string> = officeSettings.theme?.presenceColors ?? defaultPresenceColors
  const isMobile = useIsMobile()

  const [mapScale, setMapScale] = useState(1)
  const [fitScale, setFitScale] = useState(1)
  const [showAgentForm, setShowAgentForm] = useState<'create' | null>(null)
  const [hoveredAgent, setHoveredAgent] = useState<string | null>(null)
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [draggingAgentId, setDraggingAgentId] = useState<string | null>(null)
  const [showCommandPalette, setShowCommandPalette] = useState(false)
  const dragAgentStart = useRef<{ x: number; y: number; agentXPct: number; agentYPct: number } | null>(null)
  const mapScrollRef = useRef<HTMLDivElement>(null)

  const { scene, beat, beatIndex, beatProgress, liveCounts } = useOfficeLife({
    agents,
    rooms,
    seats: office.agentSeats,
    withinWorkday,
    paused: false,
  })

  const pendingResultCount = assignments.filter(a =>
    a.status === 'done' && a.result && a.resultAction !== 'saved' && a.resultAction !== 'dismissed'
  ).length

  const selected = agents.find(a => a.id === selectedAgentId)
  const selectedRoom = selected ? rooms.find(r => r.id === selected.roomId) : undefined
  const clickedRoom = rooms.find(r => r.id === selectedRoomId)

  const handleZoom = useCallback((dir: 1 | -1) => {
    setMapScale(s => Math.min(4, Math.max(1, s + dir * 0.5)))
  }, [])

  // Keyboard navigation + shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Command palette: Cmd/Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setShowCommandPalette(prev => !prev)
        return
      }
      // New agent: Cmd/Ctrl+N
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
        e.preventDefault()
        selectAgent(null)
        setShowAgentForm('create')
        return
      }
      if (e.key === 'Escape') {
        if (showCommandPalette) { setShowCommandPalette(false); return }
        selectAgent(null)
        setShowAgentForm(null)
        setSelectedRoomId(null)
        return
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && agents.length > 0) {
        e.preventDefault()
        const idx = agents.findIndex(a => a.id === selectedAgentId)
        const next = e.key === 'ArrowDown'
          ? (idx + 1) % agents.length
          : (idx - 1 + agents.length) % agents.length
        selectAgent(agents[next].id)
        setSelectedRoomId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectAgent, selectedAgentId, agents, showCommandPalette])

  // Fit the floor to the stage so the whole office is visible on any screen.
  // Phones keep the native scale so sprites stay readable and the floor pans.
  useEffect(() => {
    if (isMobile) {
      setFitScale(1)
      return
    }
    const el = mapScrollRef.current
    if (!el) return
    const compute = () => {
      const width = el.clientWidth - 32
      const height = el.clientHeight - 20
      const next = Math.max(0.5, Math.min(1, width / MAP_NATIVE_W, height / MAP_NATIVE_H))
      setFitScale(prev => (Math.abs(prev - next) > 0.004 ? Number(next.toFixed(3)) : prev))
    }
    compute()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', compute)
      return () => window.removeEventListener('resize', compute)
    }
    const observer = new ResizeObserver(compute)
    observer.observe(el)
    return () => observer.disconnect()
  }, [isMobile])

  // On phones the floor is wider than the stage, so start centred on the meeting room.
  useEffect(() => {
    const el = mapScrollRef.current
    if (!el || typeof requestAnimationFrame !== 'function') return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
        el.scrollTop = 0
      })
    })
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second) }
  }, [isMobile])

  // Scroll wheel zoom
  useEffect(() => {
    const el = mapScrollRef.current
    if (!el) return
    function onWheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        setMapScale(s => Math.min(4, Math.max(1, s + (e.deltaY < 0 ? 0.25 : -0.25))))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Agent drag-and-drop
  const handleAgentDragStart = useCallback((agentId: string, e: React.PointerEvent) => {
    const seat = office.agentSeats[agentId]
    if (!seat) return
    setDraggingAgentId(agentId)
    dragAgentStart.current = { x: e.clientX, y: e.clientY, agentXPct: seat.xPct, agentYPct: seat.yPct }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    e.preventDefault()
  }, [office.agentSeats])

  useEffect(() => {
    if (!draggingAgentId) return
    const mapContainer = mapScrollRef.current?.querySelector('.map-container')
    if (!mapContainer) return

    function onMove(e: PointerEvent) {
      if (!dragAgentStart.current || !draggingAgentId) return
      const rect = mapContainer!.getBoundingClientRect()
      const xPctMap = ((e.clientX - rect.left) / rect.width) * 100
      const yPctMap = ((e.clientY - rect.top) / rect.height) * 100
      const agent = agents.find(a => a.id === draggingAgentId)
      if (!agent) return
      const room = rooms.find(r => r.id === agent.roomId)
      if (!room) return
      const relX = Math.max(0, Math.min(100, ((xPctMap - room.zone.x) / room.zone.w) * 100))
      const relY = Math.max(0, Math.min(100, ((yPctMap - room.zone.y) / room.zone.h) * 100))
      const snappedX = Math.round(relX / 10) * 10
      const snappedY = Math.round(relY / 10) * 10
      updateAgentPosition(draggingAgentId, snappedX, snappedY)
    }

    function onUp() {
      setDraggingAgentId(null)
      dragAgentStart.current = null
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp) }
  }, [draggingAgentId, agents, rooms, updateAgentPosition])

  function handleRoomClick(roomId: string) {
    selectAgent(null)
    setSelectedRoomId(selectedRoomId === roomId ? null : roomId)
  }

  function handleAgentClick(agentId: string) {
    selectAgent(selectedAgentId === agentId ? null : agentId)
    setSelectedRoomId(null)
    setShowAgentForm(null)
  }

  const mapW = MAP_NATIVE_W * mapScale * fitScale
  const mapH = MAP_NATIVE_H * mapScale * fitScale

  const centerContent = (
    <div className="map-viewport">
      {connectionError && (
        <div className="connection-error-banner" role="alert">
          <span aria-hidden="true">&#x26A0;</span>
          <span>{connectionError}</span>
        </div>
      )}

      <div className="stage-head">
        <div className="stage-heading">
          <span className="stage-eyebrow">Live floor</span>
          <h2 className="stage-title">{beat.label}</h2>
          <p className="stage-sub">{beat.hint}</p>
        </div>
        <div className="stage-tools">
          <div className="live-counts" aria-label="Agents by activity">
            {(Object.keys(PHASE_META) as ScenePhase[]).map(phase => (
              liveCounts[phase] > 0 && (
                <span key={phase} className="live-count" style={{ ['--tone' as string]: PHASE_META[phase].tone }}>
                  <i aria-hidden="true" />
                  {liveCounts[phase]} {PHASE_META[phase].label.toLowerCase()}
                </span>
              )
            ))}
          </div>
          <div className="map-controls">
            <button onClick={() => handleZoom(1)} title="Zoom in" aria-label="Zoom in">+</button>
            <button onClick={() => handleZoom(-1)} title="Zoom out" aria-label="Zoom out">&minus;</button>
            <span className="zoom-label">{Math.round(mapScale * fitScale * 100)}%</span>
          </div>
        </div>
      </div>

      <div className="beat-timeline" aria-label="Office workflow">
        {OFFICE_BEATS.map((step, index) => {
          const state = index === beatIndex ? 'current' : index < beatIndex ? 'done' : 'todo'
          return (
            <div key={step.id} className={`beat-step beat-${step.phase} ${state}`}>
              <span className="beat-dot" aria-hidden="true" />
              <span className="beat-label">{step.label}</span>
              {state === 'current' && (
                <span className="beat-progress" aria-hidden="true">
                  <em style={{ width: `${Math.round(beatProgress * 100)}%` }} />
                </span>
              )}
            </div>
          )
        })}
      </div>

      <div className="map-scroll" ref={mapScrollRef}>
        <div className="map-frame" style={{ width: mapW, height: mapH }}>
          <div
            className="map-container"
            style={{ width: MAP_NATIVE_W, height: MAP_NATIVE_H, transform: `scale(${mapScale * fitScale})` }}
          >
            <MapScene rooms={rooms} />
            {rooms.map(room => (
              <RoomOverlay
                key={room.id}
                room={room}
                highlight={selectedRoom?.id === room.id || selectedRoomId === room.id}
                agentCount={agents.filter(a => a.roomId === room.id).length}
                onClick={() => handleRoomClick(room.id)}
              />
            ))}
            {agents.map(agent => (
              <AgentSprite
                key={agent.id}
                agent={agent}
                scene={scene.get(agent.id)}
                presenceColors={presenceColors}
                onClick={() => handleAgentClick(agent.id)}
                selected={selectedAgentId === agent.id}
                hovered={hoveredAgent === agent.id}
                onHover={h => setHoveredAgent(h ? agent.id : null)}
                onDragStart={e => handleAgentDragStart(agent.id, e)}
                isDragTarget={draggingAgentId === agent.id}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="stage-footer">
        <span className="floor-hint">Agents move room to room on their own · click anyone to inspect</span>
        <span className="floor-legend">
          <i className="legend-swatch meet" aria-hidden="true" /> meet
          <i className="legend-swatch work" aria-hidden="true" /> work
          <i className="legend-swatch discuss" aria-hidden="true" /> review
          <i className="legend-swatch rest" aria-hidden="true" /> rest
        </span>
      </div>
    </div>
  )

  return (
    <div className="office-world">
      <a href="#main-content" className="skip-link">Skip to main content</a>

      <main id="main-content" className="office-app">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <i /><i /><i /><i /><i /><i /><i /><i /><i />
            </span>
            <div className="brand-text">
              <h1 className="office-title">{officeSettings.officeName || 'Agent Office'}</h1>
              <span className="brand-sub">A calm little office for your AI team</span>
            </div>
          </div>

          <div className="topbar-status">
            <span className={`office-status ${withinWorkday ? 'on' : 'off'}`}>
              {withinWorkday ? 'Open' : 'Closed'}
            </span>
            <span className={`office-status ${dataSource === 'live' ? 'on' : 'off'}`}>
              {dataSource === 'live' ? 'Live' : 'Seed'}
            </span>
            <span className="berlin-clock">{berlinTimeLabel}</span>
          </div>

          <div className="topbar-actions">
            <button className="ghost-btn" onClick={() => setShowCommandPalette(true)}>
              <span className="kbd">Ctrl K</span> Command
            </button>
            <button className="primary-btn" onClick={() => { selectAgent(null); setShowAgentForm('create') }}>
              New agent
            </button>
          </div>
        </header>

        <div className="app-body">
          <ThreeColumnLayout
            isMobile={isMobile}
            left={
              <LeftSidebar
                agents={agents}
                rooms={rooms}
                presenceColors={presenceColors}
                selectedAgentId={selectedAgentId}
                selectedRoomId={selectedRoomId}
                onAgentClick={handleAgentClick}
                onRoomClick={handleRoomClick}
                onAddAgent={() => { selectAgent(null); setShowAgentForm('create') }}
                onAddRoom={() => {/* handled in settings */}}
              />
            }
            center={centerContent}
            right={
              <RightSidebar
                agents={agents}
                rooms={rooms}
                presenceColors={presenceColors}
                assignments={assignments}
                activity={activity}
                decisions={decisions}
                messages={messages}
                agentRuntimeStatuses={agentRuntimeStatuses}
                dataSource={dataSource}
                selectedAgent={selected}
                selectedRoom={clickedRoom}
                selectedRoomId={selectedRoomId}
                pendingResultCount={pendingResultCount}
                showAgentForm={showAgentForm}
                onDeselectAgent={() => selectAgent(null)}
                onDeleteAgent={deleteAgent}
                onCancelTask={cancelTask}
                onCreateDecision={createDecision}
                onUpdateDecision={updateDecision}
                onSendMessage={sendMessage}
                onCloseAgentForm={() => setShowAgentForm(null)}
                onCloseRoomDetail={() => setSelectedRoomId(null)}
              />
            }
          />
        </div>
      </main>

      {agents.length === 0 && dataSource !== 'seed' && <WelcomeOnboarding />}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      {showCommandPalette && (
        <CommandPalette
          onClose={() => setShowCommandPalette(false)}
          onCreateAgent={() => { selectAgent(null); setShowAgentForm('create') }}
          onSelectAgent={(id) => { selectAgent(id); setSelectedRoomId(null) }}
          onSelectRoom={(id) => { selectAgent(null); setSelectedRoomId(id) }}
        />
      )}
    </div>
  )
}
