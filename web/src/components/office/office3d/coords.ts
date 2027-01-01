import { DESK_H, DESK_W, type Rect, type Seat } from "../layout"

// Convert 2D SVG layout units (1200 wide) into compact 3D world meters.
export const SCALE_3D = 0.02
export const STUDIO_REAR_WALL_HEIGHT = 2.32
export const STUDIO_WALL_THICKNESS = 0.22

export function toWorld(rect: Rect, roomWidth: number, roomHeight: number): { x: number; z: number; w: number; d: number } {
  const w = rect.w * SCALE_3D
  const d = rect.h * SCALE_3D
  const x = (rect.x + rect.w / 2 - roomWidth / 2) * SCALE_3D
  const z = (rect.y + rect.h / 2 - roomHeight / 2) * SCALE_3D
  return { x, z, w, d }
}

// Agents face down the SVG, which is world +z (toward the front of the room).
// The Director faces up the SVG, which is world -z (into the room).
// The figure mesh keeps its face on local +z. rotation.y = PI sends that face to world -z.
export function seatFacingYaw(facing: "up" | "down" | undefined): number {
  return facing === "up" ? Math.PI : 0
}

// A plane's visible side is local +z. Point it at the sitter.
export function monitorScreenYaw(facing: "up" | "down" | undefined): number {
  return facing === "up" ? 0 : Math.PI
}

// Desk furniture, per unit of seat scale, sized for figures drawn FIGURE_SCALE times the
// furniture scale: the seated figure sits behind its desk with its forearms on the top,
// its knees under it and its head above the monitor. One table for the furniture, the
// sitter and the tests, so they cannot drift apart again.
export const DESK_GEOM = {
  // The desk: width and depth on the floor, and the top's height and thickness.
  w: 1.68,
  d: 0.9,
  // Height of the desk top's upper face, and its thickness.
  topY: 0.585,
  topH: 0.06,
  // The desk body is a panel at the far side only, so the sitter's knees go under the top.
  bodyD: 0.4,
  // Desk center ahead of the seat center, toward the way the sitter faces.
  offsetZ: 0.16,
  // The monitor stands on the far half of the desk, low, so the head shows above it.
  monitorW: 0.65,
  monitorH: 0.258,
  monitorBottom: 0.03,
  monitorT: 0.06,
  // The chair, ahead of the seat center (negative: behind the desk). Seat center height
  // and size; the back stands behind the sitter. The pelvis rests on the cushion.
  chairZ: -0.52,
  seatY: 0.28,
  seatH: 0.06,
  seatW: 0.46,
  seatD: 0.44,
  backZ: -0.24,
  backH: 0.42,
  backT: 0.06,
  sitY: 0.36,
} as const

// The heights the scene uses most, per unit of seat scale.
export const DESK_TOP_Y = DESK_GEOM.topY
export const MONITOR_CENTER_Y = DESK_GEOM.topY + DESK_GEOM.monitorBottom + DESK_GEOM.monitorH / 2
export const MONITOR_TOP_Y = DESK_GEOM.topY + DESK_GEOM.monitorBottom + DESK_GEOM.monitorH

export interface SeatWorld {
  x: number
  z: number
  scale: number
  zSign: number
  deskOffsetZ: number
  chairOffsetZ: number
  facingYaw: number
}

export function seatWorldCoords(seat: Seat, roomWidth: number, roomHeight: number): SeatWorld {
  const { scale, facing = "down" } = seat
  const world = toWorld(
    { x: seat.x, y: seat.y, w: DESK_W * scale, h: DESK_H * scale },
    roomWidth,
    roomHeight,
  )
  const zSign = facing === "up" ? -1 : 1
  return {
    x: world.x,
    z: world.z,
    scale,
    zSign,
    deskOffsetZ: DESK_GEOM.offsetZ * scale * zSign,
    chairOffsetZ: DESK_GEOM.chairZ * scale * zSign,
    facingYaw: seatFacingYaw(facing),
  }
}
