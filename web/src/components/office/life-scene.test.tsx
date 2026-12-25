import { createMemoryHistory, createRootRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import type { Approval, ID, Member, Run } from "../../types"
import type { FloorPlace } from "./floor-path"
import { useWalks } from "./life-layers"
import { OfficeScene, type OfficeSceneProps } from "./scene"
import { deriveOfficeDesks } from "./state"

// A local noon, so the day phase is "day" whatever the machine's time zone is.
const noon = new Date(2026, 9, 18, 12, 0, 0).getTime()
const night = new Date(2026, 9, 18, 23, 0, 0).getTime()

function agent(id: string, name: string): Member {
  return {
    id,
    kind: "agent",
    handle: name.toLowerCase(),
    display_name: name,
    presence: "online",
    agent: { lanes: [`${name.toLowerCase()}/default`], mode: "write" },
  }
}

const members: Member[] = [
  { id: "m-director", kind: "human", handle: "director", display_name: "Director", presence: "online" },
  agent("m-idle", "Idle"),
  agent("m-work", "Worker"),
  agent("m-wait", "Waiter"),
]

function run(id: string, agentId: string, state: Run["state"], extra: Partial<Run> = {}): Run {
  return {
    id,
    channel_id: "ch-1",
    trigger_message_id: `msg-${id}`,
    agent_id: agentId,
    lane_id: `${agentId}/default`,
    mode: "write",
    state,
    ...extra,
  }
}

const iso = (t: number) => new Date(t).toISOString()

function approvalFor(runId: string, agentId: string): Approval {
  return {
    id: `app-${runId}`,
    run_id: runId,
    channel_id: "ch-1",
    requested_by: agentId,
    title: "Approve it",
    detail: "",
    commit_message: "feat: it",
    options: [{ key: "merge", label: "Merge", style: "primary" }],
    state: "pending",
  }
}

async function renderScene(runs: Run[], overrides: Partial<OfficeSceneProps> = {}, now = noon) {
  const approvals = runs.filter((r) => r.state === "waiting_approval").map((r) => approvalFor(r.id, r.agent_id))
  const desks = deriveOfficeDesks({ members, runs, approvals, lanes: [], now })
  // The worker and the waiter spoke a moment ago; the idle agent has no news.
  const messages = ["m-work", "m-wait"].map((author) => ({ author_id: author, created_at: iso(now - 30_000) }))
  const props: OfficeSceneProps = { desks, channels: [], now, reducedMotion: true, messages, runs, ...overrides }
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <OfficeScene {...props} />
        <Outlet />
      </>
    ),
  })
  const router = createRouter({ routeTree: rootRoute.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }) })
  await router.load()
  return render(<RouterProvider router={router} />)
}

