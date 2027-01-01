import { identityOf } from "../../lib/avatar"
import type { Department } from "../../types"
import type { LaneMeterBar, TaskBoardNote } from "./office3d/poses"
import type { DeskInfo } from "./state"

// The room is one SVG. Everything here is in its user units, so the picture
// scales with the viewport and the layout stays plain arithmetic.
export const ROOM_W = 1200
export const COMPACT_ROOM_W = 336
export const WALL_H = 58
export const STUDIO_WINDOW_H = 100
const STUDIO_DESKTOP_WINDOW_H = 124
export const STUDIO_COMPACT_WINDOW_H = 76

export function roomWindowHeight(studio: boolean, compact: boolean) {
  return studio ? (compact ? STUDIO_COMPACT_WINDOW_H : STUDIO_DESKTOP_WINDOW_H) : STUDIO_WINDOW_H
}
export const DESK_W = 120
export const DESK_H = 108
export const DIRECTOR_SCALE = 1.2

const MARGIN = 20
const COMPACT_MARGIN = 12
const ZONE_PAD = 12
const ZONE_HEAD = 22
const ZONE_GAP = 12
const POD_PAD = 8
const POD_GAP = 10
const DESK_GAP_X = 10
const DESK_GAP_Y = 6
const POD_COLS = 2
const POD_SIZE = 4
const BOTTOM = 12

export const POD_W = POD_COLS * DESK_W + DESK_GAP_X + 2 * POD_PAD

export interface ZoneSpec {
  id: string
  label: string
  desks: DeskInfo[]
}

