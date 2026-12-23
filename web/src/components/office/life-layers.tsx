import { QueryClientContext } from "@tanstack/react-query"
import { motion } from "motion/react"
import { useContext, useMemo, useState } from "react"
import { useOutput } from "../../state/queries"
import type { ID } from "../../types"
import { deriveCharacterIdentity, type HeadSilhouette } from "./avatar"
import { CharacterHead2D } from "./character-head-2d"
import { hueVars } from "./desk"
import { DESK_H, LOUNGE_LABEL_W, LOUNGE_SLOT_W, loungeSlots, type LoungeSlot, type PlacedZone, type Rect, type RoomLayout, type Seat } from "./layout"
import {
  ACTIVITY_LABEL,
  type Activity,
  type ActivityKind,
  activityOf,
  type AgentLink,
  type Courier,
  type OfficeMoment,
} from "./life"
import type { DeskInfo } from "./state"

// The drawn side of office life: the lounge figures, a walker back to the desk, zone
// moments, handoff lines and parcels, and the activity bubble. The rules (who is where,
// what just happened) live in life.ts; this file only draws them. Every layer ignores
// pointer events except the lounge figures, so nothing here can block a desk.

const SANS = "Inter, ui-sans-serif, system-ui, sans-serif"
const EMPTY_LOUNGE = { slots: [], hidden: 0 }

export function useLoungeSeats(lounge: Rect | null, ids: readonly ID[], live: boolean) {
  const geometry = lounge ? `${lounge.x}:${lounge.y}:${lounge.w}:${lounge.h}` : ""
  const [previous, setPrevious] = useState(() => ({ geometry, ids, live, places: lounge ? loungeSlots(lounge, ids) : EMPTY_LOUNGE }))
  if (previous.ids === ids && previous.geometry === geometry && previous.live === live) return previous.places
  const seats = live && previous.live && previous.geometry === geometry ? previous.places.slots : []
  const places = lounge ? loungeSlots(lounge, ids, seats) : EMPTY_LOUNGE
  setPrevious({ geometry, ids, live, places })
  return places
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}.` : text
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

// A tiny seeded generator so confetti lands in the same places on every render.
function seeded(seed: number): () => number {
  let a = seed || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- Lounge ---------------------------------------------------------------------------

function LoungeFigure({
  desk,
  slot,
  selected,
  onSelect,
  reducedMotion,
}: {
  desk: DeskInfo
  slot: LoungeSlot
  selected: boolean
  onSelect: (desk: DeskInfo) => void
  reducedMotion: boolean
}) {
  const hue = hueVars(desk)
  const name = desk.member.display_name
  const silhouette = deriveCharacterIdentity(desk, "light").headSilhouette
  const bob = hash(desk.member.id)
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${name}, in the lounge, free`}
      aria-pressed={selected}
      data-testid={`lounge-agent-${desk.member.id}`}
      className="group cursor-pointer outline-none"
      transform={`translate(${slot.x} ${slot.y})`}
      onClick={() => onSelect(desk)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return
        event.preventDefault()
        onSelect(desk)
      }}
    >
      <title>{`${name} - free, nothing to do`}</title>
      <rect x="-27" y="-44" width="54" height="68" rx="10" fill="transparent" />
      <rect
        x="-28"
        y="-45"
        width="56"
        height="68"
        rx="11"
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth="2"
        className="opacity-0 group-focus-visible:opacity-100"
      />
      {selected && <rect x="-28" y="-45" width="56" height="68" rx="11" fill="var(--color-accent-soft)" fillOpacity="0.6" />}
      {/* Bent knees overlap the sofa edge. Idle agents shift in their seats. */}
      <ellipse cx="1" cy="3" rx="16" ry="3.2" fill="#132f39" opacity="0.35" />
      <g shapeRendering="crispEdges">
        <path d="M-9-9H-3V-1H-2V4H-10V1H-9ZM3-9H8V-1H10V4H3Z" fill="#213744" />
        <path d="M-10 1h6v1h-6ZM4 1h6v1H4Z" fill="#9db0b4" />
        <path d="M-7-18H7V-16H11V-13H14V-7H10V-4H-10V-7H-14V-13H-11V-16H-7Z" fill="#2b4952" />
        <path d="M-7-16H7V-14H10V-6H-10V-14H-7ZM-13-12h2v4h-2ZM11-12h2v4h-2Z" fill={hue.accent} />
        <path d="M-6-15H6V-13H-6ZM-4-10H4V-8H-4Z" fill={hue.soft} fillOpacity="0.86" />
      </g>
      <g transform="translate(0 -32) scale(1.13)">
        <motion.g
          animate={reducedMotion ? undefined : { x: [0, 0, 1.6, -1.6, 0], y: [0, 0, -1.8, -0.6, 0], rotate: [0, 0, 5, -4, 0] }}
          transition={{ duration: 5.2 + (bob % 5) * 0.65, repeat: Infinity, ease: "easeInOut", delay: (bob % 7) * 0.3, times: [0, 0.61, 0.7, 0.87, 1] }}
        >
          <CharacterHead2D silhouette={silhouette} accent={hue.accent} expression="friendly" blink={!reducedMotion} seed={bob} />
        </motion.g>
      </g>
      <motion.g
        data-testid={`lounge-cup-${desk.member.id}`}
        animate={reducedMotion ? undefined : { x: [0, 0, -6, -6, 0], y: [0, 0, -12, -12, 0], rotate: [0, 0, -12, -12, 0] }}
        transition={{ duration: 7.3 + (bob % 5) * 0.62, repeat: Infinity, ease: "easeInOut", delay: (bob % 9) * 0.5, times: [0, 0.58, 0.71, 0.85, 1] }}
        aria-hidden="true"
      >
        <g transform="translate(10 -12)" shapeRendering="crispEdges">
          <path d="M-1 2H7V0H10V5H7V8H0V7H-1ZM7 1V4H9V1Z" fill="#573e35" fillRule="evenodd" />
          <path d="M0 1H6V7H0Z" fill="#f3d9a1" />
          <path d="M0 1H6V2H0Z" fill="#fff1ce" />
          <path d="M-4 3H0V7H-4Z" fill={hue.accent} />
        </g>
      </motion.g>
      <text x="0" y="19" textAnchor="middle" fontSize="11" fontFamily={SANS} fontWeight="600" fill="var(--color-ink)">
        {clip(name, 9)}
      </text>
    </g>
  )
}