describe("the lounge", () => {
  it("reroutes an idle visitor to its desk when work arrives before the visit ends", () => {
    const desk = deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now: noon }).find((item) => item.member.id === "m-idle")!
    const seat = { desk, x: 110, y: 120, scale: 1 }
    const room = { width: 336, height: 360, seats: [seat], zones: [], lounge: null, rug: null }
    const id = desk.member.id
    const home = [{ id, x: 260, y: 310 }]
    const visit = [{ id, x: 250, y: 113, activity: "board" }] satisfies FloorPlace[]
    const props = { places: home as FloorPlace[], now: noon }
    const { result, rerender } = renderHook(({ places, now }) =>
      useWalks(places, room, (key) => key === id ? seat : undefined, "wide", true, now, home),
    { initialProps: props })
    rerender({ places: visit, now: noon + 1_000 })
    const outbound = result.current.walks[0]!
    expect(outbound.activity).toBe("board")
    rerender({ places: [], now: noon + 1_400 })
    const returning = result.current.walks[0]!
    expect(returning.toLounge).toBe(false)
    expect(returning.points[0]).not.toEqual(outbound.points[0])
    expect(returning.points[0]).not.toEqual(outbound.points.at(-1))
    expect(returning.points.at(-1)).toEqual({ x: 170, y: 155 })
    act(() => result.current.done(outbound))
    expect(result.current.walks).toEqual([returning])
  })

  it("walks on changes in both directions and settles in place during replay or a resize", () => {
    const desk = deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now: noon }).find((item) => item.member.id === "m-idle")
    if (!desk) throw new Error("Missing lounge agent")
    const seat = { desk, x: 110, y: 120, scale: 1 }
    const room = { width: 336, height: 360, seats: [seat], zones: [], lounge: null, rug: null }
    const alone = [{ id: desk.member.id, x: 260, y: 310 }]
    const props = { slots: alone, layout: "wide", enabled: true }
    const { result, rerender } = renderHook(({ slots, layout, enabled }) => useWalks(
      slots,
      room,
      (id) => id === desk.member.id ? seat : undefined,
      layout,
      enabled,
    ), { initialProps: props })

    expect(result.current.walks).toEqual([])
    rerender({ ...props, slots: [] })
    const returning = result.current.walks[0]!
    expect(returning.toLounge).toBe(false)
    expect(returning.points[0]).toEqual({ x: 260, y: 310 })
    act(() => result.current.done(returning))
    expect(result.current.walks).toEqual([])
    rerender(props)
    expect(result.current.walks[0]?.toLounge).toBe(true)
    rerender({ ...props, layout: "compact" })
    expect(result.current.walks).toEqual([])
    rerender({ ...props, layout: "compact", slots: [], enabled: false })
    expect(result.current.walks).toEqual([])
  })

  it("shows an idle agent in the lounge with an empty chair and a mug, and counts who is free", async () => {
    await renderScene([run("run-work", "m-work", "running", { started_at: iso(noon - 60_000) })])

    expect(screen.getByTestId("lounge-agent-m-idle")).toHaveAccessibleName("Idle, in the lounge, free")
    expect(screen.getByTestId("lounge-free")).toHaveTextContent("Free: 1")
    const desk = screen.getByTestId("desk-m-idle")
    expect(desk).toHaveAttribute("data-whereabouts", "lounge")
    expect(desk).toHaveAttribute("data-seated", "false")
    expect(screen.getByTestId("empty-chair-m-idle")).toBeInTheDocument()
    expect(screen.getByTestId("mug-m-idle")).toBeInTheDocument()
    expect(screen.queryByTestId("character-m-idle")).not.toBeInTheDocument()

    // Working agents stay at their desks, with a character and no mug.
    expect(screen.getByTestId("desk-m-work")).toHaveAttribute("data-whereabouts", "desk")
    expect(screen.queryByTestId("lounge-agent-m-work")).not.toBeInTheDocument()
    expect(screen.queryByTestId("mug-m-work")).not.toBeInTheDocument()
  })

  it("counts no lounge figures while a legend filter hides them", async () => {
    await renderScene([])
    expect(screen.getByTestId("lounge-free")).toHaveTextContent("Free: 1")
    fireEvent.click(screen.getByRole("button", { name: "Working" }))
    expect(screen.getByTestId("lounge-free")).toHaveTextContent("Free: 0")
    expect(screen.queryByTestId("lounge-agent-m-idle")).not.toBeInTheDocument()
  })

  it("keeps a selected overflow agent at one desk while the legend is filtering", async () => {
    const extras = ["one", "two", "three", "four", "five"].map((id) => agent(`m-${id}`, id))
    const desks = deriveOfficeDesks({ members: [...members, ...extras], runs: [], approvals: [], lanes: [], now: noon })
    const selected = extras.at(-1)!
    await renderScene([], { desks, compact: true, initialSelectedId: selected.id })
    expect(screen.getByTestId("lounge-more")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Working" }))
    expect(screen.getByTestId(`desk-${selected.id}`)).toHaveAttribute("data-seated", "true")
    expect(screen.queryByTestId(`lounge-agent-${selected.id}`)).not.toBeInTheDocument()
  })

  it("opens the same desk panel when a lounge figure is clicked", async () => {
    await renderScene([])
    fireEvent.click(screen.getByTestId("lounge-agent-m-idle"))
    expect(screen.getByRole("complementary", { name: "Idle details" })).toBeInTheDocument()
    expect(screen.getByTestId("lounge-agent-m-idle")).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTestId("desk-m-idle")).toHaveAttribute("aria-pressed", "true")
  })

  it("never puts an agent that needs a person in the lounge", async () => {
    const failed = run("run-fail", "m-idle", "failed", {
      started_at: iso(noon - 300_000),
      ended_at: iso(noon - 60_000),
      failure_class: "semantic",
    })
    const waiting = run("run-wait", "m-wait", "waiting_approval", { started_at: iso(noon - 40 * 60_000) })
    await renderScene([failed, waiting])

    expect(screen.queryByTestId("lounge-agent-m-wait")).not.toBeInTheDocument()
    expect(screen.queryByTestId("lounge-agent-m-idle")).not.toBeInTheDocument()
    expect(screen.getByTestId("desk-m-wait")).toHaveAttribute("data-whereabouts", "desk")
    expect(screen.getByTestId("desk-m-idle")).toHaveAttribute("data-whereabouts", "desk")
    expect(screen.getByTestId("lounge-free")).toHaveTextContent("Free: 0")
    // The approve badge is still there, however long the wait.
    expect(screen.getByTestId("raised-hand-badge-m-wait")).toBeInTheDocument()
  })
})

