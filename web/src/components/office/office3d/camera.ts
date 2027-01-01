import { DESK_GEOM, SCALE_3D, STUDIO_REAR_WALL_HEIGHT } from "./coords"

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
export const INTRO_MS = 750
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

// Keep the tall window wall and its trim inside the full room views.
const FIT_WALL_TOP = STUDIO_REAR_WALL_HEIGHT + 0.12
const FIT_FILL = 0.96
// The home view frames the desks: the heads of every row and the pills over the back
// row stay in, the walls and the floor round the desks may not.
export const HOME_HEAD_TOP = 1.45
export const HOME_PILL_TOP = 2.15
// A hair inside the edge, so rounding the camera position keeps every corner in.
const HOME_FILL = 0.99
export const HOME_PAD_M = 0.1

// Below this width over height the canvas is a phone held upright: the overview looks
// along the room's long side, so the room runs up the screen and uses the height. Any
// canvas taller than wide counts: at 0.85 a phone whose toolbar ate some height (a
// near-square canvas) still got the wide front view and left a band empty.
export const PORTRAIT_ASPECT = 1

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

// How far into the canvas a fit may reach, in normalized screen units (1 is the edge).
interface FrameFill {
  x: number
  top: number
  bottom: number
}

// The height the camera orbits round: about desk height, inside the room.
const TARGET_Y = 0.4

export interface FramedPose extends CameraPose {
  // How much of the canvas the framed points span, width times height, 0..1.
  coverage: number
}

// The closest camera looking along dir that keeps every point inside the view, centered
// on them. Solved exactly: in the camera's own axes each edge of the view is a linear
// bound on the camera position, so the closest position is where the two bounds of
// each axis meet. Centering matters: a fixed target leaves one side of the canvas empty.
function framePoints(
  points: readonly (readonly [number, number, number])[],
  dir: readonly [number, number, number],
  aspect: number,
  fill: FrameFill,
  minRadius: number,
): FramedPose {
  const halfV = Math.tan((CANVAS_FOV_DEG * Math.PI) / 360)
  const right = normalize(cross([0, 1, 0], dir))
  const up = cross(dir, right)
  const kx = halfV * safeAspectOf(aspect) * fill.x
  const kt = halfV * fill.top
  const kb = halfV * fill.bottom
  let left = -Infinity
  let rightEdge = -Infinity
  let top = -Infinity
  let bottom = -Infinity
  for (const p of points) {
    const r = dot(p, right)
    const u = dot(p, up)
    const f = dot(p, dir)
    rightEdge = Math.max(rightEdge, f + r / kx)
    left = Math.max(left, f - r / kx)
    top = Math.max(top, f + u / kt)
    bottom = Math.max(bottom, f - u / kb)
  }
  let camR = ((rightEdge - left) * kx) / 2
  const fx = (rightEdge + left) / 2
  let camU = ((top - bottom) * kt * kb) / (kt + kb)
  const fy = (top * kt + bottom * kb) / (kt + kb)
  const camF = Math.max(fx, fy)
  // Only one axis touches the edges at camF; the other has room to spare. The closed
  // form above splits that room evenly in depth, which is uneven on screen (far points
  // shrink more), so center the slack axis on screen instead.
  if (fx > fy) camU = centerAxis(points, up, dir, camF, fill.top / fill.bottom, camU)
  else if (fy > fx) camR = centerAxis(points, right, dir, camF, 1, camR)
  const camera: Vec3 = [
    camR * right[0] + camU * up[0] + camF * dir[0],
    camR * right[1] + camU * up[1] + camF * dir[1],
    camR * right[2] + camU * up[2] + camF * dir[2],
  ]
  // The target is where the view axis meets desk height, so orbiting pivots in the room.
  let radius = dir[1] > 0.05 ? (camera[1] - TARGET_Y) / dir[1] : camF
  if (!(radius > 0)) radius = minRadius
  const target: Vec3 = [
    round2(camera[0] - dir[0] * radius),
    round2(camera[1] - dir[1] * radius),
    round2(camera[2] - dir[2] * radius),
  ]
  radius = clamp(radius, minRadius, CAMERA_LIMITS.maxDistance)
  const pose = poseAt(target, dir, radius)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of points) {
    const s = projectPoint(p, target, dir, radius, aspect)
    if (!s) continue
    minX = Math.min(minX, s.x)
    maxX = Math.max(maxX, s.x)
    minY = Math.min(minY, s.y)
    maxY = Math.max(maxY, s.y)
  }
  const coverage = maxX > minX && maxY > minY ? (Math.min(2, maxX - minX) / 2) * (Math.min(2, maxY - minY) / 2) : 0
  return { ...pose, coverage }
}