export function LoungeFigures({
  desks,
  slots,
  hidden,
  lounge,
  selectedId,
  onSelect,
  reducedMotion,
  walking,
}: {
  desks: readonly DeskInfo[]
  slots: readonly LoungeSlot[]
  hidden: number
  lounge: Rect
  selectedId: string | null
  onSelect: (desk: DeskInfo) => void
  reducedMotion: boolean
  walking: ReadonlySet<ID>
}) {
  const byId = new Map(desks.map((desk) => [desk.member.id, desk]))
  // The "+N" marker takes the slot after the last figure.
  const last = slots.at(-1)
  const moreX = last ? last.x + LOUNGE_SLOT_W : lounge.x + LOUNGE_LABEL_W + LOUNGE_SLOT_W / 2
  const moreY = lounge.y + lounge.h - 38
  return (
    <g data-testid="lounge-figures">
      {slots.map((slot) => {
        const desk = byId.get(slot.id)
        return desk && !walking.has(slot.id) ? (
          <LoungeFigure key={slot.id} desk={desk} slot={slot} selected={selectedId === slot.id} onSelect={onSelect} reducedMotion={reducedMotion} />
        ) : null
      })}
      {hidden > 0 && (
        <g data-testid="lounge-more">
          <title>{`${hidden} more free, at their desks`}</title>
          <circle cx={moreX} cy={moreY} r="15" fill="var(--color-surface)" stroke="var(--color-muted)" strokeWidth="1.3" />
          <text x={moreX} y={moreY + 4.5} textAnchor="middle" fontSize="13" fontFamily={SANS} fontWeight="700" fill="var(--color-ink)">
            {`+${hidden}`}
          </text>
        </g>
      )}
    </g>
  )
}

type FloorPoint = { x: number; y: number }

interface Walk {
  id: ID
  toLounge: boolean
  points: FloorPoint[]
  silhouette: HeadSilhouette
  hue: { accent: string; soft: string }
}

