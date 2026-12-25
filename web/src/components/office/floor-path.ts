import { LOUNGE_LABEL_W, LOUNGE_SLOT_W, type LoungeSlot, type Rect, type RoomLayout, type Seat } from "./layout"

export interface FloorPoint {
  x: number
  y: number
}

export type BreakActivity = "coffee" | "board" | "window"
export type FloorPlace = LoungeSlot & { activity?: BreakActivity | "walk" }

export function deskFeet({ x, y, scale, facing }: Seat): FloorPoint {
  return { x: x + 60 * scale, y: y + (facing === "up" ? 85 : 35) * scale }
}

export function floorWalkBounds(room: RoomLayout): Rect {
  const top = room.seats.length ? Math.max(12, Math.min(...room.seats.map(({ y }) => y)) - 12) : 12
  return { x: 11, y: top, w: room.width - 22, h: Math.max(0, room.height - top - 7) }
}

export function canStandAt(point: FloorPoint, obstacles: readonly Rect[], bounds: Rect) {
  const { x, y } = point
  return x >= bounds.x && x <= bounds.x + bounds.w && y >= bounds.y && y <= bounds.y + bounds.h &&
    !obstacles.some((box) => x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h)
}

export function loungeFurniture(lounge: Rect, slots: readonly LoungeSlot[]) {
  const x = lounge.x + LOUNGE_LABEL_W + 2
  const base = lounge.y + lounge.h - 28
  const width = Math.max(0, lounge.w - LOUNGE_LABEL_W - 16)
  const sofaWidth = LOUNGE_SLOT_W * 2
  const last = slots.at(-1)
  const sofas = last ? Math.max(1, Math.ceil((last.x - x) / sofaWidth)) : 1
  const propX = x + sofas * sofaWidth
  const spare = width - sofas * sofaWidth
  const coffee = spare >= 83 ? { x: propX + 5, y: base - 49, w: 73, h: 62 } : undefined
  return { x, base, width, sofaWidth, sofas, propX, spare, coffee }
}

export function breakPoint(room: RoomLayout, slots: readonly LoungeSlot[], activity: BreakActivity): FloorPoint {
  const coffee = room.lounge && loungeFurniture(room.lounge, slots).coffee
  if (activity === "coffee" && coffee) {
    return { x: coffee.x + coffee.w / 2, y: coffee.y + coffee.h + 9 }
  }
  const frontOfBoard = Math.min(...room.seats.map(({ y }) => y)) - 8
  return { x: Math.round(room.width * (activity === "window" ? 0.78 : 0.47)), y: Math.max(14, frontOfBoard) }
}

export function floorObstacles(room: RoomLayout, slots: readonly LoungeSlot[]): Rect[] {
  const obstacles = room.seats.map(({ x, y, facing, scale }) => ({
    x: x + 5 * scale,
    y: y + (facing === "up" ? 14 : 37) * scale,
    w: 110 * scale,
    h: 40 * scale,
  }))
  if (room.lounge) {
    const { x, base, sofaWidth, sofas, coffee } = loungeFurniture(room.lounge, slots)
    obstacles.push({ x, y: base - 22, w: sofaWidth * sofas - 3, h: 29 })
    if (coffee) obstacles.push({ ...coffee, y: coffee.y + 43, h: 19 })
  }
  return obstacles
}

function clear(a: FloorPoint, b: FloorPoint, obstacles: readonly Rect[]) {
  return !obstacles.some(({ x, y, w, h }) =>
    Math.max(a.x, b.x) > x && Math.min(a.x, b.x) < x + w &&
    Math.max(a.y, b.y) > y && Math.min(a.y, b.y) < y + h,
  )
}

function simple(points: FloorPoint[], obstacles: readonly Rect[]): FloorPoint[] | undefined {
  const path = points.filter(({ x, y }, i) => i === 0 || x !== points[i - 1]?.x || y !== points[i - 1]?.y)
  return path.every((point, i) => i === 0 || clear(path[i - 1]!, point, obstacles)) ? path : undefined
}

// Connect the ends through the aisles formed by furniture edges. Most paths
// need one turn. Search the remaining intersections only when both elbows hit.
export function floorPath(from: FloorPoint, to: FloorPoint, obstacles: readonly Rect[], bounds: Rect): FloorPoint[] | undefined {
  if (!canStandAt(from, obstacles, bounds) || !canStandAt(to, obstacles, bounds)) return undefined
  const direct = simple([from, { x: to.x, y: from.y }, to], obstacles) ??
    simple([from, { x: from.x, y: to.y }, to], obstacles)
  if (direct) return direct

  function axis(edges: number[], start: number, end: number, min: number, max: number) {
    return [...new Set([min, max, ...edges.filter((at) => at > min && at < max), start, end])].sort((a, b) => a - b)
  }
  const xs = axis(obstacles.flatMap(({ x, w }) => [x - 3, x + w + 3]), from.x, to.x, bounds.x, bounds.x + bounds.w)
  const ys = axis(obstacles.flatMap(({ y, h }) => [y - 2, y + h + 2]), from.y, to.y, bounds.y, bounds.y + bounds.h)
  const start = ys.indexOf(from.y) * xs.length + xs.indexOf(from.x)
  const end = ys.indexOf(to.y) * xs.length + xs.indexOf(to.x)
  const previous = new Map<number, number>([[start, -1]])
  const open = [start]
  const point = (index: number) => ({ x: xs[index % xs.length]!, y: ys[Math.floor(index / xs.length)]! })
  for (let cursor = 0; cursor < open.length; cursor++) {
    const index = open[cursor]!
    if (index === end) {
      const path: FloorPoint[] = []
      for (let next = end; next !== -1; next = previous.get(next) ?? -1) path.push(point(next))
      path.reverse()
      return path.filter((p, i) => {
        const a = path[i - 1]
        const b = path[i + 1]
        return !a || !b || (a.x !== b.x || p.x !== a.x) && (a.y !== b.y || p.y !== a.y)
      })
    }
    const col = index % xs.length
    const row = Math.floor(index / xs.length)
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const x = col + dx
      const y = row + dy
      if (x < 0 || y < 0 || x >= xs.length || y >= ys.length) continue
      const next = y * xs.length + x
      if (previous.has(next) || !clear(point(index), point(next), obstacles)) continue
      previous.set(next, index)
      open.push(next)
    }
  }
}

export function walkDistances(points: readonly FloorPoint[]): number[] {
  const distances = [0]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    distances.push(distances[i - 1]! + Math.hypot(a.x - b.x, a.y - b.y))
  }
  return distances
}

export function walkDuration(distances: readonly number[]) {
  return Math.max(0.65, Math.min(5.5, (distances.at(-1) ?? 0) / 136))
}