describe("the Director walks the studio floor", () => {
  it("can leave and return to an upward-facing desk without crossing its furniture", () => {
    const desk = deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now: noon }).find(({ isDirector }) => isDirector)!
    const seat = { desk, x: 110, y: 120, scale: 1, facing: "up" as const }
    const room = { width: 336, height: 360, seats: [seat], zones: [], lounge: null, rug: null }
    const place = { id: desk.member.id, x: 210, y: 124, activity: "walk" } satisfies FloorPlace
    const { result, rerender } = renderHook(({ slots }) =>
      useWalks(slots, room, (id) => id === place.id ? seat : undefined, "studio", true, noon),
    { initialProps: { slots: [] as FloorPlace[] } })

    rerender({ slots: [place] })
    const outbound = result.current.walks[0]!
    expect(outbound.points[0]).toEqual({ x: 170, y: 205 })
    expect(outbound.points.at(-1)).toEqual({ x: 210, y: 124 })
    expect(outbound.points.length).toBeGreaterThan(3)
    act(() => result.current.done(outbound))
    rerender({ slots: [] })
    expect(result.current.walks[0]?.points.at(-1)).toEqual({ x: 170, y: 205 })
  })

  it("places the avatar without animation when reduced motion is requested", async () => {
    await renderScene([], { studio: true, playerId: "m-director", compact: true })
    fireEvent.click(screen.getByRole("button", { name: /^Walk$/ }))
    fireEvent.click(screen.getByRole("button", { name: /^Lounge$/ }))
    expect(screen.getByRole("button", { name: "Director, your avatar" })).toBeVisible()
    expect(screen.queryByTestId("walker-m-director")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Return to desk" }))
    expect(screen.queryByRole("button", { name: "Director, your avatar" })).not.toBeInTheDocument()
    expect(screen.getByTestId("character-m-director")).toBeInTheDocument()
  })
})

