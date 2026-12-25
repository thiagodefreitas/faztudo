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
  const paneWidth = Math.min(4.5, width * 0.23)
  const paneHeight = Math.min(1.02, paneWidth / 2.45)
  const frame = stdMat("#2f4149", 0.56)
  const sill = stdMat("#b27f55", 0.64)
  const skylineTint = phase === "night" ? "#aacbe9" : phase === "day" ? "#fff5e3" : "#ffe0bc"
  return [-0.29, 0.29].map((side) => (
    <group key={side} position={[width * side, 0.97, -depth / 2 + 0.23]}>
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
      {[-1, 0, 1].map((mullion) => (
        <mesh key={mullion} geometry={GEO.unitBox} material={frame} position={[mullion * paneWidth / 4, 0, 0.067]} scale={[0.047, paneHeight, 0.023]} />
      ))}
      <mesh geometry={GEO.unitBox} material={frame} position={[0, paneHeight * 0.27, 0.067]} scale={[paneWidth, 0.045, 0.025]} />
      <mesh geometry={GEO.furnitureBox} material={sill} position={[0, -paneHeight / 2 - 0.033, 0.075]} scale={[paneWidth + 0.17, 0.06, 0.18]} />
    </group>
  ))
}
