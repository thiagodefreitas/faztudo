import { Billboard, Edges, Html } from "@react-three/drei"
import { useFrame, useThree } from "@react-three/fiber"
import {
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { Color, type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial, Object3D } from "three"
import { cx } from "../../../lib/cx"
import type { Seat } from "../layout"
import type { DeskInfo, DeskState } from "../state"
import { WAIT_STAGE_LABEL, type WaitStage, type Whereabouts } from "../life"
import { type HandoffAnimation, type MergeAnimation, sampleHandoffWalk, sampleMergePop } from "./animations"
import { CodeScreenContext } from "./code-screen"
import { monitorScreenYaw, seatWorldCoords } from "./coords"
import type { NameLabelPlacement } from "./labels"
import {
  celebrateHopY,
  type ChatTurn,
  DESK_LABEL_Y,
  type DeliveryVisit,
  FIGURE_SCALE,
  laneOffset,
  type LoungeSlot,
  loungePath,
  pointWithLane,
  sampleLoungeWalk,
  sampleVisit,
  type Vec2,
  type VisitPhase,
  type VisitTimeline,
  WAIT_BUBBLE_FADE_IN_MS,
  WAIT_BUBBLE_FADE_OUT_MS,
  waitVisual,
  walkDurationMs,
  walkSpeedFactor,
  type WorldRect,
} from "./life"
import { basicMat, CONTACT_SHADOW_MAT, GEO } from "./materials"
import { RainCloud3D } from "./moments"
import { damp, dampAngle, lifeSeconds, sceneNowAt, smoothstep, walkPhaseDelta, WALK_SPEED_M_S } from "./motion"
import {
  type CharacterIdentity,
  deriveCharacterIdentity,
  deriveCharacterPose,
  type LaneMeterBar,
  type PinMotif,
  type TaskBoardNote,
} from "./poses"
import { CharacterRig, SceneClockContext, seedFromId, type WalkDrive } from "./rig"
import type { ScenePalette } from "./scene3d"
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
// desk front and a baked contact shadow under each desk and chair. Ten draw calls
// for the whole floor whatever the number of desks.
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
  const deskTopRef = useRef<InstancedMesh>(null)
  const standRef = useRef<InstancedMesh>(null)
  const bezelRef = useRef<InstancedMesh>(null)
  const chairSeatRef = useRef<InstancedMesh>(null)
  const chairBackRef = useRef<InstancedMesh>(null)
  const chairStemRef = useRef<InstancedMesh>(null)
  const lipRef = useRef<InstancedMesh>(null)
  const shadowRef = useRef<InstancedMesh>(null)
  const lampRef = useRef<InstancedMesh>(null)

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
    ) => {
      if (!mesh) return
      dummy.position.set(position[0], position[1], position[2])
      dummy.rotation.set(rotationX, 0, 0)
      dummy.scale.set(scale[0], scale[1], scale[2])
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      if (color) mesh.setColorAt(i, color)
    }
    seats.forEach((seat, i) => {
      const { x, z, scale, zSign, deskOffsetZ, chairOffsetZ } = seatWorldCoords(seat, roomWidth, roomHeight)
      const deskW = 1.68 * scale
      const deskD = 0.9 * scale
      const baseH = 0.36 * scale
      const topH = 0.06 * scale
      const deskH = baseH + topH
      const deskZ = z + deskOffsetZ
      const chairZ = z + chairOffsetZ
      const director = seat.desk.isDirector
      put(deskBaseRef.current, i, [x, baseH / 2, deskZ], [deskW * 0.92, baseH, deskD * 0.88], colors.body)
      put(deskTopRef.current, i, [x, baseH + topH / 2, deskZ], [deskW, topH, deskD], director ? colors.director : colors.top)
      put(standRef.current, i, [x, deskH + 0.06 * scale, deskZ], [0.14 * scale, 0.12 * scale, 0.1 * scale])
      put(bezelRef.current, i, [x, deskH + 0.25 * scale, deskZ], [0.66 * scale, 0.38 * scale, 0.06 * scale])
      put(chairStemRef.current, i, [x, 0.14 * scale, chairZ], [0.18 * scale, 0.28 * scale, 0.18 * scale], colors.line)
      put(chairSeatRef.current, i, [x, 0.29 * scale, chairZ], [0.46 * scale, 0.06 * scale, 0.44 * scale], colors.chair)
      put(
        chairBackRef.current,
        i,
        [x, 0.52 * scale, chairZ - 0.19 * scale * zSign],
        [0.44 * scale, 0.42 * scale, 0.06 * scale],
        director ? colors.director : colors.chair,
      )
      // The hue lip on the edge the sitter faces, so the desk front reads into the room.
      put(
        lipRef.current,
        i,
        [x, deskH + 0.02, deskZ + 0.38 * scale * zSign],
        [deskW * 0.86, 0.03, 0.05],
        scratch.set(deriveCharacterIdentity(seat.desk, theme).mainColor),
      )
      // Two flat discs: a wide one under the desk and a round one under the chair.
      put(shadowRef.current, i * 2, [x, 0.004, deskZ], [deskW * 1.12, deskD * 1.4, 1], undefined, -Math.PI / 2)
      put(shadowRef.current, i * 2 + 1, [x, 0.005, chairZ], [0.78 * scale, 0.78 * scale, 1], undefined, -Math.PI / 2)
      put(
        lampRef.current,
        i,
        [x + 0.58 * scale, deskH + 0.1 * scale, deskZ - 0.28 * scale * zSign],
        [0.07 * scale, 0.18 * scale, 0.07 * scale],
      )
    })

    for (const ref of [deskBaseRef, deskTopRef, standRef, bezelRef, chairStemRef, chairSeatRef, chairBackRef, lipRef, shadowRef, lampRef]) {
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
      <instancedMesh ref={deskBaseRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color="#ffffff" roughness={0.84} />
      </instancedMesh>
      <instancedMesh ref={deskTopRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color="#ffffff" roughness={0.72} />
      </instancedMesh>
      <instancedMesh ref={standRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color={palette.deskBody} roughness={0.75} />
      </instancedMesh>
      <instancedMesh ref={bezelRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color={palette.deskBody} roughness={0.62} />
      </instancedMesh>
      <instancedMesh ref={chairStemRef} args={[undefined, undefined, count]}>
        <cylinderGeometry args={[0.45, 0.7, 1, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={chairSeatRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={chairBackRef} args={[GEO.unitBox, undefined, count]}>
        <meshStandardMaterial color="#ffffff" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={lipRef} args={[GEO.unitBox, undefined, count]}>
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>
      {lampsOn && (
        <instancedMesh ref={lampRef} args={[undefined, undefined, count]}>
          <cylinderGeometry args={[0.55, 0.7, 1, 8]} />
          <meshStandardMaterial
            color={palette.warn}
            emissive={palette.warn}
            emissiveIntensity={1.15}
            roughness={0.4}
          />
        </instancedMesh>
      )}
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
  text: string
  visible: boolean
}

// "waiting 3 min" over a waiting desk: fades in fast and out slowly; under reduced
// motion it simply stays.
function WaitBubble({
  memberId,
  bubble,
  reducedMotion,
}: {
  memberId: string
  bubble: WaitBubbleState
  reducedMotion: boolean
}) {
  const visible = reducedMotion || bubble.visible
  return (
    <span
      data-testid={`wait-bubble3d-${memberId}`}
      data-visible={visible ? "true" : "false"}
      aria-hidden={visible ? undefined : true}
      className="pointer-events-none absolute bottom-full mb-1 select-none whitespace-nowrap rounded-full border border-warn bg-surface px-2 py-0.5 font-sans text-[11px] font-medium tabular-nums text-warn shadow-xs"
      style={{
        opacity: visible ? 1 : 0,
        transition: reducedMotion
          ? "none"
          : `opacity ${visible ? WAIT_BUBBLE_FADE_IN_MS : WAIT_BUBBLE_FADE_OUT_MS}ms ease-out`,
      }}
    >
      {bubble.text}
    </span>
  )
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
      <ringGeometry args={[0.86 * scale, 1.02 * scale, 40]} />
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

// The merge check pops over the desk. Sampled in the frame loop against wall time, which
// is the clock merge animations are stamped in.
function MergePop({ anim, memberId, y, reducedMotion }: { anim: MergeAnimation; memberId: string; y: number; reducedMotion: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useFrame((state) => {
    const el = ref.current
    if (!el) return
    const sample = sampleMergePop(anim, Date.now(), reducedMotion)
    el.style.transform = `translateY(${(-sample.offsetY * 40).toFixed(1)}px) scale(${sample.scale.toFixed(2)})`
    el.style.opacity = String(sample.opacity)
    if (sample.progress < 1 && !reducedMotion) state.invalidate()
  })
  return (
    <Billboard position={[0, y, 0]}>
      <Html center transform={false} zIndexRange={[18, 0]}>
        <span
          ref={ref}
          data-testid={`merge-check3d-${memberId}`}
          role="img"
          aria-label="Merged"
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-ok bg-ok-soft font-mono text-[12px] font-bold text-ok shadow-xs"
        >
          <svg viewBox="0 0 12 12" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
            <path d="M2.5 6.2 5 8.7 9.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </Html>
    </Billboard>
  )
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
  // Scene time of a verified run's end, for the hop and cheer; null when there is none.
  cheerAt?: number | null
  monitorsLit?: boolean
  seating?: Seating
  hovered?: boolean
  onHover?: ((memberId: string, on: boolean) => void) | undefined
  waitBubble?: WaitBubbleState | null
  // Scene time of a fresh failure, for the rain cloud; null when there is none.
  rainAt?: number | null
}) {
  const { desk, scale, facing } = seat
  const { member, palette: hue } = desk
  const identity = useMemo(() => deriveCharacterIdentity(desk, theme), [desk, theme])
  const pose = useMemo(() => deriveCharacterPose(desk, { reducedMotion }), [desk, reducedMotion])
  const wait = useMemo(() => waitVisual(waitStage, reducedMotion), [waitStage, reducedMotion])
  const seed = useMemo(() => seedFromId(member.id), [member.id])
  const label = member.display_name.trim() || member.handle
  const codeTexture = useContext(CodeScreenContext)
  const clock = useContext(SceneClockContext)
  const away = seating !== "desk"

  const { x, z, zSign, deskOffsetZ, chairOffsetZ, facingYaw } = seatWorldCoords(seat, roomWidth, roomHeight)
  const deskW = 1.68 * scale
  const deskD = 0.9 * scale
  const deskH = 0.42 * scale
  const dimmed = desk.outOfQuota || desk.state === "out_of_quota"

  const sitRef = useRef<Group>(null)
  const screenMatRef = useRef<MeshStandardMaterial>(null)
  const stackRef = useRef<HTMLDivElement>(null)
  const sitY = 0.34 * scale
  const figureScale = scale * FIGURE_SCALE
  // Waiting on a person and failed are the loud states: their chips always show. Every
  // other chip shows on hover, keyboard focus or selection.
  const loud = desk.state === "waiting_approval" || desk.state === "failed"
  const chipShown = loud || selected || focused || hovered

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

  return (
    <group
      position={[x, 0, z]}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(desk)
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        onHover?.(member.id, true)
      }}
      onPointerOut={(event) => {
        event.stopPropagation()
        onHover?.(member.id, false)
      }}
    >
      {/* Floor selection highlight */}
      {selected && (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[deskW + 0.5, deskD + 0.95]} />
          <meshBasicMaterial color={palette.accent} transparent opacity={0.28} />
        </mesh>
      )}

      {/* Keyboard focus ring, kept visible under reduced motion */}
      {focused && <FocusRing scale={scale} color={palette.accent} />}

      {/* Soft pulse on a desk mentioned in the last minute. Off under reduced motion. */}
      {mentioned && !reducedMotion && <MentionPulseRing color={palette.accent} />}

      {/* Monitor screen face, turned toward the sitter. Working screens share one scrolling code texture. */}
      <mesh
        position={[0, deskH + 0.25 * scale, deskOffsetZ - 0.034 * scale * zSign]}
        rotation={[0, monitorScreenYaw(facing), 0]}
      >
        <planeGeometry args={[0.58 * scale, 0.3 * scale]} />
        <meshStandardMaterial
          ref={screenMatRef}
          color={pose.monitorMode === "glow" && codeTexture ? "#d7e4ea" : monitorColor}
          map={pose.monitorMode === "glow" ? (codeTexture ?? undefined) : undefined}
          emissive={monitorEmissive}
          emissiveIntensity={pose.monitorMode === "glow" && codeTexture ? 0.28 : monitorIntensity}
          roughness={0.4}
        />
      </mesh>

      {/* Queued state: clock on the monitor */}
      {pose.monitorMode === "clock" && (
        <group position={[0, deskH + 0.25 * scale, deskOffsetZ - 0.04 * scale * zSign]}>
          <mesh>
            <torusGeometry args={[0.095 * scale, 0.012 * scale, 8, 20]} />
            <meshBasicMaterial color={palette.ink} />
          </mesh>
          <mesh position={[0.025 * scale, 0, 0]} rotation={[0, 0, -Math.PI / 3]}>
            <boxGeometry args={[0.014 * scale, 0.05 * scale, 0.01]} />
            <meshBasicMaterial color={palette.accent} />
          </mesh>
        </group>
      )}

      {/* Busy for a persona: monitor showing the persona's badge */}
      {pose.monitorMode === "persona_badge" && pose.personaBadgeMotif && (
        <group position={[0, deskH + 0.25 * scale, deskOffsetZ - 0.042 * scale * zSign]}>
          <RolePinMesh
            motif={pose.personaBadgeMotif}
            mainColor={identity.mainColor}
            softColor={identity.softColor}
            zSign={1}
          />
        </group>
      )}

      {/* Soft glow halo on desk surface when working */}
      {pose.monitorMode === "glow" && (
        <mesh position={[0, deskH + 0.004, deskOffsetZ - 0.14 * scale * zSign]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.52 * scale, 24]} />
          <meshBasicMaterial color={hue.accent} transparent opacity={0.28} />
        </mesh>
      )}

      {/* Failed state: red desk lamp on the corner of the desk */}
      {pose.showRedLamp && (
        <group position={[0.58 * scale, deskH, deskOffsetZ - 0.12 * scale * zSign]}>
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

      {/* Merge check mark pop over the desk */}
      {mergeAnim && (
        <group position={[0, 0, deskOffsetZ]}>
          <MergePop anim={mergeAnim} memberId={member.id} y={deskH + 1.1 * scale} reducedMotion={reducedMotion} />
        </group>
      )}

      {wait?.cobweb && <CobwebMesh scale={scale} zSign={zSign} />}

      {/* The seated figure (hidden when out of quota, walking a handoff, or away from the desk) */}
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
                  <group position={[0, 0.4, 0]}>
                    <HourglassMesh color={palette.warn} animated={!reducedMotion} seed={seed} />
                  </group>
                )}
                {wait?.zSprite && <ZSprite reducedMotion={reducedMotion} />}
              </>
            }
          />
          {/* A short rain cloud over a fresh failure, above the slumped head. */}
          {rainAt !== null && !reducedMotion && (
            <group position={[0, 1.02, 0]}>
              <RainCloud3D startedAt={rainAt} palette={palette} />
            </group>
          )}
        </group>
      )}

      {/* One label per desk: name, status badge, approval, and quota note move and hide together. */}
      {!away && <LabelPlacement id={member.id} placementsRef={placementsRef} targetRef={stackRef} />}
      {!away && (
        <Billboard position={[0, DESK_LABEL_Y * scale, chairOffsetZ]}>
          <Html center transform={false} zIndexRange={[12, 0]} pointerEvents="none">
            {/* The outer box takes the collision shift; the inner one shows or hides the chip.
                A hidden chip stays in the page for the keyboard and screen readers. */}
            <div ref={stackRef} className="pointer-events-none">
            <div
              data-testid={`desk3d-chip-${member.id}`}
              data-shown={chipShown ? "true" : "false"}
              onPointerEnter={() => onHover?.(member.id, true)}
              onPointerLeave={() => onHover?.(member.id, false)}
              className={cx(
                "relative flex flex-col items-center gap-1 transition-opacity duration-150 motion-reduce:transition-none",
                chipShown
                  ? "pointer-events-auto opacity-100"
                  : "opacity-0 focus-within:pointer-events-auto focus-within:opacity-100",
              )}
            >
              {waitBubble && pose.showApprovalCard && (
                <WaitBubble memberId={member.id} bubble={waitBubble} reducedMotion={reducedMotion} />
              )}
              <button
                type="button"
                data-testid={`desk3d-${member.id}`}
                data-pose={pose.pose}
                data-cli={identity.cli}
                data-role-pin={identity.rolePin ?? undefined}
                data-focused={focused ? "true" : "false"}
                data-whereabouts={seating}
                data-wait-stage={waitStage}
                aria-label={`${label}, ${desk.stateLabel}${waitStage ? `, ${WAIT_STAGE_LABEL[waitStage]}` : ""}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelect(desk)
                }}
                className="rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  data-testid={`desk3d-label-${member.id}`}
                  className={cx(
                    "inline-flex max-w-36 items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-0.5 font-sans text-[12px] font-semibold text-ink shadow-xs",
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
                </span>
              </button>
              {pose.showApprovalCard && (
                <button
                  type="button"
                  data-testid={`approval-card3d-${member.id}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onSelect(desk)
                    onOpenApproval?.(desk)
                  }}
                  className="inline-flex min-h-6 items-center gap-1 rounded-md border border-warn bg-warn-soft px-1.5 py-0.5 font-sans text-[11px] font-medium text-warn shadow-xs hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
                  Waiting
                </button>
              )}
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
          </Html>
        </Billboard>
      )}
    </group>
  )
}