describe("a long wait", () => {
  const cases: [string, number, string][] = [
    ["fresh", 60_000, "just asked"],
    ["restless", 4 * 60_000, "waiting a while"],
    ["cobweb", 12 * 60_000, "waiting a long time"],
    ["dozing", 30 * 60_000, "fell asleep waiting"],
  ]

  it.each(cases)("shows the %s stage and says so in the badge title", async (stage, waited, label) => {
    await renderScene([run("run-wait", "m-wait", "waiting_approval", { started_at: iso(noon - waited) })])

    expect(screen.getByTestId("desk-m-wait")).toHaveAttribute("data-wait-stage", stage)
    expect(screen.getByTestId("desk-m-wait")).toHaveAttribute("aria-description", label)
    expect(screen.getByTestId("raised-hand-badge-m-wait").querySelector("title")).toHaveTextContent(`Approve: ${label}`)

    const impatient = stage !== "fresh"
    expect(!!screen.queryByTestId("raised-arm-m-wait")).toBe(!impatient)
    expect(!!screen.queryByTestId("wait-hourglass-m-wait")).toBe(impatient)
    expect(!!screen.queryByTestId("crossed-arms-m-wait")).toBe(impatient)
    expect(!!screen.queryByTestId("cobweb-m-wait")).toBe(stage === "cobweb" || stage === "dozing")
    expect(!!screen.queryByTestId("dozing-z-m-wait")).toBe(stage === "dozing")
    expect(!!screen.queryByTestId("drooped-head-m-wait")).toBe(stage === "dozing")
  })
})

describe("zone moments", () => {
  it("shows a banner for a verified run and confetti unless motion is reduced", async () => {
    const done = run("run-done", "m-idle", "done", {
      started_at: iso(noon - 120_000),
      ended_at: iso(noon - 3_000),
      diff_stat: { files: 2, insertions: 5, deletions: 1 },
      verification: { ok: true, detail: "" },
    })
    const view = await renderScene([done])
    expect(screen.getByTestId("moment-banner-run-done")).toHaveTextContent("Verified, 2 files changed")
    expect(screen.getByTestId("moment-banner-run-done")).toHaveAttribute("data-kind", "celebrate")
    expect(screen.queryByTestId("confetti-run-done")).not.toBeInTheDocument()
    view.unmount()

    await renderScene([done], { reducedMotion: false })
    expect(screen.getByTestId("confetti-run-done")).toBeInTheDocument()
  })

  it("drops the banner once the celebration is over", async () => {
    const done = run("run-done", "m-idle", "done", { started_at: iso(noon - 600_000), ended_at: iso(noon - 60_000) })
    await renderScene([done])
    expect(screen.queryByTestId("moment-banner-run-done")).not.toBeInTheDocument()
  })

  it("tints the zone floor and sounds a beacon while a failed check has not cleared", async () => {
    const failed = run("run-red", "m-work", "failed", {
      started_at: iso(noon - 300_000),
      ended_at: iso(noon - 60_000),
      verification: { ok: false, detail: "go test failed" },
    })
    const view = await renderScene([failed])
    expect(screen.getByTestId("moment-banner-run-red")).toHaveTextContent("Checks failed")
    expect(screen.getByTestId("moment-banner-run-red")).toHaveAttribute("data-kind", "alarm")
    expect(screen.getByTestId("alarm-floor-personas")).toBeInTheDocument()
    expect(screen.getByTestId("beacon-run-red")).toBeInTheDocument()
    expect(screen.getByTestId("beacon-run-red").querySelector("circle")?.style.animation).toBe("")
    // The failed desk is still the loud thing in the room.
    expect(screen.getByTestId("desk-m-work")).toHaveAttribute("data-state", "failed")
    view.unmount()
    await renderScene([failed], { reducedMotion: false })
    expect(screen.getByTestId("beacon-run-red").querySelector("circle")?.style.animation).toContain("18.75")
  })

  it("clears the alarm when the same agent verifies a later run", async () => {
    const failed = run("run-red", "m-work", "failed", {
      started_at: iso(noon - 600_000),
      ended_at: iso(noon - 500_000),
      verification: { ok: false, detail: "go test failed" },
    })
    const fixed = run("run-fix", "m-work", "done", { started_at: iso(noon - 400_000), ended_at: iso(noon - 100_000), verification: { ok: true, detail: "" } })
    await renderScene([failed, fixed])
    expect(screen.queryByTestId("alarm-floor-personas")).not.toBeInTheDocument()
    expect(screen.queryByTestId("moment-banner-run-red")).not.toBeInTheDocument()
  })
})

