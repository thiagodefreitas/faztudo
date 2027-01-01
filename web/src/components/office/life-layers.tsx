import { QueryClientContext } from "@tanstack/react-query"
import { motion } from "motion/react"
import { useContext, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useOutput } from "../../state/queries"
import type { ID } from "../../types"
import { deriveCharacterIdentity, type HeadSilhouette } from "./avatar"
import { CharacterHead2D } from "./character-head-2d"
import { hueVars } from "./desk"
import { breakPoint, deskFeet, floorObstacles, floorPath, floorWalkBounds, loungeFurniture, walkDistances, walkDuration, type FloorPlace, type FloorPoint } from "./floor-path"
import { LOUNGE_LABEL_W, LOUNGE_SLOT_W, loungeSlots, type LoungeSlot, type PlacedZone, type Rect, type RoomLayout, type Seat } from "./layout"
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
      <text x="0" y="19" textAnchor="middle" fontSize="11" fontFamily={SANS} fontWeight="600" fill="var(--office-name, var(--color-ink))">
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

interface Walk {
  id: ID
  toLounge: boolean
  activity?: FloorPlace["activity"]
  points: FloorPoint[]
  startedAt: number
  silhouette: HeadSilhouette
  hue: { accent: string; soft: string }
}

const CAPTION: Record<NonNullable<FloorPlace["activity"]>, string> = {
  coffee: "Coffee break",
  board: "Checking the board",
  window: "By the window",
  walk: "Away from the desk",
}

const stride = { duration: 0.52, repeat: Infinity, ease: "linear" } as const
const sides = [-1, 1] as const
type Heading = "north" | "east" | "south" | "west"

function walkHeading(from: FloorPoint, to: FloorPoint): Heading {
  const x = to.x - from.x
  const y = to.y - from.y
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? "east" : "west"
  return y < 0 ? "north" : "south"
}

function StrollingSprite({ silhouette, hue, walking, heading = "south" }: Pick<Walk, "silhouette" | "hue"> & {
  walking: boolean
  heading?: Heading
}) {
  const sideOn = heading === "east" || heading === "west"
  const forward = heading === "east" ? 1 : -1
  const back = heading === "north"
  return (
    <>
      <ellipse cx="0" cy="1" rx="14" ry="3.5" fill="#192831" opacity="0.47" />
      {sides.map((side) => (
        <motion.g
          key={side}
          animate={walking ? { x: sideOn ? [0, forward * 5, forward * 2, -forward * 4, 0] : 0, y: [0, -4, -1, 0, 0] } : undefined}
          transition={{ ...stride, delay: side === 1 ? -0.26 : 0 }}
        >
          <g transform={`translate(${side * (sideOn ? 3 : 6)} 0)`} shapeRendering="crispEdges">
            <path d="M-5-13H2V-5H5V0H-6V-3H-5Z" fill="#203443" />
            <path d="M-4-10h5v5h-5ZM-4-2h8v1h-8Z" fill="#8ca7a9" />
          </g>
        </motion.g>
      ))}
      <motion.g animate={walking ? { y: [0, -2, 0, -2, 0] } : undefined} transition={stride}>
        <g transform={sideOn ? `scale(${forward * 0.8} 1)` : undefined} shapeRendering="crispEdges">
          <path d="M-8-28H8V-26H13V-22H16V-14H12V-9H-12V-14H-16V-22H-13V-26H-8Z" fill="#192c38" />
          <path d="M-9-24H9V-22H12V-13H8V-11H-8V-13H-12V-22H-9Z" fill={hue.accent} />
          <path d="M-8-23H6V-21H-8ZM-3-18H3V-16H-3Z" fill={hue.soft} opacity="0.78" />
          <path d={back ? "M-8-19H8V-13H-8ZM-3-14H3V-12H-3Z" : "M-15-16h4v3h-4Zm26 0h4v3h-4Z"} fill={back ? "#354f5a" : "#c6d5bd"} />
          {sideOn && (
            <motion.path
              d="M-5-22h5v12h-5Z"
              fill={hue.soft}
              stroke="#2c4550"
              strokeWidth="1.5"
              style={{ transformOrigin: "-3px -21px" }}
              animate={walking ? { rotate: [-20, 20, -20] } : undefined}
              transition={stride}
            />
          )}
        </g>
        <g transform={sideOn ? `translate(${forward * 3} -33) scale(${forward * 0.8} 1)` : "translate(0 -33)"}>
          <CharacterHead2D silhouette={silhouette} accent={hue.accent} expression="focused" facing={back ? "back" : sideOn ? "side" : "front"} />
        </g>
      </motion.g>
    </>
  )
}