function WalkingFigure({ walk, visible, onDone }: { walk: Walk; visible: boolean; onDone: (walk: Walk) => void }) {
  const [start] = walk.points
  if (!start) return null
  let distance = 0
  let previous = start
  const distances = [0]
  for (const point of walk.points.slice(1)) {
    distance += Math.hypot(previous.x - point.x, previous.y - point.y)
    distances.push(distance)
    previous = point
  }
  const duration = Math.max(0.65, Math.min(5.5, distance / 136))
  const swing = { duration: 0.5, repeat: Infinity, ease: "linear" } as const
  return (
    <motion.g
      data-testid={`walker-${walk.id}`}
      data-destination={walk.toLounge ? "lounge" : "desk"}
      visibility={visible ? undefined : "hidden"}
      initial={{ x: start.x, y: start.y }}
      animate={{ x: walk.points.map((point) => point.x), y: walk.points.map((point) => point.y) }}
      transition={{ duration, times: distances.map((length) => length / distance), ease: "linear" }}
      onAnimationComplete={() => onDone(walk)}
    >
      <ellipse cx="0" cy="1" rx="15" ry="4" fill="#231c24" opacity="0.29" />
      {[-1, 1].map((side) => (
        <motion.g key={side} animate={{ y: [0, -5, 0, 2, 0] }} transition={{ ...swing, delay: side === 1 ? -0.25 : 0 }}>
          <path d="M-5-13H2V-4H4V0H-6V-3H-5Z" fill="#243545" transform={`translate(${side * 6} 0)`} />
          <path d="M-5-3h7v1h-7Z" fill="#9eb4b6" transform={`translate(${side * 6} 0)`} />
        </motion.g>
      ))}
      <motion.g animate={{ y: [0, -2, 0, -2, 0] }} transition={swing}>
        <g shapeRendering="crispEdges">
          <path d="M-8-28H8V-26H13V-22H16V-14H12V-9H-12V-14H-16V-22H-13V-26H-8Z" fill="#253544" />
          <path d="M-9-24H9V-22H12V-13H8V-11H-8V-13H-12V-22H-9Z" fill={walk.hue.accent} />
          <path d="M-8-23H6V-21H-8ZM-3-18H3V-16H-3Z" fill={walk.hue.soft} opacity="0.78" />
          <path d="M-15-16h4v3h-4Zm26 0h4v3h-4Z" fill="#c6d5bd" />
        </g>
        <g transform="translate(0 -33)">
          <CharacterHead2D silhouette={walk.silhouette} accent={walk.hue.accent} expression="focused" />
        </g>
      </motion.g>
    </motion.g>
  )
}

export function Walkers({ walks, isVisible, onDone }: {
  walks: readonly Walk[]
  isVisible: (id: ID) => boolean
  onDone: (walk: Walk) => void
}) {
  return (
    <g data-testid="walkers" pointerEvents="none" aria-hidden="true">
      {walks.map((walk) => <WalkingFigure key={walk.id} walk={walk} visible={isVisible(walk.id)} onDone={onDone} />)}
    </g>
  )
}

// Desk tops project into the floor between y=37 and y=77. Use the chair's
// side aisle or the room perimeter, checking each straight segment.
function walkPoints(seat: Seat, slot: LoungeSlot, room: RoomLayout, toLounge: boolean): FloorPoint[] | undefined {
  const chairExit = { x: seat.x + 60 * seat.scale, y: seat.y + 35 * seat.scale }
  const approach = { x: slot.x, y: slot.y + 12 }
  const obstacles = room.seats.map(({ x, y, facing, scale }) => ({
    x: x + 5 * scale,
    y: y + (facing === "up" ? 14 : 37) * scale,
    w: 110 * scale,
    h: 40 * scale,
  }))
  function clear(a: FloorPoint, b: FloorPoint) {
    return !obstacles.some(({ x, y, w, h }) =>
      Math.max(a.x, b.x) > x && Math.min(a.x, b.x) < x + w &&
      Math.max(a.y, b.y) > y && Math.min(a.y, b.y) < y + h,
    )
  }
  const destination = { x: slot.x, y: slot.y }
  const rowEnd = seat.y + (DESK_H - 4) * seat.scale
  const candidates = [3, 117].flatMap((side) => {
    const x = seat.x + side * seat.scale
    const aisle = { x, y: chairExit.y }
    return [
      [chairExit, aisle, { x, y: approach.y }, approach, destination],
      ...[11, room.width - 11].map((wall) => [
        chairExit, aisle, { x, y: rowEnd }, { x: wall, y: rowEnd }, { x: wall, y: approach.y }, approach, destination,
      ]),
    ]
  })
  let best: FloorPoint[] | undefined
  let bestLength = Infinity
  for (const candidate of candidates) {
    const points = candidate.filter((point, index, list) => index === 0 || point.x !== list[index - 1]?.x || point.y !== list[index - 1]?.y)
    let length = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!
      const b = points[i]!
      length += clear(a, b) ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : Infinity
    }
    if (length < bestLength) {
      bestLength = length
      best = points
    }
  }
  return toLounge ? best : best?.reverse()
}

