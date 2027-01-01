import { useEffect, useState } from "react"
import { Float32BufferAttribute, Shape, ShapeGeometry, SRGBColorSpace, type Texture, TextureLoader } from "three"
import studioSkyline from "../studio-skyline.webp"
import type { DayPhase } from "../life"
import { STUDIO_WALL_THICKNESS } from "./coords"
import { GEO, stdMat } from "./materials"

function archGeometry() {
  const arch = new Shape()
  arch.moveTo(-0.5, -0.5)
  arch.lineTo(0.5, -0.5)
  arch.lineTo(0.5, 0.12)
  arch.bezierCurveTo(0.5, 0.63, -0.5, 0.63, -0.5, 0.12)
  arch.closePath()
  const geometry = new ShapeGeometry(arch, 20)
  const position = geometry.getAttribute("position")
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) + 0.5
    uv[i * 2 + 1] = position.getY(i) + 0.5
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2))
  return geometry
}

const ARCH = archGeometry()
const TRANSOMS = [-0.28, 0, 0.28]

export function StudioWindows({ width, depth, phase }: { width: number; depth: number; phase: DayPhase }) {
  const [skyline, setSkyline] = useState<Texture | null>(null)
  useEffect(() => {
    let active = true
    const texture = new TextureLoader().load(studioSkyline, (loaded) => {
      if (active) setSkyline(loaded)
    })
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    return () => {
      active = false
      texture.dispose()
    }
  }, [])

  const paneWidth = Math.min(5.4, width * 0.245)
  const paneHeight = Math.min(1.38, paneWidth / 1.8)
  const y = 1.4
  const rear = -depth / 2 + STUDIO_WALL_THICKNESS + 0.025
  const sash = stdMat("#354b50", 0.4)
  const surround = stdMat("#bc8654", 0.57)
  const glassTint = phase === "night" ? "#a4c8ee" : phase === "day" ? "#fff3de" : "#ffd5aa"
  return [-0.296, 0.296].map((side) => (
    <group key={side} position={[width * side, y, rear]} dispose={null}>
      <mesh geometry={ARCH} material={surround} scale={[paneWidth + 0.22, paneHeight + 0.2, 1]} />
      <mesh geometry={ARCH} material={sash} scale={[paneWidth + 0.08, paneHeight + 0.075, 1]} position-z={0.018} />
      <mesh geometry={ARCH} scale={[paneWidth, paneHeight, 1]} position-z={0.038}>
        <meshBasicMaterial
          key={skyline ? "skyline" : "plain"}
          map={skyline}
          color={skyline ? glassTint : "#557088"}
          toneMapped={false}
        />
      </mesh>
      {TRANSOMS.map((offset) => {
        const height = paneHeight * (offset === 0 ? 0.98 : 0.85)
        return <mesh key={offset} geometry={GEO.unitBox} material={sash} position={[offset * paneWidth, (height - paneHeight) / 2, 0.057]} scale={[0.043, height, 0.026]} />
      })}
      <mesh geometry={GEO.unitBox} material={sash} position={[0, paneHeight * 0.05, 0.06]} scale={[paneWidth, 0.042, 0.031]} />
      <mesh geometry={GEO.furnitureBox} material={surround} position={[0, -paneHeight / 2 - 0.05, 0.09]} scale={[paneWidth + 0.3, 0.095, 0.26]} />
    </group>
  ))
}
