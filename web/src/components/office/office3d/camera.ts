import { SCALE_3D } from "./coords"

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
}

export interface CameraLimits {
  minPolar: number
  maxPolar: number
  minDistance: number
  maxDistance: number
}

export const CAMERA_LIMITS: CameraLimits = {
  minPolar: Math.PI / 7,
  maxPolar: Math.PI / 2.25,
  minDistance: 3.2,
  maxDistance: 80,
}

export const ORBIT_YAW_STEP = Math.PI / 36
export const ORBIT_PITCH_STEP = Math.PI / 48
export const ZOOM_STEP = 0.8
export const INTRO_MS = 1400
export const GLIDE_MS = 900

export interface OrbitDelta {
  yaw: number
  pitch: number
  radiusDelta: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function poseRadius(pose: CameraPose): number {
  const dx = pose.position[0] - pose.target[0]
  const dy = pose.position[1] - pose.target[1]
  const dz = pose.position[2] - pose.target[2]
  return Math.hypot(dx, dy, dz)
}

// The walls are 1.25 m tall; the fit keeps their tops in view with a little room for
// the wall board. Fit all leaves a thin margin, the home view none.
const FIT_WALL_TOP = 1.35
const FIT_FILL = 0.96
// The home view frames the desks: the heads of every row and the pills over the back
// row stay in, the walls and the floor round the desks may not.
const HOME_HEAD_TOP = 1.45
const HOME_PILL_TOP = 2.15
const HOME_FILL = 1
const HOME_PAD_M = 0.1

// Below this width over height the canvas is a phone held upright: the overview looks
// along the room's long side, so the room runs up the screen and uses the height.
export const PORTRAIT_ASPECT = 0.85

type Vec3 = [number, number, number]

function safeAspectOf(aspect: number): number {
  return aspect > 0 && Number.isFinite(aspect) ? aspect : 1.6
}

function cross(a: readonly number[], b: readonly number[]): Vec3 {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / len, v[1] / len, v[2] / len]
}

function dot(a: readonly number[], b: readonly number[]): number {
  return a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
}

// Where a world point lands in the view of a camera at target + dir * radius, in
// normalized screen units (-1..1 on both axes is inside). Null behind the camera.
export function projectPoint(
  point: readonly [number, number, number],
  target: readonly [number, number, number],
  dir: readonly [number, number, number],
  radius: number,
  aspect: number,
): { x: number; y: number } | null {
  const halfV = Math.tan((CANVAS_FOV_DEG * Math.PI) / 360)
  // Camera basis: forward looks at the target, right is level, up completes the frame.
  const right = normalize(cross([0, 1, 0], dir))
  const up = cross(dir, right)
  const rel: Vec3 = [
    point[0] - (target[0] + dir[0] * radius),
    point[1] - (target[1] + dir[1] * radius),
    point[2] - (target[2] + dir[2] * radius),
  ]
  const depth = -dot(rel, dir)
  if (depth <= 0.1) return null
  return { x: dot(rel, right) / (depth * halfV * safeAspectOf(aspect)), y: dot(rel, up) / (depth * halfV) }
}

// The smallest radius along dir (from target) at which every corner lands inside the
// view, found by bisection on the real projection.
function fitRadius(
  corners: readonly [number, number, number][],
  target: readonly [number, number, number],
  dir: readonly [number, number, number],
  aspect: number,
  fill: number,
  minRadius = 3,
): number {
  const fits = (radius: number) => {
    for (const c of corners) {
      const p = projectPoint(c, target, dir, radius, aspect)
      if (!p || Math.abs(p.x) > fill || Math.abs(p.y) > fill) return false
    }
    return true
  }
  let lo = minRadius
  let hi = 240
  for (let i = 0; i < 28; i += 1) {
    const mid = (lo + hi) / 2
    if (fits(mid)) hi = mid
    else lo = mid
  }
  return Math.min(hi, CAMERA_LIMITS.maxDistance)
}

function boxCorners(minX: number, maxX: number, minZ: number, maxZ: number, top: number): [number, number, number][] {
  const corners: [number, number, number][] = []
  for (const cx of [minX, maxX]) {
    for (const cz of [minZ, maxZ]) {
      for (const cy of [0, top]) corners.push([cx, cy, cz])
    }
  }
  return corners
}

function round2(v: number): number {
  return Math.round(v * 100) / 100
}

export function isPortrait(aspect: number): boolean {
  return safeAspectOf(aspect) < PORTRAIT_ASPECT
}

