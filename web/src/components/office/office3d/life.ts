import { mentionHandles } from "../../../lib/mentions"
import type { ID, Member, Run, StreamEvent } from "../../../types"
import type { WaitStage } from "../life"
import { resolveMemberByRef } from "./animations"
import { cheerRise, hash01, smoothstep } from "./motion"

// Figures are drawn this much larger than the desk furniture's own scale, so heads
// and hands read on a laptop screen instead of being a few pixels tall.
export const FIGURE_SCALE = 1.3

// Height of a desk's name chip above the floor, per unit of seat scale. It clears the
// head of the larger seated figure.
export const DESK_LABEL_Y = 1.62

export const MENTION_PULSE_MS = 60_000

export interface MentionRecord {
  memberId: string
  at: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function mentionRecordsFromEvent(event: StreamEvent, members: readonly Member[], at: number): MentionRecord[] {
  if (event.type !== "message.posted" && event.type !== "message.updated") return []
  const payload = asRecord(event.payload)
  if (!payload) return []
  const ids = new Set<string>()
  if (Array.isArray(payload.mentions)) {
    for (const raw of payload.mentions) {
      if (typeof raw !== "string") continue
      const member = resolveMemberByRef(members, raw)
      if (member) ids.add(member.id)
    }
  }
  if (typeof payload.body === "string") {
    for (const handle of mentionHandles(payload.body)) {
      const member = resolveMemberByRef(members, handle)
      if (member) ids.add(member.id)
    }
  }
  return [...ids].map((memberId) => ({ memberId, at }))
}

export function mentionRecordsFromEvents(events: readonly StreamEvent[], members: readonly Member[]): MentionRecord[] {
  const records: MentionRecord[] = []
  for (const event of events) {
    const at = Date.parse(event.ts)
    if (Number.isNaN(at)) continue
    records.push(...mentionRecordsFromEvent(event, members, at))
  }
  return records
}

export function activeMentionIds(
  records: readonly MentionRecord[],
  now: number,
  windowMs = MENTION_PULSE_MS,
): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const record of records) {
    if (seen.has(record.memberId)) continue
    if (now < record.at) continue
    if (now - record.at >= windowMs) continue
    seen.add(record.memberId)
    ids.push(record.memberId)
  }
  return ids
}

export function approvalCardOffsetY(elapsedSec: number, reducedMotion: boolean, seed = 0): number {
  if (reducedMotion) return 0
  return Math.sin(elapsedSec * 2.15 + (seed % 17) * 0.2) * 0.045
}

export function nextCodeScroll(offset: number, deltaSec: number, reducedMotion: boolean): number {
  if (reducedMotion || deltaSec <= 0) return offset
  const next = offset - deltaSec * 0.08
  return next - Math.floor(next)
}

export const LOUNGE_WALK_MS = 2000
export const CONFETTI_MAX = 180
export const CONFETTI_PER_BURST = 36

const CONFETTI_COLORS = ["#0e7c74", "#8a4b08", "#b42318", "#1d5bbf", "#a85800"] as const

export interface WorldRect {
  x: number
  z: number
  w: number
  d: number
}

export interface Vec2 {
  x: number
  z: number
}

export interface LoungeSlot {
  id: string
  x: number
  y: number
  z: number
  seated: boolean
  yaw: number
}

export interface LoungeBox {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
}

export interface LoungeLayout {
  x: number
  z: number
  w: number
  d: number
  sofa: LoungeBox
  table: LoungeBox
  plant: { x: number; y: number; z: number }
  slots: LoungeSlot[]
}

export interface WaitVisual {
  tapping: boolean
  hourglass: boolean
  cobweb: boolean
  dozing: boolean
  zSprite: boolean
}

export interface ConfettiParticle {
  x: number
  y: number
  z: number
  rx: number
  ry: number
  rz: number
  color: string
}

export function rectsOverlap(a: WorldRect, b: WorldRect, pad = 0): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + pad
}

function minDeskClearance(rect: WorldRect, desks: readonly WorldRect[]): number {
  if (desks.length === 0) return 8
  let best = Infinity
  for (const desk of desks) {
    const dx = Math.abs(rect.x - desk.x) - (rect.w + desk.w) / 2
    const dz = Math.abs(rect.z - desk.z) - (rect.d + desk.d) / 2
    const gap = Math.max(dx, dz)
    if (gap < best) best = gap
  }
  return best
}