// Take stationary figures out of both seats during a live transition. A replay,
// a layout change or disabling animations puts everyone in their current seats.
export function useWalks(
  slots: readonly LoungeSlot[],
  room: RoomLayout,
  seatOf: (id: ID) => Seat | undefined,
  layout: string,
  enabled: boolean,
): { walks: Walk[]; done: (walk: Walk) => void } {
  const [walks, setWalks] = useState<Walk[]>([])
  const [prev, setPrev] = useState({ slots, layout, enabled })
  if (slots !== prev.slots || enabled !== prev.enabled || layout !== prev.layout) {
    setPrev({ slots, layout, enabled })
    if (!enabled || !prev.enabled || layout !== prev.layout) {
      if (walks.length) setWalks([])
    } else {
      const before = prev.slots
      const after = slots
      const left = before.filter((slot) => !after.some(({ id }) => id === slot.id))
      const entered = after.filter((slot) => !before.some(({ id }) => id === slot.id))
      const changed = new Set([...left, ...entered].map(({ id }) => id))
      const moved = new Set(after.filter((slot) =>
        before.some((previous) => previous.id === slot.id && (previous.x !== slot.x || previous.y !== slot.y)),
      ).map(({ id }) => id))
      if (changed.size || moved.size) {
        const next = walks.filter((walk) => !changed.has(walk.id) && !moved.has(walk.id))
        for (const slot of [...left, ...entered]) {
          // A fast reversal settles directly at the newest destination.
          if (walks.some(({ id }) => id === slot.id)) continue
          const seat = seatOf(slot.id)
          if (!seat) continue
          const toLounge = entered.includes(slot)
          const points = walkPoints(seat, slot, room, toLounge)
          if (!points) continue
          next.push({
            id: slot.id,
            toLounge,
            points,
            hue: hueVars(seat.desk),
            silhouette: deriveCharacterIdentity(seat.desk).headSilhouette,
          })
        }
        setWalks(next)
      }
    }
  }
  return { walks: enabled ? walks : [], done: (walk) => setWalks((current) => current.filter((item) => item !== walk)) }
}

// ---- Zone moments ---------------------------------------------------------------------

export interface ZoneMoment extends OfficeMoment {
  zone: Rect & { id: string }
}

const CONFETTI_COLORS = [
  "var(--color-agent-1)",
  "var(--color-agent-3)",
  "var(--color-agent-5)",
  "var(--color-ok)",
  "var(--color-warn)",
  "var(--color-accent)",
]

function Confetti({ moment }: { moment: ZoneMoment }) {
  const pieces = useMemo(() => {
    const rand = seeded(hash(moment.runId))
    return Array.from({ length: 16 }, (_, i) => ({
      key: i,
      x: moment.zone.x + 16 + rand() * Math.max(8, moment.zone.w - 32),
      drop: 36 + rand() * 40,
      spin: (rand() - 0.5) * 360,
      delay: rand() * 0.4,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    }))
  }, [moment.runId, moment.zone.x, moment.zone.w])
  return (
    <g data-testid={`confetti-${moment.runId}`} pointerEvents="none" aria-hidden="true">
      {pieces.map((piece) => (
        <motion.rect
          key={piece.key}
          x={piece.x}
          width="5"
          height="8"
          rx="1"
          fill={piece.color}
          initial={{ y: moment.zone.y - 4, opacity: 1, rotate: 0 }}
          animate={{ y: moment.zone.y + piece.drop, opacity: [1, 1, 0], rotate: piece.spin }}
          transition={{ duration: 1.8, delay: piece.delay, ease: "easeOut" }}
        />
      ))}
    </g>
  )
}