// The camera offset along axis (right or up) at depth camF that puts the points'
// on-screen extent symmetric about the middle: the highest point sits as far above the
// center as the lowest sits below it (scaled by ratio, the top fill over the bottom
// fill). The spread is monotonic in the offset, so bisection finds it.
function centerAxis(
  points: readonly (readonly [number, number, number])[],
  axis: readonly [number, number, number],
  dir: readonly [number, number, number],
  camF: number,
  ratio: number,
  guess: number,
): number {
  const spread = (offset: number) => {
    let hi = -Infinity
    let lo = Infinity
    for (const p of points) {
      const depth = camF - dot(p, dir)
      if (depth <= 0.1) continue
      const s = (dot(p, axis) - offset) / depth
      hi = Math.max(hi, s)
      lo = Math.min(lo, s)
    }
    // Zero when hi / ratio == -lo; falls as the offset rises.
    return hi / ratio + lo
  }
  let a = guess - 50
  let b = guess + 50
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2
    if (spread(m) > 0) a = m
    else b = m
  }
  return (a + b) / 2
}

// A view direction from its turn round the room (0 is from the front, +z; a quarter
// turn is from the right, +x) and its height above the floor, in radians.
export function viewDir(yaw: number, elevation: number): Vec3 {
  const flat = Math.cos(elevation)
  return [flat * Math.sin(yaw), Math.sin(elevation), flat * Math.cos(yaw)]
}

// On a phone held upright the room is tried from the front and from the side, from a
// low three-quarter view up to a steep one, and the view that covers the most of the
// canvas wins. A view only replaces the standard one if it shows the room at least as
// close (so figures never get smaller), and a steeper one must gain a clear 4 percent.
const PORTRAIT_ELEVATIONS = [36, 40, 44, 48, 52, 56, 60].map((deg) => (deg * Math.PI) / 180)
const PORTRAIT_YAWS = [0, Math.PI / 2]
const PORTRAIT_GAIN = 1.04

// pointsFor gives what must fit for a view direction (the far row depends on it).
function bestFrame(
  pointsFor: (dir: readonly number[]) => readonly (readonly [number, number, number])[],
  standard: readonly [number, number, number],
  aspect: number,
  fill: FrameFill,
  minRadius: number,
): FramedPose {
  const base = framePoints(pointsFor(standard), standard, aspect, fill, minRadius)
  if (!isPortrait(aspect)) return base
  let best = base
  for (const yaw of PORTRAIT_YAWS) {
    for (const elevation of PORTRAIT_ELEVATIONS) {
      const dir = viewDir(yaw, elevation)
      const next = framePoints(pointsFor(dir), dir, aspect, fill, minRadius)
      if (poseRadius(next) > poseRadius(base) + 0.01) continue
      if (next.coverage > best.coverage * PORTRAIT_GAIN) best = next
    }
  }
  return best
}

function dirOf(pose: CameraPose): Vec3 {
  return normalize([
    pose.position[0] - pose.target[0],
    pose.position[1] - pose.target[1],
    pose.position[2] - pose.target[2],
  ])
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
  // + 0 turns -0 (a centered room solved to -1e-16) into 0.
  return Math.round(v * 100) / 100 + 0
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
  const corners = boxCorners(-floorW / 2, floorW / 2, -floorD / 2, floorD / 2, FIT_WALL_TOP)
  const fill = { x: FIT_FILL, top: FIT_FILL, bottom: FIT_FILL }
  const { position, target } = bestFrame(() => corners, overviewDir(floorW, floorD, aspect), aspect, fill, 4)
  return { position, target }
}

// A three-quarter view frames the entire cutaway, including the wall and
// the front of the plinth. Mobile keeps the closer character framing.
export function studioCameraPose(roomWidth: number, roomHeight: number, aspect: number): CameraPose {
  const width = roomWidth * SCALE_3D
  const depth = roomHeight * SCALE_3D
  const corners = boxCorners(-width / 2 - 0.1, width / 2 + 0.1, -depth / 2, depth / 2 + 0.1, FIT_WALL_TOP)
    .map(([x, y, z]): [number, number, number] => [x, y === 0 ? -0.43 : y, z])
  const { position, target } = framePoints(corners, viewDir(-0.3, 0.73), aspect, { x: 0.95, top: 0.87, bottom: 0.94 }, 4)
  return { position, target }
}

