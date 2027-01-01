import { SceneLabel } from "./scene-label"
import { useFrame, useThree } from "@react-three/fiber"
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import {
  CatmullRomCurve3,
  Color,
  type Group,
  type InstancedMesh,
  type Mesh,
  Object3D,
  TubeGeometry,
  Vector3,
} from "three"
import type { AgentLink, OfficeMoment } from "../life"
import type { PlacedZone } from "../layout"
import {
  CONFETTI_MAX,
  CONFETTI_PER_BURST,
  type LoungeLayout,
  RAIN_CLOUD_MS,
  SOFA_ARM_W,
  sampleArc,
  sampleConfetti,
} from "./life"
import { basicMat, CONTACT_SHADOW_MAT, GEO, stdMat, WALNUT_DETAIL } from "./materials"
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
  // sofa instead. The names and buttons are in the Room panel over the canvas.
  compactNames?: readonly string[] | undefined
}) {
  const frame = stdMat("#294b51", 0.86)
  const cushions = stdMat("#739b93", 0.92)
  const trim = stdMat("#a9784e", 0.56)
  return (
    <group>
      <mesh position={[layout.x, 0.006, layout.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[layout.w, layout.d]} />
        <meshStandardMaterial color="#7796ac" roughness={0.96} />
      </mesh>
      <mesh
        geometry={GEO.disc}
        material={CONTACT_SHADOW_MAT}
        position={[layout.sofa.x, 0.008, layout.sofa.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[layout.sofa.w * 1.3, layout.sofa.d * 1.8, 1]}
      />
      <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x, layout.sofa.y, layout.sofa.z]} scale={[layout.sofa.w, layout.sofa.h, layout.sofa.d]} material={frame} />
      {/* The backrest stands behind the sitters, on the side away from the table. */}
      <mesh
        position={[
          layout.sofa.x,
          layout.sofa.y + layout.sofa.h * 0.55,
          layout.sofa.z - layout.facing * layout.sofa.d * 0.38,
        ]}
        geometry={GEO.furnitureBox}
        scale={[layout.sofa.w * 0.96, layout.sofa.h * 0.95, 0.15]}
        material={frame}
      />
      <mesh geometry={GEO.furnitureBox} position={[layout.table.x, layout.table.y, layout.table.z]} scale={[layout.table.w, 0.09, layout.table.d]}>
        <meshStandardMaterial color={palette.deskTop} map={WALNUT_DETAIL} roughness={0.62} />
      </mesh>
      <mesh geometry={GEO.furnitureBox} position={[layout.table.x, layout.table.y / 2, layout.table.z]} scale={[layout.table.w * 0.55, layout.table.y, layout.table.d * 0.55]} material={stdMat(palette.deskBody, 0.82)} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x + side * (layout.sofa.w / 2 + SOFA_ARM_W / 2), layout.sofa.y + 0.08, layout.sofa.z]} scale={[SOFA_ARM_W, layout.sofa.h + 0.16, layout.sofa.d]} material={frame} />
          <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x + side * layout.sofa.w * 0.25, layout.sofa.y + layout.sofa.h / 2 + 0.035, layout.sofa.z]} scale={[layout.sofa.w * 0.47, 0.1, layout.sofa.d * 0.83]} material={cushions} />
          <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x + side * layout.sofa.w * 0.25, layout.sofa.y + layout.sofa.h * 0.55, layout.sofa.z - layout.facing * layout.sofa.d * 0.24]} scale={[layout.sofa.w * 0.455, layout.sofa.h * 0.77, 0.13]} material={cushions} />
          <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x + side * layout.sofa.w * 0.38, 0.057, layout.sofa.z]} scale={[0.06, 0.1, layout.sofa.d * 0.88]} material={trim} />
        </group>
      ))}
      <mesh geometry={GEO.furnitureBox} position={[layout.sofa.x + layout.sofa.w * 0.34, layout.sofa.y + layout.sofa.h * 0.8, layout.sofa.z - layout.facing * 0.15]} rotation={[0.18 * layout.facing, 0.2, -0.22]} scale={[0.24, 0.24, 0.10]} material={stdMat("#d9a86f", 0.9)} />
      <mesh position={[layout.table.x, layout.table.y + layout.table.h / 2 + 0.03, layout.table.z]} material={stdMat(palette.accent, 0.6)}>
        <cylinderGeometry args={[0.05, 0.04, 0.07, 10]} />
      </mesh>
      <group position={[layout.table.x - layout.table.w * 0.29, layout.table.y + 0.05, layout.table.z]} rotation={[0, 0.34, 0]}>
        <mesh geometry={GEO.furnitureBox} position-y={0.018} scale={[0.19, 0.035, 0.15]} material={stdMat("#885f52", 0.72)} />
        <mesh geometry={GEO.unitBox} position-y={0.034} scale={[0.17, 0.01, 0.13]} material={stdMat("#ccb59a", 0.78)} />
        <mesh geometry={GEO.furnitureBox} position-y={0.049} scale={[0.2, 0.014, 0.145]} material={stdMat("#af8459", 0.72)} />
      </group>
      <group position={[layout.plant.x, 0, layout.plant.z]}>
        <mesh position={[0, 0.12, 0]} material={stdMat("#b97759", 0.74)}>
          <cylinderGeometry args={[0.14, 0.11, 0.24, 12]} />
        </mesh>
        {[-2, -1, 0, 1, 2].map((side) => (
          <mesh key={side} geometry={GEO.glass} position={[side * 0.062, 0.43 - Math.abs(side) * 0.035, side % 2 * 0.055]} rotation={[0.3, side * 0.23, -side * 0.37]} scale={[0.062, 0.24, 0.029]} material={stdMat(side % 2 ? "#79a580" : "#4f826a", 0.68)} />
        ))}
      </group>
      <SceneLabel position={[layout.x, 1.55, layout.z]} center layer={11} interactive={false}>
        {compactNames && compactNames.length > 0 ? (
          <span
            data-testid="lounge3d-count"
            aria-hidden="true"
            title={compactNames.join(", ")}
            className="pointer-events-none select-none whitespace-nowrap rounded-md border border-line bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted shadow-xs"
          >
            Lounge {compactNames.length}
          </span>
        ) : null}
      </SceneLabel>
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