// The sofa runs along world x; fz is the way the sitters face (+1 toward +z, -1 toward -z).
// Six distinct spots: three on the sofa, three standing around the low table, so five or six
// agents never share a place. Order matters: the first spots are the most spread out.
function loungeSlots(sofa: LoungeBox, table: LoungeBox, yaw: number): LoungeSlot[] {
  const fz = Math.cos(yaw) >= 0 ? 1 : -1
  const gap = Math.min(0.5, sofa.w / 3)
  const seat = (id: string, dx: number): LoungeSlot => ({
    id,
    x: sofa.x + dx,
    y: 0.34,
    z: sofa.z + fz * 0.04,
    seated: true,
    yaw,
  })
  const stand = (id: string, x: number, z: number): LoungeSlot => ({ id, x, y: 0, z, seated: false, yaw })
  const end = table.w / 2 + 0.3
  const front = table.z + fz * 0.6
  return [
    seat("sit-0", -gap),
    seat("sit-1", gap),
    stand("stand-0", table.x - 0.42, front),
    stand("stand-1", table.x + end, table.z + fz * 0.05),
    seat("sit-2", 0),
    stand("stand-2", table.x + 0.42, front),
  ]
}

export function placeLounge(floorW: number, floorD: number, desks: readonly WorldRect[]): LoungeLayout {
  let w = Math.min(2.5, Math.max(1.8, floorW * 0.28))
  let d = Math.min(1.8, Math.max(1.2, floorD * 0.22))
  const halfW = floorW / 2
  const halfD = floorD / 2

  const corners = (lw: number, ld: number) => [
    { x: -halfW + lw / 2 + 0.18, z: halfD - ld / 2 - 0.18, yaw: Math.PI },
    { x: halfW - lw / 2 - 0.18, z: halfD - ld / 2 - 0.18, yaw: Math.PI },
    { x: -halfW + lw / 2 + 0.18, z: -halfD + ld / 2 + 0.18, yaw: 0 },
    { x: halfW - lw / 2 - 0.18, z: -halfD + ld / 2 + 0.18, yaw: 0 },
  ]

  let chosen = corners(w, d)[0]!
  let bestGap = -Infinity
  for (let attempt = 0; attempt < 4; attempt += 1) {
    for (const corner of corners(w, d)) {
      const rect = { x: corner.x, z: corner.z, w, d }
      if (Math.abs(rect.x) + w / 2 > halfW + 0.02) continue
      if (Math.abs(rect.z) + d / 2 > halfD + 0.02) continue
      const overlaps = desks.some((desk) => rectsOverlap(rect, desk, 0.12))
      const gap = minDeskClearance(rect, desks)
      if (!overlaps && gap > bestGap) {
        bestGap = gap
        chosen = corner
      }
    }
    if (bestGap > 0) break
    w *= 0.86
    d *= 0.86
  }

  const sofa: LoungeBox = {
    x: chosen.x,
    y: 0.2,
    z: chosen.z + (chosen.yaw === 0 ? -0.28 : 0.28),
    w: Math.min(1.5, w * 0.62),
    h: 0.38,
    d: 0.46,
  }
  const table: LoungeBox = {
    x: chosen.x,
    y: 0.1,
    z: chosen.z + (chosen.yaw === 0 ? 0.28 : -0.28),
    w: Math.min(0.78, w * 0.34),
    h: 0.18,
    d: 0.46,
  }
  const plant = {
    x: chosen.x + w / 2 - 0.14,
    y: 0.28,
    z: chosen.z + (chosen.yaw === 0 ? -d * 0.36 : d * 0.36),
  }

  return {
    x: chosen.x,
    z: chosen.z,
    w,
    d,
    sofa,
    table,
    plant,
    slots: loungeSlots(sofa, table, chosen.yaw),
  }
}

export function assignLoungeSlots(memberIds: readonly string[], layout: LoungeLayout): Map<string, LoungeSlot> {
  const assigned = new Map<string, LoungeSlot>()
  const ids = [...memberIds].sort()
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i]
    const slot = layout.slots[i % layout.slots.length]
    if (id && slot) assigned.set(id, slot)
  }
  return assigned
}

function segmentHitsDesk(a: Vec2, b: Vec2, desks: readonly WorldRect[]): boolean {
  for (let i = 1; i < 8; i += 1) {
    const t = i / 8
    const x = a.x + (b.x - a.x) * t
    const z = a.z + (b.z - a.z) * t
    if (desks.some((desk) => rectsOverlap({ x, z, w: 0.28, d: 0.28 }, desk))) return true
  }
  return false
}