function Beacon({ moment, reducedMotion }: { moment: ZoneMoment; reducedMotion: boolean }) {
  const cx = moment.zone.x + moment.zone.w - 14
  const cy = moment.zone.y + 12
  return (
    <g data-testid={`beacon-${moment.runId}`} pointerEvents="none" aria-hidden="true">
      <circle
        cx={cx}
        cy={cy}
        r="9"
        fill="var(--color-danger)"
        fillOpacity={0.25}
        style={reducedMotion ? undefined : { animation: "office-beacon 1.6s ease-in-out 18.75" }}
      />
      <circle cx={cx} cy={cy} r="4.5" fill="var(--color-danger)" />
    </g>
  )
}

// Confetti and the beacon sit over the zone floor. Banners come in their own layer, last,
// so a banner is never covered by a bubble.
export function MomentEffects({ moments, reducedMotion }: { moments: readonly ZoneMoment[]; reducedMotion: boolean }) {
  return (
    <g data-testid="moment-effects">
      <style>{"@keyframes office-beacon { 0%, 100% { r: 9px; fill-opacity: .25; } 50% { r: 11px; fill-opacity: .1; } }"}</style>
      {moments.map((moment) =>
        moment.kind === "celebrate" ? (
          reducedMotion ? null : <Confetti key={moment.runId} moment={moment} />
        ) : (
          <Beacon key={moment.runId} moment={moment} reducedMotion={reducedMotion} />
        ),
      )}
    </g>
  )
}

export function MomentBanners({ moments }: { moments: readonly ZoneMoment[] }) {
  return (
    <g data-testid="moment-banners" pointerEvents="none">
      {moments.map((moment) => {
        const alarm = moment.kind === "alarm"
        const w = Math.min(Math.max(70, moment.zone.w - 130), moment.label.length * 6.4 + 26)
        const x = moment.zone.x + moment.zone.w - w - (alarm ? 30 : 12)
        const y = moment.zone.y + 3
        const text = alarm ? "var(--color-danger)" : "var(--color-ok)"
        return (
          <g
            key={moment.runId}
            role="status"
            aria-label={`${moment.label}`}
            data-testid={`moment-banner-${moment.runId}`}
            data-kind={moment.kind}
          >
            <title>{moment.label}</title>
            <rect
              x={x}
              y={y}
              width={w}
              height="17"
              rx="8.5"
              fill={alarm ? "var(--color-danger-soft)" : "var(--color-ok-soft)"}
              stroke={text}
              strokeOpacity="0.5"
            />
            <text x={x + w / 2} y={y + 12} textAnchor="middle" fontSize="11" fontFamily={SANS} fontWeight="600" fill={text}>
              {clip(moment.label, Math.max(8, Math.floor((w - 12) / 6.2)))}
            </text>
          </g>
        )
      })}
    </g>
  )
}

// The zone an agent sits in, for the moments: the zone or rug holding its seat.
export function zoneOfSeat(seat: Seat, zones: readonly PlacedZone[], rug: Rect | null): (Rect & { id: string }) | undefined {
  const px = seat.x + 60 * seat.scale
  const py = seat.y + 54 * seat.scale
  const inside = (r: Rect) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h
  const zone = zones.find(inside)
  if (zone) return zone
  return rug && inside(rug) ? { id: "director", ...rug } : undefined
}

// One moment per zone: an alarm outranks a party, then the newest wins.
export function momentsByZone(
  moments: readonly OfficeMoment[],
  seatOf: (agentId: ID) => Seat | undefined,
  zones: readonly PlacedZone[],
  rug: Rect | null,
): ZoneMoment[] {
  const picked = new Map<string, ZoneMoment>()
  for (const moment of moments) {
    const seat = seatOf(moment.agentId)
    const zone = seat ? zoneOfSeat(seat, zones, rug) : undefined
    if (!zone) continue
    const current = picked.get(zone.id)
    if (!current || (moment.kind === "alarm" && current.kind !== "alarm")) picked.set(zone.id, { ...moment, zone })
  }
  return [...picked.values()]
}

