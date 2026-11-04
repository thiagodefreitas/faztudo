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

export const GEO = {
  unitBox: new BoxGeometry(1, 1, 1),
  disc: new CircleGeometry(0.5, 20),
  torso: new BoxGeometry(RIG.torsoW, RIG.torsoH, RIG.torsoD),
  arm: new CapsuleGeometry(RIG.armRadius, RIG.armLength, 3, 6),
  leg: new CapsuleGeometry(RIG.legRadius, RIG.legLength, 3, 6),
  eye: new SphereGeometry(0.026, 6, 5),
  eyeSmall: new SphereGeometry(0.021, 6, 5),
  eyeBig: new SphereGeometry(0.068, 10, 8),
  pupil: new SphereGeometry(0.032, 8, 6),
  pin: new CylinderGeometry(0.05, 0.05, 0.012, 10),
  headRound: new SphereGeometry(0.17, 14, 10),
  headRoundL: new SphereGeometry(0.18, 14, 10),
  headHuman: new SphereGeometry(0.165, 14, 10),
  hair: new SphereGeometry(0.172, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
  headSquare: new BoxGeometry(0.3, 0.28, 0.27),
  headWide: new BoxGeometry(0.35, 0.22, 0.26),
  visor: new BoxGeometry(0.23, 0.11, 0.025),
  mouth: new BoxGeometry(0.09, 0.018, 0.018),
  antenna: new CylinderGeometry(0.014, 0.014, 0.1, 6),
  antennaTip: new SphereGeometry(0.032, 8, 6),
  ear: new ConeGeometry(0.055, 0.13, 6),
  bolt: new CylinderGeometry(0.024, 0.024, 0.07, 6),
  paper: new BoxGeometry(0.18, 0.24, 0.015),
  paperStripe: new BoxGeometry(0.12, 0.018, 0.005),
  hourglassCone: new ConeGeometry(0.06, 0.09, 8),
  cloudPuff: new SphereGeometry(0.09, 10, 7),
  rainDrop: new BoxGeometry(0.012, 0.05, 0.012),
  cobwebStrand: new BoxGeometry(0.28, 0.008, 0.008),
  zBar: new BoxGeometry(0.08, 0.018, 0.018),
} as const
