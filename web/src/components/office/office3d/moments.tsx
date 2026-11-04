import { Billboard, Html } from "@react-three/drei"
import { useFrame } from "@react-three/fiber"
import { useContext, useLayoutEffect, useMemo, useRef } from "react"
import { Color, type InstancedMesh, Object3D, type Group } from "three"
import { type AgentLink, COURIER_MS, type Courier, type OfficeMoment } from "../life"
import type { PlacedZone } from "../layout"
import {
  CONFETTI_MAX,
  CONFETTI_PER_BURST,
  type LoungeLayout,
  sampleArc,
  sampleConfetti,
} from "./life"
import { CONTACT_SHADOW_MAT, GEO, stdMat } from "./materials"
import { sceneNowAt } from "./motion"
import { SceneClockContext } from "./rig"
import type { ScenePalette } from "./scene3d"
import { toWorld } from "./coords"

// How long the confetti flies and how long the alarm beacon turns before it rests lit.
export const CONFETTI_FLIGHT_MS = 1700
export const BEACON_TURN_MS = 4000

export function LoungeSet3D({
  layout,
  palette,
  compactNames,
}: {
  layout: LoungeLayout
  palette: ScenePalette
  // On a phone canvas the figures' chips would overlap; one quiet count sits over the
  // sofa instead. The names and buttons are in the lounge list above the canvas.
  compactNames?: readonly string[] | undefined
}) {
  const frame = stdMat(palette.deskBody, 0.8)
  return (
    <group>
      <mesh position={[layout.x, 0.006, layout.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[layout.w, layout.d]} />
        <meshStandardMaterial color={palette.accentSoft} roughness={0.92} />
      </mesh>
      <mesh
        geometry={GEO.disc}
        material={CONTACT_SHADOW_MAT}
        position={[layout.sofa.x, 0.008, layout.sofa.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[layout.sofa.w * 1.3, layout.sofa.d * 1.8, 1]}
      />
      <mesh position={[layout.sofa.x, layout.sofa.y, layout.sofa.z]} material={stdMat(palette.chair, 0.78)}>
        <boxGeometry args={[layout.sofa.w, layout.sofa.h, layout.sofa.d]} />
      </mesh>
      <mesh
        position={[layout.sofa.x, layout.sofa.y + layout.sofa.h * 0.55, layout.sofa.z - layout.sofa.d * 0.38]}
        material={frame}
      >
        <boxGeometry args={[layout.sofa.w * 0.96, layout.sofa.h * 0.7, 0.08]} />
      </mesh>
      <mesh position={[layout.table.x, layout.table.y, layout.table.z]} material={stdMat(palette.deskTop, 0.7)}>
        <boxGeometry args={[layout.table.w, layout.table.h, layout.table.d]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`arm-${side}`}
          position={[layout.sofa.x + side * (layout.sofa.w / 2 + 0.04), layout.sofa.y + 0.08, layout.sofa.z]}
          material={frame}
        >
          <boxGeometry args={[0.1, layout.sofa.h + 0.16, layout.sofa.d]} />
        </mesh>
      ))}
      <mesh position={[layout.table.x, layout.table.y + layout.table.h / 2 + 0.03, layout.table.z]} material={stdMat(palette.accent, 0.6)}>
        <cylinderGeometry args={[0.05, 0.04, 0.07, 10]} />
      </mesh>
      <mesh position={[layout.plant.x, 0.08, layout.plant.z]} material={stdMat(palette.deskBody, 0.74)}>
        <cylinderGeometry args={[0.07, 0.09, 0.16, 8]} />
      </mesh>
      <mesh position={[layout.plant.x, 0.28, layout.plant.z]} material={stdMat(palette.accent, 0.85)}>
        <sphereGeometry args={[0.16, 10, 8]} />
      </mesh>
      {compactNames && compactNames.length > 0 && (
        <Billboard position={[layout.x, 1.15, layout.z]}>
          <Html center transform={false} zIndexRange={[11, 0]}>
            <span
              data-testid="lounge3d-count"
              aria-hidden="true"
              title={compactNames.join(", ")}
              className="pointer-events-none select-none whitespace-nowrap rounded-md border border-line bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted shadow-xs"
            >
              Lounge {compactNames.length}
            </span>
          </Html>
        </Billboard>
      )}
    </group>
  )
}

