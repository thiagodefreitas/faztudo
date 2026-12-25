import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from "react"
import { deskFeet, type FloorPoint } from "./floor-path"
import type { Rect, RoomArea, RoomLayout } from "./layout"
import type { DeskState } from "./state"
import type { RoomView } from "./use-room-view"

const MAP_STATE: Record<DeskState, string> = {
  idle: "#91a6b6",
  working: "#8edbc9",
  queued: "#8edbc9",
  waiting_approval: "#ffd08a",
  failed: "#ffaba2",
  out_of_quota: "#c5a9df",
}

const MAP_ZONES = ["#355d53", "#735344", "#3c5871", "#674c66"]

function areaColor(id: string, index: number) {
  if (id === "lounge") return "#32685f"
  if (id === "director") return "#516451"
  return MAP_ZONES[index % MAP_ZONES.length]!
}

export interface WalkStop {
  label: string
  point: FloorPoint
}

interface FloorWalkControls {
  on: boolean
  moving: boolean
  away: boolean
  notice: string
  stops: readonly WalkStop[]
  onToggle: () => void
  onReturn: () => void
  onStop: (stop: WalkStop) => void
}

export function FloorGuide({ room, areas, view, compact, floor, playerPlace, playerMoving, walk, onArea }: {
  room: RoomLayout
  areas: readonly RoomArea[]
  view: RoomView
  compact: boolean
  floor: RefObject<HTMLDivElement | null>
  playerPlace?: FloorPoint | undefined
  playerMoving: boolean
  walk?: FloorWalkControls | undefined | undefined
  onArea: (area: RoomArea) => void
}) {
  const panelId = useId()
  const walkId = useId()
  const mapRef = useRef<HTMLButtonElement>(null)
  const [mapOpen, setMapOpen] = useState(false)
  function closeMap() {
    setMapOpen(false)
    mapRef.current?.focus()
  }

  function handleMapKey(event: KeyboardEvent) {
    if (!mapOpen || event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    closeMap()
  }

  return (
    <div className="office-explore-bar">
      <div className="office-explore-tools">
        <button
          ref={mapRef}
          type="button"
          aria-expanded={mapOpen}
          aria-controls={panelId}
          data-office-floor-map={mapOpen ? "" : undefined}
          onClick={() => setMapOpen(!mapOpen)}
          onKeyDown={handleMapKey}
          className="office-explore-control"
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" aria-hidden="true">
            <path d="M1.75 4 6 2.5l4 1.5 4.25-1.5V12L10 13.5 6 12 1.75 13.5Zm4.25-1.5V12m4-8v9.5" />
          </svg>
          Map
        </button>
        {walk && (
          <>
            <button type="button" className="office-explore-control" aria-pressed={walk.on} aria-controls={walkId} onClick={walk.onToggle}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="8.7" cy="3" r="1.45" />
                <path d="m3.3 8 2-1.9 2.8-.5 2 2.1 2.1.3M7.9 6l-.8 4 2.3 1.6.7 2.9m-3-4.5-2.1 3.9" />
              </svg>
              Walk
            </button>
            {(walk.on || walk.away || walk.moving) && (
              <button type="button" className="office-explore-control" aria-disabled={walk.moving || !walk.away} onClick={walk.onReturn}>Return to desk</button>
            )}
          </>
        )}
        <span className="office-explore-scale" aria-label={`Zoom ${Math.round(view.state.zoom * 100)} percent`}>{Math.round(view.state.zoom * 100)}%</span>
      </div>
      {mapOpen && (
        <section
          id={panelId}
          aria-label="Floor map"
          className="office-explore-map"
          data-office-floor-map=""
          onKeyDown={handleMapKey}
        >
          <header className="office-explore-map-heading">
            <h2>Floor map</h2>
            <button type="button" className="office-explore-control" aria-label="Close floor map" onClick={closeMap}>×</button>
          </header>
          <CameraMap room={room} areas={areas} view={view} compact={compact} floor={floor} playerPlace={playerPlace} playerMoving={playerMoving} onArea={onArea} />
          <div className="office-explore-map-areas" role="group" aria-label="Go to area">
            {areas.map((area, index) => (
              <button key={area.id} type="button" className="office-explore-control" onClick={() => onArea(area)}>
                <span aria-hidden="true" className="office-explore-area-dot" style={{ backgroundColor: areaColor(area.id, index) }} />
                {area.label}
              </button>
            ))}
          </div>
        </section>
      )}
      {walk?.on && !mapOpen && (
        <div id={walkId} className="office-explore-walk">
          <div role="group" aria-label="Walk to a destination" className="office-explore-stops">
            {walk.stops.map((stop) => (
              <button key={stop.label} type="button" className="office-explore-control" aria-disabled={walk.moving} onClick={() => walk.onStop(stop)}>
                {stop.label}
              </button>
            ))}
          </div>
          <span role="status" className="office-explore-notice">{walk.notice || (walk.moving ? "Walking…" : "Tap or click a clear spot on the floor")}</span>
        </div>
      )}
    </div>
  )
}

function CameraMap({ room, areas, view, compact, floor, playerPlace, playerMoving, onArea }: {
  room: RoomLayout
  areas: readonly RoomArea[]
  view: RoomView
  compact: boolean
  floor: RefObject<HTMLDivElement | null>
  playerPlace: FloorPoint | undefined
  playerMoving: boolean
  onArea: (area: RoomArea) => void
}) {
  const [scrolledView, setScrolledView] = useState<Rect>()
  const width = room.width
  const nativeScroll = compact && !view.active
  useEffect(() => {
    const element = floor.current
    if (!nativeScroll || !element) return
    const measure = () => {
      if (!element.clientWidth) return
      const scale = width / element.clientWidth
      setScrolledView({ x: 0, y: element.scrollTop * scale, w: width, h: element.clientHeight * scale })
    }
    element.addEventListener("scroll", measure, { passive: true })
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    measure()
    return () => {
      element.removeEventListener("scroll", measure)
      observer?.disconnect()
    }
  }, [floor, nativeScroll, width])
  const camera = nativeScroll && scrolledView ? scrolledView : view.rect

  return (
    <svg viewBox={`0 0 ${room.width} ${room.height}`} aria-hidden="true" className="office-explore-map-image">
      <rect width={room.width} height={room.height} fill="#111d29" />
      {areas.map((area, index) => (
        <rect
          key={area.id}
          className="office-explore-map-area"
          x={area.x} y={area.y} width={area.w} height={area.h}
          rx="8" fill={areaColor(area.id, index)}
          stroke="#637587" strokeWidth="1" vectorEffect="non-scaling-stroke"
          onClick={() => onArea(area)}
        />
      ))}
      {room.seats.map((seat) => {
        const point = deskFeet(seat)
        return <circle key={seat.desk.member.id} cx={point.x} cy={point.y} r="3" fill={MAP_STATE[seat.desk.state]} stroke={MAP_STATE[seat.desk.state]} strokeWidth="1.25" vectorEffect="non-scaling-stroke" pointerEvents="none" />
      })}
      {playerPlace && (
        <circle
          cx={playerPlace.x} cy={playerPlace.y} r={playerMoving ? 11 : 9}
          fill={playerMoving ? "none" : "#9be5d2"}
          stroke={playerMoving ? "#9be5d2" : "#111d29"} strokeWidth={playerMoving ? 4 : 3}
          pointerEvents="none"
        />
      )}
      <rect
        data-testid="office-map-camera"
        x={camera.x} y={camera.y} width={camera.w} height={camera.h}
        fill="#96dfd0" fillOpacity="0.08" stroke="#96dfd0" strokeWidth="1.5"
        vectorEffect="non-scaling-stroke" pointerEvents="none"
      />
    </svg>
  )
}
