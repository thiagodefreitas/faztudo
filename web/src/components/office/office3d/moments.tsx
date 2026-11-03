import { useFrame } from "@react-three/fiber"
import { useLayoutEffect, useMemo, useRef } from "react"
import { Color, type InstancedMesh, Object3D, type Group } from "three"
import type { AgentLink, Courier, OfficeMoment } from "../life"
import type { PlacedZone } from "../layout"
import {
  beaconRotation,
  CONFETTI_MAX,
  CONFETTI_PER_BURST,
  type LoungeLayout,
  sampleArc,
  sampleConfetti,
} from "./life"
import type { ScenePalette } from "./scene3d"
import { toWorld } from "./coords"

export function LoungeSet3D({
  layout,
  palette,
}: {
  layout: LoungeLayout
  palette: ScenePalette
}) {
  return (
    <group>
      <mesh position={[layout.x, 0.006, layout.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[layout.w, layout.d]} />
        <meshStandardMaterial color={palette.accentSoft} roughness={0.92} />
      </mesh>
      <mesh position={[layout.sofa.x, layout.sofa.y, layout.sofa.z]} castShadow receiveShadow>
        <boxGeometry args={[layout.sofa.w, layout.sofa.h, layout.sofa.d]} />
        <meshStandardMaterial color={palette.chair} roughness={0.78} />
      </mesh>
      <mesh
        position={[layout.sofa.x, layout.sofa.y + layout.sofa.h * 0.55, layout.sofa.z - layout.sofa.d * 0.38]}
        castShadow
      >
        <boxGeometry args={[layout.sofa.w * 0.96, layout.sofa.h * 0.7, 0.08]} />
        <meshStandardMaterial color={palette.deskBody} roughness={0.8} />
      </mesh>
      <mesh position={[layout.table.x, layout.table.y, layout.table.z]} castShadow receiveShadow>
        <boxGeometry args={[layout.table.w, layout.table.h, layout.table.d]} />
        <meshStandardMaterial color={palette.deskTop} roughness={0.7} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`arm-${side}`}
          position={[layout.sofa.x + side * (layout.sofa.w / 2 + 0.04), layout.sofa.y + 0.08, layout.sofa.z]}
          castShadow
        >
          <boxGeometry args={[0.1, layout.sofa.h + 0.16, layout.sofa.d]} />
          <meshStandardMaterial color={palette.deskBody} roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[layout.table.x, layout.table.y + layout.table.h / 2 + 0.03, layout.table.z]} castShadow>
        <cylinderGeometry args={[0.05, 0.04, 0.07, 10]} />
        <meshStandardMaterial color={palette.accent} roughness={0.6} />
      </mesh>
      <mesh position={[layout.plant.x, 0.08, layout.plant.z]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 0.16, 8]} />
        <meshStandardMaterial color={palette.deskBody} roughness={0.74} />
      </mesh>
      <mesh position={[layout.plant.x, 0.28, layout.plant.z]} castShadow>
        <sphereGeometry args={[0.16, 10, 8]} />
        <meshStandardMaterial color={palette.accent} roughness={0.85} />
      </mesh>
    </group>
  )
}

export function ConfettiBurst3D({
  origin,
  startedAt,
  now,
  reducedMotion,
  bursts,
}: {
  origin: [number, number, number]
  startedAt: number
  now: number
  reducedMotion: boolean
  bursts: number
}) {
  const count = Math.min(CONFETTI_PER_BURST, Math.floor(CONFETTI_MAX / Math.max(1, bursts)))
  const meshRef = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const color = useMemo(() => new Color(), [])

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
  }

  useLayoutEffect(() => {
    write(now)
    // Origin and reduced motion are the only layout inputs; useFrame keeps the burst moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin[0], origin[1], origin[2], startedAt, reducedMotion, count])

  useFrame((state) => {
    if (reducedMotion) return
    write(Date.now())
    state.invalidate()
  })

  if (count <= 0) return null
  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <boxGeometry args={[1, 1, 0.35]} />
      <meshBasicMaterial />
    </instancedMesh>
  )
}

export function ZoneAlarm3D({
  zone,
  palette,
  reducedMotion,
}: {
  zone: { x: number; z: number; w: number; d: number }
  roomWidth: number
  roomHeight: number
  palette: ScenePalette
  reducedMotion: boolean
}) {
  const barRef = useRef<Group>(null)
  const cornerX = zone.x + zone.w / 2 - 0.16
  const cornerZ = zone.z - zone.d / 2 + 0.16

  useFrame((state) => {
    if (!barRef.current) return
    barRef.current.rotation.y = beaconRotation(state.clock.elapsedTime, reducedMotion)
    if (!reducedMotion) state.invalidate()
  })

  return (
    <group>
      <mesh position={[zone.x, 0.012, zone.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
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
  const point = sampleArc(from, to, progress)
  const spinRef = useRef<Group>(null)
  useFrame((state) => {
    if (!spinRef.current || reducedMotion) return
    spinRef.current.rotation.y = state.clock.elapsedTime * 3.2
    state.invalidate()
  })
  return (
    <group ref={spinRef} position={point}>
      <mesh castShadow>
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
