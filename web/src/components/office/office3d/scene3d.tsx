import * as Dialog from "@radix-ui/react-dialog"
import { Billboard, Edges, Html } from "@react-three/drei"
import type { GridHelper, Mesh } from "three"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { useQueryClient } from "@tanstack/react-query"
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react"
import { api } from "../../../api/client"
import type { ThemeChoice } from "../../../lib/theme"
import { onStreamEvent } from "../../../state/bus"
import { useOpenDirect } from "../../../state/direct"
import { qk } from "../../../state/keys"
import { replaceById } from "../../../state/merge"
import type { Approval, Channel, Department, Lane, Member, Message, Run, StreamEvent } from "../../../types"
import { AgentAvatar } from "../../agent-avatar"
import { WorkspaceNav } from "../../sidebar"
import { avatarState } from "../avatar"
import { DESK_H, DESK_W, layoutRoom, type PlacedZone, type Rect, type RoomArea, roomAreas, type Seat } from "../layout"
import {
  type AgentLink,
  agentLinks,
  deskWaitStage,
  type OfficeMoment,
  officeMoments,
  waitingSince,
  whereabouts,
  type WaitStage,
} from "../life"
import { ActivityFeed, OfficeHudControls, OfficeReplayBar, SteerBox, useOfficeHud } from "../hud"
import { DeskDetailPanel, deskMatchesLegend, Legend, type LegendKey, OfficeViewToggle, toggleLegendKey } from "../scene"
import { type DeskInfo, useOfficeDesks, useReducedMotion } from "../state"
import { ZoomControls } from "../zoom-controls"
import {
  createAnimationQueue,
  enqueueOfficeEvent,
  type HandoffAnimation,
  type MergeAnimation,
  type OfficeAnimationQueue,
  pruneAnimationQueue,
} from "./animations"
import { AwayFigure3D, type AwayMode, type VisitPlan } from "./away-figure"
import {
  CharacterSeatGroup,
  type IncomingVisit,
  InstancedDeskFurniture,
  LaneMeterStrip3D,
  seatWorldCoords,
  TaskBoard3D,
  type WaitBubbleState,
} from "./character-mesh"
import { CodeScreenDriver } from "./code-screen"
import { DESK_GEOM, SCALE_3D, toWorld } from "./coords"
import { cycleDeskIndex, isTypingTarget, mapOfficeKey } from "./input"
import {
  activeMentionIds,
  assignLoungeSlots,
  authorMap,
  type ChatTurn,
  chatTurn,
  DESK_LABEL_Y,
  type DeliveryVisit,
  deliveryVisits,
  gatherSlots,
  isGathering,
  lastMessageTimes,
  loungePath,
  LOUNGE_WALK_MAX_MS,
  MENTION_PULSE_MS,
  mentionRecordsFromEvent,
  mentionRecordsFromEvents,
  type MentionRecord,
  pathLength,
  placeLounge,
  type LoungeSlot,
  RAIN_CLOUD_MS,
  visitTimeline,
  waitAgeLabel,
  waitAgeText,
  waitBubbleVisible,
  waitVisual,
  walkSpeedFactor,
  type WorldRect,
} from "./life"
import { RoomOverlay } from "./overlay"
import {
  AgentLinkArc3D,
  ConfettiBurst3D,
  LoungeSet3D,
  ZoneAlarm3D,
  zoneWorldOf,
} from "./moments"
import { inLifeWindow, isContinuousPose, lifeSeconds, type SceneClock, WALK_SPEED_M_S } from "./motion"
import { SceneClockContext, seedFromId } from "./rig"
import { useCompactCanvas } from "./character-mesh"
import { directorLabelAnchor, zoneLabelAnchor, type NameLabelPlacement } from "./labels"
import {
  deriveCharacterIdentity,
  deriveCharacterPose,
  deriveLaneMeterBars,
  deriveTaskBoardNotes,
  deriveTimeOfDayLighting,
  type LaneMeterBar,
  type TaskBoardNote,
  type TimeOfDayLighting,
} from "./poses"
import { CameraRig, type LabelAnchor, LabelPlacement, NameLabelDriver } from "./view-rig"
import {
  areaCameraPose,
  defaultCameraPose,
  deskCameraPose,
  homeCameraPose,
  openingCameraPose,
  type CameraPose,
  type OrbitDelta,
} from "./camera"

export * from "./animations"
export * from "./poses"
export { SCALE_3D, toWorld } from "./coords"
export { defaultCameraPose } from "./camera"
export type { CameraPose } from "./camera"

export interface ScenePalette {
  canvas: string
  surface: string
  sidebar: string
  line: string
  ink: string
  faint: string
  accent: string
  accentSoft: string
  warn: string
  danger: string
  code: string
  deskTop: string
  deskBody: string
  chair: string
  directorTop: string
  // The room's own floor and walls, apart from the page tokens.
  floor: string
  wall: string
  hemiSky: string
  hemiGround: string
  keyLight: string
  hemiIntensity: number
  keyIntensity: number
}

export const OFFICE_MAX_DPR = 1.5

// Dark zone tints sit clearly above the dark floor, so the teams read as areas at night.
const ZONE_TINTS: Record<ThemeChoice, readonly string[]> = {
  light: ["#d5efe8", "#f4e4c8", "#d5e2f6", "#f4dbe6", "#d5f0e0"],
  dark: ["#2b544d", "#57492f", "#33496a", "#553a4d", "#2e5440"],
}

export const SCENE_PALETTES: Record<ThemeChoice, ScenePalette> = {
  light: {
    canvas: "#f7f9fa",
    surface: "#ffffff",
    sidebar: "#eef2f5",
    line: "#dfe6eb",
    ink: "#11181c",
    faint: "#576670",
    accent: "#0e7c74",
    accentSoft: "#dff3f0",
    warn: "#8a4b08",
    danger: "#b42318",
    code: "#eef2f5",
    deskTop: "#efe2d0",
    deskBody: "#c9ae90",
    chair: "#a67c52",
    directorTop: "#d7efe9",
    floor: "#f2f5f7",
    wall: "#e3e9ee",
    hemiSky: "#fffdf8",
    hemiGround: "#e7dfd4",
    keyLight: "#fff6ea",
    hemiIntensity: 1.35,
    keyIntensity: 1.15,
  },
  dark: {
    canvas: "#141c21",
    surface: "#1f2a32",
    sidebar: "#0f1417",
    line: "#33424d",
    ink: "#edf2f4",
    faint: "#84949e",
    accent: "#5cd6c8",
    accentSoft: "#153533",
    warn: "#f5b942",
    danger: "#f97066",
    code: "#0b0f12",
    // Lighter wood and a mid-grey floor: the room has to stand out from the dark page
    // and the furniture from the floor (the dark theme read as one murky block).
    deskTop: "#a08667",
    deskBody: "#6e5a48",
    chair: "#a3826a",
    directorTop: "#2f6a60",
    floor: "#465b68",
    wall: "#5f7787",
    hemiSky: "#d7e6f0",
    hemiGround: "#2a241e",
    keyLight: "#f4efe6",
    hemiIntensity: 1.55,
    keyIntensity: 1.3,
  },
}

export function isWebGLAvailable(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false
  if (typeof window.WebGLRenderingContext === "undefined") return false
  try {
    const canvas = document.createElement("canvas")
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl")
    return Boolean(gl)
  } catch {
    return false
  }
}

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden)
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden)
    document.addEventListener("visibilitychange", onChange)
    return () => document.removeEventListener("visibilitychange", onChange)
  }, [])
  return visible
}

// Opens the life beats in a still room: for a couple of seconds every few seconds the
// canvas draws so idle agents can look around, stretch and blink, then it stops again.
function LifeBeat({ active }: { active: boolean }) {
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      if (inLifeWindow(lifeSeconds())) invalidate()
    }, 400)
    return () => window.clearInterval(id)
  }, [active, invalidate])
  useFrame((state) => {
    if (active && inLifeWindow(lifeSeconds())) state.invalidate()
  })
  return null
}

