import { describe, expect, it } from "vitest"
import { ulid } from "../../lib/id"
import type { Approval, Run } from "../../types"
import {
  activityOf,
  agentLinks,
  couriers,
  dayPhase,
  deskWaitStage,
  nextNeedsYou,
  officeMoments,
  replayBounds,
  replayDensity,
  runsAt,
  waitStage,
  whereabouts,
} from "./life"
import type { DeskInfo } from "./state"

const NOW = Date.parse("2026-11-03T15:00:00Z")
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString()
const MIN = 60_000

function run(partial: Partial<Run>): Run {
  return {
    id: "r1",
    channel_id: "c1",
    trigger_message_id: "m1",
    agent_id: "coder",
    lane_id: "codex/default",
    mode: "write",
    state: "running",
    ...partial,
  } as Run
}

function desk(partial: Partial<DeskInfo>): DeskInfo {
  return {
    member: { id: "coder", handle: "coder", display_name: "Coder", kind: "agent" },
    isDirector: false,
    state: "idle",
    currentRun: null,
    busyFor: null,
    ...partial,
  } as unknown as DeskInfo
}

describe("waitStage", () => {
  it("escalates at 3, 10 and 25 minutes", () => {
    expect(waitStage(2 * MIN)).toBe("fresh")
    expect(waitStage(3 * MIN)).toBe("restless")
    expect(waitStage(10 * MIN)).toBe("cobweb")
    expect(waitStage(26 * MIN)).toBe("dozing")
  })

  it("only applies to desks waiting on a person", () => {
    expect(deskWaitStage(desk({ state: "working", currentRun: run({ started_at: iso(-30 * MIN) }) }), NOW)).toBeUndefined()
    expect(deskWaitStage(desk({ state: "waiting_approval", currentRun: run({ started_at: iso(-12 * MIN) }) }), NOW)).toBe("cobweb")
  })

  it("counts from when the approval was asked, not from the run start", () => {
    const approval = { id: ulid(NOW - 2 * MIN), state: "pending" } as Approval
    const waiting = desk({ state: "waiting_approval", pendingApproval: approval, currentRun: run({ started_at: iso(-40 * MIN) }) })
    expect(deskWaitStage(waiting, NOW)).toBe("fresh")
  })
})

describe("whereabouts", () => {
  it("keeps anything that needs a person at the desk", () => {
    expect(whereabouts(desk({ state: "waiting_approval" }), NOW)).toBe("desk")
    expect(whereabouts(desk({ state: "failed" }), NOW)).toBe("desk")
    expect(whereabouts(desk({ isDirector: true }), NOW)).toBe("desk")
  })

  it("sends a quiet agent to the lounge after five minutes", () => {
    const recent = desk({ currentRun: run({ state: "done", started_at: iso(-4 * MIN), ended_at: iso(-2 * MIN) }) })
    const quiet = desk({ currentRun: run({ state: "done", started_at: iso(-30 * MIN), ended_at: iso(-20 * MIN) }) })
    expect(whereabouts(recent, NOW)).toBe("desk")
    expect(whereabouts(quiet, NOW)).toBe("lounge")
    expect(whereabouts(quiet, NOW, NOW - MIN)).toBe("desk")
    expect(whereabouts(desk({}), NOW)).toBe("lounge")
  })
})

describe("officeMoments", () => {
  it("celebrates a verified run for a few seconds", () => {
    const done = run({ state: "done", ended_at: iso(-3000), verification: { ok: true, detail: "" }, diff_stat: { files: 2, insertions: 1, deletions: 0 } })
    expect(officeMoments([done], NOW)).toEqual([expect.objectContaining({ kind: "celebrate", label: "Verified, 2 files changed" })])
    expect(officeMoments([done], NOW + 20_000)).toEqual([])
  })

  it("labels an unverified completed run as done and leaves an alarm until verification", () => {
    const failed = run({ id: "f", state: "failed", ended_at: iso(-2 * MIN) })
    const done = run({ id: "g", state: "done", ended_at: iso(-1000) })
    const moments = officeMoments([failed, done], NOW)
    expect(moments).toContainEqual(expect.objectContaining({ kind: "celebrate", label: "Done" }))
    expect(moments).toContainEqual(expect.objectContaining({ kind: "alarm" }))
  })

  it("holds an alarm until a later verified run by the same agent", () => {
    const failed = run({ id: "f", state: "failed", ended_at: iso(-2 * MIN), verification: { ok: false, detail: "tests" } })
    expect(officeMoments([failed], NOW)).toEqual([expect.objectContaining({ kind: "alarm", label: "Checks failed" })])
    const fixed = run({ id: "g", state: "done", ended_at: iso(-MIN), verification: { ok: true, detail: "" } })
    expect(officeMoments([failed, fixed], NOW).map((m) => m.kind)).toEqual([])
    expect(officeMoments([failed], NOW + 11 * MIN)).toEqual([])
  })

  it("never treats a cancelled run as a failure", () => {
    expect(officeMoments([run({ state: "cancelled", ended_at: iso(-1000) })], NOW)).toEqual([])
  })
})