// The overview direction for a room: a three-quarter view from the front. On a portrait
// canvas a wide room is seen from its right side instead, a little steeper, so its long
// side runs up the screen and the room fills the height as well as the width.
export function overviewDir(floorW: number, floorD: number, aspect = 1.6): [number, number, number] {
  if (isPortrait(aspect) && floorW > floorD) {
    const span = Math.max(floorD * 0.68, floorW * 1.05, 10)
    const y = span * 0.8 + 1.6
    const x = span * 0.62 + 2.1
    const len = Math.hypot(y, x)
    return [x / len, y / len, 0]
  }
  const span = Math.max(floorW * 0.68, floorD * 1.05, 10)
  const y = span * 0.62 + 1.6
  const z = span * 0.78 + 2.1
  const len = Math.hypot(y, z)
  return [0, y / len, z / len]
}

function poseAt(target: Vec3, dir: readonly number[], radius: number): CameraPose {
  return {
    position: [
      round2(target[0] + dir[0]! * radius),
      round2(target[1] + dir[1]! * radius),
      round2(target[2] + dir[2]! * radius),
    ],
    target,
  }
}

// Fit all: the whole room, floor and wall tops, inside the canvas.
export function defaultCameraPose(roomWidth: number, roomHeight: number, aspect = 1.6): CameraPose {
  const floorW = roomWidth * SCALE_3D
  const floorD = roomHeight * SCALE_3D
  const dir = overviewDir(floorW, floorD, aspect)
  // A little toward the front (or the side the camera is on), where the walls are low.
  const target: Vec3 = [dir[0] > 0.01 ? 0.3 : 0, 0.2, dir[0] > 0.01 ? 0 : 0.3]
  const corners = boxCorners(-floorW / 2, floorW / 2, -floorD / 2, floorD / 2, FIT_WALL_TOP)
  const radius = fitRadius(corners, target, dir, aspect, FIT_FILL, 4)
  return poseAt(target, dir, radius)
}

export interface ContentBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

// The view on load: the desks edge to edge, from the overview's direction, so figures
// read as characters and not as dots. Only the desks have to fit: the floor round them,
// the walls and the far side of the lounge may fall outside (the lounge's middle is kept
// in, so the lounge always shows). Every row's heads and the pills over the back row stay
// inside. Never farther than Fit all.
export function homeCameraPose(
  desks: ContentBounds,
  overview: CameraPose,
  aspect = 1.6,
  lounge?: { x: number; z: number } | undefined,
): CameraPose {
  if (!(desks.maxX > desks.minX) || !(desks.maxZ > desks.minZ)) return overview
  const minX = Math.min(desks.minX, lounge?.x ?? Infinity) - HOME_PAD_M
  const maxX = Math.max(desks.maxX, lounge?.x ?? -Infinity) + HOME_PAD_M
  const minZ = Math.min(desks.minZ, lounge?.z ?? Infinity) - HOME_PAD_M
  const maxZ = Math.max(desks.maxZ, lounge?.z ?? -Infinity) + HOME_PAD_M
  const target: Vec3 = [round2((minX + maxX) / 2), 0.5, round2((minZ + maxZ) / 2)]
  const dx = overview.position[0] - overview.target[0]
  const dy = overview.position[1] - overview.target[1]
  const dz = overview.position[2] - overview.target[2]
  const len = Math.hypot(dx, dy, dz) || 1
  const dir: Vec3 = [dx / len, dy / len, dz / len]
  // The pills over the far row: the row farthest from the camera along the floor.
  const farX = dir[0] > 0.01 ? minX : dir[0] < -0.01 ? maxX : null
  const farZ = dir[2] > 0.01 ? minZ : dir[2] < -0.01 ? maxZ : null
  const corners = boxCorners(minX, maxX, minZ, maxZ, HOME_HEAD_TOP)
  for (const x of farX === null ? [minX, maxX] : [farX]) {
    for (const z of farZ === null ? [minZ, maxZ] : [farZ]) corners.push([x, HOME_PILL_TOP, z])
  }
  const radius = Math.min(
    fitRadius(corners, target, dir, aspect, HOME_FILL, CAMERA_LIMITS.minDistance),
    poseRadius(overview),
  )
  return poseAt(target, dir, radius)
}

export function clampCameraPose(pose: CameraPose, limits: CameraLimits = CAMERA_LIMITS): CameraPose {
  const dx = pose.position[0] - pose.target[0]
  const dy = pose.position[1] - pose.target[1]
  const dz = pose.position[2] - pose.target[2]
  const radius = Math.hypot(dx, dy, dz) || limits.minDistance
  const polar = Math.acos(clamp(dy / radius, -1, 1))
  const azimuth = Math.atan2(dx, dz)
  const nextRadius = clamp(radius, limits.minDistance, limits.maxDistance)
  const nextPolar = clamp(polar, limits.minPolar, limits.maxPolar)
  const sinP = Math.sin(nextPolar)
  return {
    position: [
      pose.target[0] + nextRadius * sinP * Math.sin(azimuth),
      pose.target[1] + nextRadius * Math.cos(nextPolar),
      pose.target[2] + nextRadius * sinP * Math.cos(azimuth),
    ],
    target: [pose.target[0], pose.target[1], pose.target[2]],
  }
}