interface OfficeProbe {
  frames: () => number
  frameTimes: () => number[]
  reset: () => void
  info: () => { calls: number; triangles: number; programs: number }
  meshes: () => number
}

// Dev-only measuring hook for Playwright: window.__office3d counts rendered frames and
// frame intervals, and reads the renderer's draw calls and the scene's mesh count.
function DevProbe() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const stats = useRef({ frames: 0, last: 0, times: [] as number[] })
  useEffect(() => {
    const host = window as unknown as { __office3d?: OfficeProbe }
    host.__office3d = {
      frames: () => stats.current.frames,
      frameTimes: () => [...stats.current.times],
      reset: () => {
        stats.current = { frames: 0, last: 0, times: [] }
      },
      info: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        programs: gl.info.programs?.length ?? 0,
      }),
      meshes: () => {
        let count = 0
        scene.traverse((object) => {
          if ((object as Mesh).isMesh) count += 1
        })
        return count
      },
    }
    return () => {
      delete host.__office3d
    }
  }, [gl, scene])
  useFrame(() => {
    const s = stats.current
    const t = performance.now()
    if (s.last > 0) s.times.push(t - s.last)
    if (s.times.length > 600) s.times.shift()
    s.last = t
    s.frames += 1
  })
  return null
}

function FloorName({
  id,
  position,
  placementsRef,
  testId,
  label,
  className,
  onClick,
}: {
  id: string
  position: [number, number, number]
  placementsRef: RefObject<Map<string, NameLabelPlacement>>
  testId: string
  label: string
  className: string
  onClick: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <group>
      <LabelPlacement id={id} placementsRef={placementsRef} targetRef={ref} />
      <Billboard position={position}>
        <Html center transform={false} zIndexRange={[5, 0]}>
          <button
            ref={ref}
            type="button"
            data-testid={testId}
            aria-label={`Zoom to ${label}`}
            onClick={onClick}
            className={className}
          >
            {label}
          </button>
        </Html>
      </Billboard>
    </group>
  )
}

