import { SceneLabel } from "./scene-label"
import { Edges } from "@react-three/drei"
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber"
import { type RefObject, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { Color, type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial, Object3D } from "three"
import { cx } from "../../../lib/cx"
import type { Seat } from "../layout"
import type { DeskInfo, DeskState } from "../state"
import { WAIT_STAGE_LABEL, type WaitStage, type Whereabouts } from "../life"
import { type MergeAnimation, sampleMergePop } from "./animations"
import { CodeScreenContext } from "./code-screen"
import { DESK_GEOM, DESK_TOP_Y, MONITOR_CENTER_Y, monitorScreenYaw, seatWorldCoords } from "./coords"
import type { NameLabelPlacement } from "./labels"
import {
  celebrateHopY,
  DESK_LABEL_Y,
  type DeliveryVisit,
  FIGURE_SCALE,
  HOURGLASS_HEAD_Y,
  RAIN_CLOUD_Y,
  sampleVisit,
  type VisitTimeline,
  WAIT_BUBBLE_FADE_IN_MS,
  WAIT_BUBBLE_FADE_OUT_MS,
  waitVisual,
} from "./life"
import { basicMat, CONTACT_SHADOW_MAT, GEO, LAMP_POOL_MAT, WALNUT_DETAIL } from "./materials"
import { RainCloud3D } from "./moments"
import { lifeSeconds, sceneNowAt, smoothstep } from "./motion"
import {
  deriveCharacterIdentity,
  deriveCharacterPose,
  type LaneMeterBar,
  type PinMotif,
  type TaskBoardNote,
} from "./poses"
import { CharacterRig, SceneClockContext, seedFromId } from "./rig"
import type { ScenePalette } from "./scene3d"
import { studioCanvasTexture } from "./studio-textures"
import { LabelPlacement } from "./view-rig"

export { seatWorldCoords } from "./coords"

// Where a desk's sitter is: at the desk, in the lounge, or walking back from it.
export type Seating = Whereabouts | "returning"

function statusDotClass(state: DeskState, outOfQuota: boolean): string {
  if (outOfQuota || state === "out_of_quota") return "bg-faint"
  if (state === "failed") return "bg-danger"
  if (state === "waiting_approval") return "bg-warn"
  if (state === "working") return "bg-accent"
  return "bg-line"
}

// The canvas is phone sized: per-figure chips in the lounge would overlap.
export function useCompactCanvas(): boolean {
  return useThree((state) => state.size.width < 640)
}

// Instanced static geometry for all desks: desk, monitor, chair, the hue lip on the
// desk front and a baked contact shadow under each desk and chair. The number
// of draw calls stays fixed as the office grows.
export function InstancedDeskFurniture({
  seats,
  roomWidth,
  roomHeight,
  palette,
  theme,
  lampsOn = false,
}: {
  seats: Seat[]
  roomWidth: number
  roomHeight: number
  palette: ScenePalette
  theme: "light" | "dark"
  lampsOn?: boolean
}) {
  const count = seats.length
  const deskBaseRef = useRef<InstancedMesh>(null)
  const legRef = useRef<InstancedMesh>(null)
  const deskTopRef = useRef<InstancedMesh>(null)
  const standRef = useRef<InstancedMesh>(null)
  const bezelRef = useRef<InstancedMesh>(null)
  const chairSeatRef = useRef<InstancedMesh>(null)
  const chairBackRef = useRef<InstancedMesh>(null)
  const chairStemRef = useRef<InstancedMesh>(null)
  const lipRef = useRef<InstancedMesh>(null)
  const shadowRef = useRef<InstancedMesh>(null)
  const lampRef = useRef<InstancedMesh>(null)
  const lampPoolRef = useRef<InstancedMesh>(null)
  const keyboardRef = useRef<InstancedMesh>(null)
  const accessoryRef = useRef<InstancedMesh>(null)

  const dummy = useMemo(() => new Object3D(), [])
  const colors = useMemo(
    () => ({
      top: new Color(palette.deskTop),
      body: new Color(palette.deskBody),
      chair: new Color(palette.chair),
      director: new Color(palette.directorTop),
      line: new Color(palette.line),
    }),
    [palette],
  )

  useLayoutEffect(() => {
    if (count === 0) return
    const scratch = new Color()
    const put = (
      mesh: InstancedMesh | null,
      i: number,
      position: [number, number, number],
      scale: [number, number, number],
      color?: Color,
      rotationX = 0,
      rotationY = 0,
    ) => {
      if (!mesh) return
      dummy.position.set(position[0], position[1], position[2])
      dummy.rotation.set(rotationX, rotationY, 0)
      dummy.scale.set(scale[0], scale[1], scale[2])
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      if (color) mesh.setColorAt(i, color)
    }
    const g = DESK_GEOM
    seats.forEach((seat, i) => {
      const { x, z, scale, zSign, deskOffsetZ, chairOffsetZ } = seatWorldCoords(seat, roomWidth, roomHeight)
      const deskW = g.w * scale
      const deskD = g.d * scale
      const topY = g.topY * scale
      const topH = g.topH * scale
      const underY = topY - topH
      const deskZ = z + deskOffsetZ
      const chairZ = z + chairOffsetZ
      const director = seat.desk.isDirector
      // The drawer runs along the far edge. Four slender legs keep the underside open.
      const drawerHeight = underY * 0.26
      put(deskBaseRef.current, i, [x, underY - drawerHeight / 2, deskZ + deskD * 0.22 * zSign], [deskW * 0.8, drawerHeight, deskD * 0.46], colors.body)
      const legCorners = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const
      legCorners.forEach(([side, depth], corner) => {
        put(legRef.current, i * 4 + corner, [x + side * deskW * 0.41, underY / 2, deskZ + depth * deskD * 0.35], [0.07 * scale, underY, 0.075 * scale])
      })
      put(deskTopRef.current, i, [x, topY - topH / 2, deskZ], [deskW, topH, deskD], director ? colors.director : colors.top)
      const monitorBottom = topY + g.monitorBottom * scale
      put(standRef.current, i, [x, topY + (g.monitorBottom * scale) / 2, deskZ], [0.14 * scale, g.monitorBottom * scale + 0.01, 0.1 * scale])
      put(
        bezelRef.current,
        i,
        [x, monitorBottom + (g.monitorH * scale) / 2, deskZ],
        [g.monitorW * scale, g.monitorH * scale, g.monitorT * scale],
      )
      put(keyboardRef.current, i, [x, topY + 0.014 * scale, deskZ - 0.24 * scale * zSign], [0.43 * scale, 0.028 * scale, 0.12 * scale])
      put(accessoryRef.current, i, [x, topY + 0.002, deskZ], [scale, scale, scale], undefined, 0, zSign < 0 ? Math.PI : 0)
      const seatTop = (g.seatY - g.seatH / 2) * scale
      put(chairStemRef.current, i, [x, seatTop / 2, chairZ], [0.18 * scale, seatTop, 0.18 * scale], colors.line)
      put(chairSeatRef.current, i, [x, g.seatY * scale, chairZ], [g.seatW * scale, g.seatH * scale, g.seatD * scale], colors.chair)
      put(
        chairBackRef.current,
        i,
        [x, (g.seatY + g.seatH / 2 + g.backH / 2) * scale, chairZ + g.backZ * scale * zSign],
        [(g.seatW - 0.02) * scale, g.backH * scale, g.backT * scale],
        director ? colors.director : colors.chair,
      )
      // The hue lip on the edge the sitter faces, so the desk front reads into the room.
      put(
        lipRef.current,
        i,
        [x, topY + 0.02, deskZ + 0.38 * scale * zSign],
        [deskW * 0.32, 0.02, 0.035],
        scratch.set(deriveCharacterIdentity(seat.desk, theme).mainColor),
      )
      // Two flat discs: a wide one under the desk and a round one under the chair.
      put(shadowRef.current, i * 2, [x, 0.013, deskZ], [deskW * 1.7, deskD * 2.45, 1], undefined, -Math.PI / 2)
      put(shadowRef.current, i * 2 + 1, [x, 0.014, chairZ], [1.01 * scale, 1.01 * scale, 1], undefined, -Math.PI / 2)
      const lampX = x + 0.56 * scale
      const lampZ = deskZ - 0.23 * scale * zSign
      put(
        lampRef.current,
        i,
        [lampX, topY + 0.14 * scale, lampZ],
        [0.22 * scale, 0.28 * scale, 0.22 * scale],
      )
      put(lampPoolRef.current, i, [lampX - 0.07 * scale, topY + 0.004, lampZ], [0.73 * scale, 0.49 * scale, 1], undefined, -Math.PI / 2)
    })

    for (const ref of [deskBaseRef, legRef, deskTopRef, standRef, bezelRef, chairStemRef, chairSeatRef, chairBackRef, lipRef, shadowRef, lampRef, lampPoolRef, keyboardRef, accessoryRef]) {
      if (ref.current) {
        ref.current.instanceMatrix.needsUpdate = true
        if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
        ref.current.computeBoundingSphere()
      }
    }
  }, [seats, count, roomWidth, roomHeight, dummy, colors, lampsOn, theme])

  if (count === 0) return null

  return (
    <group>
      <instancedMesh ref={shadowRef} args={[GEO.disc, CONTACT_SHADOW_MAT, count * 2]} renderOrder={-1} />
      <instancedMesh ref={deskBaseRef} args={[GEO.furnitureBox, undefined, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" map={WALNUT_DETAIL} roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={legRef} args={[GEO.unitBox, undefined, count * 4]} castShadow>
        <meshStandardMaterial color="#335051" roughness={0.44} metalness={0.22} />
      </instancedMesh>
      <instancedMesh ref={deskTopRef} args={[GEO.furnitureBox, undefined, count]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" map={WALNUT_DETAIL} bumpMap={WALNUT_DETAIL} bumpScale={0.008} roughness={0.57} />
      </instancedMesh>
      <instancedMesh ref={standRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color={palette.deskBody} roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={bezelRef} args={[GEO.furnitureBox, undefined, count]} castShadow>
        <meshStandardMaterial color="#35454d" roughness={0.44} />
      </instancedMesh>
      <instancedMesh ref={keyboardRef} args={[GEO.keyboard, undefined, count]}>
        <meshStandardMaterial vertexColors roughness={0.56} />
      </instancedMesh>
      <instancedMesh ref={accessoryRef} args={[GEO.deskAccessories, undefined, count]}>
        <meshStandardMaterial vertexColors roughness={0.69} />
      </instancedMesh>
      <instancedMesh ref={chairStemRef} args={[undefined, undefined, count]}>
        <cylinderGeometry args={[0.45, 0.7, 1, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={chairSeatRef} args={[GEO.furnitureBox, undefined, count]}>
        <meshStandardMaterial color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={chairBackRef} args={[GEO.furnitureBox, undefined, count]} castShadow>
        <meshStandardMaterial color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={lipRef} args={[GEO.unitBox, undefined, count]}>
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={lampRef} args={[GEO.deskLamp, undefined, count]}>
        <meshStandardMaterial color="#ba8b57" emissive="#ffc276" emissiveIntensity={lampsOn ? 0.56 : 0} roughness={0.42} metalness={0.22} />
      </instancedMesh>
      {lampsOn && <instancedMesh ref={lampPoolRef} args={[GEO.disc, LAMP_POOL_MAT, count]} />}
    </group>
  )
}

// The hourglass over a waiting head turns over every HOURGLASS_FLIP_S. It never asks
// for frames itself: it only shows while the raised hand waves, which already does.
export const HOURGLASS_FLIP_S = 1.2
const HOURGLASS_TURN_S = 0.3

export function hourglassTurn(t: number): number {
  const k = Math.floor(t / HOURGLASS_FLIP_S)
  const local = t - k * HOURGLASS_FLIP_S
  const turn = smoothstep((local - (HOURGLASS_FLIP_S - HOURGLASS_TURN_S)) / HOURGLASS_TURN_S)
  return ((((k % 2) + 2) % 2) + turn) * Math.PI
}

function HourglassMesh({ color, animated, seed }: { color: string; animated: boolean; seed: number }) {
  const ref = useRef<Group>(null)
  const mat = basicMat(color)
  useFrame(() => {
    if (!ref.current || !animated) return
    ref.current.rotation.z = hourglassTurn(lifeSeconds() + (seed % 97) * 0.013)
  })
  return (
    <group ref={ref}>
      <mesh geometry={GEO.hourglassCone} material={mat} position={[0, 0.045, 0]} rotation={[Math.PI, 0, 0]} />
      <mesh geometry={GEO.hourglassCone} material={mat} position={[0, -0.045, 0]} />
    </group>
  )
}

export interface WaitBubbleState {
  // "waiting 6 min", for the label's accessible name.
  text: string
  // "6 min": the part the desk pill shows now and then.
  age: string
  visible: boolean
}

// A visit arriving at this desk: the asker answers with a check during its check beat.
export interface IncomingVisit {
  visit: DeliveryVisit
  timeline: VisitTimeline
}

function CobwebMesh({ scale, zSign }: { scale: number; zSign: number }) {
  const mat = basicMat("#9aa7b0", 0.7)
  return (
    <group position={[0.12 * scale, 0.62 * scale, -0.08 * scale * zSign]} scale={[scale, scale, scale]}>
      {[0, 0.5, 1, 1.5].map((turn) => (
        <mesh key={turn} geometry={GEO.cobwebStrand} material={mat} rotation={[0.4, turn, 0.2 * turn]} />
      ))}
    </group>
  )
}

// The z over a dozing head drifts while frames run for other reasons; it never asks
// for frames itself, so a dozing agent does not keep the canvas drawing.
function ZSprite({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<Group>(null)
  const mat = basicMat("#576670")
  useFrame(() => {
    if (!ref.current || reducedMotion) return
    const t = lifeSeconds()
    ref.current.position.y = 0.22 + Math.sin(t * 1.1) * 0.04
    ref.current.position.x = 0.12 + Math.sin(t * 0.7) * 0.02
  })
  return (
    <group ref={ref} position={[0.12, 0.22, 0]}>
      <mesh geometry={GEO.zBar} material={mat} />
      <mesh geometry={GEO.zBar} material={mat} position={[0, -0.05, 0]} rotation={[0, 0, -0.7]} />
    </group>
  )
}

function RolePinMesh({
  motif,
  mainColor,
  softColor,
  zSign,
}: {
  motif: PinMotif
  mainColor: string
  softColor: string
  zSign: number
}) {
  const main = basicMat(mainColor)
  return (
    <group position={[0.09, 0.05, 0.145 * zSign]} rotation={[0, zSign < 0 ? Math.PI : 0, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.012, 12]} />
        <meshStandardMaterial color={softColor} roughness={0.4} />
      </mesh>
      {motif === "</>" && (
        <group position={[0, 0, 0.008]}>
          <mesh position={[-0.022, 0, 0]} rotation={[0, 0, Math.PI / 4]} material={main}>
            <boxGeometry args={[0.012, 0.032, 0.008]} />
          </mesh>
          <mesh rotation={[0, 0, -0.35]} material={main}>
            <boxGeometry args={[0.01, 0.042, 0.008]} />
          </mesh>
          <mesh position={[0.022, 0, 0]} rotation={[0, 0, -Math.PI / 4]} material={main}>
            <boxGeometry args={[0.012, 0.032, 0.008]} />
          </mesh>
        </group>
      )}
      {motif === "magnifier" && (
        <group position={[0, 0, 0.008]}>
          <mesh position={[-0.008, 0.008, 0]} material={main}>
            <torusGeometry args={[0.018, 0.005, 6, 12]} />
          </mesh>
          <mesh position={[0.014, -0.014, 0]} rotation={[0, 0, -Math.PI / 4]} material={main}>
            <boxGeometry args={[0.008, 0.024, 0.008]} />
          </mesh>
        </group>
      )}
      {motif === "compass" && (
        <group position={[0, 0, 0.008]}>
          <mesh position={[-0.01, -0.002, 0]} rotation={[0, 0, -0.28]} material={main}>
            <boxGeometry args={[0.009, 0.042, 0.008]} />
          </mesh>
          <mesh position={[0.01, -0.002, 0]} rotation={[0, 0, 0.28]} material={main}>
            <boxGeometry args={[0.009, 0.042, 0.008]} />
          </mesh>
        </group>
      )}
      {motif === "quill" && (
        <group position={[0, 0, 0.008]} rotation={[0, 0, -0.45]}>
          <mesh position={[0, 0.006, 0]} material={main}>
            <coneGeometry args={[0.018, 0.04, 4]} />
          </mesh>
        </group>
      )}
      {motif === "dot" && (
        <mesh position={[0, 0, 0.008]} material={main}>
          <sphereGeometry args={[0.018, 8, 8]} />
        </mesh>
      )}
    </group>
  )
}

function FocusRing({ scale, color }: { scale: number; color: string }) {
  return (
    <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[1.015 * scale, 1.06 * scale, 56]} />
      <meshBasicMaterial color={color} transparent opacity={0.92} depthWrite={false} />
    </mesh>
  )
}

function MentionPulseRing({ color }: { color: string }) {
  const meshRef = useRef<Mesh>(null)
  const matRef = useRef<MeshBasicMaterial>(null)
  useFrame(() => {
    const t = (lifeSeconds() % 1.8) / 1.8
    const spread = 1 + t * 0.5
    if (meshRef.current) meshRef.current.scale.setScalar(spread)
    if (matRef.current) matRef.current.opacity = 0.38 * (1 - t)
  })
  return (
    <mesh ref={meshRef} position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.7, 0.84, 32]} />
      <meshBasicMaterial ref={matRef} color={color} transparent opacity={0.38} depthWrite={false} />
    </mesh>
  )
}

// The merge check pops over the desk's pill. Sampled in the frame loop against wall time,
// which is the clock merge animations are stamped in. The check is in the desk's label
// (a DOM root of its own, where frame hooks do not run), so this driver runs on the
// canvas side and moves it through a ref.
function MergePopDriver({
  anim,
  targetRef,
  reducedMotion,
}: {
  anim: MergeAnimation
  targetRef: RefObject<HTMLSpanElement | null>
  reducedMotion: boolean
}) {
  useFrame((state) => {
    const sample = sampleMergePop(anim, Date.now(), reducedMotion)
    const el = targetRef.current
    if (el) {
      el.style.transform = `translateY(${(-sample.offsetY * 40).toFixed(1)}px) scale(${sample.scale.toFixed(2)})`
      el.style.opacity = String(sample.opacity)
    }
    if (sample.progress < 1 && !reducedMotion) state.invalidate()
  })
  return null
}

// The asker's check shows during the check beat of a visit to this desk. The walker asks
// for the frames while the visit runs, so this driver never asks for any itself.
function VisitCheckDriver({
  incoming,
  targetRef,
}: {
  incoming: IncomingVisit
  targetRef: RefObject<HTMLSpanElement | null>
}) {
  const clock = useContext(SceneClockContext)
  useFrame(() => {
    const el = targetRef.current
    if (!el) return
    const age = sceneNowAt(clock.current, performance.now()) - incoming.visit.endedAt
    const want = sampleVisit(incoming.timeline, age).phase === "check" ? "1" : "0"
    if (el.style.opacity !== want) el.style.opacity = want
  })
  return null
}

function pillClass(state: DeskState): string {
  if (state === "waiting_approval") return "border-warn bg-warn-soft text-warn"
  if (state === "failed") return "border-danger bg-danger-soft text-danger"
  return "border-line bg-surface text-ink"
}

export function CharacterSeatGroup({
  seat,
  roomWidth,
  roomHeight,
  palette,
  theme,
  selected,
  focused,
  mentioned,
  placementsRef,
  reducedMotion,
  walkingOut,
  mergeAnim,
  onSelect,
  onOpenApproval,
  waitStage,
  cheerAt = null,
  monitorsLit = false,
  seating = "desk",
  hovered = false,
  onHover,
  waitBubble = null,
  rainAt = null,
  hidden = false,
  incomingVisit = null,
}: {
  seat: Seat
  roomWidth: number
  roomHeight: number
  palette: ScenePalette
  theme: "light" | "dark"
  selected: boolean
  focused: boolean
  mentioned: boolean
  placementsRef: RefObject<Map<string, NameLabelPlacement>>
  reducedMotion: boolean
  walkingOut: boolean
  mergeAnim: MergeAnimation | null
  onSelect: (desk: DeskInfo) => void
  onOpenApproval?: ((desk: DeskInfo) => void) | undefined
  waitStage?: WaitStage | undefined
  // Scene time of a verified run's end, for the success beat; null when there is none.
  cheerAt?: number | null
  monitorsLit?: boolean
  seating?: Seating
  hovered?: boolean
  onHover?: ((memberId: string, on: boolean) => void) | undefined
  waitBubble?: WaitBubbleState | null
  // Scene time of a fresh failure, for the rain cloud; null when there is none.
  rainAt?: number | null
  // Filtered out by the legend: drawn as nothing, but kept mounted, so its label (a DOM
  // root) is never torn down in the middle of a render.
  hidden?: boolean
  // A delivery visit to this desk, for the asker's check.
  incomingVisit?: IncomingVisit | null
}) {
  const { desk, scale, facing } = seat
  const { member, palette: hue } = desk
  const identity = useMemo(() => deriveCharacterIdentity(desk, theme), [desk, theme])
  const pose = useMemo(() => deriveCharacterPose(desk, { reducedMotion }), [desk, reducedMotion])
  const wait = useMemo(() => waitVisual(waitStage, reducedMotion), [waitStage, reducedMotion])
  const seed = useMemo(() => seedFromId(member.id), [member.id])
  const label = member.display_name.trim() || member.handle
  const { code: codeTexture, status: statusTextures } = useContext(CodeScreenContext)
  const monitorMode = pose.monitorMode
  const statusTexture = monitorMode === "approval" || monitorMode === "error" || monitorMode === "clock" || monitorMode === "dim"
    ? statusTextures[monitorMode]
    : undefined
  const clock = useContext(SceneClockContext)
  const away = seating !== "desk"

  const { x, z, zSign, deskOffsetZ, chairOffsetZ, facingYaw } = seatWorldCoords(seat, roomWidth, roomHeight)
  const topY = DESK_TOP_Y * scale
  const monitorY = MONITOR_CENTER_Y * scale
  // The screen face sits just in front of the bezel, on the sitter's side.
  const screenZ = deskOffsetZ - (DESK_GEOM.monitorT / 2 + 0.004) * scale * zSign
  const dimmed = desk.outOfQuota || desk.state === "out_of_quota"

  const sitRef = useRef<Group>(null)
  const screenMatRef = useRef<MeshStandardMaterial>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const mergeRef = useRef<HTMLSpanElement>(null)
  const checkRef = useRef<HTMLSpanElement>(null)
  const sitY = DESK_GEOM.sitY * scale
  const figureScale = scale * FIGURE_SCALE
  // Waiting on a person and failed are the loud states: their pill always shows. Every
  // other pill shows on hover, keyboard focus or selection.
  const waiting = desk.state === "waiting_approval"
  const failed = desk.state === "failed"
  const loud = waiting || failed
  const chipShown = loud || selected || focused || hovered
  // The wait age shows in the pill now and then, and always under reduced motion.
  const ageShown = waiting && waitBubble !== null && (reducedMotion || waitBubble.visible)
  const showLabel = !away && !hidden

  useFrame((state) => {
    if (sitRef.current) {
      const age = cheerAt === null ? -1 : sceneNowAt(clock.current, performance.now()) - cheerAt
      const hop = celebrateHopY(age, reducedMotion)
      sitRef.current.position.y = sitY + hop * figureScale
      if (hop > 0) state.invalidate()
    }
    if (screenMatRef.current && pose.monitorMode === "glow" && !codeTexture && !reducedMotion) {
      screenMatRef.current.emissiveIntensity = 1.05 + Math.sin(lifeSeconds() * 3.2) * 0.32
    }
  })

  const monitorColor =
    pose.monitorMode === "glow"
      ? hue.accent
      : pose.monitorMode === "approval"
        ? palette.warn
        : pose.monitorMode === "error"
          ? palette.danger
          : pose.monitorMode === "persona_badge"
            ? hue.bg
            : palette.code

  const monitorEmissive =
    pose.monitorMode === "glow"
      ? hue.accent
      : pose.monitorMode === "approval"
        ? palette.warn
        : pose.monitorMode === "error"
          ? palette.danger
          : pose.monitorMode === "persona_badge"
            ? hue.accent
            : palette.line

  const monitorIntensity =
    pose.monitorMode === "glow"
      ? 1.15
      : pose.monitorMode === "approval" || pose.monitorMode === "error"
        ? 0.55
        : pose.monitorMode === "persona_badge"
          ? 0.45
          : monitorsLit && pose.monitorMode !== "off"
            ? 0.55
            : 0.1

  const ariaLabel = `${label}, ${desk.stateLabel}${waitStage ? `, ${WAIT_STAGE_LABEL[waitStage]}` : ""}${
    waitBubble ? `, ${waitBubble.text}` : ""
  }`

  return (
    <group
      position={[x, 0, z]}
      visible={!hidden}
      onClick={(event) => {
        if (hidden) return
        event.stopPropagation()
        onSelect(desk)
      }}
      onPointerOver={(event) => {
        if (hidden) return
        event.stopPropagation()
        onHover?.(member.id, true)
      }}
      onPointerOut={(event) => {
        if (hidden) return
        event.stopPropagation()
        onHover?.(member.id, false)
      }}
    >
      {(selected || focused) && <FocusRing scale={scale} color={palette.accent} />}

      {/* Soft pulse on a desk mentioned in the last minute. Off under reduced motion. */}
      {mentioned && !reducedMotion && <MentionPulseRing color={palette.accent} />}

      {/* Monitor screen face, turned toward the sitter. Working screens share one scrolling code texture. */}
      <mesh position={[0, monitorY, screenZ]} rotation={[0, monitorScreenYaw(facing), 0]}>
        <planeGeometry args={[(DESK_GEOM.monitorW - 0.06) * scale, (DESK_GEOM.monitorH - 0.05) * scale]} />
        {statusTexture ? (
          <meshBasicMaterial map={statusTexture} toneMapped={false} />
        ) : (
          <meshStandardMaterial
            ref={screenMatRef}
            color={pose.monitorMode === "glow" && codeTexture ? "#d7e4ea" : monitorColor}
            map={pose.monitorMode === "glow" ? (codeTexture ?? undefined) : undefined}
            emissive={monitorEmissive}
            emissiveIntensity={pose.monitorMode === "glow" && codeTexture ? 0.28 : monitorIntensity}
            roughness={0.4}
          />
        )}
      </mesh>

      {/* Busy for a persona: monitor showing the persona's badge */}
      {pose.monitorMode === "persona_badge" && pose.personaBadgeMotif && (
        <group position={[0, monitorY, screenZ - 0.008 * scale * zSign]}>
          <RolePinMesh
            motif={pose.personaBadgeMotif}
            mainColor={identity.mainColor}
            softColor={identity.softColor}
            zSign={1}
          />
        </group>
      )}

      {/* Soft glow halo on the desk top, on the sitter's side, when working */}
      {pose.monitorMode === "glow" && (
        <mesh position={[0, topY + 0.004, deskOffsetZ - 0.14 * scale * zSign]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.52 * scale, 24]} />
          <meshBasicMaterial color={hue.accent} transparent opacity={0.28} />
        </mesh>
      )}

      {/* Failed state: red desk lamp on the corner of the desk */}
      {pose.showRedLamp && (
        <group position={[0.58 * scale, topY, deskOffsetZ - 0.12 * scale * zSign]}>
          <mesh position={[0, 0.16 * scale, 0]} rotation={[0, 0, 0.18]}>
            <cylinderGeometry args={[0.018 * scale, 0.018 * scale, 0.28 * scale, 8]} />
            <meshStandardMaterial color={palette.faint} roughness={0.5} />
          </mesh>
          <mesh position={[-0.04 * scale, 0.3 * scale, 0]} rotation={[0, 0, 0.35]}>
            <coneGeometry args={[0.11 * scale, 0.14 * scale, 12]} />
            <meshStandardMaterial
              color={palette.danger}
              emissive={palette.danger}
              emissiveIntensity={1.35}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[-0.06 * scale, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.28 * scale, 16]} />
            <meshBasicMaterial color={palette.danger} transparent opacity={0.32} />
          </mesh>
        </group>
      )}

      {wait?.cobweb && <CobwebMesh scale={scale} zSign={zSign} />}

      {/* The seated figure (hidden when out of quota, out on a visit, or away from the desk).
          The chair, seat height and desk are sized for it in DESK_GEOM: forearms on the desk
          top, knees under it, head above the monitor. */}
      {pose.seated && !walkingOut && !away && (
        <group
          ref={sitRef}
          position={[0, sitY, chairOffsetZ]}
          rotation={[0, facingYaw, 0]}
          scale={[figureScale, figureScale, figureScale]}
        >
          <CharacterRig
            identity={identity}
            seed={seed}
            pose={pose.pose}
            wait={wait}
            animated={!reducedMotion}
            seated
            cheerAt={cheerAt}
            headExtra={
              <>
                {wait?.hourglass && (
                  <group position={[0, HOURGLASS_HEAD_Y, 0]}>
                    <HourglassMesh color={palette.warn} animated={!reducedMotion} seed={seed} />
                  </group>
                )}
                {wait?.zSprite && <ZSprite reducedMotion={reducedMotion} />}
              </>
            }
          />
          {/* A short rain cloud over a fresh failure, above the slumped head. */}
          {rainAt !== null && !reducedMotion && (
            <group position={[0, RAIN_CLOUD_Y, 0]}>
              <RainCloud3D startedAt={rainAt} palette={palette} />
            </group>
          )}
        </group>
      )}

      {mergeAnim && <MergePopDriver anim={mergeAnim} targetRef={mergeRef} reducedMotion={reducedMotion} />}
      {incomingVisit && !reducedMotion && <VisitCheckDriver incoming={incomingVisit} targetRef={checkRef} />}
      <LabelPlacement id={member.id} placementsRef={placementsRef} targetRef={stackRef} />
      {/* One pill per desk, above the head: name, and for a wait or a failure the state
          ("Architect - waiting 6 min"). The pill's bottom edge sits on the anchor, so the face,
          the waving hand and the hourglass stay clear below it. The label stays mounted for
          the life of the desk; away from the desk the pill is simply not drawn. */}
      <SceneLabel position={[0, DESK_LABEL_Y * scale, chairOffsetZ]} layer={12} interactive={false}>
        {/* The outer box takes the collision shift; the inner one anchors the bottom center. */}
        <div ref={stackRef} className="pointer-events-none">
          <div
            data-testid={`desk3d-stack-${member.id}`}
            className={cx(
              "-translate-x-1/2 -translate-y-full flex-col items-center gap-1",
              showLabel ? "flex" : "hidden",
            )}
          >
            {incomingVisit && (
              <span
                ref={checkRef}
                data-testid={`visit3d-check-${incomingVisit.visit.runId}`}
                role="img"
                aria-label={
                  incomingVisit.visit.ok
                    ? `${label} got the result`
                    : `${label} heard the run did not finish`
                }
                className={cx(
                  "pointer-events-none inline-flex h-7 w-7 items-center justify-center rounded-full border shadow-xs transition-opacity duration-300 motion-reduce:transition-none",
                  incomingVisit.visit.ok ? "border-ok bg-ok-soft text-ok" : "border-danger bg-danger-soft text-danger",
                )}
                style={{ opacity: reducedMotion ? 1 : 0 }}
              >
                <svg viewBox="0 0 12 12" className="h-4 w-4" fill="none" aria-hidden="true">
                  {incomingVisit.visit.ok ? (
                    <path
                      d="M2.5 6.2 5 8.7 9.5 3.5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <path d="M3.5 3.5 8.5 8.5M8.5 3.5 3.5 8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  )}
                </svg>
              </span>
            )}
            {mergeAnim && (
              <span
                ref={mergeRef}
                data-testid={`merge-check3d-${member.id}`}
                role="img"
                aria-label="Merged"
                className="pointer-events-none inline-flex h-6 w-6 items-center justify-center rounded-full border border-ok bg-ok-soft text-ok shadow-xs"
              >
                <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path
                    d="M2.5 6.2 5 8.7 9.5 3.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            )}
            {/* A hidden pill stays in the page for the keyboard and screen readers. */}
            <div
              data-testid={`desk3d-chip-${member.id}`}
              data-shown={chipShown ? "true" : "false"}
              onPointerEnter={() => onHover?.(member.id, true)}
              onPointerLeave={() => onHover?.(member.id, false)}
              className={cx(
                "flex flex-col items-center gap-1 transition-opacity duration-150 motion-reduce:transition-none",
                chipShown
                  ? "pointer-events-auto opacity-100"
                  : "opacity-0 focus-within:pointer-events-auto focus-within:opacity-100",
              )}
            >
              <button
                type="button"
                data-testid={`desk3d-${member.id}`}
                data-pose={pose.pose}
                data-cli={identity.cli}
                data-role-pin={identity.rolePin ?? undefined}
                data-focused={focused ? "true" : "false"}
                data-whereabouts={seating}
                data-wait-stage={waitStage}
                aria-label={ariaLabel}
                title={waiting ? `${label}: open the approval` : label}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelect(desk)
                  if (pose.showApprovalCard) onOpenApproval?.(desk)
                }}
                className="rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  data-testid={`desk3d-label-${member.id}`}
                  data-state={desk.state}
                  className={cx(
                    "inline-flex max-w-60 items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-sans text-[12px] font-semibold shadow-xs",
                    pillClass(desk.state),
                    dimmed && "opacity-60",
                  )}
                >
                  <span
                    data-status={desk.state}
                    className={cx(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      statusDotClass(desk.state, dimmed),
                      desk.state === "working" && !reducedMotion && "animate-pulse motion-reduce:animate-none",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                  {waiting && (
                    <span className="shrink-0 font-medium" aria-hidden="true">
                      - waiting
                      {waitBubble && (
                        <span
                          data-testid={`wait-bubble3d-${member.id}`}
                          data-visible={ageShown ? "true" : "false"}
                          className="inline-block max-w-0 overflow-hidden align-bottom tabular-nums opacity-0 data-[visible=true]:max-w-28 data-[visible=true]:opacity-100"
                          style={{
                            transition: reducedMotion
                              ? "none"
                              : `opacity ${ageShown ? WAIT_BUBBLE_FADE_IN_MS : WAIT_BUBBLE_FADE_OUT_MS}ms ease-out, max-width ${
                                  ageShown ? WAIT_BUBBLE_FADE_IN_MS : WAIT_BUBBLE_FADE_OUT_MS
                                }ms ease-out`,
                          }}
                        >
                          &nbsp;{waitBubble.age}
                        </span>
                      )}
                    </span>
                  )}
                  {failed && (
                    <span className="shrink-0 font-medium" aria-hidden="true">
                      - failed
                    </span>
                  )}
                </span>
              </button>
              {!pose.seated && pose.quotaNote && (
                <span
                  data-testid={`quota-note3d-${member.id}`}
                  className="pointer-events-none select-none whitespace-nowrap rounded-md border border-line bg-surface px-1.5 py-0.5 font-sans text-[11px] tabular-nums text-danger"
                >
                  {pose.quotaNote}
                </span>
              )}
            </div>
          </div>
        </div>
      </SceneLabel>
    </group>
  )
}

function paintTaskBoard(board: NonNullable<ReturnType<typeof studioCanvasTexture>>, shown: readonly TaskBoardNote[]) {
  const { ctx, texture } = board
  ctx.fillStyle = "#31443e"
  ctx.fillRect(0, 0, 768, 160)
  if (shown.length === 0) {
    ctx.fillStyle = "#c5d0bf"
    ctx.font = "bold 22px sans-serif"
    ctx.fillText("No active tasks", 32, 90)
  } else {
    const width = Math.min(224, 732 / shown.length)
    const left = (768 - width * shown.length) / 2
    shown.forEach((note, index) => {
      const x = left + index * width
      ctx.fillStyle = "#ecdec3"
      ctx.fillRect(x + 8, 24, width - 16, 113)
      ctx.fillStyle = note.accent
      ctx.fillRect(x + 8, 24, width - 16, 9)
      ctx.fillStyle = "#192b29"
      ctx.font = "bold 20px sans-serif"
      ctx.fillText(`@${note.handle}`, x + 17, 61, width - 34)
      ctx.fillStyle = "#4b5143"
      ctx.font = "17px sans-serif"
      ctx.fillText(note.title, x + 17, 101, width - 34)
    })
  }
  texture.needsUpdate = true
}

export function TaskBoard3D({
  notes,
  floorW,
  floorD,
  wallT,
  palette,
  onInspect,
}: {
  notes: TaskBoardNote[]
  floorW: number
  floorD: number
  wallT: number
  palette: ScenePalette
  onInspect?: (() => void) | undefined
}) {
  const boardW = Math.min(floorW * 0.29, Math.max(2.55, Math.min(6.1, notes.length * 1.06 + 0.75)))
  const boardH = 0.74
  const z = -floorD / 2 + wallT + 0.034
  const board = useMemo(() => studioCanvasTexture(768, 160), [])
  const lastNotes = useRef("")
  const canvas = useThree((state) => state.gl.domElement)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => () => board?.texture.dispose(), [board])
  useLayoutEffect(() => {
    if (!board) return
    const shown = notes.slice(0, 6)
    const signature = JSON.stringify(shown.map(({ handle, title, accent }) => [handle, title, accent]))
    if (signature === lastNotes.current) return
    lastNotes.current = signature
    paintTaskBoard(board, shown)
    invalidate()
  }, [board, notes, invalidate])

  const isBoardFront = (event: ThreeEvent<MouseEvent>) =>
    event.eventObject.parent?.visible && event.ray.origin.z > z

  return (
    <group
      name="studio-task-board"
      position={[0, 1.64, z]}
      onClick={onInspect ? (event) => {
        if (event.delta > 4 || !isBoardFront(event)) return
        event.stopPropagation()
        onInspect()
      } : undefined}
      onPointerOver={onInspect ? (event) => {
        if (isBoardFront(event)) canvas.style.setProperty("cursor", "pointer")
      } : undefined}
      onPointerOut={onInspect ? () => { canvas.style.removeProperty("cursor") } : undefined}
    >
      <mesh>
        <boxGeometry args={[boardW, boardH, 0.04]} />
        <meshStandardMaterial color="#a47b58" roughness={0.84} />
      </mesh>
      {board && (
        <mesh position-z={0.025}>
          <planeGeometry args={[boardW - 0.08, boardH - 0.08]} />
          <meshBasicMaterial map={board.texture} toneMapped={false} />
        </mesh>
      )}
      <mesh position={[0, -boardH / 2, 0.04]} geometry={GEO.furnitureBox} scale={[boardW + 0.05, 0.045, 0.12]}>
        <meshStandardMaterial color={palette.deskTop} roughness={0.67} />
      </mesh>
    </group>
  )
}

export function LaneMeterStrip3D({
  bars,
  floorW,
  wallT,
  palette,
}: {
  bars: LaneMeterBar[]
  floorW: number
  wallT: number
  palette: ScenePalette
}) {
  if (bars.length === 0) return null
  const stripD = Math.max(1.8, Math.min(5.2, bars.length * 0.56 + 0.5))
  const stripH = 0.62
  const x = -floorW / 2 + wallT + 0.03

  return (
    <group position={[x, 0.48, 0]}>
      <mesh>
        <boxGeometry args={[0.04, stripH, stripD]} />
        <meshStandardMaterial color={palette.surface} roughness={0.75} />
        <Edges threshold={15} color={palette.line} />
      </mesh>
      {bars.slice(0, 8).map((bar, index, list) => {
        const span = (list.length - 1) * 0.48
        const bz = -span / 2 + index * 0.48
        const fullH = 0.42
        const barH = Math.max(0.06, fullH * bar.fillRatio)
        return (
          <group key={bar.id} position={[0.03, -fullH / 2 + barH / 2 - 0.02, bz]}>
            <mesh>
              <boxGeometry args={[0.03, barH, 0.24]} />
              <meshStandardMaterial
                color={bar.color}
                emissive={bar.color}
                emissiveIntensity={0.45}
                roughness={0.35}
              />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}