function WalkingFigure({ walk, visible, onDone }: { walk: Walk; visible: boolean; onDone: (walk: Walk) => void }) {
  const start = walk.points[0]!
  const distances = walkDistances(walk.points)
  const distance = distances.at(-1)!
  const last = useRef(start)
  const initialHeading = walkHeading(start, walk.points[1] ?? start)
  const [heading, setHeading] = useState(initialHeading)
  const headingRef = useRef(initialHeading)
  return (
    <motion.g
      data-testid={`walker-${walk.id}`}
      data-destination={walk.activity ?? (walk.toLounge ? "lounge" : "desk")}
      data-heading={heading}
      visibility={visible ? undefined : "hidden"}
      initial={{ x: start.x, y: start.y }}
      animate={{ x: walk.points.map((point) => point.x), y: walk.points.map((point) => point.y) }}
      transition={{ duration: walkDuration(distances), times: distances.map((length) => length / distance), ease: "linear" }}
      onUpdate={({ x, y }) => {
        if (typeof x !== "number" || typeof y !== "number" || Math.hypot(x - last.current.x, y - last.current.y) < 0.5) return
        const next = walkHeading(last.current, { x, y })
        last.current = { x, y }
        if (next === headingRef.current) return
        headingRef.current = next
        setHeading(next)
      }}
      onAnimationComplete={() => onDone(walk)}
    >
      {walk.silhouette === "human" && <PlayerGroundMark />}
      <StrollingSprite silhouette={walk.silhouette} hue={walk.hue} walking heading={heading} />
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
      {walks.map((walk) => (
        <WalkingFigure key={`${walk.id}/${walk.startedAt}/${walk.activity ?? walk.toLounge}`} walk={walk} visible={isVisible(walk.id)} onDone={onDone} />
      ))}
    </g>
  )
}

function PlayerGroundMark() {
  return <ellipse rx="19" ry="7" fill="#192732" fillOpacity="0.74" stroke="#9be5d2" strokeWidth="1.5" />
}

export function BreakFigure({ place, desk, selected, onSelect }: {
  place: FloorPlace
  desk: DeskInfo
  selected: boolean
  onSelect: (desk: DeskInfo) => void
}) {
  const activity = place.activity
  if (!activity) return null
  return (
    <svg
      data-testid={`break-agent-${place.id}`}
      data-activity={activity}
      role="button"
      tabIndex={0}
      aria-label={activity === "walk" ? `${desk.member.display_name}, your avatar` : `${desk.member.display_name}, ${CAPTION[activity]}`}
      aria-pressed={selected}
      className="group cursor-pointer outline-none"
      x={place.x - 35}
      y={place.y - 56}
      width="70"
      height="72"
      viewBox="-35 -56 70 72"
      overflow="hidden"
      onClick={() => onSelect(desk)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return
        event.preventDefault()
        onSelect(desk)
      }}
    >
      <title>{CAPTION[activity]}</title>
      <rect x="-22" y="-55" width="44" height="62" rx="8" fill="transparent" stroke="var(--color-accent)" strokeWidth="2"
        className={selected ? undefined : "stroke-transparent group-focus-visible:stroke-accent"} />
      <g pointerEvents="none">
        {activity === "walk" && <PlayerGroundMark />}
        <StrollingSprite silhouette={deriveCharacterIdentity(desk).headSilhouette} hue={hueVars(desk)} walking={false} />
        {activity === "coffee" && (
          <path d="M10-20h7v2h2v3h-2v2h-7Z" fill="#ffe2aa" stroke="#483331" strokeWidth="1.2" />
        )}
        <text x="0" y="12" textAnchor="middle" fontSize="11" fontFamily={SANS} fontWeight="600" fill="var(--office-name, var(--color-ink))">
          {activity === "walk" ? "You" : clip(desk.member.display_name, 11)}
        </text>
      </g>
    </svg>
  )
}

function subscribeRoomVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener)
  return () => document.removeEventListener("visibilitychange", listener)
}

function roomVisible() {
  return document.visibilityState === "visible"
}

