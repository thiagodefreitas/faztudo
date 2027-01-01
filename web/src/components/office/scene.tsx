import * as Dialog from "@radix-ui/react-dialog"
import { QueryClientContext } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { motion } from "motion/react"
import { type MouseEvent, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { cx } from "../../lib/cx"
import { plainPreview } from "../../lib/inbox"
import { displayPct } from "../../lib/lane-format"
import { primaryWindow } from "../../lib/lanes"
import type { ThemeChoice } from "../../lib/theme"
import { formatAge, formatElapsed } from "../../lib/time"
import { useAllMessages, useRuns } from "../../state/queries"
import type { Approval, Channel, Department, ID, Lane, Member, Run, RunState } from "../../types"
import { AgentAvatar } from "../agent-avatar"
import { HealthBadge } from "../lanes"
import { Markdown } from "../markdown"
import { avatarState, deriveLaneMeterBars, deriveTaskBoardNotes } from "./avatar"
import { DeskStateBadge, RoomDesk } from "./desk"
import { DESK_H, DESK_W, layoutRoom, layoutWallFixtures, type Rect, roomAreas } from "./layout"
import { agentLinks, COURIER_MS, couriers as courierList, dayPhase, officeMoments, whereabouts } from "./life"
import {
  ActivityBubbles,
  activityDesks,
  BreakFigure,
  Couriers,
  HandoffLinks,
  LoungeFigures,
  MomentBanners,
  MomentEffects,
  momentsByZone,
  useIdleVisit,
  useLoungeSeats,
  useWalks,
  Walkers,
} from "./life-layers"
import { AreaLabelTargets, RoomBackdrop } from "./room"
import { type DeskInfo, STUDIO_WIDE, useOfficeMedia } from "./state"
import { handleRoomKey, useRoomGestures, useRoomView } from "./use-room-view"
import { isFit, layoutSignature, stateForRect, viewGeometry, ZOOM_STEP } from "./zoom"
import { ZoomControls } from "./zoom-controls"
import { FloorGuide, type WalkStop } from "./floor-guide"
import { breakPoint, canStandAt, deskFeet, floorObstacles, floorPath, floorWalkBounds, type FloorPlace, type FloorPoint } from "./floor-path"
import { StudioPortrait } from "./studio-work"
import { OfficeStudio } from "./studio"

const RUN_STATE_LABEL: Record<RunState, string> = {
  queued: "Queued",
  running: "Running",
  waiting_approval: "Waiting for approval",
  verifying: "Verifying",
  done: "Verified",
  failed: "Failed",
  cancelled: "Cancelled",
}

const RUN_STATE_CLASS: Record<RunState, string> = {
  queued: "bg-sidebar text-muted",
  running: "bg-accent-soft text-accent",
  waiting_approval: "bg-warn-soft text-warn",
  verifying: "bg-accent-soft text-accent",
  done: "bg-ok-soft text-ok",
  failed: "bg-danger-soft text-danger",
  cancelled: "bg-sidebar text-muted",
}

const ACTIVE_RUN_STATES = new Set<RunState>(["queued", "running", "waiting_approval", "verifying"])

export type LegendKey = "working" | "waiting" | "failed" | "quota"

const LEGEND: { key: LegendKey; label: string; dot: string; pressed: string }[] = [
  { key: "working", label: "Working", dot: "bg-accent", pressed: "border-accent bg-accent-soft text-accent" },
  { key: "waiting", label: "Waiting", dot: "bg-warn", pressed: "border-warn bg-warn-soft text-warn" },
  { key: "failed", label: "Failed", dot: "bg-danger", pressed: "border-danger bg-danger-soft text-danger" },
  { key: "quota", label: "Out of quota", dot: "bg-faint", pressed: "border-line bg-sidebar text-ink" },
]

export function deskLegendKey(desk: DeskInfo): LegendKey | null {
  if (desk.outOfQuota || desk.state === "out_of_quota") return "quota"
  if (desk.state === "failed") return "failed"
  if (desk.state === "waiting_approval") return "waiting"
  if (desk.state === "working") return "working"
  return null
}

export function toggleLegendKey(current: readonly LegendKey[], key: LegendKey): LegendKey[] {
  return current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
}

export function deskMatchesLegend(desk: DeskInfo, active: ReadonlySet<LegendKey>): boolean {
  if (active.size === 0) return true
  const key = deskLegendKey(desk)
  return key !== null && active.has(key)
}

export function useCompactRoom(): boolean {
  return useOfficeMedia("(max-width: 639px)")
}

export function Legend({
  active,
  onToggle,
}: {
  active: ReadonlySet<LegendKey>
  onToggle: (key: LegendKey) => void
}) {
  return (
    <div
      role="group"
      aria-label="Legend"
      className="flex min-w-0 flex-wrap gap-1"
    >
      {LEGEND.map((item) => {
        const pressed = active.has(item.key)
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={pressed}
            onClick={() => onToggle(item.key)}
            className={cx(
              "inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2 text-[12px] font-medium transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none",
              pressed ? item.pressed : "border-line bg-surface text-muted hover:bg-sidebar",
            )}
          >
            <span
              className={cx("h-1.5 w-1.5 shrink-0 rounded-full", item.dot, item.key === "quota" && !pressed && "opacity-50")}
              aria-hidden="true"
            />
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

export interface OfficeSceneProps {
  desks: DeskInfo[]
  channels: Channel[]
  lanes?: readonly Lane[] | undefined
  departments?: readonly Department[]
  messages?: readonly { author_id: string; created_at: string }[] | undefined
  compact?: boolean
  // The runs behind handoffs and zone moments. Without them (and without a query client)
  // the room has no moments or handoffs; with a client the scene reads them itself.
  runs?: readonly Run[] | undefined
  // Message id -> author id, to tell who asked for a delegated run.
  messageAuthors?: ReadonlyMap<ID, ID> | undefined
  // Output lines by run id for the activity bubble, for callers without a query client.
  outputLines?: ReadonlyMap<ID, readonly string[]> | undefined
  replaying?: boolean
  now: number
  theme?: ThemeChoice
  reducedMotion?: boolean
  initialSelectedId?: string
  // Controlled selection, for a page that selects desks from outside (feed, shortcuts).
  selectedId?: string | null | undefined
  onSelectedChange?: ((id: string | null) => void) | undefined
  // Bumped by the page to fit the room, for the F shortcut.
  studio?: boolean
  studioScope?: string
  playerId?: ID | undefined
  workRail?: ReactNode
  deskReturnFocus?: HTMLElement | undefined
  fitRequest?: number | undefined
  locateRequest?: { id: ID | null } | undefined
  // Extra content for the desk panel, such as the steer box.
  renderDeskExtra?: ((desk: DeskInfo) => ReactNode) | undefined
  onOpenApproval?: (desk: DeskInfo) => void
  onResolveApproval?: (approval: Approval, option: string, commitMessage?: string) => void | Promise<unknown>
  onMessage?: (member: Member) => void
}

const NO_RUNS: readonly Run[] = []
const EMPTY_AUTHORS: ReadonlyMap<ID, ID> = new Map()

// Reads the runs and message authors itself when the app provides a query client, so the
// page that mounts the scene needs no wiring. Props win when given (tests, previews).
export function OfficeScene(props: OfficeSceneProps) {
  const client = useContext(QueryClientContext)
  if (client && (props.runs === undefined || props.messageAuthors === undefined)) return <LiveOfficeScene {...props} />
  return <OfficeSceneBody {...props} />
}

function LiveOfficeScene(props: OfficeSceneProps) {
  const runs = useRuns().data
  const given = props.runs
  const channelIds = useMemo(() => props.channels.map((channel) => channel.id), [props.channels])
  const all = useAllMessages(channelIds)
  const authors = useMemo(() => new Map(all.map((message) => [message.id, message.author_id] as const)), [all])
  return <OfficeSceneBody {...props} runs={given ?? runs ?? NO_RUNS} messageAuthors={props.messageAuthors ?? authors} />
}

function OfficeSceneBody({
  desks,
  channels,
  lanes: lanesProp,
  departments,
  messages,
  compact: compactProp,
  runs = NO_RUNS,
  messageAuthors,
  outputLines,
  replaying = false,
  now,
  theme = "light",
  reducedMotion = false,
  initialSelectedId,
  selectedId: selectedProp,
  onSelectedChange,
  studio = false,
  studioScope = "",
  playerId,
  workRail,
  deskReturnFocus,
  fitRequest,
  locateRequest,
  renderDeskExtra,
  onOpenApproval,
  onResolveApproval,
  onMessage,
}: OfficeSceneProps) {
  const compactMedia = useCompactRoom()
  const compact = compactProp ?? compactMedia
  const [ownSelectedId, setOwnSelectedId] = useState<string | null>(initialSelectedId ?? null)
  const controlled = selectedProp !== undefined
  const selectedId = controlled ? selectedProp : ownSelectedId
  const setSelectedId = useCallback(
    (next: string | null | ((prev: string | null) => string | null)) => {
      const value = typeof next === "function" ? next(selectedId) : next
      if (!controlled) setOwnSelectedId(value)
      onSelectedChange?.(value)
    },
    [controlled, onSelectedChange, selectedId],
  )
  const [legendOn, setLegendOn] = useState<LegendKey[]>([])
  const legendActive = useMemo(() => new Set(legendOn), [legendOn])
  const selectedDesk = desks.find((desk) => desk.member.id === selectedId) ?? null

  const lastMessageAtByAuthor = useMemo(() => {
    const map = new Map<string, number>()
    if (!messages) return map
    for (const msg of messages) {
      const parsed = Date.parse(msg.created_at)
      if (Number.isNaN(parsed)) continue
      const prev = map.get(msg.author_id) ?? -Infinity
      if (parsed > prev) map.set(msg.author_id, parsed)
    }
    return map
  }, [messages])

  useEffect(() => {
    if (!selectedDesk) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return
      if (document.querySelector("[role='dialog']")) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return
      setSelectedId(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [selectedDesk, setSelectedId])

  const lanes = useMemo(() => {
    if (lanesProp && lanesProp.length > 0) return [...lanesProp]
    const seen = new Set<string>()
    const list: Lane[] = []
    for (const desk of desks) {
      if (desk.lane && !seen.has(desk.lane.id)) {
        seen.add(desk.lane.id)
        list.push(desk.lane)
      }
    }
    return list
  }, [lanesProp, desks])

  // The room is laid out for the box it is drawn in, rounded to a tenth so a
  // window drag does not re-lay it out at every pixel.
  const roomRef = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState<number | null>(null)
  const layoutAspect = measured === null ? undefined : Math.max(0.2, Math.round(measured * 10) / 10)
  const room = useMemo(
    () => layoutRoom(desks, { departments, compact, aspect: layoutAspect, lounge: true, studio }),
    [desks, departments, compact, layoutAspect, studio],
  )
  const areas = useMemo(() => roomAreas(room), [room])
  const empty = desks.length === 0

  // The window onto the room. Its aspect follows the box the room is drawn in.
  const aspect = measured ?? room.width / room.height
  useEffect(() => {
    const el = roomRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const measure = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setMeasured(el.clientWidth / el.clientHeight)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [empty])
  const geometry = useMemo(
    () => viewGeometry(room.width, room.height, aspect, compact),
    [room.width, room.height, aspect, compact],
  )
  const sig = useMemo(
    () => layoutSignature(room.width, room.height, room.seats.map((seat) => seat.desk.member.id)),
    [room.width, room.height, room.seats],
  )
  const view = useRoomView({ geometry, sig, reducedMotion })
  const fitView = view.fit
  const fitSeen = useRef(fitRequest)
  useEffect(() => {
    if (fitRequest === undefined || fitRequest === fitSeen.current) return
    fitSeen.current = fitRequest
    fitView()
  }, [fitRequest, fitView])
  useRoomGestures(roomRef, view, compact, !empty)

  // Escape goes back to fit-all, unless a desk panel or a dialog is open and uses it first.
  const { zoomed, fit } = view
  useEffect(() => {
    if (!zoomed || selectedDesk) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return
      if (document.querySelector('[role="dialog"]')) return
      fit()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [zoomed, fit, selectedDesk])

  const taskNotes = useMemo(() => deriveTaskBoardNotes(desks), [desks])
  const laneBars = useMemo(() => deriveLaneMeterBars(lanes, theme), [lanes, theme])

  const counts = {
    working: desks.filter((desk) => {
      if (desk.state === "working") return true
      if (desk.isDirector) {
        const lastAt = lastMessageAtByAuthor.get(desk.member.id)
        return lastAt !== undefined && now - lastAt >= 0 && now - lastAt <= 60_000
      }
      return false
    }).length,
    waiting: desks.filter((desk) => desk.state === "waiting_approval").length,
    queued: desks.filter((desk) => desk.state === "queued").length,
    failed: desks.filter((desk) => desk.state === "failed").length,
    outOfQuota: desks.filter((desk) => desk.outOfQuota || desk.state === "out_of_quota").length,
  }

  // Life in the room: who is in the lounge, what just happened, who handed work to whom.
  const phase = dayPhase(now)
  const seatById = useMemo(() => new Map(room.seats.map((seat) => [seat.desk.member.id, seat] as const)), [room.seats])
  const seatOf = (id: ID) => seatById.get(id)
  const nameOf = (id: ID) => seatById.get(id)?.desk.member.display_name ?? "an agent"
  const loungeKey = room.seats
    .filter((seat) => whereabouts(seat.desk, now, lastMessageAtByAuthor.get(seat.desk.member.id)) === "lounge")
    .map((seat) => seat.desk.member.id)
    .join("|")
  const loungeIds = useMemo(() => (loungeKey ? loungeKey.split("|") : []), [loungeKey])
  const loungeDesks = useMemo(
    () => loungeIds.map((id) => seatById.get(id)?.desk).filter((d): d is DeskInfo => d !== undefined),
    [loungeIds, seatById],
  )
  const loungePlaces = useLoungeSeats(room.lounge, loungeIds, !replaying)
  const loungeSet = useMemo(() => new Set(loungePlaces.slots.map(({ id }) => id)), [loungePlaces.slots])
  const filterLounge = legendOn.length > 0
  const loungeFigures = filterLounge ? loungePlaces.slots.filter(({ id }) => id === selectedId) : loungePlaces.slots
  const loungeFree = filterLounge ? loungeFigures.length : loungeIds.length
  const walkLayout = useMemo(() => room.seats.map(({ desk, x, y, facing, scale }) =>
    `${desk.member.id}:${x}:${y}:${facing}:${scale}`,
  ).join("|"), [room.seats])
  const layout = `${sig}/${walkLayout}`
  const animateWalks = !reducedMotion && !replaying && room.lounge !== null
  const visit = useIdleVisit(room, loungePlaces.slots, loungeIds, layout, now, animateWalks && !filterLounge)
  const playerSeat = studio && !replaying && playerId ? seatById.get(playerId) : undefined
  const canWalk = Boolean(playerSeat?.desk.isDirector && room.lounge)
  const exploreKey = `${studioScope}/${layout}/${canWalk}/${playerId ?? ""}`
  const [exploration, setExploration] = useState<{ key: string; on: boolean; notice?: string; place?: FloorPlace }>(
    () => ({ key: exploreKey, on: false }),
  )
  if (exploration.key !== exploreKey) setExploration({ key: exploreKey, on: false })
  const exploring = exploration.key === exploreKey && canWalk
  const walkOn = exploring && exploration.on
  const obstacles = exploring ? floorObstacles(room, loungePlaces.slots) : []
  const walkBounds = floorWalkBounds(room)
  const savedPlace = exploring ? exploration.place : undefined
  const blockedPlace = savedPlace && !canStandAt(savedPlace, obstacles, walkBounds)
  if (blockedPlace) {
    setExploration({ key: exploreKey, on: walkOn, notice: "Your avatar returned to its desk when the lounge changed" })
  }
  const playerPlace = blockedPlace ? undefined : savedPlace
  const places = useMemo(() => {
    const current = visit
      ? [...loungePlaces.slots.filter((slot) => slot.id !== visit.id), visit]
      : loungePlaces.slots
    return playerPlace ? [...current, playerPlace] : current
  }, [loungePlaces.slots, playerPlace, visit])
  const { walks, done: walkDone } = useWalks(places, room, seatOf, `${studioScope}/${layout}`, animateWalks, now, loungePlaces.slots)
  const walking = new Set(walks.map(({ id }) => id))
  const playerWalk = exploring ? walks.find(({ id }) => id === playerId) : undefined
  const away = new Set(walking)
  if (visit) away.add(visit.id)
  if (playerPlace) away.add(playerPlace.id)
  const visitingDesk = visit ? seatOf(visit.id)?.desk : undefined

  const scrollTarget = useRef<{ key: string; area: Rect } | undefined>(undefined)
  const scrollToArea = useCallback((area: Rect) => {
    const element = roomRef.current
    if (!element) return
    const scale = element.clientWidth / room.width
    element.scrollTop = Math.max(0, (area.y + area.h / 2) * scale - element.clientHeight / 2)
  }, [room.width])
  useLayoutEffect(() => {
    if (view.active || !scrollTarget.current) return
    const request = scrollTarget.current
    scrollTarget.current = undefined
    if (request.key === exploreKey) scrollToArea(request.area)
  }, [exploreKey, scrollToArea, view.active])

  function goToArea(area: Rect) {
    if (!studio || !compact) {
      view.focusRect(area)
      return
    }
    if (!view.active) scrollToArea(area)
    else {
      scrollTarget.current = { key: exploreKey, area }
      view.fit()
    }
  }

  function zoomToArea(area: Rect) {
    if (studio && compact && isFit(stateForRect(area, view.geometry))) goToArea(area)
    else view.focusRect(area)
  }

  const board = canWalk ? layoutWallFixtures(room.width, taskNotes, laneBars).taskBoard : null
  const walkStops: WalkStop[] = canWalk && room.lounge ? [
    ...(board ? [{ label: "Task board", point: { ...breakPoint(room, loungePlaces.slots, "board"), x: board.x + board.w / 2 } }] : []),
    { label: "Window", point: breakPoint(room, loungePlaces.slots, "window") },
    { label: "Lounge", point: { x: room.lounge.x + 36, y: room.lounge.y + room.lounge.h - 12 } },
  ] : []

  function movePlayer(point: FloorPoint, reveal = false) {
    if (!walkOn || !playerSeat || playerWalk) return
    const origin = playerPlace ?? deskFeet(playerSeat)
    if (!floorPath(origin, point, obstacles, walkBounds)) {
      setExploration({ ...exploration, notice: "Choose an open spot on the floor" })
      return
    }
    const position: FloorPlace = { id: playerSeat.desk.member.id, x: point.x, y: point.y, activity: "walk" }
    setExploration({ key: exploreKey, on: true, place: position })
    if (reveal) {
      if (compact) goToArea({ ...point, w: 1, h: 1 })
      else if (view.active) view.fit()
    }
  }

  function handleFloorClick(event: MouseEvent<SVGSVGElement>) {
    if (!walkOn || event.detail === 0 || (event.target instanceof Element && event.target.closest("[role='button'], a"))) return
    const matrix = event.currentTarget.getScreenCTM()
    if (matrix) {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
      movePlayer({ x: Math.round(point.x), y: Math.round(point.y) })
    }
  }

  function returnToDesk() {
    if (!playerSeat || !playerPlace || playerWalk) return
    setExploration({ key: exploreKey, on: walkOn })
    if (compact) goToArea({ ...deskFeet(playerSeat), w: 1, h: 1 })
    else if (view.active) view.fit()
  }

  const locateSeen = useRef<{ request: { id: ID | null }; layout: string } | undefined>(undefined)
  const focusRect = view.focusRect
  useEffect(() => {
    if (!locateRequest?.id || locateRequest.id !== selectedId) return
    if (locateSeen.current?.request === locateRequest && locateSeen.current.layout === sig) return
    locateSeen.current = { request: locateRequest, layout: sig }
    const seat = seatById.get(locateRequest.id)
    if (playerPlace?.id === locateRequest.id) {
      focusRect({ x: playerPlace.x - 55, y: playerPlace.y - 60, w: 110, h: 85 })
    } else if (visit?.id === locateRequest.id) {
      focusRect({ x: visit.x - 55, y: visit.y - 60, w: 110, h: 85 })
    } else if (room.lounge && loungeSet.has(locateRequest.id)) {
      focusRect(room.lounge)
    } else if (seat) {
      const breathingRoom = studio && !compact ? 70 : 0
      focusRect({
        x: seat.x - breathingRoom,
        y: seat.y - breathingRoom / 2,
        w: DESK_W * seat.scale + 2 * breathingRoom,
        h: DESK_H * seat.scale + breathingRoom,
      })
    }
  }, [locateRequest, selectedId, sig, focusRect, seatById, room.lounge, loungeSet, playerPlace, visit, studio, compact])
  const moments = momentsByZone(officeMoments(runs, now), seatOf, room.zones, room.rug)
  const alarmZoneIds = new Set(moments.filter((m) => m.kind === "alarm").map((m) => m.zone.id))
  const authors = messageAuthors ?? EMPTY_AUTHORS
  const links = agentLinks(runs, authors, now)
  const parcels = courierList(runs, authors, now)
  const bubbleDesks = replaying ? [] : activityDesks(desks, selectedId)

  function handleSelect(desk: DeskInfo) {
    setSelectedId((prev) => (prev === desk.member.id ? prev : desk.member.id))
  }

  function handleApproval(desk: DeskInfo) {
    setSelectedId(desk.member.id)
    if (!replaying) onOpenApproval?.(desk)
  }

  return (
    <div className={cx("flex min-h-0 min-w-0 flex-1 overflow-x-hidden", studio && "office-studio-body")}>
      <div className={cx("flex min-h-0 min-w-0 flex-1 flex-col", !studio && "gap-2 p-2 sm:p-4")}>
        {!studio && !empty && (
          <div aria-label="Office status" className="flex flex-wrap items-center gap-1.5 text-[12px] tabular-nums">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-accent-soft px-2 py-0.5 text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {counts.working} working
            </span>
            {counts.waiting > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-0.5 text-warn">
                <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
                {counts.waiting} waiting approval
              </span>
            )}
            {counts.queued > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-sidebar px-2 py-0.5 text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-faint" aria-hidden="true" />
                {counts.queued} queued
              </span>
            )}
            {counts.failed > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-danger-soft px-2 py-0.5 text-danger">
                <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden="true" />
                {counts.failed} failed
              </span>
            )}
            {counts.outOfQuota > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-danger-soft px-2 py-0.5 text-danger">
                <span className="h-1.5 w-1.5 rounded-full bg-danger opacity-50" aria-hidden="true" />
                {counts.outOfQuota} out of quota
              </span>
            )}
          </div>
        )}

        {empty ? (
          <p className={cx("py-12 text-center text-[13px] text-muted", studio && "office-studio-stage")}>No workspace members yet.</p>
        ) : (
          <div className={cx(
            "relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-xs",
            studio && "office-studio-stage",
          )}>
            {studio && (
              <FloorGuide
                room={room}
                areas={areas}
                view={view}
                compact={compact}
                floor={roomRef}
                playerPlace={playerWalk?.points.at(-1) ?? playerPlace}
                playerMoving={Boolean(playerWalk)}
                onArea={goToArea}
                walk={canWalk ? {
                  on: walkOn,
                  moving: Boolean(playerWalk),
                  away: Boolean(playerPlace),
                  notice: exploration.notice ?? "",
                  stops: walkStops,
                  onToggle: () => setExploration({ key: exploreKey, on: !walkOn, ...(playerPlace ? { place: playerPlace } : {}) }),
                  onReturn: returnToDesk,
                  onStop: (stop) => movePlayer(stop.point, true),
                } : undefined}
              />
            )}
            {/* The back wall sits flush at the top (`xMidYMin meet`). On phones, pods reflow vertically inside this box.
                Zooming moves the viewBox instead of scaling a picture, so text stays sharp. At fit-all the box is
                drawn exactly as before. */}
            <div
              ref={roomRef}
              data-testid="office-room"
              data-studio-floor={studio ? "" : undefined}
              data-walk-mode={walkOn ? "" : undefined}
              data-compact={compact ? "true" : "false"}
              data-zoom={view.state.zoom.toFixed(2)}
              role="region"
              aria-label="Office floor. Plus and minus zoom, 0 fits all, arrows pan."
              tabIndex={0}
              onKeyDown={(event) => {
                const target = event.target
                if (target instanceof HTMLElement && target.closest("input, textarea, select")) return
                if (handleRoomKey(view, event)) event.preventDefault()
              }}
              style={{ touchAction: compact && !view.active ? "pan-y" : "none" }}
              className={cx(
                "office-floor-viewport min-h-0 flex-1 overflow-x-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                view.active ? "overflow-y-hidden" : "overflow-y-auto",
              )}
            >
              <svg
                viewBox={
                  view.active
                    ? `${view.rect.x} ${view.rect.y} ${view.rect.w} ${view.rect.h}`
                    : `0 0 ${room.width} ${room.height}`
                }
                preserveAspectRatio="xMidYMin meet"
                role="group"
                onClick={walkOn ? handleFloorClick : undefined}
                aria-label="Office floor plan"
                className={cx("mx-auto block w-full select-none", compact && !view.active ? "h-auto" : "h-full")}
              >
                <RoomBackdrop
                  width={room.width}
                  height={room.height}
                  zones={room.zones}
                  rug={room.rug}
                  taskNotes={taskNotes}
                  laneBars={laneBars}
                  lounge={room.lounge}
                  loungeFree={loungeFree}
                  loungeSeats={loungePlaces.slots}
                  phase={phase}
                  alarmZoneIds={alarmZoneIds}
                  studio={studio}
                  compactLayout={compact}
                  onAreaClick={walkOn ? undefined : zoomToArea}
                  onOpenTask={studio ? (memberId) => {
                    if (seatById.has(memberId)) setSelectedId(memberId)
                  } : undefined}
                />
                {playerWalk && (
                  <polyline
                    className="office-explore-route"
                    points={playerWalk.points.map(({ x, y }) => `${x},${y}`).join(" ")}
                    fill="none" stroke="#afe8d5" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round"
                    aria-hidden="true" pointerEvents="none"
                  />
                )}
                <HandoffLinks links={links} seatOf={seatOf} nameOf={nameOf} />
                {room.seats.filter((seat) => seat.desk === selectedDesk || (exploring && seat === playerSeat && (walkOn || away.has(playerId ?? ""))) || deskMatchesLegend(seat.desk, legendActive)).map((seat) => (
                  <RoomDesk
                    key={seat.desk.member.id}
                    desk={seat.desk}
                    x={seat.x}
                    y={seat.y}
                    scale={seat.scale}
                    {...(seat.facing ? { facing: seat.facing } : {})}
                    lastMessageAt={lastMessageAtByAuthor.get(seat.desk.member.id)}
                    now={now}
                    selected={selectedDesk?.member.id === seat.desk.member.id}
                    reducedMotion={reducedMotion || replaying}
                    inLounge={loungeSet.has(seat.desk.member.id) && visit?.id !== seat.desk.member.id}
                    walking={away.has(seat.desk.member.id)}
                    phase={phase}
                    onSelect={handleSelect}
                    onOpenApproval={handleApproval}
                  />
                ))}
                {room.lounge && (
                  <LoungeFigures
                    desks={loungeDesks}
                    slots={loungeFigures}
                    hidden={filterLounge ? 0 : loungePlaces.hidden}
                    lounge={room.lounge}
                    selectedId={selectedDesk?.member.id ?? null}
                    onSelect={handleSelect}
                    reducedMotion={reducedMotion || replaying}
                    walking={away}
                  />
                )}
                <Walkers
                  walks={walks}
                  isVisible={(id) => {
                    const desk = seatOf(id)?.desk
                    return desk !== undefined && (id === playerId || desk === selectedDesk || deskMatchesLegend(desk, legendActive))
                  }}
                  onDone={walkDone}
                />
                {visit && visitingDesk && !walking.has(visit.id) && (
                  <BreakFigure place={visit} desk={visitingDesk} selected={selectedId === visit.id} onSelect={handleSelect} />
                )}
                {playerPlace && playerSeat && !playerWalk && (
                  <BreakFigure place={playerPlace} desk={playerSeat.desk} selected={selectedId === playerId} onSelect={handleSelect} />
                )}
                <MomentEffects moments={moments} reducedMotion={reducedMotion} />
                <Couriers
                  couriers={parcels}
                  seatOf={seatOf}
                  nameOf={nameOf}
                  reducedMotion={reducedMotion}
                  remainingMs={(courier) => Math.max(0, (1 - courier.progress) * COURIER_MS)}
                />
                <ActivityBubbles desks={bubbleDesks} seatOf={seatOf} outputLines={outputLines} />
                <MomentBanners moments={moments} />
                <AreaLabelTargets zones={room.zones} rug={room.rug} onSelect={zoomToArea} />
              </svg>
            </div>
            <div data-testid="office2d-toolbar" className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-t border-line bg-surface p-2">
              <Legend
                active={legendActive}
                onToggle={(key) => setLegendOn((current) => toggleLegendKey(current, key))}
              />
              <ZoomControls
                docked
                areas={areas}
                onFit={view.fit}
                onJump={zoomToArea}
                onZoomIn={() => view.zoomBy(ZOOM_STEP)}
                onZoomOut={() => view.zoomBy(1 / ZOOM_STEP)}
                canZoomIn={view.canZoomIn}
                canZoomOut={view.canZoomOut}
              />
            </div>
          </div>
        )}
      </div>

      {workRail && <div hidden={selectedDesk !== null} className="office-studio-rail-slot">{workRail}</div>}
      {selectedDesk && (
        <DeskDetailPanel
          studio={studio}
          returnFocus={deskReturnFocus}
          key={selectedDesk.member.id}
          desk={selectedDesk}
          channels={channels}
          now={now}
          reducedMotion={reducedMotion}
          onClose={() => setSelectedId(null)}
          onOpenApproval={replaying ? undefined : onOpenApproval}
          onResolveApproval={replaying ? undefined : onResolveApproval}
          onMessage={replaying ? undefined : onMessage}
          extra={renderDeskExtra?.(selectedDesk)}
        />
      )}
    </div>
  )
}

export function DeskDetailPanel({
  desk,
  channels,
  now,
  reducedMotion,
  onClose,
  onOpenApproval,
  onResolveApproval,
  onMessage,
  extra,
  studio = false,
  pixelPortrait = studio,
  returnFocus,
}: {
  desk: DeskInfo
  channels: Channel[]
  now: number
  reducedMotion: boolean
  onClose: () => void
  onOpenApproval?: ((desk: DeskInfo) => void) | undefined
  onResolveApproval?: ((approval: Approval, option: string, commitMessage?: string) => void | Promise<unknown>) | undefined
  onMessage?: ((member: Member) => void) | undefined
  extra?: ReactNode
  studio?: boolean
  pixelPortrait?: boolean
  returnFocus?: HTMLElement | undefined
}) {
  const { member, lane, laneId, outOfQuota, currentRun, runTitle, pendingApproval, approvalChannelId } = desk
  const [resolving, setResolving] = useState(false)
  const [approvalError, setApprovalError] = useState<{ id: ID; text: string }>()
  const wideStudio = useOfficeMedia(STUDIO_WIDE)
  const narrowRoom = useOfficeMedia("(width < 48rem)")
  const narrow = studio ? !wideStudio : narrowRoom
  const closeButton = useRef<HTMLButtonElement>(null)
  const previous = useRef<HTMLElement | SVGElement | null>(null)
  const restoreFocus = useCallback(() => {
    if (document.querySelector("[data-office-desk-details], [role='dialog']")) return
    const active = document.activeElement
    if (active && active !== document.body && active !== document.documentElement) return
    const trigger = returnFocus ?? previous.current
    const target = trigger?.isConnected ? trigger : document.querySelector<HTMLElement>("[data-office-desk-picker]")
    target?.focus({ preventScroll: true })
  }, [returnFocus])
  useLayoutEffect(() => {
    const active = document.activeElement
    if ((active instanceof HTMLElement || active instanceof SVGElement) &&
      active !== document.body && !active.closest("[data-office-desk-details], [role='dialog']")) {
      previous.current = active
    }
    if (narrow) return
    closeButton.current?.focus({ preventScroll: true })
    return () => queueMicrotask(restoreFocus)
  }, [narrow, restoreFocus])
  const window = lane ? primaryWindow(lane) : undefined
  const pct = window && lane ? displayPct(window, lane.health) : undefined
  const runChannel = currentRun ? channels.find((item) => item.id === currentRun.channel_id) : undefined
  const approvalChannel = approvalChannelId ? channels.find((item) => item.id === approvalChannelId) : undefined
  const runLive = currentRun ? ACTIVE_RUN_STATES.has(currentRun.state) : false
  const runElapsed = currentRun
    ? formatElapsed(currentRun.started_at, runLive ? undefined : currentRun.ended_at, now)
    : undefined

  const approvalOptions =
    pendingApproval && pendingApproval.options.length > 0
      ? pendingApproval.options
      : [
          { key: "merge", label: "Merge", style: "primary" as const },
          { key: "keep", label: "Keep" },
          { key: "discard", label: "Discard", style: "danger" as const },
        ]

  async function handleMiniResolve(option: string) {
    if (!pendingApproval || !onResolveApproval || resolving) return
    setResolving(true)
    setApprovalError(undefined)
    try {
      const commitMessage = option === "merge" ? pendingApproval.commit_message : undefined
      await onResolveApproval(pendingApproval, option, commitMessage)
    } catch (error) {
      setApprovalError({ id: pendingApproval.id, text: error instanceof Error ? error.message : "Could not answer the approval." })
    } finally {
      setResolving(false)
    }
  }

  const content = (
    <>
      <header className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
        {pixelPortrait ? <StudioPortrait desk={desk} /> : <AgentAvatar member={member} size={36} state={avatarState(desk.state)} decorative />}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="truncate text-[14px] font-semibold text-ink">{member.display_name}</h2>
            <span className="rounded bg-sidebar px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-muted">
              {desk.isDirector ? "Director" : "Agent"}
            </span>
          </div>
          <p className="truncate font-mono text-[12px] text-muted">@{member.handle}</p>
        </div>
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          className="min-h-8 rounded border border-line px-2 text-[12px] text-ink hover:bg-canvas"
        >
          Close
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
        {/* Status & Message CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <DeskStateBadge state={desk.state} />
            {outOfQuota && desk.state !== "out_of_quota" && (
              <span className="rounded-full bg-danger-soft px-2 py-0.5 font-mono text-[11px] font-medium text-danger">
                out of quota
              </span>
            )}
          </div>
          {onMessage && (
            <button
              type="button"
              onClick={() => onMessage(member)}
              className="min-h-8 rounded-md bg-accent px-3 text-[12px] font-medium text-canvas hover:opacity-95"
            >
              Message
            </button>
          )}
        </div>
        {extra}

        {/* Mini approval card */}
        {(pendingApproval || (desk.state === "waiting_approval" && approvalChannelId)) && (
          <section
            aria-label="Pending approval"
            data-testid="mini-approval-card"
            className="rounded-lg border border-warn/50 bg-warn-soft/50 p-3"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-warn">
              Waiting for approval
            </p>
            {pendingApproval && (
              <>
                <p className="mt-1 text-[13px] font-medium text-ink">{plainPreview(pendingApproval.title)}</p>
                {pendingApproval.detail && (
                  <div className="mt-1 min-w-0 text-[12px] text-muted">
                    <Markdown text={pendingApproval.detail} />
                  </div>
                )}
                {pendingApproval.state === "pending" && onResolveApproval && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {approvalOptions.map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        disabled={resolving}
                        onClick={() => void handleMiniResolve(option.key)}
                        className={cx(
                          "min-h-8 rounded-md border px-2.5 text-[12px] font-medium disabled:opacity-50",
                          option.style === "primary" && "border-accent bg-accent text-canvas hover:opacity-95",
                          option.style === "danger" && "border-danger bg-surface text-danger hover:bg-danger-soft",
                          !option.style && "border-line bg-surface text-ink hover:bg-canvas",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
                {approvalError?.id === pendingApproval.id && (
                  <p role="alert" className="mt-2 text-[12px] text-danger">{approvalError.text}</p>
                )}
              </>
            )}
            {approvalChannelId && (
              <div className="mt-2 flex items-center gap-2">
                <Link
                  to="/c/$channelId"
                  params={{ channelId: approvalChannelId }}
                  search={currentRun ? { run: currentRun.id } : {}}
                  onClick={() => onOpenApproval?.(desk)}
                  className="inline-flex min-h-8 items-center rounded-md border border-warn bg-surface px-2.5 text-[12px] font-medium text-warn hover:bg-canvas"
                >
                  Open #{approvalChannel?.name ?? approvalChannelId}
                </Link>
              </div>
            )}
          </section>
        )}

        {/* Lane and health */}
        <section aria-label="Lane and health" className="rounded-lg border border-line bg-canvas p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-medium uppercase tracking-wide text-faint">Lane &amp; health</h3>
            <Link to="/lanes" className="text-[11px] font-medium text-accent hover:underline">
              All lanes
            </Link>
          </div>
          {lane ? (
            <div className="mt-2 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[13px] font-medium text-ink">{lane.id}</span>
                <HealthBadge health={lane.health} />
              </div>
              {lane.model && <p className="font-mono text-[12px] text-muted">{lane.model}</p>}
              {lane.health_reason && <p className="text-[12px] text-muted">{lane.health_reason}</p>}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-1.5 font-mono text-[11px] text-muted">
                <span>
                  Running {lane.running} / {lane.capacity}
                </span>
                {window && (
                  <span>
                    {window.name}: {pct === undefined ? "unknown" : `${Math.round(pct)}%`} ({window.source},{" "}
                    {formatAge(window.measured_at, now)})
                  </span>
                )}
              </div>
            </div>
          ) : laneId ? (
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-mono text-[13px] text-ink">{laneId}</span>
              <HealthBadge health="unknown" />
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] text-muted">
              {desk.isDirector ? "Human workspace member (no CLI lane)." : "No lane configured."}
            </p>
          )}
        </section>

        {/* Current or last run */}
        <section aria-label="Current or last run" className="rounded-lg border border-line bg-canvas p-3">
          <h3 className="text-[11px] font-medium uppercase tracking-wide text-faint">
            {runLive ? "Current run" : "Last run"}
          </h3>
          {currentRun ? (
            <div className="mt-2 flex flex-col gap-2">
              {runTitle && <p className="text-[13px] font-medium text-ink">{runTitle}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cx(
                    "rounded px-1.5 py-0.5 text-[11px] font-medium",
                    RUN_STATE_CLASS[currentRun.state],
                  )}
                >
                  {RUN_STATE_LABEL[currentRun.state]}
                </span>
                <span className="font-mono text-[12px] text-muted">{currentRun.lane_id}</span>
                <span className="text-[12px] text-faint">{currentRun.mode}</span>
                {runElapsed && (
                  <span className="ml-auto font-mono text-[12px] tabular-nums text-muted">
                    {runElapsed}
                  </span>
                )}
              </div>
              {currentRun.failure_reason && (
                <p className="text-[12px] text-danger">{currentRun.failure_reason}</p>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-[12px]">
                <span className="truncate text-muted">
                  Channel:{" "}
                  <span className="font-medium text-ink">
                    #{runChannel?.name ?? currentRun.channel_id}
                  </span>
                </span>
                <Link
                  to="/c/$channelId"
                  params={{ channelId: currentRun.channel_id }}
                  search={{ run: currentRun.id }}
                  className="shrink-0 font-medium text-accent hover:underline"
                >
                  Open in #{runChannel?.name ?? currentRun.channel_id}
                </Link>
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] text-muted">No runs recorded yet.</p>
          )}
        </section>
      </div>
    </>
  )

  const panelClass = cx(
    "flex min-h-0 shrink-0 flex-col border-line bg-surface",
    studio ? "office-studio-rail-slot overflow-hidden rounded-2xl border" : "w-80 border-l lg:w-96",
  )

  if (narrow) {
    return (
      <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
        <Dialog.Portal>
          <Dialog.Content
            data-office-desk-details=""
            aria-describedby={undefined}
            className={cx("fixed inset-0 z-50 flex min-h-0 flex-col bg-surface", studio && "office-studio")}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              restoreFocus()
            }}
          >
            <Dialog.Title className="sr-only">{member.display_name} details</Dialog.Title>
            {content}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }

  if (reducedMotion) {
    return (
      <aside data-office-desk-details="" aria-label={`${member.display_name} details`} className={panelClass}>
        {content}
      </aside>
    )
  }

  return (
    <motion.aside
      data-office-desk-details=""
      aria-label={`${member.display_name} details`}
      className={panelClass}
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.16 }}
    >
      {content}
    </motion.aside>
  )
}

export function OfficePage() {
  return (
    <OfficeStudio
      mode="2d"
      renderScene={(props) => (
        <OfficeScene {...props} studio studioScope={props.scope} locateRequest={props.selectRequest} />
      )}
    />
  )
}
