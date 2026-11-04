import { describe, expect, it } from "vitest"
import type { Run } from "../../../types"
import { defaultCameraPose, homeCameraPose, poseRadius } from "./camera"
import { hourglassTurn, HOURGLASS_FLIP_S } from "./character-mesh"
import {
  CHAT_SHOW_MS,
  CHAT_TURN_MS,
  chatTurn,
  deliveryVisits,
  gatherSlots,
  isGathering,
  laneEase,
  laneOffset,
  type LoungeLayout,
  pointWithLane,
  sampleVisit,
  VISIT_CHECK_MS,
  VISIT_DELIVER_MS,
  VISIT_MAX_MS,
  visitTimeline,
  waitAgeText,
  waitBubbleVisible,
  WAIT_BUBBLE_EVERY_MS,
  WAIT_BUBBLE_FIRST_MS,
  walkSpeedFactor,
} from "./life"

const layout: LoungeLayout = {
  x: -3,
  z: 2,
  w: 2.4,
  d: 1.6,
  facing: -1,
  floorW: 12,
  floorD: 8,
  sofa: { x: -3, y: 0.2, z: 2.3, w: 1.4, h: 0.38, d: 0.46 },
  table: { x: -3, y: 0.1, z: 1.7, w: 0.78, h: 0.18, d: 0.46 },
  plant: { x: -2, y: 0.28, z: 2.5 },
  slots: [],
}

describe("office 3D walk variation", () => {
  it("gives every agent its own pace and side of the path", () => {
    const seeds = [1, 7, 42, 999, 123456, 98765432]
    for (const seed of seeds) {
      expect(walkSpeedFactor(seed)).toBeGreaterThanOrEqual(0.92)
      expect(walkSpeedFactor(seed)).toBeLessThanOrEqual(1.08)
      expect(Math.abs(laneOffset(seed))).toBeLessThanOrEqual(0.2)
    }
    expect(new Set(seeds.map(walkSpeedFactor)).size).toBeGreaterThan(3)
  })

  it("eases the lane offset in and out so a walk starts and ends on the path", () => {
    const path = [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
    ]
    expect(laneEase(0)).toBe(0)
    expect(laneEase(1)).toBe(0)
    expect(laneEase(0.5)).toBe(1)
    expect(pointWithLane(path, 0, 0.2)).toEqual({ x: 0, z: 0 })
    expect(pointWithLane(path, 1, 0.2)).toEqual({ x: 4, z: 0 })
    const mid = pointWithLane(path, 0.5, 0.2)
    expect(mid.x).toBeCloseTo(2)
    expect(mid.z).toBeCloseTo(0.2)
    // Two walkers on one route keep apart.
    const other = pointWithLane(path, 0.5, -0.15)
    expect(Math.abs(mid.z - other.z)).toBeGreaterThan(0.3)
  })
})

describe("office 3D waiting", () => {
  it("shows the bubble for the first seconds, then briefly every half minute", () => {
    expect(waitBubbleVisible(-1, 3)).toBe(false)
    expect(waitBubbleVisible(0, 3)).toBe(true)
    expect(waitBubbleVisible(WAIT_BUBBLE_FIRST_MS - 1, 3)).toBe(true)
    let shown = 0
    const step = 100
    for (let age = WAIT_BUBBLE_FIRST_MS; age < WAIT_BUBBLE_FIRST_MS + WAIT_BUBBLE_EVERY_MS * 4; age += step) {
      if (waitBubbleVisible(age, 3)) shown += step
    }
    expect(shown).toBe(4 * 4000)
    // Agents are offset: two seeds are not visible at the same moments.
    const at = (seed: number) =>
      Array.from({ length: 300 }, (_, i) => waitBubbleVisible(WAIT_BUBBLE_FIRST_MS + i * 100, seed)).join()
    expect(at(3)).not.toBe(at(77))
  })

  it("words the wait age in whole minutes", () => {
    expect(waitAgeText(20_000)).toBe("waiting under a minute")
    expect(waitAgeText(3 * 60_000 + 5_000)).toBe("waiting 3 min")
    expect(waitAgeText(60 * 60_000)).toBe("waiting 1 h")
    expect(waitAgeText(75 * 60_000)).toBe("waiting 1 h 15 min")
  })

  it("turns the hourglass over every 1.2 s", () => {
    expect(HOURGLASS_FLIP_S).toBe(1.2)
    expect(hourglassTurn(0)).toBe(0)
    expect(hourglassTurn(0.5)).toBe(0)
    expect(hourglassTurn(1.2)).toBeCloseTo(Math.PI)
    expect(hourglassTurn(1.19)).toBeGreaterThan(Math.PI * 0.9)
    expect(hourglassTurn(1.7)).toBeCloseTo(Math.PI)
  })
})

