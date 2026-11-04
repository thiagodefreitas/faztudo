import * as Tooltip from "@radix-ui/react-tooltip"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { act, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { qk } from "../state/keys"
import { setStreamStatus } from "../state/status"
import type { Approval, Channel, Lane, Member, Project, Run } from "../types"
import { deriveMemberDesk } from "./office/state"
import { AGENT_FOLD_AT, WorkspaceNav, liveActivityLine } from "./sidebar"

function lane(id: string, health: Lane["health"]): Lane {
  return { id, cli: "claude", cost_class: "premium", capacity: 1, running: 0, health, windows: [], runs_today: 0 }
}

function agent(n: number, presence: Member["presence"] = "offline"): Member {
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G6A${String(n).padStart(2, "0")}`,
    kind: "agent",
    handle: `bot${n}`,
    display_name: `Bot ${n}`,
    presence,
    agent: { lanes: ["claude/default"] },
  }
}

const ada: Member = { id: "01ARZ3NDEKTSV4RRFFQ69G5AA1", kind: "human", handle: "ada", display_name: "Ada", presence: "online" }
const bob: Member = { id: "01ARZ3NDEKTSV4RRFFQ69G5AA3", kind: "human", handle: "bob", display_name: "Bob", presence: "idle" }
const coder: Member = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5AA2",
  kind: "agent",
  handle: "coder",
  display_name: "Coder",
  presence: "busy",
  agent: { lanes: ["claude/default"] },
}

const general: Channel = {
  id: "c1",
  name: "general",
  kind: "team",
  visibility: "public",
  member_ids: [ada.id, bob.id, coder.id],
  unread: 0,
}
const coderDm: Channel = {
  id: "c2",
  name: "dm-ada-coder",
  kind: "direct",
  visibility: "direct",
  member_ids: [ada.id, coder.id],
  unread: 3,
}

const claude: Member = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5AA4",
  kind: "agent",
  handle: "claude",
  display_name: "Claude",
  presence: "online",
  agent: { lanes: ["claude/default"] },
}

const coderRun: Run = {
  id: "r1",
  channel_id: "c1",
  trigger_message_id: "m1",
  agent_id: coder.id,
  lane_id: "claude/default",
  mode: "write",
  state: "running",
  started_at: "2026-10-18T12:00:00.000Z",
}

async function setup(options: { members?: Member[]; runs?: Run[]; projects?: Project[]; approvals?: Approval[]; channels?: Channel[]; lanes?: Lane[]; output?: Record<string, string[]> } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(qk.me, ada)
  client.setQueryData(qk.members, options.members ?? [ada, bob, coder])
  client.setQueryData(qk.runs, options.runs ?? [])
  client.setQueryData(qk.channels, options.channels ?? [general, coderDm])
  client.setQueryData(qk.lanes, options.lanes ?? [])
  client.setQueryData(qk.org, { director_id: ada.id, departments: [], projects: options.projects ?? [] })
  client.setQueryData(qk.approvals, options.approvals ?? [])
  for (const [id, lines] of Object.entries(options.output ?? {})) {
    client.setQueryData(qk.output(id), lines.map((text, index) => ({ seq: index + 1, stream: "stdout" as const, text })))
  }
  const rootRoute = createRootRoute({ component: () => <WorkspaceNav /> })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: "/c/$channelId" }),
      createRoute({ getParentRoute: () => rootRoute, path: "/p/$handle" }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/approvals",
        validateSearch: (search: Record<string, unknown>) => ({ a: typeof search.a === "string" ? search.a : undefined }),
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/c/c1"] }),
  })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <Tooltip.Provider>
        <RouterProvider router={router} />
      </Tooltip.Provider>
    </QueryClientProvider>,
  )
}

describe("WorkspaceNav", () => {
  it("hides archived projects and their channels from the rail", async () => {
    const dev: Channel = { ...general, id: "c3", name: "dev" }
    const project: Project = { handle: "old", name: "Old project", archived: true, channels: ["dev"], departments: [], specialists: [] }
    await setup({ projects: [project], channels: [general, dev, coderDm] })
    expect(screen.queryByText("Old project")).not.toBeInTheDocument()
    expect(screen.queryByText("dev")).not.toBeInTheDocument()
    expect(screen.getByText("general")).toBeInTheDocument()
  })
  it("lists each agent once and shows its unread count", async () => {
    await setup()
    expect(await screen.findAllByText("Coder")).toHaveLength(1)
    const row = screen.getByText("Coder").closest("li")
    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getByLabelText("3 unread")).toBeInTheDocument()
    expect(screen.queryByText("dm-ada-coder")).not.toBeInTheDocument()
  })

  it("marks the open channel as the current page and only that one", async () => {
    await setup()
    const open = await screen.findByRole("link", { name: /general/ })
    expect(open).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: /Coder/ })).not.toHaveAttribute("aria-current")
    expect(screen.getByRole("link", { name: "Tasks" })).not.toHaveAttribute("aria-current")
  })

  it("marks a raw CLI busy for the persona using its lane", async () => {
    await setup({ members: [ada, claude, coder], runs: [coderRun] })
    const row = (await screen.findByText("Claude")).closest("li") as HTMLElement
    const busy = row.querySelector("[data-busy-for]")
    expect(busy).not.toBeNull()
    expect(busy).toHaveAttribute("title", "Busy for @coder")
    expect(busy).toHaveAttribute("data-busy-for", "coder")
    expect(within(row).getByTestId(`agent-activity-${claude.id}`)).toHaveTextContent("busy for @coder")
    const coderRow = screen.getByText("Coder").closest("li") as HTMLElement
    expect(within(coderRow).queryByTitle(/^Busy for/)).not.toBeInTheDocument()
  })

  it("shows no busy mark when the lane is free", async () => {
    await setup({ members: [ada, claude, coder], runs: [{ ...coderRun, state: "done" }] })
    const row = (await screen.findByText("Claude")).closest("li") as HTMLElement
    expect(within(row).queryByTitle(/^Busy for/)).not.toBeInTheDocument()
  })

  it("keeps channels, direct messages with people, then agents", async () => {
    await setup()
    const headings = (await screen.findAllByText(/^(Channels|Direct messages|Agents)$/)).map((el) => el.textContent)
    expect(headings).toEqual(["Channels", "Direct messages", "Agents"])
    expect(screen.getByText("Bob")).toBeInTheDocument()
  })

  it("groups a project's channels under it and leaves the others in Channels", async () => {
    const dev: Channel = { ...general, id: "c3", name: "dev", unread: 2 }
    const project: Project = { handle: "faztudo", name: "Faztudo", channels: ["Dev"], departments: [], specialists: [] }
    await setup({ projects: [project], channels: [general, dev, coderDm] })
    const header = await screen.findByRole("link", { name: /^Faztudo/ })
    expect(header).toHaveAttribute("href", "/p/faztudo")
    const group = header.closest("[data-project]") as HTMLElement
    expect(within(group).getByText("dev")).toBeInTheDocument()
    expect(within(group).queryByText("general")).not.toBeInTheDocument()
    expect(screen.getByText("general")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "New project" })).toBeInTheDocument()
  })

  it("folds a project to one row that keeps the unread and waiting counts", async () => {
    const user = userEvent.setup()
    const dev: Channel = { ...general, id: "c3", name: "dev", unread: 2 }
    const project: Project = { handle: "faztudo", name: "Faztudo", channels: ["dev"], departments: [], specialists: [] }
    const waiting: Approval = { id: "a", run_id: "r", channel_id: "c3", requested_by: coder.id, title: "Merge", detail: "", options: [], state: "pending" }
    await setup({ projects: [project], channels: [general, dev, coderDm], approvals: [waiting] })
    const header = await screen.findByRole("link", { name: /^Faztudo/ })
    expect(within(header).getByLabelText("1 waiting for you")).toBeInTheDocument()
    expect(within(header).queryByLabelText("2 unread")).not.toBeInTheDocument()
    const group = header.closest("[data-project]") as HTMLElement
    expect(within(group).getByTestId("team-icon")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Collapse Faztudo" }))
    expect(within(group).queryByText("dev")).not.toBeInTheDocument()
    expect(within(header).getByLabelText("2 unread")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Expand Faztudo" })).toHaveAttribute("aria-expanded", "false")
  })

  it("counts the approvals that wait for me and links to the approvals inbox", async () => {
    const waiting = (id: string, state: Approval["state"]): Approval => ({
      id,
      run_id: `run-${id}`,
      channel_id: "c1",
      requested_by: coder.id,
      title: "Merge",
      detail: "",
      options: [],
      state,
    })
    await setup({ approvals: [waiting("a", "pending"), waiting("b", "pending"), waiting("c", "resolved")] })
    const link = await screen.findByRole("link", { name: /Needs you/ })
    expect(within(link).getByLabelText("2 waiting")).toBeInTheDocument()
    expect(link).toHaveAttribute("href", "/approvals")
  })

  it("keeps a quiet Needs you row without a badge when nothing waits", async () => {
    await setup()
    await screen.findByText("Coder")
    const link = screen.getByRole("link", { name: "Needs you" })
    expect(link).toHaveAttribute("href", "/approvals")
    expect(within(link).queryByLabelText(/waiting/)).not.toBeInTheDocument()
  })

  it("shows the lane summary as a compact Lanes link", async () => {
    await setup()
    const link = await screen.findByRole("link", { name: /^Lane health/ })
    expect(link).toHaveTextContent("Lanes")
    expect(link).not.toHaveTextContent("Unknown 8")
  })

  it("marks the Lanes link with the health dot, not an icon", async () => {
    await setup({ lanes: [lane("claude/default", "exhausted")] })
    const link = await screen.findByRole("link", { name: /^Lane health: Exhausted/ })
    expect(link.querySelector("svg")).toBeNull()
    expect(link.querySelector(".bg-danger")).not.toBeNull()
  })

  it("shows the live activity line and puts a waiting agent first", async () => {
    const idle = { ...agent(1), agent: { lanes: [] } }
    const waiting = agent(2)
    const ask: Approval = { id: "a1", run_id: "r", channel_id: "c1", requested_by: waiting.id, title: "Ask", detail: "", options: [], state: "pending" }
    await setup({
      members: [ada, idle, waiting, coder],
      approvals: [ask],
      runs: [coderRun],
      lanes: [lane("claude/default", "exhausted")],
      output: { r1: ["ok web 0.4s"] },
    })
    await screen.findByText("Coder")
    const names = Array.from(document.querySelectorAll("[data-member]")).map((li) => li.getAttribute("data-member"))
    const agentIds = names.filter((id) => [idle.id, waiting.id, coder.id].includes(id ?? ""))
    expect(agentIds).toEqual([waiting.id, coder.id, idle.id])
    const state = (member: Member) => document.querySelector(`[data-member="${member.id}"] [data-activity]`)
    expect(state(coder)).toHaveTextContent("testing")
    expect(state(waiting)).toHaveTextContent("waiting on you")
    expect(state(idle)).toHaveTextContent("idle")
    expect(state(idle)).not.toHaveClass("opacity-0")
    const open = screen.getByTestId(`agent-open-${waiting.id}`)
    expect(open.getAttribute("href") ?? "").toContain("/approvals")
    expect(open.getAttribute("href") ?? "").toContain("a=a1")
    const coderRow = screen.getByTestId(`agent-row-${coder.id}`)
    expect(coderRow).toHaveTextContent("Lane exhausted")
    expect(coderRow.querySelector("[data-lane-health='exhausted']")).not.toBeNull()
    expect(within(coderRow).queryByLabelText("claude/default exhausted")).not.toBeInTheDocument()
  })

  it("derives an activity line from the run, not from lane health", () => {
    const now = Date.parse("2026-10-18T12:12:00.000Z")
    const base = agent(3)
    const idle = deriveMemberDesk({ member: base, runs: [], approvals: [], lanes: [lane("claude/default", "exhausted")], now, members: [base] })
    expect(liveActivityLine(idle, undefined, now).text).toBe("out of quota")
    const running = deriveMemberDesk({
      member: base,
      runs: [{ ...coderRun, agent_id: base.id, state: "running" }],
      approvals: [],
      lanes: [lane("claude/default", "exhausted")],
      now,
      members: [base],
    })
    expect(running.state).toBe("working")
    expect(liveActivityLine(running, ["Editing web/src/app.tsx"], now).text).toBe("editing")
    const ended = new Date(now - 12 * 60 * 1000).toISOString()
    const quiet = deriveMemberDesk({
      member: base,
      runs: [{ ...coderRun, agent_id: base.id, state: "done", started_at: ended, ended_at: ended }],
      approvals: [],
      lanes: [],
      now,
      members: [base],
    })
    expect(liveActivityLine(quiet, undefined, now).text).toBe("idle 12 min")
    const ask: Approval = { id: "a", run_id: "r", channel_id: "c1", requested_by: base.id, title: "Ask", detail: "", options: [], state: "pending" }
    const waiting = deriveMemberDesk({ member: base, runs: [], approvals: [ask], lanes: [], now, members: [base] })
    expect(liveActivityLine(waiting, undefined, now)).toMatchObject({ text: "waiting on you", title: "Waiting on you: Ask" })
  })

  it("folds idle agents under Show all when there are many", async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: AGENT_FOLD_AT + 2 }, (_, i) => agent(i + 1))
    await setup({ members: [ada, coder, ...many] })
    await screen.findByText("Coder")
    // At least AGENT_MIN_SHOWN agents stay visible: Coder and the first four bots.
    expect(screen.getByText("Bot 4")).toBeInTheDocument()
    expect(screen.queryByText("Bot 5")).not.toBeInTheDocument()
    const more = screen.getByRole("button", { name: `Show all (${many.length - 4})` })
    expect(more).toHaveAttribute("aria-expanded", "false")
    await user.click(more)
    expect(screen.getByText("Bot 5")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Show fewer" })).toBeInTheDocument()
  })

  it("does not fold a short agent list", async () => {
    await setup({ members: [ada, coder, agent(1), agent(2)] })
    await screen.findByText("Bot 1")
    expect(screen.queryByRole("button", { name: /^Show all/ })).not.toBeInTheDocument()
  })

  it("shows the connection only when it is not live", async () => {
    setStreamStatus("open")
    await setup()
    await screen.findByText("Coder")
    expect(screen.getByRole("status")).toBeEmptyDOMElement()
    act(() => setStreamStatus("connecting"))
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting...")
    act(() => setStreamStatus("closed"))
    expect(screen.getByRole("status")).toHaveTextContent("Offline")
    act(() => setStreamStatus("open"))
  })

  it("cycles the theme System, Light, Dark with one icon button", async () => {
    localStorage.clear()
    const user = userEvent.setup()
    await setup()
    const button = await screen.findByRole("button", { name: "Theme: System. Switch to Light." })
    await user.click(button)
    expect(screen.getByRole("button", { name: "Theme: Light. Switch to Dark." })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Theme: Light. Switch to Dark." }))
    expect(document.documentElement.classList.contains("dark")).toBe(true)
    await user.click(screen.getByRole("button", { name: "Theme: Dark. Switch to System." }))
    expect(screen.getByRole("button", { name: "Theme: System. Switch to Light." })).toBeInTheDocument()
  })
})