// The link between an agent who asked and the one doing the work: one thin tube along
// a raised arc, a single draw call.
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
  const [fx, fy, fz] = from
  const [tx, ty, tz] = to
  const geometry = useMemo(() => {
    const a: [number, number, number] = [fx, fy, fz]
    const b: [number, number, number] = [tx, ty, tz]
    const points = []
    for (let i = 0; i <= 12; i += 1) {
      const p = sampleArc(a, b, i / 12)
      points.push(new Vector3(p[0], p[1], p[2]))
    }
    return new TubeGeometry(new CatmullRomCurve3(points), 24, 0.024, 5, false)
  }, [fx, fy, fz, tx, ty, tz])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh geometry={geometry} material={basicMat(palette.accent, active ? 0.85 : 0.4)} />
  )
}

// A small grey cloud with rain over a failed agent's head, for a few seconds after the
// failure. It falls quiet and hides by itself; under reduced motion it is not drawn.
export function RainCloud3D({
  startedAt,
  palette,
}: {
  // Scene time of the failure.
  startedAt: number
  palette: ScenePalette
}) {
  const clock = useContext(SceneClockContext)
  const ref = useRef<Group>(null)
  const drops = useRef<(Mesh | null)[]>([])
  const cloud = stdMat(palette.faint, 0.9)
  const rain = basicMat(palette.accent, 0.75)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [invalidate, startedAt])

  useFrame((state) => {
    const group = ref.current
    if (!group) return
    const age = sceneNowAt(clock.current, performance.now()) - startedAt
    const on = age >= 0 && age < RAIN_CLOUD_MS
    group.visible = on
    if (!on) return
    // Fade in quickly, drift a little, shrink away at the end.
    const grow = Math.min(1, age / 250) * Math.min(1, (RAIN_CLOUD_MS - age) / 400)
    group.scale.setScalar(0.6 + 0.4 * grow)
    group.position.x = Math.sin(age / 700) * 0.02
    drops.current.forEach((drop, i) => {
      if (!drop) return
      const fall = ((age / 520 + i * 0.37) % 1 + 1) % 1
      drop.position.y = -0.08 - fall * 0.22
      drop.visible = grow > 0.2
    })
    state.invalidate()
  })

  return (
    <group ref={ref} dispose={null}>
      <mesh geometry={GEO.cloudPuff} material={cloud} position={[-0.06, 0, 0]} />
      <mesh geometry={GEO.cloudPuff} material={cloud} position={[0.07, 0.02, 0]} scale={1.2} />
      {[-0.08, 0, 0.08].map((x, i) => (
        <mesh
          key={x}
          ref={(mesh) => {
            drops.current[i] = mesh
          }}
          geometry={GEO.rainDrop}
          material={rain}
          position={[x, -0.1, 0]}
        />
      ))}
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

export type { AgentLink, OfficeMoment }