describe("office 3D delivery visits", () => {
  const now = Date.parse("2026-11-04T12:00:00.000Z")
  const run = (over: Partial<Run>): Run => ({
    id: "r1",
    channel_id: "ch",
    trigger_message_id: "msg-1",
    agent_id: "m-coder",
    lane_id: "codex/default",
    mode: "write",
    state: "done",
    handoff: true,
    ended_at: new Date(now - 2000).toISOString(),
    ...over,
  })
  const authors = new Map([["msg-1", "m-claude"]])

  it("sends the delegate back to the asker with the title", () => {
    const titles = new Map([["msg-1", "Fix the flaky login test in the web suite please"]])
    const [visit] = deliveryVisits([run({})], authors, now, titles)
    expect(visit).toMatchObject({ runId: "r1", fromId: "m-coder", toId: "m-claude", ok: true })
    expect(visit?.title.length).toBeLessThanOrEqual(40)
    expect(visit?.title.endsWith("...")).toBe(true)
    expect(deliveryVisits([run({ handoff: false })], authors, now)).toHaveLength(0)
    expect(deliveryVisits([run({ state: "running" })], authors, now)).toHaveLength(0)
    expect(deliveryVisits([run({ ended_at: new Date(now - VISIT_MAX_MS - 1).toISOString() })], authors, now)).toHaveLength(0)
    expect(deliveryVisits([run({ state: "failed" })], authors, now)[0]?.ok).toBe(false)
    expect(deliveryVisits([run({})], authors, now)[0]?.title).toBe("the result")
  })

  it("walks out, delivers for about 3 s, waits for the check for about 2.8 s and walks back", () => {
    const timeline = visitTimeline(4.2, 1.4)
    expect(timeline.walkMs).toBeCloseTo(3000)
    expect(timeline.deliverEnd - timeline.outEnd).toBeCloseTo(VISIT_DELIVER_MS)
    expect(timeline.checkEnd - timeline.deliverEnd).toBeCloseTo(VISIT_CHECK_MS)
    expect(VISIT_DELIVER_MS).toBe(3000)
    expect(VISIT_CHECK_MS).toBe(2800)
    expect(sampleVisit(timeline, 0)).toMatchObject({ phase: "out", travel: 0 })
    expect(sampleVisit(timeline, 1500).travel).toBeCloseTo(0.5)
    expect(sampleVisit(timeline, 1500).speed).toBeCloseTo(1)
    expect(sampleVisit(timeline, timeline.outEnd + 10)).toMatchObject({ phase: "deliver", travel: 1, speed: 0 })
    expect(sampleVisit(timeline, timeline.deliverEnd + 10).phase).toBe("check")
    expect(sampleVisit(timeline, timeline.checkEnd + 1500).phase).toBe("back")
    expect(sampleVisit(timeline, timeline.end)).toMatchObject({ phase: "done", travel: 0 })
    expect(timeline.end).toBeLessThanOrEqual(VISIT_MAX_MS)
    expect(visitTimeline(100, 1.4).end).toBeLessThanOrEqual(VISIT_MAX_MS)
  })
})

describe("office 3D lounge gatherings", () => {
  it("gathers two to four agents around the table, facing in", () => {
    expect(isGathering(1)).toBe(false)
    expect(isGathering(2)).toBe(true)
    expect(isGathering(4)).toBe(true)
    // Five to eight gather too, in two groups (fit.test.ts).
    expect(isGathering(5)).toBe(true)
    expect(isGathering(9)).toBe(false)
    const slots = gatherSlots(["m-c", "m-a", "m-b"], layout)
    expect(slots.size).toBe(3)
    const spots = [...slots.values()]
    for (const slot of spots) {
      expect(slot.seated).toBe(false)
      // Facing the table: the figure's forward (sin yaw, cos yaw) points at its center.
      const fx = Math.sin(slot.yaw)
      const fz = Math.cos(slot.yaw)
      const tx = layout.table.x - slot.x
      const tz = layout.table.z - slot.z
      expect((fx * tx + fz * tz) / Math.hypot(tx, tz)).toBeCloseTo(1)
      // On the open side of the table, away from the sofa.
      expect(slot.z).toBeLessThan(layout.sofa.z)
    }
    for (let i = 0; i < spots.length; i += 1) {
      for (let j = i + 1; j < spots.length; j += 1) {
        expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z)).toBeGreaterThan(0.4)
      }
    }
  })

  it("lets one agent speak at a time, a short line, in turns", () => {
    const ids = ["m-b", "m-a"]
    expect(chatTurn(["m-a"], 0)).toBeNull()
    const speakers = new Set<string>()
    for (let turn = 0; turn < 4; turn += 1) {
      const t = turn * CHAT_TURN_MS + 10
      const chat = chatTurn(ids, t)
      expect(chat?.visible).toBe(true)
      expect(chat?.line.length).toBeLessThanOrEqual(24)
      speakers.add(chat!.speakerId)
      expect(chatTurn(ids, turn * CHAT_TURN_MS + CHAT_SHOW_MS + 10)?.visible).toBe(false)
    }
    expect(speakers).toEqual(new Set(ids))
  })
})

describe("office 3D framing", () => {
  it("opens closer than Fit all, on the desks", () => {
    const fit = defaultCameraPose(1200, 800, 1.6)
    const home = homeCameraPose({ minX: -6, maxX: 4, minZ: -3, maxZ: 3 }, fit, 1.6)
    expect(poseRadius(home)).toBeLessThan(poseRadius(fit))
    expect(home.target[0]).toBeCloseTo(-1)
    // A narrow phone canvas pulls back to keep the width in view.
    const phone = homeCameraPose({ minX: -6, maxX: 4, minZ: -3, maxZ: 3 }, fit, 0.5)
    expect(poseRadius(phone)).toBeGreaterThan(poseRadius(home))
    // No content: fall back to Fit all.
    expect(homeCameraPose({ minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, fit)).toEqual(fit)
  })
})