// Height of the standing pelvis above the floor; CharacterRig uses the same number.
// Walkers draw the rig at FIGURE_SCALE, so their pelvis is this high in the world.
const STAND_HIP = 0.31
const STAND_HIP_WORLD = STAND_HIP * FIGURE_SCALE

// One character drawn at the walkers' size, with its contact shadow.
function StandingFigure({
  shadowRef,
  shadowY = 0.006,
  children,
}: {
  shadowRef?: RefObject<Mesh | null>
  shadowY?: number
  children: ReactNode
}) {
  return (
    <>
      <mesh
        ref={shadowRef}
        geometry={GEO.disc}
        material={CONTACT_SHADOW_MAT}
        position={[0, shadowY, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[0.5 * FIGURE_SCALE, 0.5 * FIGURE_SCALE, 1]}
      />
      <group scale={FIGURE_SCALE}>{children}</group>
    </>
  )
}

function headingText(heading: "lounge" | "desk", arrived: boolean): string {
  if (heading === "desk") return "walking back to the desk"
  return arrived ? "in the lounge" : "walking to the lounge"
}

// An agent on its way to or from the lounge, or sitting there. The walk runs in the
// frame loop: eased start and stop along a path around the desks, legs and arms in
// opposite phase at a stride matched to the speed, and a damped turn into each leg.
export function RoamingAgent3D({
  identity,
  slot,
  from,
  desks,
  reducedMotion,
  label,
  memberId,
  stateLabel,
  onSelect,
  desk,
  cheerAt = null,
  heading = "lounge",
  selected = false,
  onArrived,
  walkIn = false,
  chat = null,
}: {
  identity: CharacterIdentity
  slot: LoungeSlot
  from: { x: number; z: number }
  desks: readonly WorldRect[]
  reducedMotion: boolean
  label: string
  memberId: string
  stateLabel: string
  onSelect: (desk: DeskInfo) => void
  desk: DeskInfo
  cheerAt?: number | null
  heading?: "lounge" | "desk"
  selected?: boolean
  onArrived?: ((memberId: string) => void) | undefined
  // True when the agent just left its desk: it walks over instead of already being there.
  walkIn?: boolean
  // This figure's line in a lounge gathering, shown while it is its turn.
  chat?: ChatTurn | null
}) {
  const rootRef = useRef<Group>(null)
  const compact = useCompactCanvas()
  const seed = useMemo(() => seedFromId(memberId), [memberId])
  const speed = WALK_SPEED_M_S * walkSpeedFactor(seed)
  const lane = laneOffset(seed)
  const destKey = `${heading}:${slot.id}:${slot.x}:${slot.z}`
  const path = useMemo(
    () =>
      heading === "desk"
        ? loungePath({ x: slot.x, z: slot.z }, { x: from.x, z: from.z }, desks)
        : loungePath({ x: from.x, z: from.z }, { x: slot.x, z: slot.z }, desks),
    [from.x, from.z, slot.x, slot.z, desks, heading],
  )
  const invalidate = useThree((state) => state.invalidate)
  // A figure that mounts in the lounge is already there, unless it just left its desk;
  // a new destination starts a walk.
  const [walkKey, setWalkKey] = useState(destKey)
  const [arrived, setArrived] = useState(reducedMotion || (heading === "lounge" && !walkIn))
  if (walkKey !== destKey) {
    setWalkKey(destKey)
    setArrived(reducedMotion)
  }
  const sitsHere = heading === "lounge" && slot.seated
  const walkRef = useRef<WalkDrive>({ mode: arrived && sitsHere ? "seated" : "standing", phase: 0, speed: 0 })
  const startRef = useRef<number | null>(null)
  const lastDistance = useRef(0)
  const reportedRef = useRef(false)
  // The path of the walk under way. The first walk starts at the desk (or the lounge
  // spot, going back); a later one starts where the figure stands, so a new spot in
  // the lounge never snaps it back to its desk first.
  const livePath = useRef<Vec2[]>(path)
  const liveDuration = useRef(walkDurationMs(path, speed))
  const firstWalk = useRef(true)
  const fromHere = useRef(false)
  useEffect(() => {
    startRef.current = null
    lastDistance.current = 0
    reportedRef.current = false
    if (firstWalk.current) firstWalk.current = false
    else fromHere.current = true
    invalidate()
  }, [walkKey, arrived, invalidate])
  useEffect(() => {
    if (!arrived || reportedRef.current) return
    reportedRef.current = true
    onArrived?.(memberId)
  }, [arrived, memberId, onArrived])

  const end = path[path.length - 1] ?? slot
  const first = path[0] ?? end
  const restY = arrived && sitsHere ? slot.y - STAND_HIP_WORLD : 0
  const restYaw = arrived && heading === "lounge" ? slot.yaw : 0
  // The transform props are read once: after mount the frame loop owns the figure, so a
  // change of destination never snaps it to a new place or heading.
  const [initial] = useState(() => ({
    x: arrived ? end.x : first.x,
    y: restY,
    z: arrived ? end.z : first.z,
    yaw: restYaw,
  }))
  const shadowRef = useRef<Mesh>(null)

  useFrame((state, delta) => {
    const root = rootRef.current
    if (!root) return
    // The contact shadow stays on the floor while the figure sits up on the sofa.
    if (shadowRef.current) shadowRef.current.position.y = 0.006 - root.position.y
    const dt = Math.min(delta, 0.25)
    const drive = walkRef.current
    if (!arrived && !reducedMotion) {
      const t = performance.now()
      if (startRef.current === null) {
        startRef.current = t
        const walk = fromHere.current
          ? loungePath({ x: root.position.x, z: root.position.z }, end, desks)
          : path
        livePath.current = walk
        liveDuration.current = walkDurationMs(walk, speed)
      }
      const walk = livePath.current
      const live = sampleLoungeWalk(walk, startRef.current, t, false, liveDuration.current)
      drive.phase += walkPhaseDelta(Math.max(0, live.distance - lastDistance.current))
      lastDistance.current = live.distance
      drive.speed = live.speed
      drive.mode = live.arrived ? (sitsHere ? "seated" : "standing") : "walking"
      // Each agent keeps to its own side of the path, eased in and out at the ends.
      const point = live.arrived ? live : pointWithLane(walk, live.progress, lane)
      root.position.x = point.x
      root.position.z = point.z
      if (live.walking) root.rotation.y = dampAngle(root.rotation.y, live.yaw, 10, dt)
      if (live.arrived) setArrived(true)
      state.invalidate()
      return
    }
    // Arrived: turn to face the room and sit down, then rest.
    drive.speed = 0
    drive.mode = sitsHere ? "seated" : "standing"
    if (reducedMotion) {
      // No walk and no turn: the figure is simply where it belongs.
      root.position.set(end.x, restY, end.z)
      root.rotation.y = restYaw
      return
    }
    root.position.x = damp(root.position.x, end.x, 12, dt)
    root.position.z = damp(root.position.z, end.z, 12, dt)
    root.position.y = damp(root.position.y, restY, 8, dt)
    root.rotation.y = dampAngle(root.rotation.y, restYaw, 6, dt)
    const settling =
      Math.abs(root.position.y - restY) > 0.002 ||
      Math.abs(root.rotation.y - restYaw) > 0.003 ||
      Math.abs(root.position.x - end.x) > 0.002
    if (settling) state.invalidate()
  })

  const showChip = !compact || selected
  return (
    <group ref={rootRef} position={[initial.x, initial.y, initial.z]} rotation={[0, initial.yaw, 0]} dispose={null}>
      <StandingFigure shadowRef={shadowRef} shadowY={0.006 - initial.y}>
        <CharacterRig
          identity={identity}
          seed={seed}
          pose={desk.state === "failed" ? "failed" : "idle"}
          animated={!reducedMotion}
          seated={false}
          walkRef={walkRef}
          cheerAt={cheerAt}
        />
      </StandingFigure>
      {/* A quiet head chip rides on the figure (no collision shift, so it never drifts); the full
          name shows on hover, focus, and when selected. On a phone canvas the chips would overlap,
          so the room overlay carries the lounge names and buttons instead. */}
      {showChip && (
        <Billboard position={[0, (arrived && sitsHere ? 1.15 : 1.22) * FIGURE_SCALE, 0]}>
          <Html center transform={false} zIndexRange={[12, 0]}>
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
                data-whereabouts={heading === "desk" ? "returning" : "lounge"}
                aria-label={`${label}, ${stateLabel}, ${headingText(heading, arrived)}`}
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
                  className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 bg-surface font-sans text-[10px] font-bold leading-none text-ink shadow-xs"
                  style={{ borderColor: identity.mainColor }}
                >
                  {label.trim().charAt(0).toUpperCase() || "?"}
                </span>
              </button>
              <span
                data-testid={`lounge-name-${memberId}`}
                className={cx(
                  "pointer-events-none absolute bottom-full mb-1 max-w-36 truncate whitespace-nowrap rounded-md border border-line bg-surface px-2 py-0.5 font-sans text-[12px] font-semibold text-ink shadow-xs group-focus-within:opacity-100 group-hover:opacity-100",
                  selected ? "opacity-100" : "opacity-0",
                )}
              >
                {label}
              </span>
            </div>
          </Html>
        </Billboard>
      )}
    </group>
  )
}

// An agent carrying a paper to another desk and walking back. Stamped and sampled in
// wall time (the animation queue's clock), along a path that goes around the desks.
export function WalkingHandoffActor3D({
  anim,
  fromSeat,
  toSeat,
  roomWidth,
  roomHeight,
  theme,
  desks,
  reducedMotion,
}: {
  anim: HandoffAnimation
  fromSeat: Seat
  toSeat: Seat
  roomWidth: number
  roomHeight: number
  theme: "light" | "dark"
  desks: readonly WorldRect[]
  reducedMotion: boolean
}) {
  const fromCoords = seatWorldCoords(fromSeat, roomWidth, roomHeight)
  const toCoords = seatWorldCoords(toSeat, roomWidth, roomHeight)
  const fromX = fromCoords.x
  const fromZ = fromCoords.z + fromCoords.chairOffsetZ
  const toX = toCoords.x
  const toZ = toCoords.z + toCoords.chairOffsetZ
  const identity = useMemo(() => deriveCharacterIdentity(fromSeat.desk, theme), [fromSeat.desk, theme])
  const seed = useMemo(() => seedFromId(fromSeat.desk.member.id), [fromSeat.desk.member.id])
  const lane = laneOffset(seed)
  const path = useMemo(
    () => loungePath({ x: fromX, z: fromZ }, { x: toX, z: toZ }, desks),
    [fromX, fromZ, toX, toZ, desks],
  )
  const rootRef = useRef<Group>(null)
  const paperRef = useRef<Group>(null)
  const walkRef = useRef<WalkDrive>({ mode: "standing", phase: 0, speed: 0, carrying: true })
  const last = useRef<{ x: number; z: number } | null>(null)

  useFrame((state, delta) => {
    const root = rootRef.current
    if (!root) return
    const dt = Math.max(1e-3, Math.min(delta, 0.25))
    const sample = sampleHandoffWalk(anim, [fromX, 0, fromZ], [toX, 0, toZ], Date.now(), reducedMotion)
    const point = pointWithLane(path, sample.travel, reducedMotion ? 0 : lane)
    const prev = last.current ?? point
    const moved = Math.hypot(point.x - prev.x, point.z - prev.z)
    last.current = point
    const drive = walkRef.current
    const walking = sample.phase === "walk_out" || sample.phase === "walk_back"
    drive.mode = walking ? "walking" : "standing"
    drive.phase += walkPhaseDelta(moved)
    drive.speed = walking ? Math.min(1, moved / dt / WALK_SPEED_M_S) : 0
    drive.carrying = sample.hasPaper
    root.position.set(point.x, 0, point.z)
    if (moved > 1e-4) {
      const yaw = Math.atan2(point.x - prev.x, point.z - prev.z)
      root.rotation.y = reducedMotion ? yaw : dampAngle(root.rotation.y, yaw, 12, dt)
    } else if (sample.phase === "deliver") {
      root.rotation.y = dampAngle(root.rotation.y, Math.atan2(toX - fromX, toZ - fromZ), 8, dt)
    }
    if (paperRef.current) paperRef.current.visible = sample.hasPaper
    if (sample.progress < 1 && !reducedMotion) state.invalidate()
  })

  return (
    <group ref={rootRef} position={[fromX, 0, fromZ]} dispose={null}>
      <StandingFigure>
        <CharacterRig
          identity={identity}
          seed={seed}
          pose="working"
          animated={!reducedMotion}
          seated={false}
          walkRef={walkRef}
          carrying
          armExtra={<CarriedPapers paperRef={paperRef} color={identity.mainColor} />}
        />
      </StandingFigure>
    </group>
  )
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

function visitBubbleText(visit: DeliveryVisit): string {
  return visit.ok ? `Delivering: ${visit.title}` : `Could not finish: ${visit.title}`
}

// Delivery by a visit: the delegate walks from its chair to the asker's desk with the
// papers, says what it brings, the asker answers with a check (or a cross when the run
// did not finish), and the delegate walks home. Timed on the scene clock from the end of
// the run, so a replay shows it too. Under reduced motion nobody walks: the asker's desk
// shows the answer, still, for as long as the visit would last.
export function DeliveryVisit3D({
  visit,
  fromDesk,
  path,
  timeline,
  asker,
  askerName,
  delegateName,
  theme,
  reducedMotion,
}: {
  visit: DeliveryVisit
  fromDesk: DeskInfo
  path: readonly Vec2[]
  timeline: VisitTimeline
  // The asker's chair, where the check shows.
  asker: { x: number; z: number; scale: number }
  askerName: string
  delegateName: string
  theme: "light" | "dark"
  reducedMotion: boolean
}) {
  const clock = useContext(SceneClockContext)
  const identity = useMemo(() => deriveCharacterIdentity(fromDesk, theme), [fromDesk, theme])
  const seed = useMemo(() => seedFromId(fromDesk.member.id), [fromDesk.member.id])
  const lane = laneOffset(seed)
  const rootRef = useRef<Group>(null)
  const paperRef = useRef<Group>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const checkRef = useRef<HTMLSpanElement>(null)
  const walkRef = useRef<WalkDrive>({ mode: "standing", phase: 0, speed: 0, carrying: true })
  const last = useRef<Vec2 | null>(null)
  const shown = useRef<VisitPhase | null>(null)
  const start = path[0] ?? { x: asker.x, z: asker.z }
  const checkPos: [number, number, number] = [asker.x + 0.34 * asker.scale, 1.5 * asker.scale, asker.z]
  // A visit starts from the scene clock, not from an input: ask for the first frame here,
  // and the frame loop keeps asking until the visit is over.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [invalidate, visit.runId])

  useFrame((state, delta) => {
    if (reducedMotion) return
    const root = rootRef.current
    if (!root) return
    const dt = Math.max(1e-3, Math.min(delta, 0.25))
    const age = sceneNowAt(clock.current, performance.now()) - visit.endedAt
    const sample = sampleVisit(timeline, age)
    const point = pointWithLane(path, sample.travel, lane)
    const prev = last.current ?? point
    const moved = Math.hypot(point.x - prev.x, point.z - prev.z)
    last.current = point
    const walking = sample.phase === "out" || sample.phase === "back"
    const drive = walkRef.current
    drive.mode = walking && sample.speed > 0.02 ? "walking" : "standing"
    drive.phase += walkPhaseDelta(moved)
    drive.speed = walking ? sample.speed : 0
    drive.carrying = sample.phase === "out" || sample.phase === "deliver"
    root.position.set(point.x, 0, point.z)
    if (moved > 1e-4) {
      root.rotation.y = dampAngle(root.rotation.y, Math.atan2(point.x - prev.x, point.z - prev.z), 12, dt)
    } else if (sample.phase === "deliver" || sample.phase === "check") {
      root.rotation.y = dampAngle(root.rotation.y, Math.atan2(asker.x - point.x, asker.z - point.z), 8, dt)
    }
    if (paperRef.current) paperRef.current.visible = drive.carrying
    if (shown.current !== sample.phase) {
      shown.current = sample.phase
      if (bubbleRef.current) bubbleRef.current.style.opacity = sample.phase === "deliver" ? "1" : "0"
      if (checkRef.current) checkRef.current.style.opacity = sample.phase === "check" ? "1" : "0"
    }
    if (sample.phase !== "done") state.invalidate()
  })

  const check = (
    <Billboard position={checkPos}>
      <Html center transform={false} zIndexRange={[16, 0]}>
        <span
          ref={checkRef}
          data-testid={`visit3d-check-${visit.runId}`}
          role="img"
          aria-label={visit.ok ? `${askerName} got it from ${delegateName}` : `${askerName} heard back from ${delegateName}`}
          className={cx(
            "pointer-events-none inline-flex h-7 w-7 items-center justify-center rounded-full border shadow-xs transition-opacity duration-300 motion-reduce:transition-none",
            visit.ok ? "border-ok bg-ok-soft text-ok" : "border-danger bg-danger-soft text-danger",
          )}
          style={{ opacity: reducedMotion ? 1 : 0 }}
        >
          <svg viewBox="0 0 12 12" className="h-4 w-4" fill="none" aria-hidden="true">
            {visit.ok ? (
              <path d="M2.5 6.2 5 8.7 9.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M3.5 3.5 8.5 8.5M8.5 3.5 3.5 8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
        </span>
      </Html>
    </Billboard>
  )

  if (reducedMotion) return check

  return (
    <group>
      {check}
      <group ref={rootRef} position={[start.x, 0, start.z]} dispose={null}>
        <StandingFigure>
          <CharacterRig
            identity={identity}
            seed={seed}
            pose="idle"
            animated
            seated={false}
            walkRef={walkRef}
            carrying
            armExtra={<CarriedPapers paperRef={paperRef} color={identity.mainColor} />}
          />
        </StandingFigure>
        <Billboard position={[0, 1.62 * FIGURE_SCALE, 0]}>
          <Html center transform={false} zIndexRange={[16, 0]}>
            <span
              ref={bubbleRef}
              data-testid={`visit3d-bubble-${visit.runId}`}
              className="pointer-events-none block max-w-56 select-none truncate whitespace-nowrap rounded-xl border border-accent bg-surface px-2 py-0.5 font-sans text-[11px] font-medium text-ink shadow-xs transition-opacity duration-150"
              style={{ opacity: 0 }}
            >
              {visitBubbleText(visit)}
            </span>
          </Html>
        </Billboard>
      </group>
    </group>
  )
}

export function TaskBoard3D({
  notes,
  floorD,
  wallT,
  palette,
}: {
  notes: TaskBoardNote[]
  floorD: number
  wallT: number
  palette: ScenePalette
}) {
  const boardW = Math.max(2.6, Math.min(6.4, notes.length * 1.15 + 0.8))
  const boardH = 0.78
  const z = -floorD / 2 + wallT + 0.03

  return (
    <group position={[0, 0.64, z]}>
      {/* Board frame on the back wall */}
      <mesh>
        <boxGeometry args={[boardW, boardH, 0.04]} />
        <meshStandardMaterial color={palette.surface} roughness={0.75} />
        <Edges threshold={15} color={palette.line} />
      </mesh>
      {notes.slice(0, 6).map((note, index, list) => {
        const span = (list.length - 1) * 0.92
        const nx = -span / 2 + index * 0.92
        return (
          <group key={note.id} position={[nx, -0.02, 0.03]}>
            <mesh>
              <boxGeometry args={[0.78, 0.46, 0.02]} />
              <meshStandardMaterial color={note.bg} roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.18, 0.012]}>
              <boxGeometry args={[0.78, 0.08, 0.01]} />
              <meshBasicMaterial color={note.accent} />
            </mesh>
          </group>
        )
      })}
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