function RoomWorld({
  width,
  height,
  zones,
  rug,
  seats,
  palette,
  theme,
  lighting,
  taskNotes,
  laneBars,
  visibleIds,
  mergesByMember,
  selectedId,
  focusedId,
  mentionIds,
  reducedMotion,
  overviewPose,
  destinationPose,
  moveToken,
  orbitNonce,
  orbitDeltaRef,
  onCameraMovingChange,
  onSelect,
  onOpenApproval,
  onFocusArea,
  lounge,
  loungeSlots,
  deskRects,
  moments,
  links,
  visits,
  now,
  waitByMember,
  waitBubbles,
  whereaboutsByMember,
  cheerByMember,
  returning,
  leaving,
  chat,
  onArrivedBack,
}: {
  width: number
  height: number
  zones: PlacedZone[]
  rug: Rect | null
  seats: Seat[]
  palette: ScenePalette
  theme: ThemeChoice
  lighting: TimeOfDayLighting
  taskNotes: TaskBoardNote[]
  laneBars: LaneMeterBar[]
  // The desks the legend shows. The others stay mounted, drawn as nothing.
  visibleIds: ReadonlySet<string>
  mergesByMember: ReadonlyMap<string, MergeAnimation>
  selectedId: string | null
  focusedId: string | null
  mentionIds: ReadonlySet<string>
  reducedMotion: boolean
  overviewPose: CameraPose
  destinationPose: CameraPose
  moveToken: number
  orbitNonce: number
  orbitDeltaRef: RefObject<OrbitDelta>
  onCameraMovingChange: (moving: boolean) => void
  onSelect: (desk: DeskInfo) => void
  onOpenApproval?: ((desk: DeskInfo) => void) | undefined
  onFocusArea: (area: RoomArea) => void
  lounge: ReturnType<typeof placeLounge>
  loungeSlots: ReadonlyMap<string, LoungeSlot>
  deskRects: readonly WorldRect[]
  moments: readonly OfficeMoment[]
  links: readonly AgentLink[]
  visits: readonly DeliveryVisit[]
  // Scene time, for the visits' timelines and the fresh-failure rain.
  now: number
  waitByMember: ReadonlyMap<string, WaitStage>
  waitBubbles: ReadonlyMap<string, WaitBubbleState>
  whereaboutsByMember: ReadonlyMap<string, "desk" | "lounge">
  // Scene time of each agent's latest verified run end, while it still counts as a moment.
  cheerByMember: ReadonlyMap<string, number>
  returning: ReadonlySet<string>
  // Agents that just left their desk for the lounge and walk there.
  leaving: ReadonlySet<string>
  // The lounge gathering's current line, or null when nobody is chatting.
  chat: ChatTurn | null
  onArrivedBack: (memberId: string) => void
}) {
  const compact = useCompactCanvas()
  // The desk under the pointer. Leaving waits a moment, so the pointer can cross from
  // the figure onto its chip without the chip closing in between.
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const unhoverTimer = useRef<number | null>(null)
  const handleHover = useCallback((memberId: string, on: boolean) => {
    if (unhoverTimer.current !== null) {
      window.clearTimeout(unhoverTimer.current)
      unhoverTimer.current = null
    }
    if (on) {
      setHoveredId(memberId)
      return
    }
    unhoverTimer.current = window.setTimeout(() => {
      unhoverTimer.current = null
      setHoveredId((prev) => (prev === memberId ? null : prev))
    }, 250)
  }, [])
  useEffect(
    () => () => {
      if (unhoverTimer.current !== null) window.clearTimeout(unhoverTimer.current)
    },
    [],
  )
  useEffect(() => {
    if (!hoveredId) return
    document.body.style.cursor = "pointer"
    return () => {
      document.body.style.cursor = ""
    }
  }, [hoveredId])
  const alarmAtByAgent = useMemo(() => {
    const map = new Map<string, number>()
    for (const moment of moments) {
      if (moment.kind !== "alarm") continue
      map.set(moment.agentId, Math.max(map.get(moment.agentId) ?? -Infinity, moment.at))
    }
    return map
  }, [moments])
  const loungeNames = useMemo(
    () =>
      seats
        .filter((seat) => whereaboutsByMember.get(seat.desk.member.id) === "lounge")
        .map((seat) => seat.desk.member.display_name.trim() || seat.desk.member.handle),
    [seats, whereaboutsByMember],
  )
  const floorW = width * SCALE_3D
  const floorD = height * SCALE_3D
  const wallH = 1.25
  const wallT = 0.22
  const gridSize = Math.ceil(Math.max(floorW, floorD))
  const gridDivisions = Math.max(12, Math.round(gridSize / 0.8))
  const placementsRef = useRef(new Map<string, NameLabelPlacement>())
  const gridRef = useRef<GridHelper>(null)
  const zoneTints = ZONE_TINTS[theme]

  useLayoutEffect(() => {
    const material = gridRef.current?.material
    const mats = Array.isArray(material) ? material : material ? [material] : []
    for (const mat of mats) {
      mat.transparent = true
      mat.opacity = 0.28
    }
  }, [gridSize, gridDivisions, palette.line])

  const seatsByMember = useMemo(() => {
    const map = new Map<string, Seat>()
    for (const seat of seats) {
      map.set(seat.desk.member.id, seat)
    }
    return map
  }, [seats])

  // Each visit's route from the delegate's chair to a spot beside the asker's chair, and
  // its timeline at the delegate's own walking pace.
  const visitPlans = useMemo(() => {
    const plans: (VisitPlan & { fromSeat: Seat; toSeat: Seat })[] = []
    for (const visit of visits) {
      const fromSeat = seatsByMember.get(visit.fromId)
      const toSeat = seatsByMember.get(visit.toId)
      if (!fromSeat || !toSeat) continue
      const a = seatWorldCoords(fromSeat, width, height)
      const b = seatWorldCoords(toSeat, width, height)
      const from = { x: a.x, z: a.z + a.chairOffsetZ }
      const ask = { x: b.x, z: b.z + b.chairOffsetZ }
      const side = Math.sign(from.x - ask.x) || 1
      // Beside the asker's chair, a figure's width clear of the sitter.
      const spot = { x: ask.x + side * 0.72 * b.scale, z: ask.z }
      const path = loungePath(from, spot, deskRects)
      const speed = WALK_SPEED_M_S * walkSpeedFactor(seedFromId(visit.fromId))
      plans.push({ visit, fromSeat, toSeat, path, timeline: visitTimeline(pathLength(path), speed), asker: { ...ask, scale: b.scale } })
    }
    return plans
  }, [visits, seatsByMember, width, height, deskRects])
  const liveVisits = useMemo(
    () => visitPlans.filter((plan) => now >= plan.visit.endedAt && now - plan.visit.endedAt < plan.timeline.end),
    [visitPlans, now],
  )

  // One visit at a time per delegate and per asker: the latest one wins.
  const visitByDelegate = useMemo(() => {
    const map = new Map<string, VisitPlan>()
    for (const plan of liveVisits) map.set(plan.visit.fromId, plan)
    return map
  }, [liveVisits])
  const visitByAsker = useMemo(() => {
    const map = new Map<string, IncomingVisit>()
    for (const plan of liveVisits) map.set(plan.visit.toId, { visit: plan.visit, timeline: plan.timeline })
    return map
  }, [liveVisits])

  // Agents out of their chair on a delivery visit. Under reduced motion nobody leaves
  // the desk for a visit: the asker's desk shows the answer, still.
  const walkingIds = useMemo(
    () => new Set<string>(reducedMotion ? [] : liveVisits.map((plan) => plan.visit.fromId)),
    [liveVisits, reducedMotion],
  )

  // Agents whose failure is fresh enough for the rain cloud.
  const rainByMember = useMemo(() => {
    const map = new Map<string, number>()
    for (const [agentId, at] of alarmAtByAgent) {
      if (now >= at && now - at < RAIN_CLOUD_MS) map.set(agentId, at)
    }
    return map
  }, [alarmAtByAgent, now])

  const chairOf = (memberId: string) => {
    const seat = seatsByMember.get(memberId)
    if (!seat) return null
    const coords = seatWorldCoords(seat, width, height)
    return { x: coords.x, y: 0.2, z: coords.z + coords.chairOffsetZ, scale: coords.scale }
  }

  const labelAnchors = useMemo(() => {
    // Lounge chips ride on their figures and never take part in label collision. Desk
    // chips only collide while they show: always for a wait or a failure, otherwise on
    // hover, focus or selection.
    const revealed = (seat: Seat) => {
      const id = seat.desk.member.id
      const state = seat.desk.state
      return state === "waiting_approval" || state === "failed" || id === selectedId || id === focusedId || id === hoveredId
    }
    const anchors: LabelAnchor[] = seats
      .filter(
        (seat) =>
          visibleIds.has(seat.desk.member.id) &&
          whereaboutsByMember.get(seat.desk.member.id) !== "lounge" &&
          revealed(seat),
      )
      .map((seat) => {
        const coords = seatWorldCoords(seat, width, height)
        // One pill, its bottom edge on the anchor: a wait or a failure makes it wider, a
        // quota note adds a second line.
        const wide = seat.desk.state === "waiting_approval" || seat.desk.state === "failed"
        const tall = seat.desk.state === "out_of_quota" || seat.desk.outOfQuota
        const halfH = tall ? 24 : 12
        return {
          id: seat.desk.member.id,
          x: coords.x,
          y: DESK_LABEL_Y * coords.scale,
          z: coords.z + coords.chairOffsetZ,
          halfW: wide ? 96 : 64,
          halfH,
          liftPx: halfH,
        }
      })
    for (const zone of zones) {
      const anchor = zoneLabelAnchor(toWorld(zone, width, height))
      anchors.push({ id: `zone-${zone.id}`, x: anchor.x, y: anchor.y, z: anchor.z, yield: true })
    }
    if (rug) {
      const anchor = directorLabelAnchor(toWorld(rug, width, height))
      anchors.push({ id: "zone-director", x: anchor.x, y: anchor.y, z: anchor.z, yield: true })
    }
    return anchors
  }, [seats, visibleIds, zones, rug, width, height, whereaboutsByMember, selectedId, focusedId, hoveredId])
  const visibleSeats = useMemo(() => seats.filter((seat) => visibleIds.has(seat.desk.member.id)), [seats, visibleIds])

  return (
    <group>
      {/* Soft fill plus the day/twilight/night key, so desks are not flat grey. */}
      <ambientLight color={lighting.keyLight} intensity={theme === "dark" ? 0.5 : 0.34} />
      <hemisphereLight
        args={[lighting.hemiSky, lighting.hemiGround, lighting.hemiIntensity * 0.72]}
        position={[0, 18, 0]}
      />
      {/* A warm lamp over the lounge corner; always mounted so toggling day and night never recompiles. */}
      <pointLight
        color="#ffcf9a"
        position={[lounge.x, 1.7, lounge.z]}
        intensity={lighting.deskLamps ? 5 : 0}
        distance={5}
        decay={2}
      />
      {/* One key light and no shadow map: desks and figures stand on baked contact discs. */}
      <directionalLight color={lighting.keyLight} position={lighting.sunPosition} intensity={lighting.keyIntensity} />

      {/* Lighter floor from the canvas token with a subtle grid */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[floorW, floorD]} />
        <meshStandardMaterial color={palette.floor} roughness={0.92} />
      </mesh>
      <gridHelper
        ref={gridRef}
        args={[gridSize, gridDivisions, palette.line, palette.line]}
        position={[0, -0.01, 0]}
      />

      {/* Low back and side walls */}
      <mesh position={[0, wallH / 2, -floorD / 2 + wallT / 2]}>
        <boxGeometry args={[floorW, wallH, wallT]} />
        <meshStandardMaterial color={palette.wall} roughness={0.85} />
        <Edges threshold={15} color={palette.line} />
      </mesh>
      <mesh position={[-floorW / 2 + wallT / 2, wallH * 0.45, 0]}>
        <boxGeometry args={[wallT, wallH * 0.9, floorD]} />
        <meshStandardMaterial color={palette.wall} roughness={0.85} />
        <Edges threshold={15} color={palette.line} />
      </mesh>
      <mesh position={[floorW / 2 - wallT / 2, wallH * 0.45, 0]}>
        <boxGeometry args={[wallT, wallH * 0.9, floorD]} />
        <meshStandardMaterial color={palette.wall} roughness={0.85} />
        <Edges threshold={15} color={palette.line} />
      </mesh>
      {/* Two simple windows and a baseboard so the room is not an empty box. */}
      {[-0.28, 0.28].map((side) => (
        <mesh key={side} position={[floorW * side, wallH * 0.62, -floorD / 2 + wallT + 0.02]}>
          <boxGeometry args={[Math.min(1.6, floorW * 0.18), 0.62, 0.04]} />
          <meshStandardMaterial
            color={lighting.windowGlow}
            emissive={lighting.windowGlow}
            emissiveIntensity={0.18}
            roughness={0.45}
          />
        </mesh>
      ))}
      <mesh position={[0, 0.04, -floorD / 2 + wallT + 0.01]}>
        <boxGeometry args={[floorW - wallT * 2, 0.08, 0.06]} />
        <meshStandardMaterial color={palette.deskBody} roughness={0.8} />
      </mesh>

      {/* Back wall task board with one sticky note per active run */}
      <TaskBoard3D notes={taskNotes} floorD={floorD} wallT={wallT} palette={palette} />

      {/* Side wall lane meter strip with one bar per lane in its health color */}
      <LaneMeterStrip3D bars={laneBars} floorW={floorW} wallT={wallT} palette={palette} />

      {/* Subtle team zones on the floor. Names sit low and hide when a desk label would cover them. */}
      {zones.map((zone, index) => {
        const zWorld = toWorld(zone, width, height)
        const zoneLabel = zoneLabelAnchor(zWorld)
        const tint = zoneTints[index % zoneTints.length] ?? palette.surface
        return (
          <group key={zone.id}>
            <mesh position={[zWorld.x, 0.005, zWorld.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[zWorld.w, zWorld.d]} />
              <meshStandardMaterial color={tint} roughness={0.94} />
            </mesh>
            {zone.pods.map((pod) => {
              const pWorld = toWorld(pod, width, height)
              return (
                <mesh
                  key={`${pod.x}-${pod.y}`}
                  position={[pWorld.x, 0.009, pWorld.z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <planeGeometry args={[pWorld.w * 0.96, pWorld.d * 0.96]} />
                  <meshStandardMaterial color={palette.surface} roughness={0.9} transparent opacity={0.55} />
                </mesh>
              )
            })}
            <FloorName
              id={`zone-${zone.id}`}
              position={[zoneLabel.x, zoneLabel.y, zoneLabel.z]}
              placementsRef={placementsRef}
              testId={`zone3d-label-${zone.id}`}
              label={zone.label}
              className="cursor-pointer select-none whitespace-nowrap rounded-md bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted shadow-xs hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => onFocusArea({ id: zone.id, label: zone.label, x: zone.x, y: zone.y, w: zone.w, h: zone.h })}
            />
          </group>
        )
      })}

      {/* Director rug */}
      {rug && (() => {
        const rWorld = toWorld(rug, width, height)
        const rugLabel = directorLabelAnchor(rWorld)
        return (
          <group>
            <mesh position={[rWorld.x, 0.008, rWorld.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[rWorld.w, rWorld.d]} />
              <meshStandardMaterial color={palette.accentSoft} roughness={0.88} />
            </mesh>
            <FloorName
              id="zone-director"
              position={[rugLabel.x, rugLabel.y, rugLabel.z]}
              placementsRef={placementsRef}
              testId="zone3d-label-director"
              label="Director"
              className="cursor-pointer select-none whitespace-nowrap rounded-md bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-accent shadow-xs hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => onFocusArea({ id: "director", label: "Director", ...rug })}
            />
          </group>
        )
      })()}

      {/* Instanced static desk, monitor, and office chair geometry */}
      <InstancedDeskFurniture
        seats={visibleSeats}
        roomWidth={width}
        roomHeight={height}
        palette={palette}
        theme={theme}
        lampsOn={lighting.deskLamps}
      />

      <LoungeSet3D layout={lounge} palette={palette} compactNames={compact ? loungeNames : undefined} />

      {/* One beacon per agent with a failure, timed from its latest failure. */}
      {[...alarmAtByAgent].map(
        ([agentId, startedAt]) => {
          const chair = chairOf(agentId)
          if (!chair) return null
          const zone = zoneWorldOf(zones, width, height, chair) ?? {
            id: "director",
            x: 0,
            z: 0,
            w: 3,
            d: 2,
          }
          if (rug && zone.id === "director") {
            const rWorld = toWorld(rug, width, height)
            return (
              <ZoneAlarm3D
                key={`alarm-${agentId}`}
                zone={rWorld}
                palette={palette}
                reducedMotion={reducedMotion}
                startedAt={startedAt}
              />
            )
          }
          return (
            <ZoneAlarm3D
              key={`alarm-${agentId}`}
              zone={zone}
              palette={palette}
              reducedMotion={reducedMotion}
              startedAt={startedAt}
            />
          )
        },
      )}

      {moments
        .filter((moment) => moment.kind === "celebrate")
        .map((moment, _, list) => {
          const chair = chairOf(moment.agentId)
          const zone = chair ? zoneWorldOf(zones, width, height, chair) : null
          const origin: [number, number, number] = zone
            ? [zone.x, 1.35, zone.z]
            : chair
              ? [chair.x, 1.35, chair.z]
              : [0, 1.35, 0]
          return (
            <ConfettiBurst3D
              key={moment.runId}
              origin={origin}
              startedAt={moment.at}
              reducedMotion={reducedMotion}
              bursts={list.length}
            />
          )
        })}

      {links.map((link) => {
        const from = chairOf(link.fromId)
        const to = chairOf(link.toId)
        if (!from || !to) return null
        return (
          <AgentLinkArc3D
            key={link.runId}
            from={[from.x, 0.25, from.z]}
            to={[to.x, 0.25, to.z]}
            palette={palette}
            active={link.active}
          />
        )
      })}

      {/* Characters seated at desks. Every desk stays mounted, hidden ones included, so
          no label's Html root is ever torn down in the middle of a render. */}
      {seats.map((seat) => {
        const memberId = seat.desk.member.id
        const stage = waitByMember.get(memberId)
        const loc = whereaboutsByMember.get(memberId) ?? "desk"
        return (
          <CharacterSeatGroup
            key={memberId}
            hidden={!visibleIds.has(memberId)}
            incomingVisit={visitByAsker.get(memberId) ?? null}
            seat={seat}
            roomWidth={width}
            roomHeight={height}
            palette={palette}
            theme={theme}
            selected={selectedId === memberId}
            focused={focusedId === memberId}
            mentioned={mentionIds.has(memberId)}
            placementsRef={placementsRef}
            reducedMotion={reducedMotion}
            walkingOut={walkingIds.has(memberId)}
            mergeAnim={mergesByMember.get(memberId) ?? null}
            onSelect={onSelect}
            onOpenApproval={onOpenApproval}
            waitStage={stage}
            cheerAt={cheerByMember.get(memberId) ?? null}
            monitorsLit={lighting.monitorsLit}
            seating={loc === "desk" && returning.has(memberId) ? "returning" : loc}
            hovered={hoveredId === memberId}
            onHover={handleHover}
            waitBubble={waitBubbles.get(memberId) ?? null}
            rainAt={rainByMember.get(memberId) ?? null}
          />
        )
      })}

      {/* Each agent away from its chair: to and in the lounge, walking back, or out on a
          delivery visit (results go back by a visit: the delegate walks over with the
          papers). One per desk, mounted for the life of the desk. */}
      {seats.map((seat) => {
        const memberId = seat.desk.member.id
        const loc = whereaboutsByMember.get(memberId) ?? "desk"
        const visit = reducedMotion ? undefined : visitByDelegate.get(memberId)
        const mode: AwayMode = !visibleIds.has(memberId)
          ? null
          : loc === "lounge"
            ? "lounge"
            : returning.has(memberId)
              ? "returning"
              : visit
                ? "visit"
                : null
        const coords = seatWorldCoords(seat, width, height)
        const slot = mode === "lounge" || mode === "returning" ? (loungeSlots.get(memberId) ?? lounge.slots[0] ?? null) : null
        return (
          <AwayFigure3D
            key={`away-${memberId}`}
            mode={mode}
            identity={deriveCharacterIdentity(seat.desk, theme)}
            memberId={memberId}
            label={seat.desk.member.display_name.trim() || seat.desk.member.handle}
            monogram={seat.desk.monogram}
            stateLabel={seat.desk.stateLabel}
            desk={seat.desk}
            onSelect={onSelect}
            selected={selectedId === memberId}
            chair={{ x: coords.x, z: coords.z + coords.chairOffsetZ }}
            chairYaw={coords.facingYaw}
            slot={slot}
            walkIn={leaving.has(memberId)}
            visit={mode === "visit" ? (visit ?? null) : null}
            chat={mode === "lounge" && !compact && chat?.speakerId === memberId ? chat : null}
            cheerAt={cheerByMember.get(memberId) ?? null}
            desks={deskRects}
            reducedMotion={reducedMotion}
            onArrived={onArrivedBack}
          />
        )
      })}

      <NameLabelDriver anchors={labelAnchors} placementsRef={placementsRef} />
      <CameraRig
        overview={overviewPose}
        destination={destinationPose}
        moveToken={moveToken}
        orbitNonce={orbitNonce}
        reducedMotion={reducedMotion}
        orbitDeltaRef={orbitDeltaRef}
        onMovingChange={onCameraMovingChange}
      />
    </group>
  )
}

export interface Office3DSceneProps {
  desks: DeskInfo[]
  channels: Channel[]
  lanes?: readonly Lane[] | undefined
  runs?: readonly Run[] | undefined
  departments?: readonly Department[]
  events?: readonly StreamEvent[] | undefined
  messages?: readonly Message[] | undefined
  authors?: ReadonlyMap<string, string> | undefined
  // Trigger message bodies by message id, for what a delivery visit brings.
  titles?: ReadonlyMap<string, string> | undefined
  lastMessageAtByMember?: ReadonlyMap<string, number> | undefined
  now: number
  // Wall-clock page time. During a replay `now` is the replayed moment while this stays
  // live; stream animations (handoff walks, merge pops) are stamped and pruned in it.
  liveNow?: number | undefined
  theme?: ThemeChoice
  reducedMotion?: boolean
  webglAvailable?: boolean
  initialSelectedId?: string
  // A desk the page asks to open (feed, shortcuts); the nonce repeats a request.
  selectRequest?: { id: string | null; nonce: number } | undefined
  onSelectedChange?: ((id: string | null) => void) | undefined
  // Bumped by the page to show the whole room, for the F shortcut.
  fitRequest?: number | undefined
  renderDeskExtra?: ((desk: DeskInfo) => ReactNode) | undefined
  onOpenApproval?: (desk: DeskInfo) => void
  onResolveApproval?: (approval: Approval, option: string, commitMessage?: string) => void | Promise<unknown>
  onMessage?: (member: Member) => void
}

export function Office3DScene({
  desks,
  channels,
  lanes: lanesProp,
  runs: runsProp,
  departments,
  events: eventsProp,
  messages: messagesProp,
  authors: authorsProp,
  titles,
  lastMessageAtByMember: lastMessageAtProp,
  now,
  liveNow: liveNowProp,
  theme = "light",
  reducedMotion = false,
  webglAvailable: webglProp,
  initialSelectedId,
  selectRequest,
  onSelectedChange,
  fitRequest,
  renderDeskExtra,
  onOpenApproval,
  onResolveApproval,
  onMessage,
}: Office3DSceneProps) {
  const [selectedId, setOwnSelectedId] = useState<string | null>(initialSelectedId ?? null)
  const setSelectedId = (id: string | null) => {
    setOwnSelectedId(id)
    onSelectedChange?.(id)
  }
  const [focusedId, setFocusedId] = useState<string | null>(initialSelectedId ?? null)
  const [cameraTargetId, setCameraTargetId] = useState<string | null>(initialSelectedId ?? null)
  const [cameraArea, setCameraArea] = useState<RoomArea | null>(null)
  // With no desk or area in focus the camera rests on the close home view, or on the
  // whole room after Fit all.
  const [restView, setRestView] = useState<"home" | "fit">("home")
  const [canvasAspect, setCanvasAspect] = useState(1.6)
  const canvasAspectRef = useRef(1.6)
  const [moveToken, setMoveToken] = useState(0)
  const [cameraMoving, setCameraMoving] = useState(false)
  const [legendOn, setLegendOn] = useState<LegendKey[]>([])
  const legendActive = useMemo(() => new Set(legendOn), [legendOn])
  const [orbitNonce, setOrbitNonce] = useState(0)
  const [streamQueue, setStreamQueue] = useState<OfficeAnimationQueue>(() => createAnimationQueue())
  const [liveMentions, setLiveMentions] = useState<MentionRecord[]>([])
  const orbitDeltaRef = useRef<OrbitDelta>({ yaw: 0, pitch: 0, radiusDelta: 0 })
  const pageVisible = useDocumentVisible()
  const surfaceRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  const members = useMemo(() => desks.map((d) => d.member), [desks])
  const runs = useMemo(
    () =>
      runsProp ??
      desks
        .map((d) => d.currentRun)
        .filter((r): r is Run => r !== null),
    [runsProp, desks],
  )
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

  const latestContextRef = useRef({ members, runs, now })
  useEffect(() => {
    latestContextRef.current = { members, runs, now }
  }, [members, runs, now])

  useEffect(() => {
    return onStreamEvent((event) => {
      const ctx = latestContextRef.current
      const stamped = mentionRecordsFromEvent(event, ctx.members, Date.now())
      setStreamQueue((prev) => enqueueOfficeEvent(prev, event, { ...ctx, now: Date.now() }))
      if (stamped.length === 0) return
      setLiveMentions((prev) => {
        const cutoff = Date.now() - MENTION_PULSE_MS
        return [...prev.filter((item) => item.at > cutoff), ...stamped].slice(-80)
      })
    })
  }, [])

  // Stream animations live in wall time: they are stamped with Date.now() when the event
  // arrives, so they are pruned and sampled with the live clock, never the replay clock.
  // A replay shows the office as it was, so it shows none of today's live walks.
  const liveNow = liveNowProp ?? now
  const replaying = liveNow !== now
  const activeQueue = useMemo(() => {
    if (replaying) return createAnimationQueue()
    let q = pruneAnimationQueue(streamQueue, liveNow)
    if (eventsProp) {
      for (const ev of eventsProp) {
        q = enqueueOfficeEvent(q, ev, { members, runs, now: liveNow })
      }
    }
    return pruneAnimationQueue(q, liveNow)
  }, [replaying, streamQueue, eventsProp, members, runs, liveNow])

  const handoffs = useMemo(
    () => activeQueue.items.filter((item): item is HandoffAnimation => item.kind === "handoff"),
    [activeQueue],
  )
  const mergesByMember = useMemo(() => {
    const map = new Map<string, MergeAnimation>()
    for (const item of activeQueue.items) {
      if (item.kind === "merge") {
        map.set(item.memberId, item)
      }
    }
    return map
  }, [activeQueue])

  const selectedDesk = desks.find((desk) => desk.member.id === selectedId) ?? null
  const webglAvailable = useMemo(() => webglProp ?? isWebGLAvailable(), [webglProp])
  const room = useMemo(() => layoutRoom(desks, { departments }), [desks, departments])
  const deskRects = useMemo<WorldRect[]>(
    () =>
      room.seats.map((seat) =>
        toWorld(
          { x: seat.x, y: seat.y, w: DESK_W * seat.scale, h: DESK_H * seat.scale },
          room.width,
          room.height,
        ),
      ),
    [room],
  )
  const lounge = useMemo(
    () => placeLounge(room.width * SCALE_3D, room.height * SCALE_3D, deskRects),
    [room.width, room.height, deskRects],
  )
  // Fit all: the whole room. Home: the desks edge to edge with the lounge's middle, close,
  // the view on load. On a phone held upright both look along the room's long side.
  const overviewPose = useMemo(() => defaultCameraPose(room.width, room.height, canvasAspect), [room.width, room.height, canvasAspect])
  const homePose = useMemo(() => {
    if (room.seats.length === 0) return overviewPose
    // What is drawn of each desk: the desk top's width, from the chair back to the far edge.
    const g = DESK_GEOM
    const extents = room.seats.map((seat) => {
      const c = seatWorldCoords(seat, room.width, room.height)
      const back = c.z + (g.chairZ + g.backZ - g.backT / 2) * c.scale * c.zSign
      const far = c.z + (g.offsetZ + g.d / 2) * c.scale * c.zSign
      return { minX: c.x - (g.w / 2) * c.scale, maxX: c.x + (g.w / 2) * c.scale, minZ: Math.min(back, far), maxZ: Math.max(back, far) }
    })
    const bounds = {
      minX: Math.min(...extents.map((e) => e.minX)),
      maxX: Math.max(...extents.map((e) => e.maxX)),
      minZ: Math.min(...extents.map((e) => e.minZ)),
      maxZ: Math.max(...extents.map((e) => e.maxZ)),
    }
    return homeCameraPose(bounds, overviewPose, canvasAspect, { x: lounge.x, z: lounge.z })
  }, [room, lounge, overviewPose, canvasAspect])
  const restPose = restView === "fit" ? overviewPose : homePose
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame || typeof ResizeObserver === "undefined") return
    const measure = () => {
      if (frame.clientWidth <= 0 || frame.clientHeight <= 0) return
      const next = frame.clientWidth / frame.clientHeight
      if (Math.abs(canvasAspectRef.current - next) < 0.01) return
      canvasAspectRef.current = next
      setCanvasAspect(next)
      setMoveToken((token) => token + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [webglAvailable, desks.length])
  const areas = useMemo(() => roomAreas(room), [room])
  const destinationPose = useMemo(() => {
    if (cameraArea && !cameraTargetId) {
      return areaCameraPose(toWorld(cameraArea, room.width, room.height), overviewPose, canvasAspect)
    }
    if (!cameraTargetId) return restPose
    const seat = room.seats.find((item) => item.desk.member.id === cameraTargetId)
    if (!seat) return restPose
    const coords = seatWorldCoords(seat, room.width, room.height)
    return deskCameraPose({ x: coords.x, z: coords.z, facing: seat.facing, scale: coords.scale })
  }, [cameraTargetId, cameraArea, canvasAspect, overviewPose, restPose, room])
  const openingPose = useMemo(
    () => openingCameraPose(homePose, reducedMotion),
    [homePose, reducedMotion],
  )
  const palette = SCENE_PALETTES[theme]
  const lighting = useMemo(() => deriveTimeOfDayLighting(now, theme), [now, theme])
  const taskNotes = useMemo(() => deriveTaskBoardNotes(desks), [desks])
  const laneBars = useMemo(() => deriveLaneMeterBars(lanes, theme), [lanes, theme])
  const propMentions = useMemo(
    () => (eventsProp ? mentionRecordsFromEvents(eventsProp, members) : []),
    [eventsProp, members],
  )
  const mentionIds = useMemo(() => {
    const ids = new Set(activeMentionIds(propMentions, now))
    for (const id of activeMentionIds(liveMentions, now)) ids.add(id)
    return ids
  }, [propMentions, liveMentions, now])

  const authors = useMemo(
    () => authorsProp ?? authorMap(messagesProp ?? []),
    [authorsProp, messagesProp],
  )
  const lastMessageAtByMember = useMemo(
    () => lastMessageAtProp ?? lastMessageTimes(messagesProp ?? []),
    [lastMessageAtProp, messagesProp],
  )
  const whereaboutsByMember = useMemo(() => {
    const map = new Map<string, "desk" | "lounge">()
    for (const desk of desks) {
      map.set(desk.member.id, whereabouts(desk, now, lastMessageAtByMember.get(desk.member.id)))
    }
    return map
  }, [desks, now, lastMessageAtByMember])
  const waitByMember = useMemo(() => {
    const map = new Map<string, WaitStage>()
    for (const desk of desks) {
      const stage = deskWaitStage(desk, now)
      if (stage) map.set(desk.member.id, stage)
    }
    return map
  }, [desks, now])
  const moments = useMemo(() => officeMoments(runs, now), [runs, now])
  const links = useMemo(() => agentLinks(runs, authors, now), [runs, authors, now])
  const visits = useMemo(() => deliveryVisits(runs, authors, now, titles), [runs, authors, now, titles])
  const loungeIds = useMemo(
    () => desks.filter((desk) => whereaboutsByMember.get(desk.member.id) === "lounge").map((desk) => desk.member.id),
    [desks, whereaboutsByMember],
  )
  // Two to four in the lounge gather round the table; one alone or a crowd use the sofa.
  const gathering = isGathering(loungeIds.length)
  const loungeSlots = useMemo(
    () => (gathering ? gatherSlots(loungeIds, lounge, deskRects) : assignLoungeSlots(loungeIds, lounge)),
    [gathering, loungeIds, lounge, deskRects],
  )
  const chat = useMemo(
    () => (gathering && !reducedMotion ? chatTurn(loungeIds, now) : null),
    [gathering, reducedMotion, loungeIds, now],
  )
  // "waiting 3 min" over each waiting desk. The text only changes when the minute does.
  const waitBubbles = useMemo(() => {
    const map = new Map<string, WaitBubbleState>()
    for (const desk of desks) {
      if (desk.state !== "waiting_approval") continue
      const since = waitingSince(desk)
      if (since === undefined) continue
      const age = now - since
      map.set(desk.member.id, {
        text: waitAgeText(age),
        age: waitAgeLabel(age),
        visible: waitBubbleVisible(age, seedFromId(desk.member.id)),
      })
    }
    return map
  }, [desks, now])
  const slotCacheRef = useRef(loungeSlots)
  if (loungeSlots.size > 0) {
    slotCacheRef.current = new Map([...slotCacheRef.current, ...loungeSlots])
  }
  // The latest verified run end per agent, for the hop and the cheer.
  const cheerByMember = useMemo(() => {
    const map = new Map<string, number>()
    for (const moment of moments) {
      if (moment.kind !== "celebrate") continue
      map.set(moment.agentId, Math.max(map.get(moment.agentId) ?? -Infinity, moment.at))
    }
    return map
  }, [moments])
  const whereaboutsKey = useMemo(
    () => [...whereaboutsByMember.entries()].map(([id, loc]) => `${id}:${loc}`).join("|"),
    [whereaboutsByMember],
  )
  // Who is walking back to the desk. Set during render when whereabouts change, ended by
  // the walker when it reaches the chair, and bounded by LOUNGE_WALK_MAX_MS of scene time
  // in case it never does. When the clock goes back (a replay scrub) nobody walks: the
  // office just shows where everyone was.
  const [seenWhere, setSeenWhere] = useState({ key: whereaboutsKey, map: whereaboutsByMember, at: now })
  const [returnUntil, setReturnUntil] = useState<ReadonlyMap<string, number>>(() => new Map())
  // Who just left the desk for the lounge, so the figure walks over instead of appearing there.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set())
  if (now < seenWhere.at) {
    setSeenWhere({ key: whereaboutsKey, map: whereaboutsByMember, at: now })
    if (returnUntil.size > 0) setReturnUntil(new Map())
    if (leaving.size > 0) setLeaving(new Set())
  } else if (seenWhere.key !== whereaboutsKey) {
    const prev = seenWhere.map
    setSeenWhere({ key: whereaboutsKey, map: whereaboutsByMember, at: now })
    const next = new Map<string, number>()
    const away = new Set<string>()
    if (!reducedMotion) {
      for (const [id, loc] of whereaboutsByMember) {
        if (prev.get(id) === "lounge" && loc === "desk") next.set(id, now + LOUNGE_WALK_MAX_MS)
        if (prev.get(id) === "desk" && loc === "lounge") away.add(id)
      }
    }
    setReturnUntil(next)
    setLeaving(away)
  }
  const returning = useMemo(
    () =>
      new Set(
        [...returnUntil]
          .filter(([, until]) => until > now && until - now <= LOUNGE_WALK_MAX_MS)
          .map(([id]) => id),
      ),
    [returnUntil, now],
  )
  const handleArrivedBack = useCallback((memberId: string) => {
    setReturnUntil((prev) => {
      if (!prev.has(memberId)) return prev
      const next = new Map(prev)
      next.delete(memberId)
      return next
    })
  }, [])

  const hasWorkingScreens = desks.some((desk) => desk.state === "working")
  // Only poses that move all the time keep the loop running: typing, a waving hand.
  // Idle, failed, dozing and done agents are still between life beats.
  const hasMotion = desks.some((desk) => {
    if (whereaboutsByMember.get(desk.member.id) === "lounge") return false
    const pose = deriveCharacterPose(desk, { reducedMotion })
    return pose.seated && isContinuousPose(pose.pose, waitVisual(waitByMember.get(desk.member.id), reducedMotion))
  })
  // A cheer and the confetti last about two seconds; the banner stays, still.
  const freshCelebration = moments.some(
    (moment) => moment.kind === "celebrate" && now >= moment.at && now - moment.at < 2500,
  )
  // Visits, the rain cloud and lounge walks ask for their own frames while they move
  // and stop when they are done, so they do not hold the loop open here. A queued
  // handoff no longer walks (the delivery visit replaced the walker), so only merge pops
  // count.
  const hasLife =
    !reducedMotion &&
    (hasMotion ||
      mergesByMember.size > 0 ||
      mentionIds.size > 0 ||
      cameraMoving ||
      freshCelebration ||
      returning.size > 0)
  const frameloop = !pageVisible ? "never" : hasLife ? "always" : "demand"
  // The page clock for effects inside the canvas, stamped after each render.
  const sceneClockRef = useRef<SceneClock>({ now, at: 0 })
  useLayoutEffect(() => {
    sceneClockRef.current = { now, at: performance.now() }
  }, [now])
  const visibleSeats = useMemo(
    () => room.seats.filter((seat) => deskMatchesLegend(seat.desk, legendActive)),
    [room.seats, legendActive],
  )
  const visibleIds = useMemo(() => new Set(visibleSeats.map((seat) => seat.desk.member.id)), [visibleSeats])

  const focusDesk = (memberId: string) => {
    setFocusedId(memberId)
    setCameraTargetId(memberId)
    setCameraArea(null)
    setMoveToken((token) => token + 1)
  }

  // Back to the resting view: "home" (close, as on load) or "fit" (the whole room).
  const showOverview = (view: "home" | "fit" = "fit") => {
    setFocusedId(null)
    setCameraTargetId(null)
    setCameraArea(null)
    setRestView(view)
    setMoveToken((token) => token + 1)
  }

  // Glide to frame a zone or the Director rug with the camera rig's usual easing.
  const focusArea = (area: RoomArea) => {
    setFocusedId(null)
    setCameraTargetId(null)
    setCameraArea(area)
    const canvas = frameRef.current ?? surfaceRef.current
    if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      setCanvasAspect(canvas.clientWidth / canvas.clientHeight)
    }
    setMoveToken((token) => token + 1)
  }

  // Close the side panel and give focus back to what opened it, else the 3D surface.
  const closePanel = () => {
    setSelectedId(null)
    const back = returnFocusRef.current
    returnFocusRef.current = null
    const target = back && back.isConnected ? back : surfaceRef.current
    target?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!webglAvailable || desks.length === 0) {
      if (!selectedDesk) return
      function onEscape(event: KeyboardEvent) {
        if (event.key !== "Escape") return
        if (isTypingTarget(event.target)) return
        closePanel()
      }
      window.addEventListener("keydown", onEscape)
      return () => window.removeEventListener("keydown", onEscape)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return
      const inPanel = event.target instanceof HTMLElement && Boolean(event.target.closest("aside"))
      if (inPanel && event.key !== "Escape") return
      if ((event.key === "Enter" || event.key === " ") && !inPanel && focusedId) {
        const onControl = event.target instanceof HTMLElement && Boolean(event.target.closest("button, a, [role=button]"))
        const seat = room.seats.find((item) => item.desk.member.id === focusedId)
        if (seat && !onControl && !event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault()
          handleSelect(seat.desk)
          return
        }
      }
      const action = mapOfficeKey(event)
      if (!action) return
      if (action.type === "reset") {
        if (selectedDesk) closePanel()
        else setSelectedId(null)
        showOverview("home")
        return
      }
      if (inPanel) return
      if (action.type === "orbit") {
        event.preventDefault()
        orbitDeltaRef.current.yaw += action.yaw
        orbitDeltaRef.current.pitch += action.pitch
        setOrbitNonce((nonce) => nonce + 1)
        return
      }
      if (action.type === "zoom") {
        event.preventDefault()
        orbitDeltaRef.current.radiusDelta += action.radiusDelta
        setOrbitNonce((nonce) => nonce + 1)
        return
      }
      event.preventDefault()
      const index = visibleSeats.findIndex((seat) => seat.desk.member.id === focusedId)
      const next = cycleDeskIndex(visibleSeats.length, index, action.delta)
      const seat = visibleSeats[next]
      if (seat) focusDesk(seat.desk.member.id)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
    // handleSelect and closePanel only touch state setters and refs, so a stale copy is safe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglAvailable, desks.length, selectedDesk, visibleSeats, focusedId])

  function handleSelect(desk: DeskInfo) {
    const active = document.activeElement
    if (selectedId === null && active instanceof HTMLElement && active !== document.body) {
      returnFocusRef.current = active
    }
    setSelectedId(desk.member.id)
    focusDesk(desk.member.id)
  }

  // Requests from the page move the camera, an outside system, so they run as effects.
  const requestSeen = useRef(selectRequest?.nonce)
  useEffect(() => {
    if (!selectRequest || selectRequest.nonce === requestSeen.current) return
    requestSeen.current = selectRequest.nonce
    const desk = selectRequest.id ? desks.find((item) => item.member.id === selectRequest.id) : undefined
    const apply = desk ? () => handleSelect(desk) : closePanel
    apply()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectRequest])
  const fitSeen = useRef(fitRequest)
  useEffect(() => {
    if (fitRequest === undefined || fitRequest === fitSeen.current) return
    fitSeen.current = fitRequest
    showOverview("fit")
  }, [fitRequest])

  function handleApproval(desk: DeskInfo) {
    setSelectedId(desk.member.id)
    focusDesk(desk.member.id)
    onOpenApproval?.(desk)
  }

  function handleResetView() {
    showOverview("home")
  }

  // The text layer: a bar above the canvas, or a block above the 2D fallback (open there,
  // as it is the only view).
  const roomOverlay = (placement: "bar" | "block") => (
    <RoomOverlay
      placement={placement}
      defaultOpen={placement === "block"}
      members={members}
      desks={desks}
      taskNotes={taskNotes}
      laneBars={laneBars}
      handoffs={handoffs}
      loungeIds={loungeIds}
      gathering={gathering}
      waitByMember={waitByMember}
      moments={moments}
      links={links}
      visits={visits}
      period={lighting.period}
      onSelect={handleSelect}
      onResetView={handleResetView}
    />
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-x-hidden">
      {/* No padding on a phone: the room takes the full width. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 sm:p-2">
        {desks.length === 0 ? (
          <p className="py-12 text-center text-[13px] text-muted">No workspace members yet.</p>
        ) : !webglAvailable ? (
          <>
          <div className="px-2 pt-2 sm:p-0">{roomOverlay("block")}</div>
          <div
            data-testid="office3d-fallback"
            role="status"
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-canvas p-6 text-center"
          >
            <p className="text-[14px] font-medium text-ink">
              3D view is unavailable because WebGL could not be initialized on this device.
            </p>
            <p className="max-w-md text-[12px] text-muted">
              Switch to the 2D floor plan, or select a desk below to inspect its lane, health, and active run.
            </p>
            {room.zones.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-faint">
                {room.zones.map((zone) => (
                  <span key={zone.id} data-testid={`fallback-zone-${zone.id}`}>
                    {zone.label}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              {visibleSeats.map((seat) => {
                const identity = deriveCharacterIdentity(seat.desk, theme)
                const pose = deriveCharacterPose(seat.desk, { reducedMotion })
                const mergeAnim = mergesByMember.get(seat.desk.member.id)
                return (
                  <div key={seat.desk.member.id} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`fallback-desk-${seat.desk.member.id}`}
                      data-pose={pose.pose}
                      data-cli={identity.cli}
                      data-role-pin={identity.rolePin ?? undefined}
                      data-quota-note={pose.quotaNote ?? undefined}
                      data-whereabouts={whereaboutsByMember.get(seat.desk.member.id) ?? "desk"}
                      data-wait-stage={waitByMember.get(seat.desk.member.id)}
                      onClick={() => handleSelect(seat.desk)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[12px] text-ink hover:bg-sidebar"
                    >
                      <AgentAvatar
                        member={seat.desk.member}
                        size={20}
                        state={avatarState(seat.desk.state)}
                        decorative
                      />
                      <span>{seat.desk.member.display_name || seat.desk.member.handle}</span>
                      {pose.quotaNote && (
                        <span
                          data-testid={`quota-note3d-${seat.desk.member.id}`}
                          className="font-mono text-[10px] text-danger"
                        >
                          ({pose.quotaNote})
                        </span>
                      )}
                      {mergeAnim && (
                        <span
                          data-testid={`merge-check3d-${seat.desk.member.id}`}
                          className="font-mono text-[11px] font-bold text-ok"
                        >
                          merged
                        </span>
                      )}
                    </button>
                    {pose.showApprovalCard && (
                      <button
                        type="button"
                        data-testid={`approval-card3d-${seat.desk.member.id}`}
                        onClick={() => handleApproval(seat.desk)}
                        className="min-h-8 rounded-md border border-warn bg-warn-soft px-2 py-1 text-[11px] font-medium text-warn hover:bg-surface"
                      >
                        Approval waiting
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          </>
        ) : (
          <div
            data-testid="office3d-canvas"
            data-render={frameloop}
            ref={surfaceRef}
            tabIndex={0}
            aria-label="3D office. Tab cycles desks, Enter opens details."
            className="relative flex min-h-[60dvh] flex-1 flex-col overflow-hidden border-y border-line bg-canvas sm:min-h-[420px] sm:rounded-xl sm:border sm:shadow-xs"
          >
            {/* What needs you and the Room toggle sit in a bar above the canvas, never over
                it, so no pill over the far row hides under them. */}
            {roomOverlay("bar")}
            {/* The canvas takes all the height left under the page header and the bar; on a
                phone at least 40% of the screen, so the toolbar under it stays in view. */}
            <div ref={frameRef} data-testid="office3d-frame" className="relative min-h-[40dvh] flex-1 sm:min-h-0">
            <Canvas
              dpr={[1, OFFICE_MAX_DPR]}
              frameloop={frameloop}
              camera={{ position: openingPose.position, fov: 38, near: 0.5, far: 120 }}
              gl={{ antialias: true, powerPreference: "low-power", stencil: false }}
              onCreated={({ gl }) => {
                gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, OFFICE_MAX_DPR))
              }}
            >
              <color attach="background" args={[palette.canvas]} />
              {import.meta.env.DEV && <DevProbe />}
              <LifeBeat active={!reducedMotion && pageVisible && frameloop === "demand"} />
              <SceneClockContext.Provider value={sceneClockRef}>
                <CodeScreenDriver scrolling={hasWorkingScreens && !reducedMotion && pageVisible}>
                  <RoomWorld
                    width={room.width}
                    height={room.height}
                    zones={room.zones}
                    rug={room.rug}
                    seats={room.seats}
                    visibleIds={visibleIds}
                    palette={palette}
                    theme={theme}
                    lighting={lighting}
                    taskNotes={taskNotes}
                    laneBars={laneBars}
                    mergesByMember={mergesByMember}
                    selectedId={selectedDesk?.member.id ?? null}
                    focusedId={focusedId}
                    mentionIds={mentionIds}
                    reducedMotion={reducedMotion}
                    overviewPose={homePose}
                    destinationPose={destinationPose}
                    moveToken={moveToken}
                    orbitNonce={orbitNonce}
                    orbitDeltaRef={orbitDeltaRef}
                    onCameraMovingChange={setCameraMoving}
                    onSelect={handleSelect}
                    onOpenApproval={handleApproval}
                    onFocusArea={focusArea}
                    lounge={lounge}
                    loungeSlots={slotCacheRef.current.size > 0 ? slotCacheRef.current : loungeSlots}
                    deskRects={deskRects}
                    moments={moments}
                    links={links}
                    visits={visits}
                    now={now}
                    waitByMember={waitByMember}
                    waitBubbles={waitBubbles}
                    whereaboutsByMember={whereaboutsByMember}
                    cheerByMember={cheerByMember}
                    returning={returning}
                    leaving={leaving}
                    chat={chat}
                    onArrivedBack={handleArrivedBack}
                  />
                </CodeScreenDriver>
              </SceneClockContext.Provider>
            </Canvas>
            </div>
            {/* The legend and the zoom box sit in a bar under the canvas, never over it: the
                home view frames the room edge to edge, and a box floating in a corner hid
                the lounge. The canvas aspect is measured on the frame above, so the
                framing already leaves this bar out. */}
            {/* On a phone the bar is one row (the legend scrolls sideways), so the canvas
                keeps its height and stays taller than wide. */}
            <div
              data-testid="office3d-toolbar"
              className="flex items-center justify-between gap-1.5 border-t border-line bg-surface p-2 sm:flex-wrap"
            >
              <Legend
                active={legendActive}
                onToggle={(key) => setLegendOn((current) => toggleLegendKey(current, key))}
                className="static! min-w-0 max-w-none! max-sm:flex-nowrap max-sm:overflow-x-auto"
              />
              <ZoomControls
                docked
                areas={areas}
                onFit={() => showOverview("fit")}
                onJump={focusArea}
              />
            </div>
          </div>
        )}
      </div>

      {selectedDesk && (
        <DeskDetailPanel
          desk={selectedDesk}
          channels={channels}
          now={now}
          reducedMotion={reducedMotion}
          onClose={closePanel}
          onOpenApproval={onOpenApproval}
          onResolveApproval={onResolveApproval}
          onMessage={onMessage}
          extra={renderDeskExtra?.(selectedDesk)}
        />
      )}
    </div>
  )
}