// Pull back and up along the overview ray for the first-load move.
export function introCameraPose(settled: CameraPose, limits: CameraLimits = CAMERA_LIMITS): CameraPose {
  const dx = settled.position[0] - settled.target[0]
  const dy = settled.position[1] - settled.target[1]
  const dz = settled.position[2] - settled.target[2]
  const pull = 1.22
  return clampCameraPose(
    {
      position: [
        settled.target[0] + dx * pull,
        settled.target[1] + dy * pull + 1.1,
        settled.target[2] + dz * pull,
      ],
      target: [settled.target[0], settled.target[1], settled.target[2]],
    },
    limits,
  )
}

export function openingCameraPose(settled: CameraPose, reducedMotion: boolean, limits?: CameraLimits): CameraPose {
  if (reducedMotion) return settled
  return introCameraPose(settled, limits)
}

export interface DeskAnchor {
  x: number
  z: number
  facing?: "up" | "down" | undefined
  scale?: number | undefined
}

// Frame one desk from in front of the sitter so the glide lands on their face and desk.
export function deskCameraPose(anchor: DeskAnchor, limits: CameraLimits = CAMERA_LIMITS): CameraPose {
  const scale = anchor.scale ?? 1
  const forwardZ = anchor.facing === "up" ? -1 : 1
  const lookY = 0.78 * scale
  return clampCameraPose(
    {
      target: [anchor.x, lookY, anchor.z],
      position: [anchor.x + 1.05, lookY + 1.65, anchor.z + forwardZ * 4.4],
    },
    limits,
  )
}

export interface AreaFrame {
  // Center and size of the area on the floor, in world meters.
  x: number
  z: number
  w: number
  d: number
}

const CANVAS_FOV_DEG = 38
const AREA_MARGIN_3D = 1.2

// Frame a zone or the Director rug from the direction the overview looks from,
// close enough that the area fills the view with a margin. aspect is the canvas
// width over its height.
export function areaCameraPose(
  area: AreaFrame,
  overview: CameraPose,
  aspect = 1.6,
  limits: CameraLimits = CAMERA_LIMITS,
): CameraPose {
  const target: [number, number, number] = [area.x, 0.2, area.z]
  const dx = overview.position[0] - overview.target[0]
  const dy = overview.position[1] - overview.target[1]
  const dz = overview.position[2] - overview.target[2]
  const length = Math.hypot(dx, dy, dz) || 1
  const halfV = Math.tan((CANVAS_FOV_DEG * Math.PI) / 360)
  const halfH = halfV * (aspect > 0 && Number.isFinite(aspect) ? aspect : 1.6)
  // The floor is seen at a slant, so its depth takes up less of the view than its width.
  const slant = Math.max(0.5, dy / length)
  const radius = Math.max((area.w * AREA_MARGIN_3D) / (2 * halfH), (area.d * AREA_MARGIN_3D * slant) / (2 * halfV))
  return clampCameraPose(
    {
      target,
      position: [target[0] + (dx / length) * radius, target[1] + (dy / length) * radius, target[2] + (dz / length) * radius],
    },
    limits,
  )
}

export function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export function sampleCameraGlide(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const eased = smoothstep01(t)
  const lerp = (a: number, b: number) => a + (b - a) * eased
  return {
    position: [
      lerp(from.position[0], to.position[0]),
      lerp(from.position[1], to.position[1]),
      lerp(from.position[2], to.position[2]),
    ],
    target: [lerp(from.target[0], to.target[0]), lerp(from.target[1], to.target[1]), lerp(from.target[2], to.target[2])],
  }
}

// Positive yaw moves a camera that sits on +z toward +x (counter-clockwise from +z).
// Positive pitch increases the polar angle, which lowers the camera.
// Positive radiusDelta moves the camera away from the target.
export function applyCameraOrbit(
  pose: CameraPose,
  delta: OrbitDelta,
  limits: CameraLimits = CAMERA_LIMITS,
): CameraPose {
  const dx = pose.position[0] - pose.target[0]
  const dy = pose.position[1] - pose.target[1]
  const dz = pose.position[2] - pose.target[2]
  const radius = Math.hypot(dx, dy, dz) || limits.minDistance
  const polar = Math.acos(clamp(dy / radius, -1, 1))
  const azimuth = Math.atan2(dx, dz)
  const nextRadius = radius + delta.radiusDelta
  const nextPolar = polar + delta.pitch
  const nextAzimuth = azimuth + delta.yaw
  const sinP = Math.sin(nextPolar)
  return clampCameraPose(
    {
      target: [pose.target[0], pose.target[1], pose.target[2]],
      position: [
        pose.target[0] + nextRadius * sinP * Math.sin(nextAzimuth),
        pose.target[1] + nextRadius * Math.cos(nextPolar),
        pose.target[2] + nextRadius * sinP * Math.cos(nextAzimuth),
      ],
    },
    limits,
  )
}
