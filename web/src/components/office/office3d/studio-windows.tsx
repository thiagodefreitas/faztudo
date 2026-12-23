import { useEffect, useState } from "react"
import { SRGBColorSpace, type Texture, TextureLoader } from "three"
import studioSkyline from "../studio-skyline.webp"
import type { DayPhase } from "../life"
import { GEO, stdMat } from "./materials"

export function StudioWindows({ width, depth, phase }: { width: number; depth: number; phase: DayPhase }) {
  const [skyline, setSkyline] = useState<Texture | null>(null)
  useEffect(() => {
    let active = true
    // Both panes share the texture. A failed decorative asset leaves the room
    // usable with plain glass.
    const texture = new TextureLoader().load(studioSkyline, (loaded) => {
      if (active) setSkyline(loaded)
    })
    texture.colorSpace = SRGBColorSpace
    return () => {
      active = false
      texture.dispose()
    }
  }, [])
  const paneWidth = Math.min(3.14, width * 0.2)
  const paneHeight = Math.min(0.65, paneWidth / 3)
  const frame = stdMat("#4f3d37", 0.65)
  const sill = stdMat("#d7a977", 0.72)
  const skylineTint = phase === "night" ? "#a5b8d5" : phase === "day" ? "#fff5e3" : "#ffdabe"
  return [-0.29, 0.29].map((side) => (
    <group key={side} position={[width * side, 0.82, -depth / 2 + 0.23]}>
      <mesh geometry={GEO.furnitureBox} material={sill} scale={[paneWidth + 0.16, paneHeight + 0.15, 0.076]} />
      <mesh geometry={GEO.furnitureBox} material={frame} position={[0, 0, 0.022]} scale={[paneWidth + 0.056, paneHeight + 0.06, 0.05]} />
      <mesh position={[0, 0, 0.051]}>
        <planeGeometry args={[paneWidth, paneHeight]} />
        <meshBasicMaterial
          key={skyline ? "skyline" : "plain"}
          map={skyline}
          color={skyline ? skylineTint : "#465f72"}
          toneMapped={false}
        />
      </mesh>
      {[-1, 1].map((mullion) => (
        <mesh key={mullion} geometry={GEO.unitBox} material={frame} position={[mullion * paneWidth / 6, 0, 0.06]} scale={[0.028, paneHeight, 0.018]} />
      ))}
      <mesh geometry={GEO.furnitureBox} material={sill} position={[0, -paneHeight / 2 - 0.033, 0.075]} scale={[paneWidth + 0.17, 0.06, 0.18]} />
    </group>
  ))
}
