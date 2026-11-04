import { Billboard, Html } from "@react-three/drei"
import { useFrame, useThree } from "@react-three/fiber"
import { type RefObject, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import type { Group, Mesh } from "three"
import type { DeskInfo } from "../state"
import { useCompactCanvas } from "./character-mesh"
import {
  type ChatTurn,
  type DeliveryVisit,
  FIGURE_SCALE,
  laneOffset,
  type LoungeSlot,
  loungePath,
  pathLength,
  pointWithLane,
  sampleLoungeWalk,
  sampleVisit,
  type Vec2,
  type VisitTimeline,
  WAIT_BUBBLE_FADE_IN_MS,
  WAIT_BUBBLE_FADE_OUT_MS,
  walkDurationMs,
  walkOrigin,
  walkSpeedFactor,
  type WorldRect,
} from "./life"
import { basicMat, CONTACT_SHADOW_MAT, GEO } from "./materials"
import { damp, dampAngle, RIG, sceneNowAt, walkPhaseDelta, WALK_SPEED_M_S } from "./motion"
import type { CharacterIdentity } from "./poses"
import { CharacterRig, SceneClockContext, seedFromId, type WalkDrive } from "./rig"

// Walkers draw the rig at FIGURE_SCALE, so a standing pelvis is this high in the world.
const STAND_HIP_WORLD = RIG.standHip * FIGURE_SCALE

// A delivery visit from this agent's desk: the route to a spot beside the asker's chair
// and the timeline at this agent's own pace.
export interface VisitPlan {
  visit: DeliveryVisit
  path: Vec2[]
  timeline: VisitTimeline
  asker: { x: number; z: number; scale: number }
}

// What the figure away from its desk is doing: on its way to or in the lounge, walking
// back to the desk, out on a delivery visit, or nothing (it is at the desk).
export type AwayMode = "lounge" | "returning" | "visit" | null

interface WalkState {
  // The destination the walk under way goes to; null while the figure is not out.
  key: string | null
  start: number
  path: Vec2[]
  duration: number
  done: boolean
  distance: number
}

interface Goal {
  mode: AwayMode
  key: string
  // Where the figure appears when it first comes out, and where it is going.
  start: Vec2
  end: Vec2
  sits: boolean
  restY: number
  restYaw: number
  walkIn: boolean
  visit: VisitPlan | null
}

function headingText(mode: AwayMode, arrived: boolean): string {
  if (mode === "returning") return "walking back to the desk"
  return arrived ? "in the lounge" : "walking to the lounge"
}

function visitBubbleText(visit: DeliveryVisit): string {
  return visit.ok ? `Delivering: ${visit.title}` : `Could not finish: ${visit.title}`
}

// A small stack of papers held in the right hand, with a stripe in the carrier's color.
function CarriedPapers({ paperRef, color }: { paperRef: RefObject<Group | null>; color: string }) {
  return (
    <group ref={paperRef} position={[0, -0.26, 0.05]} rotation={[1.2, 0, 0]}>
      <mesh geometry={GEO.paper} material={basicMat("#ffffff")} />
      <mesh geometry={GEO.paper} material={basicMat("#e8edf0")} position={[0.015, -0.012, -0.014]} rotation={[0, 0, 0.12]} />
      <mesh geometry={GEO.paperStripe} material={basicMat(color)} position={[0, 0.05, 0.01]} />
    </group>
  )
}

// One per desk, mounted for the life of the desk: the agent when it is away from its chair.
// It walks to the lounge and sits or stands there, walks back to the desk, or goes on a
// delivery visit to the desk of whoever asked for the work.
//
// The frame loop owns the figure's transform: the group gets no position or rotation
// props, so a re-render never snaps it anywhere, and every walk starts from where the
// figure stands at that moment. A new lounge spot (the headcount changed) is a short walk
// from here to there, never a jump back to the desk. The label is an Html root that stays
// mounted too, and only its content changes: tearing an Html root down inside a render
// is what logged "Attempted to synchronously unmount a root" before.
export function AwayFigure3D({
  mode,
  identity,
  memberId,
  label,
  monogram,
  stateLabel,
  desk,
  onSelect,
  selected = false,
  chair,
  chairYaw,
  slot,
  walkIn = false,
  visit = null,
  chat = null,
  cheerAt = null,
  desks,
  reducedMotion,
  onArrived,
}: {
  mode: AwayMode
  identity: CharacterIdentity
  memberId: string
  label: string
  monogram: string
  stateLabel: string
  desk: DeskInfo
  onSelect: (desk: DeskInfo) => void
  selected?: boolean
  // The agent's own chair and the way it faces there.
  chair: Vec2
  chairYaw: number
  // The lounge spot, while in or going to the lounge.
  slot: LoungeSlot | null
  // True when the agent just left its desk: it walks over instead of already being there.
  walkIn?: boolean
  visit?: VisitPlan | null
  // This figure's line in a lounge gathering, shown while it is its turn.
  chat?: ChatTurn | null
  cheerAt?: number | null
  desks: readonly WorldRect[]
  reducedMotion: boolean
  // Called once the figure reaches its chair on the way back.
  onArrived?: ((memberId: string) => void) | undefined
}) {
  const rootRef = useRef<Group>(null)
  const shadowRef = useRef<Mesh>(null)
  const paperRef = useRef<Group>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const compact = useCompactCanvas()
  const clock = useContext(SceneClockContext)
  const invalidate = useThree((state) => state.invalidate)
  const seed = useMemo(() => seedFromId(memberId), [memberId])
  const speed = WALK_SPEED_M_S * walkSpeedFactor(seed)
  const lane = laneOffset(seed)
  const driveRef = useRef<WalkDrive>({ mode: "standing", phase: 0, speed: 0, carrying: false })
  const walkRef = useRef<WalkState>({ key: null, start: 0, path: [], duration: 0, done: true, distance: 0 })
  const lastPoint = useRef<Vec2 | null>(null)
  const arrivedRef = useRef(false)
  const [arrived, setArrived] = useState(false)

  const sits = mode === "lounge" && Boolean(slot?.seated)
  const loungeSpot: Vec2 = slot ? { x: slot.x, z: slot.z } : chair
  const end = mode === "returning" ? chair : loungeSpot
  const goal: Goal = {
    mode,
    key: mode === "lounge" || mode === "returning" ? `${mode}:${end.x.toFixed(3)}:${end.z.toFixed(3)}` : (mode ?? "none"),
    start: mode === "returning" ? loungeSpot : chair,
    end,
    sits,
    restY: sits && slot ? slot.y - STAND_HIP_WORLD : 0,
    restYaw: mode === "lounge" && slot ? slot.yaw : chairYaw,
    walkIn,
    visit,
  }
  // The frame loop reads the latest goal and callback; written after each commit.
  const goalRef = useRef(goal)
  const onArrivedRef = useRef(onArrived)
  useLayoutEffect(() => {
    goalRef.current = goal
    onArrivedRef.current = onArrived
  })
  // Hidden until it first goes out.
  useLayoutEffect(() => {
    if (rootRef.current) rootRef.current.visible = false
  }, [])
  // A new errand starts from props, not from an input: ask for the first frame here, and
  // the loop keeps asking until the figure settles.
  useEffect(() => {
    if (mode !== null) invalidate()
  }, [mode, goal.key, invalidate])

  useFrame((state, delta) => {
    const root = rootRef.current
    if (!root) return
    const g = goalRef.current
    const walk = walkRef.current
    const drive = driveRef.current
    const dt = Math.max(1e-3, Math.min(delta, 0.25))
    const syncShadow = () => {
      // The contact shadow stays on the floor while the figure sits up on the sofa.
      if (shadowRef.current) shadowRef.current.position.y = 0.006 - root.position.y
    }
    const finish = () => {
      if (!arrivedRef.current) {
        arrivedRef.current = true
        setArrived(true)
      }
      if (g.mode === "returning") onArrivedRef.current?.(memberId)
    }

    if (g.mode === null) {
      if (root.visible) root.visible = false
      walk.key = null
      walk.done = true
      lastPoint.current = null
      return
    }
    root.visible = true

    if (g.mode === "visit") {
      const plan = g.visit
      if (!plan) return
      const age = sceneNowAt(clock.current, performance.now()) - plan.visit.endedAt
      const sample = sampleVisit(plan.timeline, age)
      const point = pointWithLane(plan.path, sample.travel, lane)
      const prev = lastPoint.current ?? point
      const moved = Math.hypot(point.x - prev.x, point.z - prev.z)
      lastPoint.current = point
      const walking = sample.phase === "out" || sample.phase === "back"
      drive.mode = walking && sample.speed > 0.02 ? "walking" : "standing"
      drive.phase += walkPhaseDelta(moved)
      drive.speed = walking ? sample.speed : 0
      drive.carrying = sample.phase === "out" || sample.phase === "deliver"
      root.position.set(point.x, 0, point.z)
      if (moved > 1e-4) {
        root.rotation.y = dampAngle(root.rotation.y, Math.atan2(point.x - prev.x, point.z - prev.z), 12, dt)
      } else if (sample.phase === "deliver" || sample.phase === "check") {
        root.rotation.y = dampAngle(root.rotation.y, Math.atan2(plan.asker.x - point.x, plan.asker.z - point.z), 8, dt)
      }
      if (paperRef.current) paperRef.current.visible = drive.carrying
      const bubble = bubbleRef.current
      const want = sample.phase === "deliver" ? "1" : "0"
      if (bubble && bubble.style.opacity !== want) bubble.style.opacity = want
      syncShadow()
      // A lounge trip after the visit starts from where the visit ended.
      walk.key = "visit"
      walk.done = true
      if (sample.phase !== "done") state.invalidate()
      return
    }

    // To the lounge, to a new spot in it, or back to the desk.
    if (walk.key !== g.key && (g.mode === "lounge" || g.mode === "returning")) {
      const out = walk.key !== null
      const { from, placed } = walkOrigin(
        out,
        { mode: g.mode, walkIn: g.walkIn, start: g.start, end: g.end },
        { x: root.position.x, z: root.position.z },
      )
      if (!out) {
        // Coming out: from the chair, from the lounge spot when walking back, or already
        // in place when the page opens on an agent in the lounge.
        root.position.set(from.x, placed ? g.restY : 0, from.z)
        if (placed) root.rotation.y = g.restYaw
      }
      walk.key = g.key
      walk.path = loungePath(from, g.end, desks)
      walk.start = performance.now()
      walk.duration = walkDurationMs(walk.path, speed)
      walk.distance = 0
      walk.done = reducedMotion || pathLength(walk.path) < 0.02
      if (walk.done) {
        finish()
      } else if (arrivedRef.current) {
        arrivedRef.current = false
        setArrived(false)
      }
    }

    drive.carrying = false
    if (!walk.done) {
      const live = sampleLoungeWalk(walk.path, walk.start, performance.now(), false, walk.duration)
      drive.phase += walkPhaseDelta(Math.max(0, live.distance - walk.distance))
      walk.distance = live.distance
      drive.speed = live.speed
      drive.mode = live.arrived ? (g.sits ? "seated" : "standing") : "walking"
      // Each agent keeps to its own side of the path, eased in and out at the ends.
      const point = live.arrived ? live : pointWithLane(walk.path, live.progress, lane)
      root.position.x = point.x
      root.position.z = point.z
      // Up off the sofa before the first step.
      root.position.y = damp(root.position.y, 0, 12, dt)
      if (live.walking) root.rotation.y = dampAngle(root.rotation.y, live.yaw, 10, dt)
      syncShadow()
      if (live.arrived) {
        walk.done = true
        finish()
      }
      state.invalidate()
      return
    }

    // There: turn to face the room (or the group) and sit down, then rest.
    drive.speed = 0
    drive.mode = g.sits ? "seated" : "standing"
    if (reducedMotion) {
      root.position.set(g.end.x, g.restY, g.end.z)
      root.rotation.y = g.restYaw
      syncShadow()
      return
    }
    root.position.x = damp(root.position.x, g.end.x, 12, dt)
    root.position.z = damp(root.position.z, g.end.z, 12, dt)
    root.position.y = damp(root.position.y, g.restY, 8, dt)
    root.rotation.y = dampAngle(root.rotation.y, g.restYaw, 6, dt)
    syncShadow()
    const settling =
      Math.abs(root.position.y - g.restY) > 0.002 ||
      Math.abs(root.rotation.y - g.restYaw) > 0.003 ||
      Math.abs(root.position.x - g.end.x) > 0.002 ||
      Math.abs(root.position.z - g.end.z) > 0.002
    if (settling) state.invalidate()
  })

  const out = mode !== null
  const visiting = mode === "visit" && visit !== null && !reducedMotion
  const showChip = (mode === "lounge" || mode === "returning") && (!compact || selected)
  const chipY = visiting ? 1.62 : arrived && sits ? 1.15 : 1.22
  return (
    // dispose={null}: the geometry and materials are shared, so unmounting must not free them.
    <group ref={rootRef} dispose={null}>
      {out && (
        <>
          <mesh
            ref={shadowRef}
            geometry={GEO.disc}
            material={CONTACT_SHADOW_MAT}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[0.5 * FIGURE_SCALE, 0.5 * FIGURE_SCALE, 1]}
          />
          <group scale={FIGURE_SCALE}>
            <CharacterRig
              identity={identity}
              seed={seed}
              pose={!visiting && desk.state === "failed" ? "failed" : "idle"}
              animated={!reducedMotion}
              seated={false}
              walkRef={driveRef}
              carrying={visiting}
              cheerAt={visiting ? null : cheerAt}
              armExtra={visiting ? <CarriedPapers paperRef={paperRef} color={identity.mainColor} /> : undefined}
            />
          </group>
        </>
      )}
      <Billboard position={[0, chipY * FIGURE_SCALE, 0]}>
        <Html center transform={false} zIndexRange={[14, 0]}>
          {visiting && visit ? (
            <span
              ref={bubbleRef}
              data-testid={`visit3d-bubble-${visit.visit.runId}`}
              role="status"
              aria-label={`${label}: ${visitBubbleText(visit.visit)}`}
              className="pointer-events-none block max-w-56 select-none truncate whitespace-nowrap rounded-xl border border-accent bg-surface px-2 py-0.5 font-sans text-[11px] font-medium text-ink shadow-xs transition-opacity duration-150"
              style={{ opacity: 0 }}
            >
              {visitBubbleText(visit.visit)}
            </span>
          ) : showChip ? (
            // A quiet head chip rides on the figure (no collision shift, so it never drifts);
            // the full name shows on hover, focus, and when selected. On a phone canvas the
            // chips would overlap, so the room overlay carries the lounge names instead.
            <div className="group relative flex flex-col items-center">
              {chat && arrived && (
                <span
                  data-testid={`lounge-chat3d-${memberId}`}
                  data-visible={chat.visible ? "true" : "false"}
                  aria-hidden={chat.visible ? undefined : true}
                  aria-label={`${label} says: ${chat.line}`}
                  className="pointer-events-none absolute bottom-full mb-7 select-none whitespace-nowrap rounded-xl border border-line bg-surface px-2 py-0.5 font-sans text-[11px] text-ink shadow-xs"
                  style={{
                    opacity: chat.visible ? 1 : 0,
                    transition: `opacity ${chat.visible ? WAIT_BUBBLE_FADE_IN_MS : WAIT_BUBBLE_FADE_OUT_MS}ms ease-out`,
                  }}
                >
                  {chat.line}
                </span>
              )}
              <button
                type="button"
                data-testid={`desk3d-${memberId}`}
                data-whereabouts={mode === "returning" ? "returning" : "lounge"}
                aria-label={`${label}, ${stateLabel}, ${headingText(mode, arrived)}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelect(desk)
                }}
                className="rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  data-testid={`desk3d-label-${memberId}`}
                  data-selected={selected ? "true" : undefined}
                  title={label}
                  className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 bg-surface px-0.5 font-sans text-[9px] font-bold leading-none text-ink shadow-xs"
                  style={{ borderColor: identity.mainColor }}
                >
                  {monogram || "?"}
                </span>
              </button>
              <span
                data-testid={`lounge-name-${memberId}`}
                className={
                  "pointer-events-none absolute bottom-full mb-1 max-w-36 truncate whitespace-nowrap rounded-md border border-line bg-surface px-2 py-0.5 font-sans text-[12px] font-semibold text-ink shadow-xs group-focus-within:opacity-100 group-hover:opacity-100 " +
                  (selected ? "opacity-100" : "opacity-0")
                }
              >
                {label}
              </span>
            </div>
          ) : null}
        </Html>
      </Billboard>
    </group>
  )
}