export function loungePath(from: Vec2, to: Vec2, desks: readonly WorldRect[]): Vec2[] {
  if (!segmentHitsDesk(from, to, desks)) return [from, to]
  const viaX: Vec2 = { x: to.x, z: from.z }
  const viaZ: Vec2 = { x: from.x, z: to.z }
  const viaXClear = !segmentHitsDesk(from, viaX, desks) && !segmentHitsDesk(viaX, to, desks)
  const viaZClear = !segmentHitsDesk(from, viaZ, desks) && !segmentHitsDesk(viaZ, to, desks)
  if (viaZClear) return [from, viaZ, to]
  if (viaXClear) return [from, viaX, to]
  const skirt: Vec2 = {
    x: from.x + Math.sign(to.x - from.x || 1) * 2.4,
    z: from.z + Math.sign(to.z - from.z || 1) * 2.4,
  }
  return [from, viaZ, skirt, to]
}

export function pathLength(path: readonly Vec2[]): number {
  let len = 0
  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1]!
    const next = path[i]!
    len += Math.hypot(next.x - prev.x, next.z - prev.z)
  }
  return len
}

export function pointAlongPath(path: readonly Vec2[], t: number): Vec2 {
  if (path.length === 0) return { x: 0, z: 0 }
  if (path.length === 1 || t <= 0) return path[0]!
  if (t >= 1) return path[path.length - 1]!
  const total = pathLength(path)
  if (total <= 1e-6) return path[path.length - 1]!
  let remain = t * total
  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1]!
    const next = path[i]!
    const seg = Math.hypot(next.x - prev.x, next.z - prev.z)
    if (remain <= seg || i === path.length - 1) {
      const u = seg <= 1e-6 ? 1 : remain / seg
      return { x: prev.x + (next.x - prev.x) * u, z: prev.z + (next.z - prev.z) * u }
    }
    remain -= seg
  }
  return path[path.length - 1]!
}

// The longest a lounge walk may take; the scene uses it as the upper bound for how long
// a figure counts as walking back, in case the walker never reports its arrival.
export const LOUNGE_WALK_MAX_MS = 6000

// Walks take as long as the path at a calm pace, never less than LOUNGE_WALK_MS.
export function walkDurationMs(path: readonly Vec2[], speedMs = 1.4): number {
  const ms = (pathLength(path) / speedMs) * 1000
  return Math.min(LOUNGE_WALK_MAX_MS, Math.max(LOUNGE_WALK_MS, ms))
}

export function sampleLoungeWalk(
  path: readonly Vec2[],
  startedAt: number,
  now: number,
  reducedMotion: boolean,
  durationMs = LOUNGE_WALK_MS,
): {
  x: number
  y: number
  z: number
  yaw: number
  walking: boolean
  arrived: boolean
  progress: number
  // Distance along the path in meters and the speed as a share of the top speed, 0..1.
  distance: number
  speed: number
} {
  const end = path[path.length - 1] ?? { x: 0, z: 0 }
  const start = path[0] ?? end
  const time = reducedMotion ? 1 : Math.min(1, Math.max(0, durationMs > 0 ? (now - startedAt) / durationMs : 1))
  // Ease in and out: start from a standstill, slow down before stopping.
  const progress = time * time * (3 - 2 * time)
  const speed = time >= 1 || reducedMotion ? 0 : Math.min(1, 6 * time * (1 - time) / 1.5)
  const arrived = time >= 1
  const walking = !arrived && !reducedMotion
  const distance = pathLength(path) * progress
  const point = arrived || reducedMotion ? end : pointAlongPath(path, progress)
  let yaw = 0
  if (path.length >= 2) {
    const ahead = arrived ? end : pointAlongPath(path, Math.min(1, progress + 0.04))
    const back = progress <= 0 ? start : point
    const dx = ahead.x - back.x
    const dz = ahead.z - back.z
    if (Math.hypot(dx, dz) > 1e-4) yaw = Math.atan2(dx, dz)
  }
  const stride = walking ? Math.abs(Math.sin(progress * Math.PI * 10)) * 0.04 : 0
  return {
    x: point.x,
    y: walking ? stride : 0,
    z: point.z,
    yaw,
    walking,
    arrived,
    progress,
    distance,
    speed,
  }
}