export function Office3DPage() {
  const qc = useQueryClient()
  const { desks: liveDesks, channels, lanes, runs: liveRuns, members, triggerMessages, messageAuthors, departments, isPending, now: liveNow, theme } =
    useOfficeDesks()
  const [selectRequest, setSelectRequest] = useState<{ id: string | null; nonce: number }>()
  const requestSelect = (id: string | null) => setSelectRequest((prev) => ({ id, nonce: (prev?.nonce ?? 0) + 1 }))
  const hud = useOfficeHud({ desks: liveDesks, runs: liveRuns, members, lanes, triggerMessages, now: liveNow, theme, onSelect: requestSelect })
  const { desks, runs, now } = hud
  const lastMessageAtByMember = useMemo(() => {
    const seen: Message[] = []
    for (const ch of channels) {
      const msgs = qc.getQueryData<Message[]>(qk.messages(ch.id))
      if (!Array.isArray(msgs)) continue
      // During a replay, messages after the replayed moment have not been written yet.
      for (const msg of msgs) if (Date.parse(msg.created_at) <= now) seen.push(msg)
    }
    return lastMessageTimes(seen)
    // The clock re-reads the cache, as the 2D page does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channels, now])
  const reducedMotion = useReducedMotion()
  const openDirect = useOpenDirect()
  const [navOpen, setNavOpen] = useState(false)

  async function handleResolveApproval(approval: Approval, option: string, commitMessage?: string) {
    const body = commitMessage ? { option, commit_message: commitMessage } : { option }
    const next = await api.resolveApproval(approval.id, body)
    qc.setQueryData<Approval[]>(qk.approvals, (list = []) => replaceById(list, next))
  }

  function handleMessage(member: Member) {
    void openDirect(member)
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-3 py-2">
        <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
          <Dialog.Trigger className="min-h-8 rounded border border-line px-2 text-[12px] md:hidden">
            Channels
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/40" />
            <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-sidebar p-2 shadow-lg">
              <Dialog.Title className="px-2 pt-2 text-[13px] font-medium">Channels</Dialog.Title>
              <WorkspaceNav onNavigate={() => setNavOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <h1 className="text-[15px] font-semibold">Office</h1>
        <p className="text-[12px] tabular-nums text-muted">{desks.length} desks</p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <OfficeHudControls hud={hud} />
          <OfficeViewToggle mode="3d" />
        </div>
      </header>
      {isPending ? (
        <p className="p-4 text-[13px] text-muted">Loading office</p>
      ) : (
        <>
          <OfficeReplayBar hud={hud} />
          <Office3DScene
            desks={desks}
            channels={channels}
            lanes={lanes}
            runs={runs}
            authors={messageAuthors}
            titles={triggerMessages}
            lastMessageAtByMember={lastMessageAtByMember}
            departments={departments}
            now={now}
            liveNow={liveNow}
            theme={theme}
            reducedMotion={reducedMotion}
            selectRequest={selectRequest}
            onSelectedChange={hud.setSelectedId}
            fitRequest={hud.fitRequest}
            renderDeskExtra={
              hud.replay.active
                ? undefined
                : (desk) => <SteerBox key={desk.member.id} desk={desk} channels={channels} />
            }
            onResolveApproval={handleResolveApproval}
            onMessage={handleMessage}
          />
          <ActivityFeed members={members} titles={triggerMessages} authors={messageAuthors} onSelect={requestSelect} />
        </>
      )}
    </section>
  )
}