function sameHandle(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function departmentHandles(department: Department): string[] {
  const lead = department.lead?.trim()
  const members = department.members.filter((m) => !lead || !sameHandle(m, lead))
  return [...(lead ? [lead] : []), ...members]
}

// A zone is a named area of the floor made of pods. When the org defines
// departments, each department becomes a zone with its name on the floor,
// followed by any unassigned Personas and Agents.
export function zonesOf(desks: DeskInfo[], departments?: readonly Department[]): ZoneSpec[] {
  const members = desks.filter((desk) => !desk.isDirector)
  if (!departments || departments.length === 0) {
    const personas = members.filter((desk) => identityOf(desk.member).role !== null)
    const clis = members.filter((desk) => identityOf(desk.member).role === null)
    const zones: ZoneSpec[] = [
      { id: "personas", label: "Personas", desks: personas },
      { id: "agents", label: "Agents", desks: clis },
    ]
    return zones.filter((zone) => zone.desks.length > 0)
  }

  const assignedIds = new Set<string>()
  const deptZones: ZoneSpec[] = []
  for (const dept of departments) {
    const handles = departmentHandles(dept)
    const deptDesks: DeskInfo[] = []
    for (const handle of handles) {
      const desk = members.find((d) => !assignedIds.has(d.member.id) && sameHandle(d.member.handle, handle))
      if (desk) {
        assignedIds.add(desk.member.id)
        deptDesks.push(desk)
      }
    }
    if (deptDesks.length > 0) {
      deptZones.push({
        id: `dept-${dept.handle.toLowerCase()}`,
        label: dept.display_name || dept.handle,
        desks: deptDesks,
      })
    }
  }

  const remaining = members.filter((desk) => !assignedIds.has(desk.member.id))
  const personas = remaining.filter((desk) => identityOf(desk.member).role !== null)
  const clis = remaining.filter((desk) => identityOf(desk.member).role === null)
  const zones: ZoneSpec[] = [
    ...deptZones,
    { id: "personas", label: "Personas", desks: personas },
    { id: "agents", label: "Agents", desks: clis },
  ]
  return zones.filter((zone) => zone.desks.length > 0)
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Seat {
  desk: DeskInfo
  x: number
  y: number
  scale: number
  facing?: "up" | "down"
}

export interface PlacedZone extends Rect {
  id: string
  label: string
  pods: Rect[]
}

export interface RoomLayout {
  width: number
  height: number
  zones: PlacedZone[]
  // Reading order: zone by zone, pod by pod, left to right and top to bottom,
  // then the Director at the front of the room.
  seats: Seat[]
  rug: Rect | null
  // The lounge strip where agents with nothing to do wait. Only the 2D room asks for it.
  lounge: Rect | null
}

export const LOUNGE_H = 76
export const LOUNGE_MIN_W = 300
export const LOUNGE_LABEL_W = 84
const LOUNGE_GAP = 16
const LOUNGE_MAX_W = 460
const LOUNGE_BESIDE_H = 104
export const LOUNGE_SLOT_W = 58

export interface LayoutRoomOptions {
  // Reserve the lounge strip under the Director's rug (the 2D room; 3D has its own).
  lounge?: boolean | undefined
  departments?: readonly Department[] | undefined
  compact?: boolean | undefined
  studio?: boolean | undefined
  // Width over height of the box the room is drawn in. Without it the room is ROOM_W wide.
  aspect?: number | undefined
}

function podHeight(count: number): number {
  const rows = Math.ceil(count / POD_COLS)
  return rows * DESK_H + (rows - 1) * DESK_GAP_Y + 2 * POD_PAD
}

interface ZoneBox extends PlacedZone {
  seats: Seat[]
}

// Sizes a zone and places its desks relative to the zone origin (0, 0).
function boxZone(spec: ZoneSpec, maxCols: number): ZoneBox {
  const pods = Math.ceil(spec.desks.length / POD_SIZE)
  // Keep a little breathing room for a single desk without reserving a second bay.
  const podWidth = spec.desks.length === 1 ? DESK_W + 2 * POD_PAD + DESK_GAP_X * 2 : POD_W
  const cols = Math.min(pods, maxCols)
  const rows = Math.ceil(pods / cols)
  const rowHeights: number[] = []
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(cols, pods - row * cols)
    let tallest = 0
    for (let col = 0; col < inRow; col += 1) {
      const count = Math.min(POD_SIZE, spec.desks.length - (row * cols + col) * POD_SIZE)
      tallest = Math.max(tallest, podHeight(count))
    }
    rowHeights.push(tallest)
  }
  const width = cols * podWidth + (cols - 1) * POD_GAP + 2 * ZONE_PAD
  const height =
    ZONE_HEAD + rowHeights.reduce((sum, h) => sum + h, 0) + (rows - 1) * POD_GAP + ZONE_PAD
  const placedPods: Rect[] = []
  const seats: Seat[] = []
  let y = ZONE_HEAD
  for (let row = 0; row < rows; row += 1) {
    const inRow = Math.min(cols, pods - row * cols)
    for (let col = 0; col < inRow; col += 1) {
      const index = row * cols + col
      const members = spec.desks.slice(index * POD_SIZE, (index + 1) * POD_SIZE)
      const pod = { x: ZONE_PAD + col * (podWidth + POD_GAP), y, w: podWidth, h: podHeight(members.length) }
      placedPods.push(pod)
      members.forEach((desk, i) => {
        const podRow = Math.floor(i / POD_COLS)
        seats.push({
          desk,
          x: pod.x + POD_PAD + (spec.desks.length === 1 ? DESK_GAP_X : (i % POD_COLS) * (DESK_W + DESK_GAP_X)),
          y: pod.y + POD_PAD + podRow * (DESK_H + DESK_GAP_Y),
          scale: 1,
          facing: "down",
        })
      })
    }
    y += (rowHeights[row] ?? 0) + POD_GAP
  }
  return { id: spec.id, label: spec.label, x: 0, y: 0, w: width, h: height, pods: placedPods, seats }
}

// The widths a wide room may take. Wider rooms put more zones on one row.
const WIDE_ROOM_WIDTHS = [600, 800, 1000, ROOM_W, 1600, 2000, 2400]

// Lays the room out in the width whose drawing is largest in a container of the
// given aspect (width over height): more columns on wide screens, one on phones.
export function layoutRoom(desks: DeskInfo[], options?: LayoutRoomOptions): RoomLayout {
  const compact = Boolean(options?.compact)
  const aspect = options?.aspect
  if (compact || !aspect || !Number.isFinite(aspect) || aspect <= 0) return layoutRoomAt(desks, options, compact ? COMPACT_ROOM_W : ROOM_W)
  let best: RoomLayout | null = null
  let bestScale = 0
  for (const width of WIDE_ROOM_WIDTHS) {
    // The 2D floor can place small departments above each other beside a large one.
    // That keeps characters larger when the workspace sidebar takes some width.
    const arrangements = options?.lounge ? [false, true] : [false]
    for (const stacked of arrangements) {
      const room = layoutRoomAt(desks, options, width, stacked)
      if (room.zones.some((zone) => zone.x + zone.w > width - MARGIN + 0.5)) continue
      const scale = Math.min(aspect / room.width, 1 / room.height)
      if (scale > bestScale * 1.0001) {
        best = room
        bestScale = scale
      }
    }
  }
  return best ?? layoutRoomAt(desks, options, ROOM_W)
}

function layoutRoomAt(desks: DeskInfo[], options: LayoutRoomOptions | undefined, roomWidth: number, stacked = false): RoomLayout {
  const compact = Boolean(options?.compact)
  const margin = compact ? COMPACT_MARGIN : MARGIN
  const specs = zonesOf(desks, options?.departments)
  const maxCols = compact ? 1 : specs.length === 1 ? 3 : 2
  const boxes = specs.map((spec) => boxZone(spec, maxCols))

  // Zones sit side by side and wrap to a new row when the room is full.
  // On compact viewports, each zone and pod stacks vertically.
  const rows: ZoneBox[][] = []
  let rowWidth = 0
  for (const box of boxes) {
    const last = rows.at(-1)
    if (!compact && last && rowWidth + ZONE_GAP + box.w <= roomWidth - 2 * margin) {
      last.push(box)
      rowWidth += ZONE_GAP + box.w
    } else {
      rows.push([box])
      rowWidth = box.w
    }
  }

  const zones: PlacedZone[] = []
  const seats: Seat[] = []
  const studioWindow = options?.lounge && desks.some((desk) => !desk.isDirector)
  const windowHeight = roomWindowHeight(Boolean(options?.studio), compact)
  let y = WALL_H + (studioWindow ? windowHeight : 0) + 8
  function placeBox(box: ZoneBox, x: number, top: number) {
    zones.push({ id: box.id, label: box.label, x, y: top, w: box.w, h: box.h,
      pods: box.pods.map((pod) => ({ ...pod, x: pod.x + x, y: pod.y + top })) })
    for (const seat of box.seats) seats.push({ ...seat, x: seat.x + x, y: seat.y + top })
  }

  const anchor = boxes.at(-1)
  const column = boxes.slice(0, -1)
  const columnWidth = Math.max(0, ...column.map((box) => box.w))
  if (stacked && anchor && column.length >= 2 && anchor.w > columnWidth &&
      columnWidth + ZONE_GAP + anchor.w <= roomWidth - 2 * margin) {
    const x = (roomWidth - columnWidth - ZONE_GAP - anchor.w) / 2
    let top = y
    for (const box of column) {
      placeBox(box, x, top)
      top += box.h + ZONE_GAP
    }
    placeBox(anchor, x + columnWidth + ZONE_GAP, y)
    y = Math.max(top, y + anchor.h + ZONE_GAP)
  } else {
    for (const row of rows) {
      const total = row.reduce((sum, box) => sum + box.w, 0) + (row.length - 1) * ZONE_GAP
      let x = Math.max(margin, (roomWidth - total) / 2)
      let tallest = 0
      for (const box of row) {
        placeBox(box, x, y)
        x += box.w + ZONE_GAP
        tallest = Math.max(tallest, box.h)
      }
      y += tallest + ZONE_GAP
    }
  }

  const directors = desks.filter((desk) => desk.isDirector)
  let rug: Rect | null = null
  if (directors.length > 0) {
    const scale = compact ? 1.05 : DIRECTOR_SCALE
    const w = DESK_W * scale
    const h = DESK_H * scale
    const step = Math.min(w + 48, (roomWidth - 2 * margin - 40) / directors.length)
    const span = step * (directors.length - 1) + w
    const left = (roomWidth - span) / 2
    rug = { x: Math.max(margin, left - 24), y, w: Math.min(roomWidth - 2 * margin, span + 48), h: h + 16 }
    directors.forEach((desk, i) => {
      seats.push({ desk, x: left + i * step, y: y + 6, scale, facing: "up" })
    })
    y += rug.h
  }

  let lounge: Rect | null = null
  if (options?.lounge && desks.some((desk) => !desk.isDirector)) {
    const boxes: Rect[] = rug ? [...zones, rug] : [...zones]
    const minX = boxes.length > 0 ? Math.min(...boxes.map((box) => box.x)) : margin
    const maxX = boxes.length > 0 ? Math.max(...boxes.map((box) => box.x + box.w)) : roomWidth - margin
    const sideBySideWidth = rug ? rug.w + LOUNGE_GAP + LOUNGE_MIN_W : 0
    const span = Math.min(roomWidth - 2 * margin, Math.max(maxX - minX, sideBySideWidth))
    // Beside the rug when there is room: the pair shares one row, so the room grows less and
    // the lounge stays clear of the corner controls. Otherwise it goes under the rug.
    const beside = rug !== null && span - rug.w - LOUNGE_GAP >= LOUNGE_MIN_W
    // Fit the lounge under a shorter bank of desks when the adjacent bank is
    // taller. The floor keeps an aisle around the working area.
    const nook = compact ? undefined : zones.map((zone) => {
      const top = zone.y + zone.h + ZONE_GAP
      const conflicts = zones.filter((other) =>
        other.x + other.w > zone.x && other.y < top + LOUNGE_BESIDE_H + ZONE_GAP && other.y + other.h > top,
      )
      const end = Math.min(roomWidth - margin, ...conflicts.map((other) => other.x - ZONE_GAP))
      return { x: zone.x, y: top, w: end - zone.x, h: LOUNGE_BESIDE_H }
    }).find((area) => area.w >= LOUNGE_MIN_W && area.y + area.h <= (rug?.y ?? y))
    if (nook) {
      const consoleScale = 0.88
      const consoleWidth = DESK_W * consoleScale + 44
      const director = directors.length === 1 ? seats.find((seat) => seat.desk.isDirector) : undefined
      if (rug && director && nook.w >= LOUNGE_MIN_W + consoleWidth + LOUNGE_GAP) {
        const w = Math.min(LOUNGE_MAX_W, nook.w - consoleWidth - LOUNGE_GAP)
        lounge = { ...nook, w }
        y = rug.y
        rug = { x: nook.x + w + LOUNGE_GAP, y: nook.y, w: consoleWidth, h: nook.h }
        director.scale = consoleScale
        director.x = rug.x + 22
        director.y = rug.y + 4
      } else {
        lounge = { ...nook, w: Math.min(LOUNGE_MAX_W, nook.w) }
      }
      if (rug && !director) {
        const left = Math.max(margin, Math.min(roomWidth - margin - rug.w, maxX - rug.w))
        const dx = left - rug.x
        rug = { ...rug, x: left }
        for (const seat of seats) if (seat.desk.isDirector) seat.x += dx
      }
    } else if (rug && beside) {
      const w = Math.min(LOUNGE_MAX_W, span - rug.w - LOUNGE_GAP)
      const left = Math.max(margin, Math.min(roomWidth - margin - (rug.w + LOUNGE_GAP + w), (minX + maxX) / 2 - (rug.w + LOUNGE_GAP + w) / 2))
      const dx = left - rug.x
      rug = { ...rug, x: rug.x + dx }
      for (const seat of seats) if (seat.desk.isDirector) seat.x += dx
      const h = Math.min(rug.h, LOUNGE_BESIDE_H)
      lounge = { x: rug.x + rug.w + LOUNGE_GAP, y: rug.y + rug.h - h, w, h }
    } else {
      const w = Math.min(roomWidth - 2 * margin, Math.max(LOUNGE_MIN_W, maxX - minX))
      const x = Math.max(margin, Math.min(roomWidth - margin - w, (minX + maxX) / 2 - w / 2))
      if (rug) y += ZONE_GAP
      lounge = { x, y, w, h: LOUNGE_H }
      y += LOUNGE_H
    }
  }

  return cropToContent({ width: roomWidth, height: y + BOTTOM, zones, seats, rug, lounge }, compact)
}

export interface LoungeSlot {
  id: string
  x: number
  y: number
}

export interface LoungeSlots {
  slots: LoungeSlot[]
  // Agents that did not fit in the strip; they stay reachable at their desks.
  hidden: number
}

// Where each lounging agent stands: one row after the label, left to right. `y` is the
// feet line of a figure. When the row overflows the last slot becomes the "+N" marker.
export function loungeSlots(lounge: Rect, ids: readonly string[], previous: readonly LoungeSlot[] = []): LoungeSlots {
  const room = Math.max(0, lounge.w - LOUNGE_LABEL_W - 8)
  const fit = Math.max(0, Math.floor(room / LOUNGE_SLOT_W))
  const shown = ids.length > fit ? Math.max(0, fit - 1) : ids.length
  const capacity = ids.length > fit ? shown : fit
  const x = lounge.x + LOUNGE_LABEL_W + LOUNGE_SLOT_W / 2
  const y = lounge.y + lounge.h - 28
  const waiting = new Set(ids)
  const seats = Array.from({ length: capacity }, (_, i) => previous.find((slot) =>
    slot.x === x + i * LOUNGE_SLOT_W && slot.y === y && waiting.has(slot.id),
  ))
  for (const seat of seats) if (seat) waiting.delete(seat.id)
  const slots = seats.flatMap((seat, i) => {
    if (seat) return [seat]
    const id = waiting.values().next().value
    if (id === undefined) return []
    waiting.delete(id)
    return [{ id, x: x + i * LOUNGE_SLOT_W, y }]
  })
  return { slots, hidden: ids.length - shown }
}

// Drops the empty side margins of a wide room so the desks fill the viewBox.
// Compact rooms keep their fixed phone width.
function cropToContent(layout: RoomLayout, compact: boolean): RoomLayout {
  if (compact) return layout
  const boxes: Rect[] = [...layout.zones]
  if (layout.rug) boxes.push(layout.rug)
  if (layout.lounge) boxes.push(layout.lounge)
  if (boxes.length === 0) return layout
  const pad = 16
  const minX = Math.min(...boxes.map((box) => box.x))
  const maxX = Math.max(...boxes.map((box) => box.x + box.w))
  const left = Math.max(0, minX - pad)
  const right = Math.min(layout.width, maxX + pad)
  const width = right - left
  if (width >= layout.width - 0.5) return layout
  const shift = -left
  const move = <T extends Rect>(rect: T): T => ({ ...rect, x: rect.x + shift })
  return {
    width,
    height: layout.height,
    zones: layout.zones.map((zone) => ({ ...move(zone), pods: zone.pods.map(move) })),
    seats: layout.seats.map((seat) => ({ ...seat, x: seat.x + shift })),
    rug: layout.rug ? move(layout.rug) : null,
    lounge: layout.lounge ? move(layout.lounge) : null,
  }
}

export interface PlacedTaskNote extends Rect {
  note: TaskBoardNote
}

export interface PlacedTaskBoard extends Rect {
  notes: PlacedTaskNote[]
}

export interface PlacedLaneBar extends Rect {
  bar: LaneMeterBar
  fillH: number
}

export interface PlacedLaneStrip extends Rect {
  bars: PlacedLaneBar[]
}

export interface WallFixtures {
  taskBoard: PlacedTaskBoard | null
  laneStrip: PlacedLaneStrip | null
  shelves: number[]
}

const BOARD_Y = 6
const BOARD_H = 48
const BOARD_LABEL_W = 46
const BOARD_PAD = 8
const NOTE_W = 100
const NOTE_H = 36
const NOTE_GAP = 6
const BAR_W = 64
const BAR_H = 32
const BAR_GAP = 6
const BOARD_GAP = 10

function boardWidthForNotes(count: number, label: number, note: number): number {
  if (count <= 0) return 0
  return label + BOARD_PAD * 2 + count * note + (count - 1) * NOTE_GAP
}

function stripWidthForBars(count: number, label: number, bar: number): number {
  if (count <= 0) return 0
  return label + BOARD_PAD * 2 + count * bar + (count - 1) * BAR_GAP
}

function overlapsRange(aStart: number, aEnd: number, bStart: number, bEnd: number, pad = 8): boolean {
  return aStart < bEnd + pad && aEnd > bStart - pad
}

// Places the task board and lane meter strip along the back wall above the room
// when they fit the available wall width, trimming decorative shelves
// that would overlap.
export function layoutWallFixtures(
  width: number,
  notes: readonly TaskBoardNote[],
  bars: readonly LaneMeterBar[],
): WallFixtures {
  const compact = width < 640
  const baseShelves = compact ? [154] : [560, 1040]

  // Side insets stay small so a cropped room still fits a note and its lanes.
  const minWallX = compact ? 52 : 12
  const maxWallX = width - (compact ? 16 : 12)
  const availW = maxWallX - minWallX
  const labelWidth = compact ? 40 : BOARD_LABEL_W
  const noteWidth = compact ? 82 : NOTE_W
  const barWidth = compact ? 60 : BAR_W

  const minOneNote = boardWidthForNotes(1, labelWidth, noteWidth)
  const minOneBar = stripWidthForBars(1, labelWidth, barWidth)
  if (availW < Math.min(minOneNote, minOneBar)) {
    return { taskBoard: null, laneStrip: null, shelves: [] }
  }

  const maxNoteCap = compact ? 2 : 5
  const maxBarCap = compact ? 3 : 8

  let noteCount = Math.min(notes.length, maxNoteCap)
  let barCount = Math.min(bars.length, maxBarCap)

  // Shrink counts until the combined width fits inside availW.
  while (noteCount > 0 || barCount > 0) {
    const nw = boardWidthForNotes(noteCount, labelWidth, noteWidth)
    const bw = stripWidthForBars(barCount, labelWidth, barWidth)
    const gap = noteCount > 0 && barCount > 0 ? BOARD_GAP : 0
    if (nw + gap + bw <= availW) break
    if (barCount > noteCount && barCount > 1) {
      barCount -= 1
    } else if (noteCount > 1) {
      noteCount -= 1
    } else if (barCount > 0) {
      barCount -= 1
    } else {
      noteCount -= 1
    }
  }

  const nw = boardWidthForNotes(noteCount, labelWidth, noteWidth)
  const bw = stripWidthForBars(barCount, labelWidth, barWidth)
  const gap = noteCount > 0 && barCount > 0 ? BOARD_GAP : 0
  const totalW = nw + gap + bw
  const startX = compact
    ? Math.max(minWallX, Math.round((width - totalW) / 2))
    : Math.max(minWallX, Math.round((minWallX + maxWallX - totalW) / 2))

  let cursorX = startX
  let taskBoard: PlacedTaskBoard | null = null
  if (noteCount > 0) {
    const placedNotes: PlacedTaskNote[] = notes.slice(0, noteCount).map((note, i) => ({
      note,
      x: cursorX + labelWidth + BOARD_PAD + i * (noteWidth + NOTE_GAP),
      y: BOARD_Y + 6,
      w: noteWidth,
      h: NOTE_H,
    }))
    taskBoard = {
      x: cursorX,
      y: BOARD_Y,
      w: nw,
      h: BOARD_H,
      notes: placedNotes,
    }
    cursorX += nw + gap
  }

  let laneStrip: PlacedLaneStrip | null = null
  if (barCount > 0) {
    const placedBars: PlacedLaneBar[] = bars.slice(0, barCount).map((bar, i) => ({
      bar,
      x: cursorX + labelWidth + BOARD_PAD + i * (barWidth + BAR_GAP),
      y: BOARD_Y + 7,
      w: barWidth,
      h: BAR_H,
      fillH: Math.max(4, Math.round(BAR_H * bar.fillRatio)),
    }))
    laneStrip = {
      x: cursorX,
      y: BOARD_Y,
      w: bw,
      h: BOARD_H,
      bars: placedBars,
    }
  }

  const occupied: Array<[number, number]> = []
  if (taskBoard) occupied.push([taskBoard.x, taskBoard.x + taskBoard.w])
  if (laneStrip) occupied.push([laneStrip.x, laneStrip.x + laneStrip.w])

  const shelves = baseShelves.filter(
    (sx) => sx + 84 <= width - 16 && !occupied.some(([s, e]) => overlapsRange(sx, sx + 84, s, e)),
  )

  return { taskBoard, laneStrip, shelves }
}

export interface RoomArea extends Rect {
  id: string
  label: string
}

// The named areas a person can jump to: each zone, then the Director's rug.
export function roomAreas(room: Pick<RoomLayout, "zones" | "rug"> & { lounge?: Rect | null }): RoomArea[] {
  const areas: RoomArea[] = room.zones.map((zone) => ({ id: zone.id, label: zone.label, x: zone.x, y: zone.y, w: zone.w, h: zone.h }))
  if (room.rug) areas.push({ id: "director", label: "Director", ...room.rug })
  if (room.lounge) areas.push({ id: "lounge", label: "Lounge", ...room.lounge })
  return areas
}