describe("handoffs", () => {
  const authors = new Map<ID, ID>([
    ["msg-run-handoff", "m-work"],
    ["msg-run-back", "m-work"],
  ])

  it("draws a dashed link from the asker to the delegate while the delegated run is live", async () => {
    const delegated = run("run-handoff", "m-wait", "running", { handoff: true, started_at: iso(noon - 20_000) })
    await renderScene([delegated], { messageAuthors: authors })
    const link = screen.getByTestId("handoff-link-run-handoff")
    expect(link).toHaveAttribute("data-from", "m-work")
    expect(link).toHaveAttribute("data-to", "m-wait")
    expect(link).toHaveAttribute("data-active", "true")
    expect(link).toHaveAccessibleName("Worker handed work to Waiter")
    expect(link.querySelector("path")).not.toBeNull()
    expect(link.querySelector("line")?.getAttribute("stroke-dasharray")).toBeTruthy()
  })

  it("sends a parcel back to the asker when the delegate finishes", async () => {
    const back = run("run-back", "m-wait", "done", {
      handoff: true,
      started_at: iso(noon - 60_000),
      ended_at: iso(noon - 2_000),
    })
    await renderScene([back], { messageAuthors: authors })
    const parcel = screen.getByTestId("courier-run-back")
    expect(parcel).toHaveAccessibleName("Result from Waiter to Worker")
    expect(Number(parcel.getAttribute("data-progress"))).toBeCloseTo(0.25, 2)
  })

  it("draws nothing for a run nobody delegated", async () => {
    await renderScene([run("run-plain", "m-wait", "running", { started_at: iso(noon - 20_000) })], { messageAuthors: authors })
    expect(screen.queryByTestId(/^handoff-link-/)).not.toBeInTheDocument()
    expect(screen.queryByTestId(/^courier-/)).not.toBeInTheDocument()
  })
})

describe("the activity bubble", () => {
  const working = run("run-work", "m-work", "running", { started_at: iso(noon - 60_000) })
  const lines = new Map<ID, readonly string[]>([["run-work", ["reading files", "$ go test ./internal/..."]]])

  it("shows an icon kind and the last line over the selected working desk only", async () => {
    await renderScene([working], { outputLines: lines, initialSelectedId: "m-work" })
    const bubble = screen.getByTestId("activity-m-work")
    expect(bubble).toHaveAttribute("data-kind", "test")
    expect(bubble).toHaveAccessibleName("Testing: $ go test ./internal/...")
    expect(bubble).toHaveAttribute("role", "img")
    expect(screen.getAllByTestId(/^activity-m-/)).toHaveLength(1)
  })

  it("stays quiet when nothing is selected or the selected desk is not working", async () => {
    const view = await renderScene([working], { outputLines: lines })
    expect(screen.queryByTestId(/^activity-m-/)).not.toBeInTheDocument()
    view.unmount()
    await renderScene([working], { outputLines: lines, initialSelectedId: "m-idle" })
    expect(screen.queryByTestId(/^activity-m-/)).not.toBeInTheDocument()
  })
})

describe("the day phase", () => {
  it("leaves the room alone by day and dims it with lit desk lamps at night", async () => {
    const working = run("run-work", "m-work", "running", { started_at: iso(noon - 60_000) })
    const day = await renderScene([working])
    expect(screen.getByTestId("day-tint")).toHaveAttribute("data-phase", "day")
    expect(screen.queryByTestId("desk-lamp-m-work")).not.toBeInTheDocument()
    day.unmount()

    await renderScene([run("run-work", "m-work", "running", { started_at: iso(night - 60_000) })], {}, night)
    expect(screen.getByTestId("day-tint")).toHaveAttribute("data-phase", "night")
    expect(screen.getByTestId("desk-lamp-m-work")).toBeInTheDocument()
  })
})
