import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { Approval, Channel, Department, Lane, Member, Run } from "../../types"
import { OfficeScene, type OfficeSceneProps } from "./scene"
import { deriveOfficeDesks } from "./state"

const now = Date.parse("2026-10-18T12:00:00.000Z")

const members: Member[] = [
  {
    id: "m-director",
    kind: "human",
    handle: "director",
    display_name: "Thiago Director",
    presence: "online",
  },
  {
    id: "m-claude",
    kind: "agent",
    handle: "claude",
    display_name: "Claude",
    presence: "busy",
    agent: { lanes: ["claude/opus"], role: "architect", mode: "write" },
  },
  {
    id: "m-codex",
    kind: "agent",
    handle: "codex",
    display_name: "Codex",
    presence: "online",
    agent: { lanes: ["codex/default"], role: "coder", mode: "write" },
  },
  {
    id: "m-grok",
    kind: "agent",
    handle: "grok",
    display_name: "Grok",
    presence: "offline",
    agent: { lanes: ["grok/default"], role: "reviewer", mode: "read" },
  },
  {
    id: "m-coder",
    kind: "agent",
    handle: "coder",
    display_name: "Coder",
    presence: "online",
    agent: { lanes: ["codex/default"], role: "coder", mode: "write" },
  },
]

const lanes: Lane[] = [
  {
    id: "claude/opus",
    cli: "claude",
    model: "claude-opus-4",
    cost_class: "premium",
    capacity: 2,
    running: 1,
    health: "available",
    windows: [
      {
        name: "5h",
        used_pct: 40,
        source: "cli-log",
        measured_at: new Date(now - 3 * 60_000).toISOString(),
      },
    ],
    runs_today: 5,
  },
  {
    id: "codex/default",
    cli: "codex",
    model: "codex-1",
    cost_class: "standard",
    capacity: 1,
    running: 1,
    health: "conserve",
    windows: [{ name: "5h", used_pct: 82, source: "probe" }],
    runs_today: 6,
  },
  {
    id: "grok/default",
    cli: "grok",
    model: "grok-4",
    cost_class: "standard",
    capacity: 1,
    running: 0,
    health: "exhausted",
    health_reason: "5h window exhausted",
    windows: [{ name: "5h", used_pct: 100, source: "error" }],
    runs_today: 8,
  },
]

const runs: Run[] = [
  {
    id: "run-working",
    channel_id: "ch-build",
    trigger_message_id: "msg-1",
    agent_id: "m-claude",
    lane_id: "claude/opus",
    mode: "write",
    state: "running",
    started_at: new Date(now - 95_000).toISOString(),
  },
  {
    id: "run-approval",
    channel_id: "ch-ship",
    trigger_message_id: "msg-2",
    agent_id: "m-codex",
    lane_id: "codex/default",
    mode: "write",
    state: "waiting_approval",
    started_at: new Date(now - 180_000).toISOString(),
  },
]

const approvals: Approval[] = [
  {
    id: "app-ship",
    run_id: "run-approval",
    channel_id: "ch-ship",
    requested_by: "m-codex",
    title: "Approve migration commit",
    detail: "Adds office route. Run `npm test`.",
    commit_message: "feat: add office route",
    options: [
      { key: "merge", label: "Merge", style: "primary" },
      { key: "keep", label: "Keep" },
      { key: "discard", label: "Discard", style: "danger" },
    ],
    state: "pending",
  },
]

const channels: Channel[] = [
  {
    id: "ch-build",
    name: "build",
    kind: "project",
    visibility: "public",
    member_ids: ["m-director", "m-claude"],
    unread: 0,
  },
  {
    id: "ch-ship",
    name: "ship",
    kind: "project",
    visibility: "public",
    member_ids: ["m-director", "m-codex"],
    unread: 1,
  },
]

const triggerMessages = new Map([
  ["msg-1", "@claude Redesign the 2D floor plan and add department pods"],
  ["msg-2", "@codex Ship the migration commit for the office route"],
])

