// Shared geometries and materials for the 3D office. Built once per module, never
// per render, so twelve agents share one capsule, one torso box and one material per
// color. Three.js compiles one program per material type and reuses it; sharing the
// material objects also keeps the GPU upload to one per color.

import {
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  type Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
} from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { RIG } from "./motion"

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

// Soft dark disc laid on the floor under a desk or a figure: a baked contact shadow
// in place of a real-time shadow map.
export const CONTACT_SHADOW_MAT: Material = new MeshBasicMaterial({
  color: "#0b1418",
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
})

// The two eye LEDs move as one and share a single draw call per face.
const led = new CapsuleGeometry(0.013, 0.024, 2, 6)
const leftLed = led.clone().translate(-0.049, 0, 0)
const rightLed = led.clone().translate(0.049, 0, 0)
const eyePair = mergeGeometries([leftLed, rightLed])

export const GEO = {
  unitBox: new BoxGeometry(1, 1, 1),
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