// ---- Handoffs -------------------------------------------------------------------------

function deskCenter(seat: Seat): { x: number; y: number } {
  return { x: seat.x + 60 * seat.scale, y: seat.y + 54 * seat.scale }
}

export function HandoffLinks({
  links,
  seatOf,
  nameOf,
}: {
  links: readonly AgentLink[]
  seatOf: (id: ID) => Seat | undefined
  nameOf: (id: ID) => string
}) {
  return (
    <g data-testid="handoff-links" pointerEvents="none">
      {links.map((link) => {
        const fromSeat = seatOf(link.fromId)
        const toSeat = seatOf(link.toId)
        if (!fromSeat || !toSeat) return null
        const a = deskCenter(fromSeat)
        const b = deskCenter(toSeat)
        const dx = b.x - a.x
        const dy = b.y - a.y
        const len = Math.hypot(dx, dy) || 1
        const ux = dx / len
        const uy = dy / len
        // The arrow stops short of the delegate's desk so it points at it, not into it.
        const tip = { x: b.x - ux * 30, y: b.y - uy * 30 }
        const base = { x: tip.x - ux * 8, y: tip.y - uy * 8 }
        const label = `${nameOf(link.fromId)} handed work to ${nameOf(link.toId)}${link.active ? "" : " (finished)"}`
        return (
          <g
            key={link.runId}
            role="img"
            aria-label={label}
            data-testid={`handoff-link-${link.runId}`}
            data-from={link.fromId}
            data-to={link.toId}
            data-active={link.active ? "true" : "false"}
            opacity={link.active ? 0.7 : 0.3}
          >
            <title>{label}</title>
            <line x1={a.x} y1={a.y} x2={base.x} y2={base.y} stroke="var(--color-accent)" strokeWidth="1.6" strokeDasharray="5 5" strokeLinecap="round" />
            <path
              d={`M${tip.x} ${tip.y}L${base.x - uy * 4} ${base.y + ux * 4}L${base.x + uy * 4} ${base.y - ux * 4}Z`}
              fill="var(--color-accent)"
            />
          </g>
        )
      })}
    </g>
  )
}

export function Couriers({
  couriers,
  seatOf,
  nameOf,
  reducedMotion,
  remainingMs,
}: {
  couriers: readonly Courier[]
  seatOf: (id: ID) => Seat | undefined
  nameOf: (id: ID) => string
  reducedMotion: boolean
  remainingMs: (courier: Courier) => number
}) {
  return (
    <g data-testid="couriers" pointerEvents="none">
      {couriers.map((courier) => {
        const fromSeat = seatOf(courier.fromId)
        const toSeat = seatOf(courier.toId)
        if (!fromSeat || !toSeat) return null
        const a = deskCenter(fromSeat)
        const b = deskCenter(toSeat)
        const at = { x: a.x + (b.x - a.x) * courier.progress, y: a.y + (b.y - a.y) * courier.progress }
        const label = `${courier.ok ? "Result" : "Failed result"} from ${nameOf(courier.fromId)} to ${nameOf(courier.toId)}`
        return (
          <motion.g
            key={courier.runId}
            role="img"
            aria-label={label}
            data-testid={`courier-${courier.runId}`}
            data-progress={courier.progress.toFixed(2)}
            initial={reducedMotion ? { x: b.x, y: b.y } : { x: at.x, y: at.y }}
            animate={{ x: b.x, y: b.y }}
            transition={{ duration: reducedMotion ? 0 : remainingMs(courier) / 1000, ease: "linear" }}
          >
            <title>{label}</title>
            <rect x="-7" y="-5" width="14" height="10" rx="2" fill="var(--color-surface)" stroke={courier.ok ? "var(--color-ok)" : "var(--color-danger)"} strokeWidth="1.4" />
            <path d="M-7 -5L0 1L7 -5" fill="none" stroke={courier.ok ? "var(--color-ok)" : "var(--color-danger)"} strokeWidth="1.2" strokeLinejoin="round" />
          </motion.g>
        )
      })}
    </g>
  )
}