describe("handoffs", () => {
  const authors = new Map([["m1", "architect"]])

  it("links the delegator to the delegate while the run is live", () => {
    expect(agentLinks([run({ handoff: true })], authors, NOW)).toEqual([{ runId: "r1", fromId: "architect", toId: "coder", active: true }])
    expect(agentLinks([run({ handoff: false })], authors, NOW)).toEqual([])
  })

  it("sends the result back as a courier right after the run ends", () => {
    const ended = run({ handoff: true, state: "done", ended_at: iso(-2000) })
    const [courier] = couriers([ended], authors, NOW)
    expect(courier).toMatchObject({ fromId: "coder", toId: "architect", ok: true })
    expect(courier?.progress).toBeCloseTo(0.25)
    expect(couriers([ended], authors, NOW + 10_000)).toEqual([])
  })

  it("ignores a run an agent delegated to itself", () => {
    expect(agentLinks([run({ handoff: true })], new Map([["m1", "coder"]]), NOW)).toEqual([])
  })
})

describe("activityOf", () => {
  it("reads the last meaningful line", () => {
    expect(activityOf(["$ go test ./...", ""])).toEqual({ kind: "test", line: "$ go test ./..." })
    expect(activityOf(["Editing web/src/app.tsx"])?.kind).toBe("edit")
    expect(activityOf(["rg -n useRuns"])?.kind).toBe("search")
    expect(activityOf(["I think the bug is in the reducer"])?.kind).toBe("think")
    expect(activityOf([])).toBeUndefined()
  })

  it("clips long lines", () => {
    expect(activityOf(["x".repeat(80)], 20)?.line).toBe(`${"x".repeat(17)}...`)
  })
})

describe("replay", () => {
  const runs = [
    run({ id: "a", started_at: iso(-60 * MIN), ended_at: iso(-50 * MIN), state: "done" }),
    run({ id: "b", started_at: iso(-20 * MIN), ended_at: iso(-15 * MIN), state: "failed" }),
  ]

  it("spans from the first run of the day and counts busy agents", () => {
    const bounds = replayBounds(runs, NOW)
    expect(bounds?.start).toBe(NOW - 60 * MIN)
    const density = replayDensity(runs, bounds!, 12)
    expect(density[0]).toBe(1)
    expect(density.reduce((a, b) => a + b, 0)).toBeGreaterThan(1)
  })
})

describe("dayPhase and nextNeedsYou", () => {
  it("follows the local clock", () => {
    const local = (h: number) => new Date(2026, 10, 3, h, 0).getTime()
    expect(dayPhase(local(6))).toBe("dawn")
    expect(dayPhase(local(12))).toBe("day")
    expect(dayPhase(local(18))).toBe("dusk")
    expect(dayPhase(local(23))).toBe("night")
  })

  it("cycles through desks that need a person", () => {
    const a = desk({ member: { id: "a" } as DeskInfo["member"], state: "waiting_approval" })
    const b = desk({ member: { id: "b" } as DeskInfo["member"], state: "failed" })
    const c = desk({ member: { id: "c" } as DeskInfo["member"], state: "working" })
    expect(nextNeedsYou([a, b, c], null)?.member.id).toBe("a")
    expect(nextNeedsYou([a, b, c], "a")?.member.id).toBe("b")
    expect(nextNeedsYou([a, b, c], "b")?.member.id).toBe("a")
    expect(nextNeedsYou([c], null)).toBeUndefined()
    const dismissed = { ...b, currentRun: run({ state: "failed", dismissed_at: iso(0) }) }
    expect(nextNeedsYou([dismissed, a], "a")).toBe(a)
  })
})

describe("runsAt", () => {
  it("drops later runs and reopens runs that had not ended yet", () => {
    const runs = [
      run({ id: "a", started_at: iso(-60 * MIN), ended_at: iso(-50 * MIN), state: "done" }),
      run({ id: "b", started_at: iso(-20 * MIN), ended_at: iso(-15 * MIN), state: "failed", failure_reason: "x" }),
      run({ id: "c", started_at: iso(-5 * MIN) }),
    ]
    const past = runsAt(runs, NOW - 18 * MIN)
    expect(past.map((r) => r.id)).toEqual(["a", "b"])
    expect(past[1]).toMatchObject({ state: "running" })
    expect(past[1]?.ended_at).toBeUndefined()
    expect(past[1]?.failure_reason).toBeUndefined()
    expect(past[0]?.state).toBe("done")
  })
})
