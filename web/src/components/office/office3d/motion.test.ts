import { describe, expect, it } from "vitest"
import { sampleHandoffWalk, type HandoffAnimation } from "./animations"
import { LOUNGE_WALK_MAX_MS, LOUNGE_WALK_MS, sampleLoungeWalk, walkDurationMs } from "./life"
import {
  CHEER_HOLD_MS,
  CHEER_MS,
  CHEER_UP_MS,
  cheerRise,
  damp,
  dampAngle,
  inLifeWindow,
  isContinuousPose,
  LIFE_BEAT_S,
  LIFE_WINDOW_S,
  type RigInput,
  sampleRig,
  sceneNowAt,
  walkPhaseDelta,
} from "./motion"

const seated = (overrides: Partial<RigInput> = {}): RigInput => ({
  mode: "seated",
  pose: "idle",
  wait: null,
  animated: true,
  walkPhase: 0,
  walkSpeed: 0,
  carrying: false,
  cheerAgeMs: null,
  ...overrides,
})

describe("office 3D motion", () => {
  it("damps the same whatever the frame rate", () => {
    let at60 = 0
    for (let i = 0; i < 60; i += 1) at60 = damp(at60, 1, 8, 1 / 60)
    let at144 = 0
    for (let i = 0; i < 144; i += 1) at144 = damp(at144, 1, 8, 1 / 144)
    expect(at60).toBeCloseTo(at144, 6)
    expect(at60).toBeGreaterThan(0.99)
  })

  it("turns the short way round", () => {
    const from = Math.PI * 0.95
    const to = -Math.PI * 0.95
    const step = dampAngle(from, to, 10, 1 / 60)
    // Going the short way crosses PI, so the angle grows past it instead of shrinking.
    expect(step).toBeGreaterThan(from)
  })

  it("swings legs and arms in opposite phase on a walk, with a bob and a lean", () => {
    const walk = sampleRig(seated({ mode: "walking", walkPhase: Math.PI / 2, walkSpeed: 1 }), 1, 3)
    expect(Math.sign(walk.legLX)).toBe(-Math.sign(walk.legRX))
    expect(Math.sign(walk.armLX)).toBe(-Math.sign(walk.legLX))
    expect(walk.lean).toBeGreaterThan(0)
    const passing = sampleRig(seated({ mode: "walking", walkPhase: 0, walkSpeed: 1 }), 1, 3)
    expect(passing.hipY).toBeGreaterThan(walk.hipY)
    const stopped = sampleRig(seated({ mode: "walking", walkPhase: Math.PI / 2, walkSpeed: 0 }), 1, 3)
    expect(stopped.legLX).toBeCloseTo(0)
  })

  it("advances the walk cycle by distance, half a cycle per stride", () => {
    expect(walkPhaseDelta(0.3)).toBeCloseTo(Math.PI)
    expect(walkPhaseDelta(0)).toBe(0)
  })

  it("raises a hand while waiting, slumps when failed, and holds both under reduced motion", () => {
    const waiting = sampleRig(seated({ pose: "waiting_approval" }), 2, 5)
    const idle = sampleRig(seated(), 2, 5)
    expect(waiting.armRX).toBeLessThan(-2.2)
    expect(idle.armRX).toBeGreaterThan(-1)
    const still = sampleRig(seated({ pose: "waiting_approval", animated: false }), 2, 5)
    expect(still.armRX).toBeLessThan(-2.2)
    expect(still).toEqual(sampleRig(seated({ pose: "waiting_approval", animated: false }), 7, 5))
    const failed = sampleRig(seated({ pose: "failed", animated: false }), 2, 5)
    expect(failed.lean).toBeGreaterThan(0.3)
    expect(failed.headPitch).toBeGreaterThan(0.3)
  })

  it("dozes with the head down at the last wait stage and keeps the hand up when restless", () => {
    const dozing = sampleRig(
      seated({
        pose: "waiting_approval",
        wait: { tapping: false, hourglass: false, cobweb: false, dozing: true, zSprite: true },
      }),
      2,
      5,
    )
    expect(dozing.headPitch).toBeGreaterThan(0.4)
    const restless = sampleRig(
      seated({
        pose: "waiting_approval",
        wait: { tapping: true, hourglass: true, cobweb: false, dozing: false, zSprite: false },
      }),
      2,
      5,
    )
    expect(restless.armRX).toBeLessThan(-2.2)
    expect(restless.armLX).toBeLessThan(-1)
  })

  it("keeps different agents out of sync", () => {
    const a = sampleRig(seated({ pose: "working" }), 2, 11)
    const b = sampleRig(seated({ pose: "working" }), 2, 523)
    expect(a.armLX).not.toBe(b.armLX)
  })

  it("stands, stretches with a raised hand and sits back on a success", () => {
    const rest = sampleRig(seated(), 2, 5)
    const cheer = sampleRig(seated({ cheerAgeMs: 900 }), 2, 5)
    expect(cheer.armRX).toBeLessThan(-2.5)
    expect(cheer.armLX).toBeGreaterThan(-1)
    expect(Math.abs(cheer.legLX)).toBeLessThan(0.05)
    expect(cheer.lean).toBeLessThan(rest.lean)
    expect(cheerRise(0)).toBe(0)
    expect(cheerRise(CHEER_UP_MS + 10)).toBe(1)
    expect(cheerRise(CHEER_UP_MS + CHEER_HOLD_MS - 10)).toBe(1)
    expect(CHEER_HOLD_MS).toBe(1200)
    const after = sampleRig(seated({ cheerAgeMs: CHEER_MS + 100 }), 2, 5)
    expect(after.armRX).toBeGreaterThan(-2)
    expect(after.legLX).toBeLessThan(-1)
    // Under reduced motion there is no beat: the figure stays seated.
    expect(sampleRig(seated({ cheerAgeMs: 900, animated: false }), 2, 5).legLX).toBeLessThan(-1)
  })

  it("keeps the loop running only for typing and a fresh or restless wait", () => {
    expect(isContinuousPose("working", null)).toBe(true)
    expect(isContinuousPose("waiting_approval", null)).toBe(true)
    expect(
      isContinuousPose("waiting_approval", { tapping: false, hourglass: false, cobweb: true, dozing: false, zSprite: false }),
    ).toBe(false)
    expect(isContinuousPose("idle", null)).toBe(false)
    expect(isContinuousPose("failed", null)).toBe(false)
  })

  it("opens a short life window once per beat", () => {
    expect(inLifeWindow(0.5)).toBe(true)
    expect(inLifeWindow(LIFE_WINDOW_S + 0.1)).toBe(false)
    expect(inLifeWindow(LIFE_BEAT_S + 0.2)).toBe(true)
    expect(LIFE_WINDOW_S / LIFE_BEAT_S).toBeLessThan(0.25)
  })

  it("interpolates the scene clock with wall time, capped", () => {
    expect(sceneNowAt({ now: 1000, at: 50 }, 550)).toBe(1500)
    expect(sceneNowAt({ now: 1000, at: 50 }, 99_999)).toBe(2500)
    expect(sceneNowAt({ now: 1000, at: 0 }, 500)).toBe(1000)
  })

  it("eases a lounge walk in and out and scales its time with the path", () => {
    const path = [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
    ]
    const duration = walkDurationMs(path)
    expect(duration).toBeGreaterThanOrEqual(LOUNGE_WALK_MS)
    expect(duration).toBeLessThanOrEqual(LOUNGE_WALK_MAX_MS)
    const early = sampleLoungeWalk(path, 0, duration * 0.05, false, duration)
    const mid = sampleLoungeWalk(path, 0, duration * 0.5, false, duration)
    expect(early.speed).toBeLessThan(mid.speed)
    expect(mid.speed).toBeCloseTo(1)
    expect(early.distance).toBeLessThan(4 * 0.05)
    expect(sampleLoungeWalk(path, 0, duration, false, duration)).toMatchObject({ arrived: true, speed: 0 })
  })

  it("eases the handoff walk at each end of a leg", () => {
    const anim: HandoffAnimation = {
      id: "a",
      kind: "handoff",
      dedupeKey: "k",
      fromMemberId: "m-a",
      toMemberId: "m-b",
      fromHandle: "a",
      toHandle: "b",
      startedAt: 0,
      endsAt: 2600,
      durationMs: 2600,
    }
    const justLeft = sampleHandoffWalk(anim, [0, 0, 0], [4, 0, 0], 2600 * 0.12, false)
    const halfway = sampleHandoffWalk(anim, [0, 0, 0], [4, 0, 0], 2600 * 0.28, false)
    expect(justLeft.travel).toBeLessThan(0.05)
    expect(halfway.travel).toBeCloseTo(0.5, 1)
    expect(sampleHandoffWalk(anim, [0, 0, 0], [4, 0, 0], 2600 * 0.5, false).travel).toBe(1)
  })
})