// ---- Activity bubble ------------------------------------------------------------------

function ActivityGlyph({ kind }: { kind: ActivityKind }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round" } as const
  switch (kind) {
    case "test":
      return <path {...common} d="M-3.5 0.5L-1 3L3.5 -3" />
    case "edit":
      return <path {...common} d="M-3 3.2L-3.4 0.4L1.6 -4.2L4 -1.8L-1 3Z" />
    case "read":
      return <path {...common} d="M-4 -3H0.6V3H-4ZM0.6 -3H4V3H0.6" />
    case "search":
      return (
        <>
          <circle {...common} cx="-0.8" cy="-0.8" r="2.8" />
          <path {...common} d="M1.4 1.4L4 4" />
        </>
      )
    case "shell":
      return <path {...common} d="M-4 -3L-0.5 0L-4 3M0.5 3.4H4" />
    default:
      return <path {...common} d="M-4 0H-3.9M0 0H0.1M4 0H4.1" strokeWidth={2.2} />
  }
}

// A tiny callout over the desk: an icon by kind and the last line, clipped. Calm by design:
// the caller shows it for the selected desk only.
export function ActivityBubble({ seat, activity }: { seat: Seat; activity: Activity }) {
  const w = 108
  const x = seat.x + (120 * seat.scale - w) / 2
  const y = seat.y - 20 * seat.scale
  const clipId = `activity-clip-${seat.desk.member.id}`
  const label = `${ACTIVITY_LABEL[activity.kind]}: ${activity.line}`
  return (
    <g
      role="img"
      aria-label={label}
      data-testid={`activity-${seat.desk.member.id}`}
      data-kind={activity.kind}
      pointerEvents="none"
    >
      <title>{label}</title>
      <defs>
        <clipPath id={clipId}>
          <rect x={x + 20} y={y} width={w - 24} height="18" />
        </clipPath>
      </defs>
      <rect x={x} y={y} width={w} height="18" rx="9" fill="var(--color-surface)" stroke="var(--color-line)" />
      <g transform={`translate(${x + 11} ${y + 9})`} color="var(--color-accent)">
        <ActivityGlyph kind={activity.kind} />
      </g>
      <text x={x + 21} y={y + 12.5} fontSize="10" fontFamily={SANS} fill="var(--color-muted)" clipPath={`url(#${clipId})`}>
        {activity.line}
      </text>
      <path d={`M${x + w / 2 - 4} ${y + 18}L${x + w / 2} ${y + 22}L${x + w / 2 + 4} ${y + 18}Z`} fill="var(--color-surface)" stroke="var(--color-line)" />
    </g>
  )
}

function LiveActivityBubble({ seat, runId }: { seat: Seat; runId: ID }) {
  const output = useOutput(runId)
  const activity = useMemo(() => activityOf(output.data?.map((line) => line.text)), [output.data])
  return activity ? <ActivityBubble seat={seat} activity={activity} /> : null
}

// The selected working desk gets an activity bubble.
export function activityDesks(desks: readonly DeskInfo[], selectedId: string | null): DeskInfo[] {
  return desks.filter((desk) => desk.member.id === selectedId && desk.state === "working" && desk.currentRun)
}

export function ActivityBubbles({
  desks,
  seatOf,
  outputLines,
}: {
  desks: readonly DeskInfo[]
  seatOf: (id: ID) => Seat | undefined
  // Output lines by run id, for callers without a query client (tests, previews).
  outputLines?: ReadonlyMap<ID, readonly string[]> | undefined
}) {
  const client = useContext(QueryClientContext)
  return (
    <g data-testid="activity-bubbles">
      {desks.map((desk) => {
        const seat = seatOf(desk.member.id)
        const runId = desk.currentRun?.id
        if (!seat || !runId) return null
        if (outputLines?.has(runId)) {
          const activity = activityOf(outputLines.get(runId))
          return activity ? <ActivityBubble key={runId} seat={seat} activity={activity} /> : null
        }
        return client ? <LiveActivityBubble key={runId} seat={seat} runId={runId} /> : null
      })}
    </g>
  )
}
