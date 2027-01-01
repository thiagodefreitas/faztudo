// Shared geometries and materials for the 3D office. Built once per module, never
// per render, so twelve agents share one capsule, one torso box and one material per
// color. Three.js compiles one program per material type and reuses it; sharing the
// material objects also keeps the GPU upload to one per color.

import {
  BoxGeometry,
  AdditiveBlending,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  type Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
} from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { RIG } from "./motion"
import { studioFalloffTexture, studioWalnutTexture } from "./studio-textures"

const standard = new Map<string, MeshStandardMaterial>()
const basic = new Map<string, MeshBasicMaterial>()

export function stdMat(color: string, roughness = 0.5): MeshStandardMaterial {
  const key = `${color}|${roughness}`
  let mat = standard.get(key)
  if (!mat) {
    mat = new MeshStandardMaterial({ color, roughness })
    standard.set(key, mat)
  }
  return mat
}

export function basicMat(color: string, opacity = 1): MeshBasicMaterial {
  const key = `${color}|${opacity}`
  let mat = basic.get(key)
  if (!mat) {
    mat = new MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })
    basic.set(key, mat)
  }
  return mat
}

const FALLOFF = studioFalloffTexture()
export const WALNUT_DETAIL = studioWalnutTexture()

export const CONTACT_SHADOW_MAT: Material = new MeshBasicMaterial({
  color: "#1d1b32",
  map: FALLOFF,
  transparent: true,
  opacity: 0.46,
  depthWrite: false,
})

export const LAMP_POOL_MAT: Material = new MeshBasicMaterial({
  color: "#ffc276",
  map: FALLOFF,
  transparent: true,
  opacity: 0.28,
  blending: AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
})

// The two eye LEDs move as one and share a single draw call per face.
const led = new CapsuleGeometry(0.013, 0.024, 2, 6)
const leftLed = led.clone().translate(-0.049, 0, 0)
const rightLed = led.clone().translate(0.049, 0, 0)
const eyePair = mergeGeometries([leftLed, rightLed])
const lampBase = new CylinderGeometry(0.35, 0.42, 0.12, 12).translate(0, -0.44, 0)
const lampStem = new CylinderGeometry(0.11, 0.11, 0.66, 10).translate(0, -0.06, 0)
const lampShade = new CylinderGeometry(0.25, 0.5, 0.31, 16).translate(0, 0.33, 0)
const deskLamp = mergeGeometries([lampBase, lampStem, lampShade])
lampBase.dispose()
lampStem.dispose()
lampShade.dispose()

function keyboardGeometry() {
  const housing = new BoxGeometry(1, 0.56, 1).translate(0, -0.22, 0)
  const parts = [housing]
  const color = new Color()
  function paint(geometry: BoxGeometry, hex: string) {
    color.set(hex)
    const vertexColors = Float32Array.from(
      { length: geometry.attributes.position.count * 3 },
      (_, index) => [color.r, color.g, color.b][index % 3] ?? 0,
    )
    geometry.setAttribute("color", new Float32BufferAttribute(vertexColors, 3))
  }
  paint(housing, "#334952")
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const key = new BoxGeometry(0.089, 0.35, 0.17).translate(-0.385 + column * 0.11, 0.16, -0.28 + row * 0.25)
      paint(key, column === 7 ? "#85ada6" : "#c2cdbe")
      parts.push(key)
    }
  }
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return geometry
}

// Each desk shares one batch for its notebook, mouse mat, mug and paperwork.
function deskAccessoriesGeometry() {
  const parts: BoxGeometry[] = []
  const color = new Color()
  function piece(size: [number, number, number], at: [number, number, number], tint: string, yaw = 0) {
    const box = new BoxGeometry(...size).rotateY(yaw).translate(...at)
    color.set(tint)
    const rgb = [color.r, color.g, color.b]
    box.setAttribute("color", new Float32BufferAttribute(
      Float32Array.from({ length: box.attributes.position.count * 3 }, (_, i) => rgb[i % 3]!),
      3,
    ))
    parts.push(box)
  }
  piece([0.24, 0.032, 0.25], [-0.55, 0.016, -0.19], "#623d38", 0.09)
  piece([0.22, 0.014, 0.225], [-0.55, 0.033, -0.19], "#b98c65", 0.09)
  piece([0.18, 0.012, 0.224], [0.37, 0.006, -0.22], "#364852")
  piece([0.074, 0.035, 0.101], [0.37, 0.025, -0.196], "#9aacaf")
  piece([0.176, 0.009, 0.135], [-0.54, 0.009, 0.22], "#decc9b", -0.18)
  piece([0.095, 0.008, 0.012], [-0.55, 0.015, 0.242], "#a47c59", -0.18)
  piece([0.12, 0.013, 0.014], [-0.41, 0.017, 0.21], "#375a56", 0.55)
  piece([0.082, 0.025, 0.082], [0.57, 0.013, 0.224], "#506e68")
  piece([0.059, 0.056, 0.059], [0.57, 0.055, 0.224], "#b67151")
  piece([0.044, 0.004, 0.044], [0.57, 0.085, 0.224], "#46352f")
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return geometry
}

export const GEO = {
  unitBox: new BoxGeometry(1, 1, 1),
  furnitureBox: new RoundedBoxGeometry(1, 1, 1, 2, 0.1),
  deskLamp,
  keyboard: keyboardGeometry(),
  deskAccessories: deskAccessoriesGeometry(),
  disc: new CircleGeometry(0.5, 20),
  torso: new RoundedBoxGeometry(RIG.torsoW, RIG.torsoH, RIG.torsoD, 1, 0.052),
  arm: new CapsuleGeometry(RIG.armRadius, RIG.armLength, 3, 6),
  leg: new CapsuleGeometry(RIG.legRadius, RIG.legLength, 3, 6),
  eyePair,
  eyeSmall: new SphereGeometry(0.021, 6, 5),
  pin: new CylinderGeometry(0.05, 0.05, 0.012, 10),
  headRound: new RoundedBoxGeometry(0.32, 0.28, 0.25, 2, 0.09),
  headHuman: new SphereGeometry(0.165, 14, 10),
  hair: new SphereGeometry(0.172, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  headSquare: new RoundedBoxGeometry(0.31, 0.275, 0.25, 2, 0.06),
  headWide: new RoundedBoxGeometry(0.35, 0.236, 0.25, 2, 0.062),
  glass: new SphereGeometry(1, 12, 8),
  antenna: new CapsuleGeometry(0.011, 0.055, 2, 6),
  antennaTip: new SphereGeometry(0.022, 8, 6),
  ear: new CapsuleGeometry(0.031, 0.046, 2, 6),
  bolt: new CapsuleGeometry(0.028, 0.037, 2, 6),
  paper: new BoxGeometry(0.18, 0.24, 0.015),
  paperStripe: new BoxGeometry(0.12, 0.018, 0.005),
  hourglassCone: new ConeGeometry(0.06, 0.09, 8),
  cloudPuff: new SphereGeometry(0.09, 10, 7),
  rainDrop: new BoxGeometry(0.012, 0.05, 0.012),
  cobwebStrand: new BoxGeometry(0.28, 0.008, 0.008),
  zBar: new BoxGeometry(0.08, 0.018, 0.018),
} as const
