import { useFrame, useThree } from "@react-three/fiber"
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { Color, type DirectionalLight, type Group, Vector3 } from "three"
import { STUDIO_REAR_WALL_HEIGHT, STUDIO_WALL_THICKNESS } from "./coords"
import type { WorldRect } from "./life"
import { basicMat, GEO, LAMP_POOL_MAT, stdMat } from "./materials"
import type { TimeOfDayLighting } from "./poses"
import type { ScenePalette } from "./scene3d"
import { studioBrickTexture, studioFloorTexture, studioPrintTexture, studioTextileTexture } from "./studio-textures"
import { StudioWindows } from "./studio-windows"

const SIDE_HEIGHT = 1.08
const TEXTILE = studioTextileTexture()
const WALL_PRINT = studioPrintTexture()

export function StudioRug({ bounds, tint, height = 0.006 }: { bounds: WorldRect; tint: string; height?: number }) {
  const border = useMemo(() => new Color(tint).multiplyScalar(0.51), [tint])
  const binding = useMemo(() => new Color(tint).lerp(new Color("#b89977"), 0.36), [tint])
  return (
    <group position={[bounds.x, height, bounds.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh receiveShadow>
        <planeGeometry args={[bounds.w, bounds.d]} />
        <meshStandardMaterial color={border} roughness={0.96} />
      </mesh>
      <mesh receiveShadow position={[0, 0, 0.001]}>
        <planeGeometry args={[Math.max(bounds.w - 0.08, 0.1), Math.max(bounds.d - 0.08, 0.1)]} />
        <meshStandardMaterial color={binding} roughness={0.96} />
      </mesh>
      <mesh receiveShadow position={[0, 0, 0.002]}>
        <planeGeometry args={[Math.max(bounds.w - 0.16, 0.1), Math.max(bounds.d - 0.16, 0.1)]} />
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
      shadow-mapSize={[1536, 1536]}
      shadow-camera-left={-reach}
      shadow-camera-right={reach}
      shadow-camera-top={reach}
      shadow-camera-bottom={-reach}
      shadow-camera-near={0.1}
      shadow-camera-far={reach * 2 + 25}
      shadow-bias={-0.00032}
      shadow-normalBias={0.018}
      shadow-intensity={0.56}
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
  const brick = useMemo(() => studioBrickTexture(width, STUDIO_REAR_WALL_HEIGHT), [width])
  useEffect(() => () => floor.dispose(), [floor])
  useEffect(() => () => brick.dispose(), [brick])
  const wallThickness = STUDIO_WALL_THICKNESS
  const cap = stdMat(palette.deskTop, 0.68)
  const plaster = stdMat(palette.wall, 0.93)
  const trim = stdMat("#845438", 0.63)
  const lowWall = stdMat("#304849", 0.83)
  const metal = stdMat("#38444b", 0.78)
  const brass = stdMat("#d6aa75", 0.43)
  const inlay = stdMat("#886344", 0.86)
  const plinth = stdMat("#26343d", 0.79)
  const rear = -depth / 2 + wallThickness / 2
  const innerWidth = width - 2 * wallThickness
  const innerRear = rear + wallThickness / 2
  const rearWall = useRef<Group>(null)
  const leftWall = useRef<Group>(null)
  const rightWall = useRef<Group>(null)
  const ray = useMemo(() => new Vector3(), [])
  const innerSide = width / 2 - wallThickness
  // Hide a wall when the camera is outside it and looking through its height.
  // The camera rig runs earlier in the frame, including immediate reduced-motion moves.
  useFrame(({ camera }) => {
    const { x, y, z } = camera.position
    camera.getWorldDirection(ray)
    const crosses = (distance: number, direction: number, height: number) => {
      if (Math.abs(direction) < 0.0001) return false
      const t = distance / direction
      return t >= 0 && y + t * ray.y <= height + 0.18
    }
    if (leftWall.current) leftWall.current.visible = !(x < -innerSide && crosses(-innerSide - x, ray.x, SIDE_HEIGHT))
    if (rightWall.current) rightWall.current.visible = !(x > innerSide && crosses(innerSide - x, ray.x, SIDE_HEIGHT))
    if (rearWall.current) rearWall.current.visible = !(z < innerRear && crosses(innerRear - z, ray.z, STUDIO_REAR_WALL_HEIGHT))
  })
  return (
    <group>
      <mesh geometry={GEO.unitBox} position={[0, -0.27, 0]} scale={[width + 0.12, 0.35, depth + 0.12]} material={plinth} />
      <mesh geometry={GEO.unitBox} position={[0, -0.415, 0]} scale={[width + 0.2, 0.065, depth + 0.2]} material={metal} />
      <mesh geometry={GEO.unitBox} position={[0, -0.098, 0]} scale={[width + 0.12, 0.022, depth + 0.12]} material={brass} />
      <mesh geometry={GEO.unitBox} position={[0, -0.065, 0]} scale={[width + 0.04, 0.064, depth + 0.04]} material={trim} />
      <mesh receiveShadow position={[0, -0.025, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color={palette.floor} map={floor} roughness={0.76} bumpMap={floor} bumpScale={0.022} />
      </mesh>
      <mesh geometry={GEO.unitBox} position={[0, -0.017, depth / 2 - 0.045]} scale={[innerWidth, 0.012, 0.07]} material={inlay} />
      {[-1, 1].map((side) => (
        <mesh key={side} geometry={GEO.unitBox} position={[side * (width / 2 - wallThickness - 0.065), -0.017, 0]} scale={[0.07, 0.012, depth - 0.08]} material={inlay} />
      ))}
      <group ref={rearWall}>
        <mesh geometry={GEO.unitBox} receiveShadow position={[0, STUDIO_REAR_WALL_HEIGHT / 2, rear]} scale={[width, STUDIO_REAR_WALL_HEIGHT, wallThickness]} material={plaster} />
        <mesh receiveShadow position={[0, STUDIO_REAR_WALL_HEIGHT / 2, innerRear + 0.01]}>
          <planeGeometry args={[innerWidth, STUDIO_REAR_WALL_HEIGHT]} />
          <meshStandardMaterial color="#ba8f79" map={brick} bumpMap={brick} bumpScale={0.018} roughness={0.94} />
        </mesh>
        <mesh geometry={GEO.unitBox} receiveShadow position={[0, 0.31, innerRear + 0.023]} scale={[innerWidth, 0.62, 0.028]} material={lowWall} />
        <mesh geometry={GEO.unitBox} position={[0, 0.63, innerRear + 0.04]} scale={[innerWidth, 0.049, 0.061]} material={cap} />
        <mesh geometry={GEO.unitBox} position={[0, 0.057, rear + wallThickness / 2 + 0.025]} scale={[innerWidth, 0.098, 0.065]} material={trim} />
        <mesh geometry={GEO.unitBox} position={[0, STUDIO_REAR_WALL_HEIGHT + 0.016, rear]} scale={[width + 0.036, 0.043, wallThickness + 0.046]} material={cap} />
        <mesh geometry={GEO.unitBox} position={[0, 2.2, innerRear + 0.035]} scale={[innerWidth, 0.045, 0.079]} material={metal} />
        {[-0.455, 0.455].map((side) => (
          <group key={side} position={[side * width, 0, innerRear + 0.077]}>
            <mesh geometry={GEO.unitBox} position-y={1.16} scale={[0.16, 2.29, 0.14]} material={metal} />
            <mesh geometry={GEO.furnitureBox} position={[0, 1.34, 0.108]} scale={[0.28, 0.48, 0.16]} material={brass} />
            <mesh geometry={GEO.furnitureBox} position={[0, 1.34, 0.194]} scale={[0.175, 0.36, 0.047]} material={basicMat("#ffe0ae")} />
            {[-0.17, 0.17].map((offset) => (
              <mesh key={offset} geometry={GEO.unitBox} position={[0, 1.34 + offset, 0.234]} scale={[0.2, 0.022, 0.043]} material={metal} />
            ))}
          </group>
        ))}
        <StudioWindows width={width} depth={depth} phase={lighting.period} />
        {rearDisplay}
        {[-1, 1].map((side) => (
          <mesh key={side} material={LAMP_POOL_MAT} position={[side * width * 0.29, 0.019, innerRear + Math.min(depth * 0.18, 2.4)]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[Math.min(width * 0.3, 5), Math.min(depth * 0.47, 5)]} />
          </mesh>
        ))}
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
            {[-0.36, 0.36].map((stride) => (
              <mesh key={stride} geometry={GEO.unitBox} position={[inside + side * -0.021, 0.26, stride * depth]} scale={[0.024, 0.42, 0.045]} material={brass} />
            ))}
            <mesh geometry={GEO.unitBox} position={[inside - side * 0.018, 0.19, 0]} scale={[0.018, 0.014, depth - wallThickness]} material={brass} />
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