export function waitVisual(stage: WaitStage | undefined, reducedMotion: boolean): WaitVisual | null {
  if (!stage) return null
  if (stage === "fresh") {
    return { tapping: false, hourglass: true, cobweb: false, dozing: false, zSprite: false }
  }
  if (stage === "restless") {
    return { tapping: !reducedMotion, hourglass: true, cobweb: false, dozing: false, zSprite: false }
  }
  if (stage === "cobweb") {
    return { tapping: false, hourglass: false, cobweb: true, dozing: false, zSprite: false }
  }
  return { tapping: false, hourglass: false, cobweb: false, dozing: true, zSprite: true }
}

export function sampleArc(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
): [number, number, number] {
  const clamped = Math.min(1, Math.max(0, t))
  const mx = (from[0] + to[0]) / 2
  const mz = (from[2] + to[2]) / 2
  const span = Math.hypot(to[0] - from[0], to[2] - from[2])
  const my = Math.max(from[1], to[1]) + 0.85 + span * 0.14
  const u = 1 - clamped
  return [
    u * u * from[0] + 2 * u * clamped * mx + clamped * clamped * to[0],
    u * u * from[1] + 2 * u * clamped * my + clamped * clamped * to[1],
    u * u * from[2] + 2 * u * clamped * mz + clamped * clamped * to[2],
  ]
}

export function sampleConfetti(
  origin: [number, number, number],
  startedAt: number,
  now: number,
  reducedMotion: boolean,
  count = CONFETTI_PER_BURST,
): ConfettiParticle[] {
  const n = Math.min(Math.max(0, count), CONFETTI_MAX)
  const age = Math.max(0, now - startedAt) / 1000
  const out: ConfettiParticle[] = []
  for (let i = 0; i < n; i += 1) {
    const ang = i * 0.73
    const spread = 0.35 + (i % 7) * 0.06
    const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length] ?? CONFETTI_COLORS[0]
    if (reducedMotion) {
      out.push({
        x: origin[0] + Math.cos(ang) * spread,
        y: 0.05,
        z: origin[2] + Math.sin(ang) * spread,
        rx: 0.4,
        ry: ang,
        rz: 0.2,
        color,
      })
      continue
    }
    const t = Math.min(age, 1.6)
    const speed = 0.7 + (i % 5) * 0.1
    const y = origin[1] + speed * t * 1.4 - 2.6 * t * t
    out.push({
      x: origin[0] + Math.cos(ang) * spread * (0.3 + t),
      y: Math.max(0.04, y),
      z: origin[2] + Math.sin(ang) * spread * (0.3 + t),
      rx: t * 4.1 + i,
      ry: ang + t * 2.2,
      rz: t * 1.6,
      color,
    })
  }
  return out
}

// How far a seated figure rises out of the chair during the success beat, in the
// figure's own units: up, a held stretch, then back down. 0 outside the beat.
export function celebrateHopY(ageMs: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0
  return cheerRise(ageMs) * 0.07
}

export function beaconRotation(elapsedSec: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0
  return elapsedSec * 2.4
}

export function authorMap(messages: readonly { id: string; author_id: string }[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const message of messages) map.set(message.id, message.author_id)
  return map
}

export function lastMessageTimes(
  messages: readonly { author_id: string; created_at: string }[],
): Map<string, number> {
  const map = new Map<string, number>()
  for (const message of messages) {
    const at = Date.parse(message.created_at)
    if (Number.isNaN(at)) continue
    const prev = map.get(message.author_id)
    if (prev === undefined || at > prev) map.set(message.author_id, at)
  }
  return map
}

// ---------------------------------------------------------------------------------
// Per-agent variation for walks. Two agents never walk at quite the same pace, and
// each keeps to its own side of a shared path, so two figures on one route never stack.

export function walkSpeedFactor(seed: number): number {
  return 0.92 + hash01(seed, 11) * 0.16
}

// Sideways offset from the path's center line, in meters, -0.2..0.2.
export function laneOffset(seed: number): number {
  return (hash01(seed, 12) * 2 - 1) * 0.2
}

// The lane offset eases in after the start of a walk and out before the end, so a
// figure leaves its chair and arrives at its spot on the center line.
export function laneEase(progress: number): number {
  const edge = 0.18
  return smoothstep(Math.min(progress / edge, (1 - progress) / edge, 1))
}

