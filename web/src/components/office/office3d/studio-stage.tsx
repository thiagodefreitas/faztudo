import { useFrame, useThree } from "@react-three/fiber"
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { Color, type DirectionalLight, type Group } from "three"
import type { WorldRect } from "./life"
import { GEO, stdMat } from "./materials"
import type { TimeOfDayLighting } from "./poses"
import type { ScenePalette } from "./scene3d"
import { studioFloorTexture, studioPrintTexture, studioTextileTexture } from "./studio-textures"
import { StudioWindows } from "./studio-windows"

export const STUDIO_WALL_THICKNESS = 0.22
const WALL_HEIGHT = 1.25
const SIDE_HEIGHT = 1.08
const TEXTILE = studioTextileTexture()
const WALL_PRINT = studioPrintTexture()

export function StudioRug({ bounds, tint, height = 0.006 }: { bounds: WorldRect; tint: string; height?: number }) {
  const border = useMemo(() => new Color(tint).multiplyScalar(0.65), [tint])
  return (
    <group position={[bounds.x, height, bounds.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh receiveShadow>
        <planeGeometry args={[bounds.w, bounds.d]} />
        <meshStandardMaterial color={border} roughness={0.96} />
      </mesh>
      <mesh receiveShadow position={[0, 0, 0.001]}>
        <planeGeometry args={[Math.max(bounds.w - 0.1, 0.1), Math.max(bounds.d - 0.1, 0.1)]} />
        <meshStandardMaterial color={tint} map={TEXTILE} bumpMap={TEXTILE} bumpScale={0.012} roughness={0.97} />
      </mesh>
    </group>
  )
}

// Only stationary furniture casts into the directional map.
// The map is reused through character motion and camera movement.
export function StudioKeyLight({ lighting, span, layoutKey }: {
  lighting: TimeOfDayLighting
  span: number
  layoutKey: string
}) {
  const light = useRef<DirectionalLight>(null)
  const invalidate = useThree((state) => state.invalidate)
  const [x, y, z] = lighting.sunPosition
  const reach = span * 0.74 + 1
  useLayoutEffect(() => {
    if (!light.current) return
    light.current.shadow.camera.updateProjectionMatrix()
    light.current.shadow.needsUpdate = true
    invalidate()
  }, [reach, layoutKey, x, y, z, invalidate])
  return (
    <directionalLight
      ref={light}
      castShadow
      color={lighting.keyLight}
      position={[x, y, z]}
      intensity={lighting.keyIntensity + (lighting.deskLamps ? 0.36 : 0.1)}
      shadow-autoUpdate={false}
      shadow-mapSize={[1024, 1024]}
      shadow-camera-left={-reach}
      shadow-camera-right={reach}
      shadow-camera-top={reach}
      shadow-camera-bottom={-reach}
      shadow-camera-near={0.1}
      shadow-camera-far={reach * 2 + 25}
      shadow-bias={-0.00032}
      shadow-normalBias={0.018}
      shadow-intensity={0.63}
      shadow-radius={2.2}
    />
  )
}

export function StudioArchitecture({ width, depth, palette, lighting, rearDisplay, leftDisplay }: {
  width: number
  depth: number
  palette: ScenePalette
  lighting: TimeOfDayLighting
  rearDisplay: ReactNode
  leftDisplay: ReactNode
}) {
  const floor = useMemo(() => studioFloorTexture(width, depth), [width, depth])
  useEffect(() => () => floor.dispose(), [floor])
  const wallThickness = STUDIO_WALL_THICKNESS
  const cap = stdMat(palette.deskTop, 0.68)
  const plaster = stdMat(palette.wall, 0.93)
  const trim = stdMat("#826049", 0.7)
  const lowWall = stdMat("#516f6a", 0.9)
  const rear = -depth / 2 + wallThickness / 2
  const innerWidth = width - 2 * wallThickness
  const rearWall = useRef<Group>(null)
  const leftWall = useRef<Group>(null)
  const rightWall = useRef<Group>(null)
  // Reveal the room through the wall crossed by a close camera. The complete
  // room remains visible from the higher overview.
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position
    const close = y < 3.45
    if (leftWall.current) leftWall.current.visible = !(close && x < -width / 2)
    if (rightWall.current) rightWall.current.visible = !(close && x > width / 2)
    if (rearWall.current) rearWall.current.visible = !(close && z < -depth / 2)
  })
  return (
    <group>
      <mesh geometry={GEO.unitBox} position={[0, -0.22, 0]} scale={[width, 0.28, depth]} material={stdMat("#493a39", 0.88)} />
      <mesh geometry={GEO.unitBox} position={[0, -0.065, 0]} scale={[width + 0.04, 0.084, depth + 0.04]} material={trim} />
      <mesh receiveShadow position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color={palette.floor} map={floor} roughness={0.72} bumpMap={floor} bumpScale={0.025} />
      </mesh>

      <group ref={rearWall}>
        <mesh geometry={GEO.unitBox} receiveShadow position={[0, WALL_HEIGHT / 2, rear]} scale={[width, WALL_HEIGHT, wallThickness]} material={plaster} />
        <mesh geometry={GEO.unitBox} receiveShadow position={[0, 0.25, rear + wallThickness / 2 + 0.006]} scale={[innerWidth, 0.5, 0.026]} material={lowWall} />
        <mesh geometry={GEO.unitBox} position={[0, 0.51, rear + wallThickness / 2 + 0.024]} scale={[innerWidth, 0.049, 0.061]} material={cap} />
        <mesh geometry={GEO.unitBox} position={[0, 0.057, rear + wallThickness / 2 + 0.025]} scale={[innerWidth, 0.098, 0.065]} material={trim} />
        <mesh geometry={GEO.unitBox} position={[0, WALL_HEIGHT + 0.016, rear]} scale={[width + 0.036, 0.043, wallThickness + 0.046]} material={cap} />
        <StudioWindows width={width} depth={depth} phase={lighting.period} />
        {rearDisplay}
      </group>
      {[-1, 1].map((side) => {
        const x = side * (width / 2 - wallThickness / 2)
        const inside = x - side * (wallThickness / 2 + 0.014)
        return (
          <group key={side} ref={side < 0 ? leftWall : rightWall}>
            <mesh geometry={GEO.unitBox} receiveShadow position={[x, SIDE_HEIGHT / 2, 0]} scale={[wallThickness, SIDE_HEIGHT, depth]} material={plaster} />
            <mesh geometry={GEO.unitBox} receiveShadow position={[inside, 0.25, 0]} scale={[0.032, 0.5, depth - wallThickness]} material={lowWall} />
            <mesh geometry={GEO.unitBox} position={[inside, 0.51, 0]} scale={[0.073, 0.049, depth - wallThickness]} material={cap} />
            <mesh geometry={GEO.unitBox} position={[inside, 0.057, 0]} scale={[0.069, 0.098, depth - wallThickness]} material={trim} />
            <mesh geometry={GEO.unitBox} position={[x, SIDE_HEIGHT + 0.016, 0]} scale={[wallThickness + 0.046, 0.043, depth]} material={cap} />
            {side < 0 ? leftDisplay : (
              <group position={[width / 2 - wallThickness - 0.035, 0.8, depth * 0.12]} rotation={[0, -Math.PI / 2, 0]}>
                <mesh geometry={GEO.furnitureBox} material={trim} scale={[0.64, 0.48, 0.03]} />
                <mesh position={[0, 0, 0.02]}>
                  <planeGeometry args={[0.59, 0.43]} />
                  <meshStandardMaterial map={WALL_PRINT} roughness={0.92} />
                </mesh>
              </group>
            )}
          </group>
        )
      })}
    </group>
  )
}