async function renderScene(overrides: Partial<OfficeSceneProps> = {}) {
  const desks = deriveOfficeDesks({ members, runs, approvals, lanes, triggerMessages, now })
  // Agents that spoke a moment ago stay at their desks; an idle agent with no news goes to
  // the lounge (see life.ts), which the lounge tests cover.
  const recentlySpoke = members
    .filter((member) => member.kind === "agent")
    .map((member) => ({ author_id: member.id, created_at: new Date(now - 30_000).toISOString() }))
  const props: OfficeSceneProps = {
    desks,
    channels,
    now,
    reducedMotion: true,
    messages: recentlySpoke,
    ...overrides,
  }
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <OfficeScene {...props} />
        <Outlet />
      </>
    ),
  })
  const channelRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/c/$channelId",
    component: () => <p>channel view</p>,
  })
  const lanesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/lanes",
    component: () => <p>lanes view</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([channelRoute, lanesRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  return router
}

describe("OfficeScene", () => {
  it("renders accessible desk buttons, states, run titles, progress pulse, side panel mini approval card, and DM actions", async () => {
    const onOpenApproval = vi.fn()
    const onResolveApproval = vi.fn()
    const onMessage = vi.fn()
    await renderScene({ onOpenApproval, onResolveApproval, onMessage })

    // Accessible desk buttons with name and state
    const directorBtn = screen.getByRole("button", { name: "Thiago Director, idle" })
    const claudeBtn = screen.getByRole("button", { name: "Claude, working, elapsed 1m 35s" })
    const codexBtn = screen.getByRole("button", { name: "Codex, waiting for approval" })
    const grokBtn = screen.getByRole("button", { name: "Grok, out of quota" })

    expect(directorBtn).toHaveAttribute("data-director", "true")
    expect(directorBtn).toHaveAttribute("data-facing", "up")
    expect(claudeBtn).toHaveAttribute("data-state", "working")
    expect(codexBtn).toHaveAttribute("data-state", "waiting_approval")
    expect(screen.getByTestId("monitor-glow-m-claude")).toBeInTheDocument()
    expect(screen.getByTestId("progress-pulse-m-claude")).toBeInTheDocument()
    expect(screen.getByTestId("run-line-m-claude")).toHaveTextContent("Redesign the 2...")
    expect(screen.getByTestId("status-ring-m-claude")).toHaveAttribute("data-status", "working")
    expect(screen.getByTestId("status-ring-m-codex")).toHaveAttribute("data-status", "waiting_approval")
    expect(screen.getByTestId("status-ring-m-grok")).toHaveAttribute("data-status", "out_of_quota")
    const hover = within(claudeBtn).getByTestId("desk-hover-m-claude")
    expect(hover).toHaveTextContent("Redesign the 2D floor plan")
    expect(hover).toHaveTextContent("and add department pods")
    expect(hover).toHaveTextContent("claude/opus - 1m 35s")
    expect(claudeBtn.querySelector("title")).toHaveTextContent(
      "Redesign the 2D floor plan and add department pods",
    )
    // An exhausted desk has no run line.
    expect(screen.queryByTestId("run-line-m-grok")).not.toBeInTheDocument()
    expect(screen.getByTestId("elapsed-m-claude")).toHaveTextContent("1m 35s")
    expect(grokBtn).toHaveAttribute("data-out-of-quota", "true")
    expect(screen.getByTestId("quota-tag-m-grok")).toHaveTextContent("out of quota")

    // Clicking the raised-hand badge opens the mini approval card in the side panel
    fireEvent.click(screen.getByTestId("raised-hand-badge-m-codex"))
    expect(onOpenApproval).toHaveBeenCalledTimes(1)
    expect(onOpenApproval.mock.calls[0]?.[0]?.approvalChannelId).toBe("ch-ship")

    const miniCard = screen.getByTestId("mini-approval-card")
    expect(miniCard.querySelector("code")).toHaveTextContent("npm test")
    expect(miniCard).toHaveTextContent("Approve migration commit")
    fireEvent.click(within(miniCard).getByRole("button", { name: "Merge" }))
    expect(onResolveApproval).toHaveBeenCalledWith(
      expect.objectContaining({ id: "app-ship" }),
      "merge",
      "feat: add office route",
    )

    // Clicking a desk opens the side panel with member, lane/health, current run, and Message button
    fireEvent.click(claudeBtn)
    const panel = screen.getByRole("complementary", { name: "Claude details" })
    expect(panel).toHaveTextContent("claude/opus")
    expect(panel).toHaveTextContent("Available")
    expect(panel).toHaveTextContent("Running")
    expect(panel).toHaveTextContent("Redesign the 2D floor plan and...")
    expect(panel).toHaveTextContent("Open in #build")

    fireEvent.click(screen.getByRole("button", { name: "Message" }))
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "m-claude" }))
  })

  it("shows a quiet busy-for-persona state on a raw CLI whose lane a persona is using", async () => {
    const coderRun: Run = {
      id: "run-coder",
      channel_id: "ch-build",
      trigger_message_id: "msg-3",
      agent_id: "m-coder",
      lane_id: "grok/default",
      mode: "write",
      state: "running",
      started_at: new Date(now - 30_000).toISOString(),
    }
    const borrowed = members.map((member) =>
      member.id === "m-coder" ? { ...member, agent: { lanes: ["grok/default"], role: "coder", mode: "write" as const } } : member,
    )
    const healthy = lanes.map((lane) => (lane.id === "grok/default" ? { ...lane, health: "available" as const } : lane))
    const desks = deriveOfficeDesks({ members: borrowed, runs: [...runs, coderRun], approvals, lanes: healthy, now })
    await renderScene({ desks })

    const grok = screen.getByTestId("desk-m-grok")
    expect(grok).toHaveAttribute("data-state", "idle")
    expect(grok).toHaveAttribute("data-pose", "busy_for_persona")
    expect(grok).toHaveAttribute("data-busy-for", "coder")
    expect(grok).toHaveAccessibleName(expect.stringContaining("busy for @coder"))
    expect(within(grok).getByText("Grok - busy for @coder")).toBeInTheDocument()
    expect(screen.getByTestId("busy-ring-m-grok")).toBeInTheDocument()
    expect(screen.getByTestId("monitor-persona-badge-m-grok")).toHaveAttribute("data-motif", "</>")
    expect(screen.getByTestId("monitor-persona-badge-m-grok")).toHaveAttribute("data-persona-role", "coder")
    // The persona's own desk and desks nobody borrows get no ring.
    expect(screen.queryByTestId("busy-ring-m-coder")).not.toBeInTheDocument()
    expect(screen.queryByTestId("busy-ring-m-claude")).not.toBeInTheDocument()
  })

  it("shows an approval error and leaves the operation available for retry", async () => {
    const resolve = vi.fn().mockRejectedValueOnce(new Error("Approval was already answered"))
    await renderScene({ initialSelectedId: "m-codex", onResolveApproval: resolve })
    const card = screen.getByTestId("mini-approval-card")
    const merge = within(card).getByRole("button", { name: "Merge" })
    fireEvent.click(merge)
    expect(await within(card).findByRole("alert")).toHaveTextContent("Approval was already answered")
    expect(merge).toBeEnabled()
    fireEvent.click(merge)
    expect(resolve).toHaveBeenCalledTimes(2)
    expect(within(card).queryByRole("alert")).toBeNull()
  })

  it("opens a desk in replay without live message or approval buttons", async () => {
    await renderScene({
      initialSelectedId: "m-codex",
      replaying: true,
      onResolveApproval: vi.fn(),
      onMessage: vi.fn(),
    })
    const panel = screen.getByRole("complementary", { name: "Codex details" })
    expect(within(panel).queryByRole("button", { name: "Message" })).toBeNull()
    expect(within(panel).queryByRole("button", { name: "Merge" })).toBeNull()
  })

  it("draws one room with labeled pod areas, a legend and desks in reading order", async () => {
    await renderScene()

    expect(screen.getAllByRole("group", { name: "Office floor plan" })).toHaveLength(1)
    expect(within(screen.getByTestId("zone-personas")).getByText("Personas")).toBeInTheDocument()
    expect(within(screen.getByTestId("zone-agents")).getByText("Agents")).toBeInTheDocument()
    const legend = screen.getByRole("group", { name: "Legend" })
    expect(within(legend).getAllByRole("button")).toHaveLength(4)
    for (const name of ["Working", "Waiting", "Failed", "Out of quota"]) {
      expect(within(legend).getByRole("button", { name })).toHaveAttribute("aria-pressed", "false")
    }

    const order = screen.getAllByRole("button").map((button) => button.getAttribute("data-testid"))
    expect(order.slice(0, 5)).toEqual(["desk-m-coder", "desk-m-claude", "desk-m-codex", "desk-m-grok", "desk-m-director"])
  })

  it("filters desks from the legend toggles and shows everyone again when the filter is cleared", async () => {
    await renderScene()
    const working = screen.getByRole("button", { name: "Working" })
    fireEvent.click(working)
    expect(working).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTestId("desk-m-claude")).toBeInTheDocument()
    expect(screen.queryByTestId("desk-m-codex")).not.toBeInTheDocument()
    expect(screen.queryByTestId("desk-m-grok")).not.toBeInTheDocument()
    expect(screen.queryByTestId("desk-m-coder")).not.toBeInTheDocument()
    expect(screen.getByTestId("office-task-board")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Waiting" }))
    expect(screen.getByTestId("desk-m-claude")).toBeInTheDocument()
    expect(screen.getByTestId("desk-m-codex")).toBeInTheDocument()
    expect(screen.queryByTestId("desk-m-grok")).not.toBeInTheDocument()

    fireEvent.click(working)
    fireEvent.click(screen.getByRole("button", { name: "Waiting" }))
    expect(screen.getByTestId("desk-m-grok")).toBeInTheDocument()
    expect(screen.getByTestId("desk-m-coder")).toBeInTheDocument()
  })

  it("groups desks by department when departments are provided and respects reducedMotion for subtle life", async () => {
    const departments: Department[] = [
      {
        handle: "eng",
        display_name: "Engineering",
        lead: "claude",
        members: ["coder", "codex", "grok"],
      },
    ]
    await renderScene({ departments, reducedMotion: false })

    expect(within(screen.getByTestId("zone-dept-eng")).getByText("Engineering")).toBeInTheDocument()
    expect(screen.getByTestId("desk-avatar-m-coder")).toHaveAttribute("data-glance", "true")
    expect(screen.getByTestId("typing-hands-m-claude")).toHaveAttribute("data-animated", "true")
    // All four agents in the 2x2 pod sit behind their desk facing down; only the Director faces up.
    for (const id of ["m-claude", "m-coder", "m-codex", "m-grok"]) {
      expect(screen.getByTestId(`desk-${id}`)).toHaveAttribute("data-facing", "down")
    }
    expect(screen.getByTestId("desk-m-director")).toHaveAttribute("data-facing", "up")
  })

  it("selects a desk with the keyboard", async () => {
    await renderScene()

    const codex = screen.getByRole("button", { name: "Codex, waiting for approval" })
    codex.focus()
    fireEvent.keyDown(codex, { key: "Enter" })
    expect(codex).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("complementary", { name: "Codex details" })).toBeInTheDocument()
  })

  it("opens the assignee from a run-backed wall task even when their desk is filtered out", async () => {
    await renderScene({ studio: true })
    const task = screen.getByRole("button", { name: /^Open @codex's desk/ })
    expect(task).toHaveAttribute("data-testid", "task-note-run-approval")
    fireEvent.click(screen.getByRole("button", { name: "Working" }))
    expect(screen.queryByTestId("desk-m-codex")).not.toBeInTheDocument()

    task.focus()
    fireEvent.keyDown(task, { key: " " })
    expect(await screen.findByRole("heading", { name: "Codex" })).toBeVisible()
    expect(screen.getByTestId("desk-m-codex")).toHaveAttribute("aria-pressed", "true")
  })

  it("renders 2D flat character silhouettes, role pins, failed red lamp + slumped pose, done stretch, empty chair with reset time, task board, and lane strip", async () => {
    const customLanes: Lane[] = lanes.map((l) =>
      l.id === "grok/default"
        ? { ...l, windows: [{ name: "5h", used_pct: 100, source: "error", resets_at: "2026-10-18T17:45:00.000Z" }] }
        : l,
    )
    const customRuns: Run[] = [
      ...runs,
      {
        id: "run-coder-done",
        channel_id: "ch-build",
        trigger_message_id: "msg-done",
        agent_id: "m-coder",
        lane_id: "codex/default",
        mode: "write",
        state: "done",
        started_at: new Date(now - 120_000).toISOString(),
        ended_at: new Date(now - 45_000).toISOString(),
      },
      {
        id: "run-reviewer-fail",
        channel_id: "ch-build",
        trigger_message_id: "msg-fail",
        agent_id: "m-reviewer",
        lane_id: "claude/opus",
        mode: "read",
        state: "failed",
        started_at: new Date(now - 90_000).toISOString(),
        ended_at: new Date(now - 30_000).toISOString(),
      },
    ]
    const customMembers: Member[] = [
      ...members,
      {
        id: "m-reviewer",
        kind: "agent",
        handle: "reviewer",
        display_name: "Reviewer",
        presence: "online",
        agent: { lanes: ["claude/opus"], role: "reviewer", mode: "read" },
      },
    ]
    const desks = deriveOfficeDesks({
      members: customMembers,
      runs: customRuns,
      approvals,
      lanes: customLanes,
      triggerMessages,
      now,
    })
    await renderScene({ desks, lanes: customLanes })

    // Silhouettes and role pins match 3D
    expect(screen.getByTestId("desk-m-claude")).toHaveAttribute("data-head", "round_one_antenna")
    expect(screen.getByTestId("desk-m-codex")).toHaveAttribute("data-head", "square_visor")
    expect(screen.getByTestId("desk-m-grok")).toHaveAttribute("data-head", "wide_two_antennae")
    expect(screen.getByTestId("desk-m-director")).toHaveAttribute("data-head", "human")
    expect(screen.getByTestId("role-pin-m-coder")).toHaveAttribute("data-motif", "</>")
    expect(screen.getByTestId("role-pin-m-reviewer")).toHaveAttribute("data-motif", "magnifier")

    // Done recently -> stretch pose
    expect(screen.getByTestId("desk-m-coder")).toHaveAttribute("data-pose", "done_recently")
    expect(screen.getByTestId("stretch-pose-m-coder")).toBeInTheDocument()

    // Failed -> slumped pose + red desk lamp
    expect(screen.getByTestId("desk-m-reviewer")).toHaveAttribute("data-pose", "failed")
    expect(screen.getByTestId("slumped-pose-m-reviewer")).toBeInTheDocument()
    expect(screen.getByTestId("red-lamp-m-reviewer")).toBeInTheDocument()

    // Out of quota -> the avatar stays, dimmed; the reset note is said once, in the badge under the name
    expect(screen.getByTestId("desk-m-grok")).toHaveAttribute("data-seated", "true")
    expect(screen.queryByTestId("empty-chair-m-grok")).not.toBeInTheDocument()
    expect(screen.getByTestId("desk-avatar-m-grok")).toBeInTheDocument()
    expect(screen.getByTestId("dimmed-avatar-m-grok")).toHaveAttribute("opacity", "0.55")
    expect(screen.queryByTestId("quota-note-m-grok")).not.toBeInTheDocument()
    expect(screen.getAllByText(/back at 17:45/)).toHaveLength(1)
    expect(screen.getByTestId("quota-tag-m-grok")).toHaveTextContent("back at 17:45")

    // Waiting for approval -> raised arm + floating approval card
    // Codex has waited exactly three minutes, where the raised hand turns into crossed arms.
    expect(screen.getByTestId("crossed-arms-m-codex")).toBeInTheDocument()
    expect(screen.queryByTestId("raised-arm-m-codex")).not.toBeInTheDocument()
    expect(screen.getByTestId("approval-card-m-codex")).toBeInTheDocument()

    // Task board and lane meter strip on the back wall above the room
    const taskBoard = screen.getByTestId("office-task-board")
    expect(taskBoard).toBeInTheDocument()
    expect(screen.getByTestId("task-note-run-working")).toHaveAttribute("data-hue", "claude")

    const laneStrip = screen.getByTestId("office-lane-strip")
    expect(laneStrip).toBeInTheDocument()
    expect(screen.getByTestId("lane-bar-claude/opus")).toHaveAttribute("data-health", "available")
    expect(screen.getByTestId("lane-bar-grok/default")).toHaveAttribute("data-health", "exhausted")
  })

  it("renders the Director desk as a human figure (data-figure='human') with initials on the name plate while agents keep data-figure='agent'", async () => {
    await renderScene({
      messages: [
        {
          author_id: "m-director",
          created_at: new Date(now - 20_000).toISOString(),
        },
      ],
    })

    const directorDesk = screen.getByTestId("desk-m-director")
    expect(directorDesk).toHaveAttribute("data-figure", "human")
    expect(screen.getByTestId("character-m-director")).toHaveAttribute("data-figure", "human")
    expect(screen.getByTestId("human-clothes-m-director")).toBeInTheDocument()
    expect(screen.getByTestId("nameplate-m-director")).toHaveTextContent("TD")
    expect(directorDesk).toHaveAttribute("data-state", "working")
    expect(screen.getByTestId("typing-hands-m-director")).toBeInTheDocument()

    for (const agentId of ["m-claude", "m-codex", "m-coder", "m-grok"]) {
      expect(screen.getByTestId(`desk-${agentId}`)).toHaveAttribute("data-figure", "agent")
    }
    // The coder has nothing to do and nothing to say here, so it is in the lounge, not seated.
    expect(screen.getByTestId("desk-m-coder")).toHaveAttribute("data-whereabouts", "lounge")
    for (const seatedAgentId of ["m-claude", "m-codex"]) {
      expect(screen.getByTestId(`character-${seatedAgentId}`)).toHaveAttribute("data-figure", "agent")
      expect(screen.queryByTestId(`human-clothes-${seatedAgentId}`)).not.toBeInTheDocument()
    }
  })
})