// A point along the path, pushed sideways (to the walker's right for a positive offset).
export function pointWithLane(path: readonly Vec2[], t: number, offset: number): Vec2 {
  const point = pointAlongPath(path, t)
  if (offset === 0 || path.length < 2) return point
  const ahead = pointAlongPath(path, Math.min(1, t + 0.02))
  const behind = pointAlongPath(path, Math.max(0, t - 0.02))
  const dx = ahead.x - behind.x
  const dz = ahead.z - behind.z
  const len = Math.hypot(dx, dz)
  if (len < 1e-5) return point
  // Right-hand normal of the heading on the floor plane.
  const shift = offset * laneEase(t)
  return { x: point.x - (dz / len) * shift, z: point.z + (dx / len) * shift }
}

// ---------------------------------------------------------------------------------
// The waiting bubble: "waiting 3 min" over the head, shown for the first few seconds
// of a wait and then briefly every half minute, at a different moment per agent.

export const WAIT_BUBBLE_FIRST_MS = 6000
export const WAIT_BUBBLE_EVERY_MS = 30_000
export const WAIT_BUBBLE_SHOW_MS = 4000
export const WAIT_BUBBLE_FADE_IN_MS = 150
export const WAIT_BUBBLE_FADE_OUT_MS = 400

export function waitBubbleVisible(ageMs: number, seed: number): boolean {
  if (ageMs < 0) return false
  if (ageMs < WAIT_BUBBLE_FIRST_MS) return true
  const offset = Math.floor(hash01(seed, 13) * (WAIT_BUBBLE_EVERY_MS - WAIT_BUBBLE_SHOW_MS))
  const local = (ageMs - WAIT_BUBBLE_FIRST_MS + offset) % WAIT_BUBBLE_EVERY_MS
  return local >= WAIT_BUBBLE_EVERY_MS - WAIT_BUBBLE_SHOW_MS
}