// A steep view gives a readable plan of desk positions. The phone looks along
// the long side of the room so the plan uses the portrait canvas.
export function floorPlanCameraPose(roomWidth: number, roomHeight: number, aspect = 1.6): CameraPose {
  const width = roomWidth * SCALE_3D
  const depth = roomHeight * SCALE_3D
  const yaw = isPortrait(aspect) && width > depth ? Math.PI / 2 : 0
  const direction = viewDir(yaw, Math.PI * 0.35)
  const corners = boxCorners(-width / 2, width / 2, -depth / 2, depth / 2, FIT_WALL_TOP)
  const { position, target } = framePoints(corners, direction, aspect, { x: 0.93, top: 0.92, bottom: 0.92 }, 4)
  return { position, target }
}

export interface ContentBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

// The view on load: the desks edge to edge, with a slight angle toward the lounge so figures
// read as characters and not as dots. Only the desks have to fit: the floor round them,
// the walls and the far side of the lounge may fall outside (the lounge's middle is kept
// in, so the lounge always shows). Every row's heads and the pills over the back row stay
// inside, and the frame is centered on them. On a phone held upright the view that fills
// the most of the canvas wins (see bestFrame). Never farther than Fit all.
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
  // The pills over the far row: the row farthest from the camera along the floor. Every
  // candidate view sees its own far row, so the points depend on the direction.
  const pointsFor = (dir: readonly number[]) => {
    const farX = dir[0]! > 0.01 ? minX : dir[0]! < -0.01 ? maxX : null
    const farZ = dir[2]! > 0.01 ? minZ : dir[2]! < -0.01 ? maxZ : null
    const corners = boxCorners(minX, maxX, minZ, maxZ, HOME_HEAD_TOP)
    for (const x of farX === null ? [minX, maxX] : [farX]) {
      for (const z of farZ === null ? [minZ, maxZ] : [farZ]) corners.push([x, HOME_PILL_TOP, z])
    }
    return corners
  }
  const fill = { x: HOME_FILL, top: HOME_FILL, bottom: HOME_FILL }
  const straight = dirOf(overview)
  const homeDirection = lounge && !isPortrait(aspect)
    ? normalize([-straight[2] * 0.22, straight[1], straight[2]])
    : straight
  const best = bestFrame(pointsFor, homeDirection, aspect, fill, CAMERA_LIMITS.minDistance)
  if (poseRadius(best) > poseRadius(overview)) return overview
  return { position: best.position, target: best.target }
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
  const pull = 1.09
  return clampCameraPose(
    {
      position: [
        settled.target[0] + dx * pull,
        settled.target[1] + dy * pull + 0.38,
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
  yaw?: number | undefined
  scale?: number | undefined
}

// Frame one desk from in front of the sitter so the glide lands on their face and desk.
export function deskCameraPose(anchor: DeskAnchor, limits: CameraLimits = CAMERA_LIMITS): CameraPose {
  const scale = anchor.scale ?? 1
  const forwardX = anchor.yaw === undefined ? 0 : Math.sin(anchor.yaw)
  const forwardZ = anchor.yaw === undefined ? (anchor.facing === "up" ? -1 : 1) : Math.cos(anchor.yaw)
  const lookY = 0.78 * scale
  return clampCameraPose(
    {
      target: [anchor.x, lookY, anchor.z],
      position: [anchor.x + 1.05 + forwardX * 4.4, lookY + 1.65, anchor.z + forwardZ * 4.4],
    },
    limits,
  )
}

// A three-quarter view over the chair shoulder. The monitor faces the sitter,
// so its unobstructed side is opposite the direction the agent faces.
export function workstationCameraPose(anchor: DeskAnchor, limits: CameraLimits = CAMERA_LIMITS): CameraPose {
  const scale = anchor.scale ?? 1
  const forward = anchor.facing === "up" ? -1 : 1
  const target: Vec3 = [anchor.x, DESK_GEOM.topY * scale, anchor.z + DESK_GEOM.offsetZ * scale * forward]
  return clampCameraPose({
    target,
    position: [target[0] + 2.92 * scale * forward, target[1] + 1.85 * scale, target[2] - 2.52 * scale * forward],
  }, limits)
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