// One break at a time, rotating through agents who have genuinely gone idle.
export function useIdleVisit(room: RoomLayout, slots: readonly LoungeSlot[], idleIds: readonly ID[], layout: string, now: number, live: boolean): FloorPlace | undefined {
  const visible = useSyncExternalStore(subscribeRoomVisibility, roomVisible, () => false)
  const enabled = live && visible && room.lounge !== null
  const [agenda, setAgenda] = useState<{ layout: string; enabled: boolean; next: number; turn: number; place?: FloorPlace }>(
    () => ({ layout, enabled, next: now + 4_000, turn: 0 }),
  )
  if (agenda.layout !== layout || agenda.enabled !== enabled) {
    setAgenda({ layout, enabled, next: now + 4_000, turn: 0 })
    return undefined
  }
  if (!enabled) return undefined
  if (agenda.place) {
    const canStay = agenda.place.activity !== "coffee" ||
      (room.lounge && loungeFurniture(room.lounge, slots).coffee)
    if (now >= agenda.next || !idleIds.includes(agenda.place.id) || !canStay) {
      setAgenda({ layout, enabled, next: now + 6_000, turn: agenda.turn + 1 })
      return undefined
    }
    return agenda.place
  }
  if (now < agenda.next || idleIds.length === 0) return undefined
  const id = idleIds[agenda.turn % idleIds.length]!
  const coffee = room.lounge && loungeFurniture(room.lounge, slots).coffee
  const activity = agenda.turn % 2 === 0 ? "board" : coffee ? "coffee" : "window"
  const place = { id, ...breakPoint(room, slots, activity), activity } as const
  setAgenda({ layout, enabled, next: now + 12_000, turn: agenda.turn, place })
  return place
}

function positionOnWalk(walk: Walk, now: number): FloorPoint {
  const distances = walkDistances(walk.points)
  const distance = distances.at(-1)! * Math.min(1, Math.max(0, (now - walk.startedAt) / (walkDuration(distances) * 1000)))
  const index = distances.findIndex((length) => length >= distance)
  if (index <= 0) return walk.points[0]!
  const a = walk.points[index - 1]!
  const b = walk.points[index]!
  const t = (distance - distances[index - 1]!) / (distances[index]! - distances[index - 1]!)
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

function samePlace(a: FloorPlace | undefined, b: FloorPlace | undefined) {
  return a?.x === b?.x && a?.y === b?.y && a?.activity === b?.activity
}

// Seats approach through the front of the sofa rather than through its back.
function approach(place: FloorPlace | undefined, feet: FloorPoint): FloorPoint {
  return place && !place.activity ? { x: place.x, y: place.y + 12 } : feet
}

export function useWalks(
  slots: readonly FloorPlace[],
  room: RoomLayout,
  seatOf: (id: ID) => Seat | undefined,
  layout: string,
  enabled: boolean,
  now = 0,
  sofaSlots: readonly LoungeSlot[] = slots,
): { walks: Walk[]; done: (walk: Walk) => void } {
  const [walks, setWalks] = useState<Walk[]>([])
  const [prev, setPrev] = useState({ slots, layout, enabled })
  if (slots !== prev.slots || enabled !== prev.enabled || layout !== prev.layout) {
    setPrev({ slots, layout, enabled })
    if (!enabled || !prev.enabled || layout !== prev.layout) {
      if (walks.length) setWalks([])
    } else {
      const before = new Map(prev.slots.map((slot) => [slot.id, slot]))
      const after = new Map(slots.map((slot) => [slot.id, slot]))
      const changed = [...new Set([...before.keys(), ...after.keys()])].filter((id) => !samePlace(before.get(id), after.get(id)))
      if (changed.length) {
        const obstacles = floorObstacles(room, sofaSlots)
        const bounds = floorWalkBounds(room)
        const next = walks.filter((walk) => !changed.includes(walk.id))
        for (const id of changed) {
          const seat = seatOf(id)
          if (!seat) continue
          const oldPlace = before.get(id)
          const target = after.get(id)
          const liveWalk = walks.find((walk) => walk.id === id)
          const feet = deskFeet(seat)
          const start = liveWalk ? positionOnWalk(liveWalk, now) : oldPlace ? { x: oldPlace.x, y: oldPlace.y } : feet
          const end = target ? { x: target.x, y: target.y } : feet
          const startAisle = liveWalk ? start : approach(oldPlace, start)
          const endAisle = approach(target, end)
          const path = floorPath(startAisle, endAisle, obstacles, bounds)
          if (!path) continue
          const points = [start, ...path, end].filter((p, i, list) => i === 0 || p.x !== list[i - 1]?.x || p.y !== list[i - 1]?.y)
          if (points.length < 2) continue
          next.push({
            id,
            toLounge: Boolean(target),
            activity: target?.activity,
            points,
            startedAt: now,
            hue: hueVars(seat.desk),
            silhouette: deriveCharacterIdentity(seat.desk).headSilhouette,
          })
        }
        setWalks(next)
      }
    }
  }
  return { walks: enabled ? walks : [], done: (walk: Walk) => setWalks((current) => current.filter((item) => item !== walk)) }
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