export function ConfettiBurst3D({
  origin,
  startedAt,
  reducedMotion,
  bursts,
}: {
  origin: [number, number, number]
  // Scene time the run ended; the flight is timed on the interpolated scene clock.
  startedAt: number
  reducedMotion: boolean
  bursts: number
}) {
  const count = Math.min(CONFETTI_PER_BURST, Math.floor(CONFETTI_MAX / Math.max(1, bursts)))
  const meshRef = useRef<InstancedMesh>(null)
  const clock = useContext(SceneClockContext)
  const dummy = useMemo(() => new Object3D(), [])
  const color = useMemo(() => new Color(), [])
  const landed = useRef(false)

  const write = (stamp: number) => {
    const mesh = meshRef.current
    if (!mesh) return
    const particles = sampleConfetti(origin, startedAt, stamp, reducedMotion, count)
    particles.forEach((particle, i) => {
      dummy.position.set(particle.x, particle.y, particle.z)
      dummy.rotation.set(particle.rx, particle.ry, particle.rz)
      dummy.scale.setScalar(0.045)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, color.set(particle.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }

  useLayoutEffect(() => {
    landed.current = false
    write(sceneNowAt(clock.current, performance.now()))
    // Origin and reduced motion are the only layout inputs; useFrame keeps the burst moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin[0], origin[1], origin[2], startedAt, reducedMotion, count])

  useFrame((state) => {
    if (reducedMotion || landed.current) return
    const stamp = sceneNowAt(clock.current, performance.now())
    write(stamp)
    // Once the pieces are on the floor the burst stops asking for frames.
    if (stamp - startedAt > CONFETTI_FLIGHT_MS) landed.current = true
    else state.invalidate()
  })

  if (count <= 0) return null
  return (
    <instancedMesh ref={meshRef} args={[GEO.unitBox, undefined, count]}>
      <meshBasicMaterial />
    </instancedMesh>
  )
}

// A failed run tints its zone and lights a beacon. The beacon turns for a few seconds
// after the failure, then rests lit; under reduced motion it is lit and still.
export function ZoneAlarm3D({
  zone,
  palette,
  reducedMotion,
  startedAt,
}: {
  zone: { x: number; z: number; w: number; d: number }
  palette: ScenePalette
  reducedMotion: boolean
  // Scene time of the failure.
  startedAt: number
}) {
  const barRef = useRef<Group>(null)
  const clock = useContext(SceneClockContext)
  const cornerX = zone.x + zone.w / 2 - 0.16
  const cornerZ = zone.z - zone.d / 2 + 0.16

  useFrame((state, delta) => {
    if (!barRef.current || reducedMotion) return
    const age = sceneNowAt(clock.current, performance.now()) - startedAt
    if (age < 0 || age > BEACON_TURN_MS) return
    barRef.current.rotation.y += delta * 2.4
    state.invalidate()
  })

  return (
    <group>
      <mesh position={[zone.x, 0.012, zone.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[zone.w, zone.d]} />
        <meshStandardMaterial color={palette.danger} transparent opacity={0.22} roughness={1} />
      </mesh>
      <group position={[cornerX, 0, cornerZ]}>
        <mesh position={[0, 0.38, 0]}>
          <cylinderGeometry args={[0.03, 0.04, 0.76, 8]} />
          <meshStandardMaterial color={palette.line} roughness={0.55} />
        </mesh>
        <group ref={barRef} position={[0, 0.78, 0]}>
          <mesh position={[0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.045, 0.045, 0.28, 8]} />
            <meshStandardMaterial
              color={palette.danger}
              emissive={palette.danger}
              emissiveIntensity={1.4}
              roughness={0.3}
            />
          </mesh>
        </group>
      </group>
    </group>
  )
}

export function AgentLinkArc3D({
  from,
  to,
  palette,
  active,
}: {
  from: [number, number, number]
  to: [number, number, number]
  palette: ScenePalette
  active: boolean
}) {
  const points = useMemo(() => {
    const list: [number, number, number][] = []
    for (let i = 0; i <= 8; i += 1) list.push(sampleArc(from, to, i / 8))
    return list
  }, [from, to])

  return (
    <group>
      {points.slice(0, -1).map((point, index) => {
        const next = points[index + 1]!
        const mid: [number, number, number] = [
          (point[0] + next[0]) / 2,
          (point[1] + next[1]) / 2,
          (point[2] + next[2]) / 2,
        ]
        const len = Math.hypot(next[0] - point[0], next[1] - point[1], next[2] - point[2])
        const yaw = Math.atan2(next[0] - point[0], next[2] - point[2])
        const pitch = Math.atan2(next[1] - point[1], Math.hypot(next[0] - point[0], next[2] - point[2]))
        return (
          <mesh key={index} position={mid} rotation={[pitch, yaw, 0]}>
            <boxGeometry args={[0.045, 0.045, len]} />
            <meshBasicMaterial
              color={palette.accent}
              transparent
              opacity={active ? 0.85 : 0.4}
            />
          </mesh>
        )
      })}
    </group>
  )
}

// The parcel flies along its arc every frame, from the progress the page gave at its last
// tick plus the scene time since.
export function CourierParcel3D({
  from,
  to,
  progress,
  ok,
  palette,
  reducedMotion,
}: {
  from: [number, number, number]
  to: [number, number, number]
  progress: number
  ok: boolean
  palette: ScenePalette
  reducedMotion: boolean
}) {
  const clock = useContext(SceneClockContext)
  const ref = useRef<Group>(null)
  const start = sampleArc(from, to, progress)
  useFrame((state, delta) => {
    const group = ref.current
    if (!group) return
    const live = reducedMotion
      ? progress
      : Math.min(1, progress + (sceneNowAt(clock.current, performance.now()) - clock.current.now) / COURIER_MS)
    const point = sampleArc(from, to, live)
    group.position.set(point[0], point[1], point[2])
    if (reducedMotion) return
    group.rotation.y += delta * 3.2
    if (live < 1) state.invalidate()
  })
  return (
    <group ref={ref} position={start}>
      <mesh>
        <boxGeometry args={[0.12, 0.09, 0.16]} />
        <meshStandardMaterial color={ok ? palette.accent : palette.danger} roughness={0.45} />
      </mesh>
    </group>
  )
}

export function zoneWorldOf(
  zones: readonly PlacedZone[],
  roomWidth: number,
  roomHeight: number,
  point: { x: number; z: number },
): { id: string; x: number; z: number; w: number; d: number } | null {
  for (const zone of zones) {
    const world = toWorld(zone, roomWidth, roomHeight)
    if (Math.abs(point.x - world.x) <= world.w / 2 && Math.abs(point.z - world.z) <= world.d / 2) {
      return { id: zone.id, ...world }
    }
  }
  return null
}

export function memberHandle(members: readonly { id: string; handle: string }[], id: string): string {
  return members.find((member) => member.id === id)?.handle ?? id
}

export type { AgentLink, Courier, OfficeMoment }