export function waitAgeText(ageMs: number): string {
  const minutes = Math.floor(Math.max(0, ageMs) / 60_000)
  if (minutes < 1) return "waiting under a minute"
  if (minutes < 60) return `waiting ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `waiting ${hours} h` : `waiting ${hours} h ${rest} min`
}

// ---------------------------------------------------------------------------------
// Delivery by a visit. When a delegated run ends, the agent who did the work walks to
// the desk of the one who asked, says what it brings, gets a check back and walks home.

export interface DeliveryVisit {
  runId: ID
  // The delegate, who walks.
  fromId: ID
  // The agent or person who asked, who answers with the check.
  toId: ID
  endedAt: number
  ok: boolean
  title: string
}

export const VISIT_WALK_MIN_MS = 1200
export const VISIT_WALK_MAX_MS = 5000
export const VISIT_DELIVER_MS = 3000
export const VISIT_CHECK_MS = 2800
// The longest a visit can last: both walks at their cap plus the two beats.
export const VISIT_MAX_MS = VISIT_WALK_MAX_MS * 2 + VISIT_DELIVER_MS + VISIT_CHECK_MS

const TERMINAL_RUN = new Set(["done", "failed", "cancelled"])

function shortTitle(text: string | undefined, max = 40): string {
  const line = (text ?? "").replace(/\s+/g, " ").trim()
  if (!line) return "the result"
  return line.length > max ? `${line.slice(0, max - 3).trimEnd()}...` : line
}

export function deliveryVisits(
  runs: readonly Run[],
  authors: ReadonlyMap<ID, ID>,
  now: number,
  titles?: ReadonlyMap<ID, string>,
): DeliveryVisit[] {
  const list: DeliveryVisit[] = []
  for (const run of runs) {
    if (!run.handoff || !TERMINAL_RUN.has(run.state) || !run.ended_at) continue
    const asker = authors.get(run.trigger_message_id)
    if (!asker || asker === run.agent_id) continue
    const ended = Date.parse(run.ended_at)
    if (Number.isNaN(ended) || ended > now || now - ended >= VISIT_MAX_MS) continue
    list.push({
      runId: run.id,
      fromId: run.agent_id,
      toId: asker,
      endedAt: ended,
      ok: run.state === "done" && run.verification?.ok !== false,
      title: shortTitle(titles?.get(run.trigger_message_id)),
    })
  }
  return list
}

export interface VisitTimeline {
  walkMs: number
  outEnd: number
  deliverEnd: number
  checkEnd: number
  end: number
}

export function visitTimeline(pathMeters: number, speedMs: number): VisitTimeline {
  const raw = speedMs > 0 ? (pathMeters / speedMs) * 1000 : VISIT_WALK_MIN_MS
  const walkMs = Math.min(VISIT_WALK_MAX_MS, Math.max(VISIT_WALK_MIN_MS, raw))
  const outEnd = walkMs
  const deliverEnd = outEnd + VISIT_DELIVER_MS
  const checkEnd = deliverEnd + VISIT_CHECK_MS
  return { walkMs, outEnd, deliverEnd, checkEnd, end: checkEnd + walkMs }
}

export type VisitPhase = "out" | "deliver" | "check" | "back" | "done"

export interface VisitSample {
  phase: VisitPhase
  // Share of the way from the delegate's chair to the asker's desk, eased per leg.
  travel: number
  // Walk speed as a share of the top speed, 0..1.
  speed: number
}

export function sampleVisit(timeline: VisitTimeline, ageMs: number): VisitSample {
  if (ageMs < 0) return { phase: "out", travel: 0, speed: 0 }
  if (ageMs < timeline.outEnd) {
    const t = ageMs / timeline.walkMs
    return { phase: "out", travel: smoothstep(t), speed: Math.min(1, 4 * t * (1 - t)) }
  }
  if (ageMs < timeline.deliverEnd) return { phase: "deliver", travel: 1, speed: 0 }
  if (ageMs < timeline.checkEnd) return { phase: "check", travel: 1, speed: 0 }
  if (ageMs < timeline.end) {
    const t = (ageMs - timeline.checkEnd) / timeline.walkMs
    return { phase: "back", travel: 1 - smoothstep(t), speed: Math.min(1, 4 * t * (1 - t)) }
  }
  return { phase: "done", travel: 0, speed: 0 }
}

// ---------------------------------------------------------------------------------
// Lounge gatherings. Two to four idle agents in the lounge stand around the low table
// facing each other, and take turns saying one short line.

export const GATHER_MIN = 2
export const GATHER_MAX = 4

export function isGathering(count: number): boolean {
  return count >= GATHER_MIN && count <= GATHER_MAX
}

// Spots on the open side of the table (away from the sofa), each facing the table.
export function gatherSlots(memberIds: readonly string[], layout: LoungeLayout): Map<string, LoungeSlot> {
  const ids = [...memberIds].sort()
  const slots = new Map<string, LoungeSlot>()
  const n = ids.length
  if (n === 0) return slots
  const cx = layout.table.x
  const cz = layout.table.z
  // The sofa is behind the table; the open side points from the sofa through the table.
  const open = Math.sign(cz - layout.sofa.z) || 1
  const radius = Math.max(layout.table.w, layout.table.d) / 2 + 0.34
  // Spread the figures over the open side, wider for more people.
  const spread = n <= 1 ? 0 : Math.min(Math.PI * 0.95, Math.PI * 0.42 * (n - 1))
  ids.forEach((id, i) => {
    const a = n <= 1 ? 0 : -spread / 2 + (spread * i) / (n - 1)
    const x = cx + Math.sin(a) * radius
    const z = cz + open * Math.cos(a) * radius
    slots.set(id, {
      id: `gather-${i}`,
      x,
      y: 0,
      z,
      seated: false,
      yaw: Math.atan2(cx - x, cz - z),
    })
  })
  return slots
}

export const CHAT_TURN_MS = 4000
export const CHAT_SHOW_MS = 3000

// Short, plain lines: one at a time, never a wall of text.
export const CHAT_LINES: readonly string[] = [
  "Coffee?",
  "Nice merge.",
  "Tests are green.",
  "Who has the build?",
  "Back in a bit.",
  "Lunch soon?",
  "That diff was tidy.",
  "Any reviews open?",
]

export interface ChatTurn {
  speakerId: string
  line: string
  visible: boolean
}

export function chatTurn(memberIds: readonly string[], now: number): ChatTurn | null {
  const ids = [...memberIds].sort()
  if (!isGathering(ids.length)) return null
  const turn = Math.floor(now / CHAT_TURN_MS)
  const speakerId = ids[((turn % ids.length) + ids.length) % ids.length]!
  const line = CHAT_LINES[Math.floor(hash01(turn, ids.length) * CHAT_LINES.length) % CHAT_LINES.length]!
  const local = ((now % CHAT_TURN_MS) + CHAT_TURN_MS) % CHAT_TURN_MS
  return { speakerId, line, visible: local < CHAT_SHOW_MS }
}

// The rain cloud over a failed agent's head lasts this long after the failure.
export const RAIN_CLOUD_MS = 4000
