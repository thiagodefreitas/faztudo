import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { qk } from "../state/keys"
import type { Approval, Channel, Member, Message, Run } from "../types"
import { BottomTabs, showTabs, tabOf } from "./bottom-tabs"

describe("tab helpers", () => {
  it("maps paths to tabs", () => {
    expect(tabOf("/")).toBe("needs")
    expect(tabOf("/approvals")).toBe("needs")
    expect(tabOf("/c/abc")).toBe("chats")
    expect(tabOf("/p")).toBe("projects")
    expect(tabOf("/p/faztudo")).toBe("projects")
    expect(tabOf("/office/3d")).toBe("office")
    expect(tabOf("/lanes")).toBeNull()
  })

  it("hides the bar in a channel and on the login pages", () => {
    expect(showTabs("/c/abc")).toBe(false)
    expect(showTabs("/login")).toBe(false)
    expect(showTabs("/pair")).toBe(false)
    expect(showTabs("/")).toBe(true)
    expect(showTabs("/p/x")).toBe(true)
  })
})

const ask = (id: string, state: Approval["state"]): Approval => ({
  id,
  run_id: `run-${id}`,
  channel_id: "c1",
  requested_by: "m1",
  title: "Merge",
  detail: "",
  options: [],
  state,
})

async function renderTabs(pathname: string, approvals: Approval[] = [], extra: { channels?: Channel[]; members?: Member[]; messages?: Message[]; runs?: Run[] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(qk.approvals, approvals)
  client.setQueryData(qk.channels, extra.channels ?? [])
  client.setQueryData(qk.members, extra.members ?? [])
  client.setQueryData(qk.runs, extra.runs ?? [])
  for (const channel of extra.channels ?? []) client.setQueryData(qk.messages(channel.id), extra.messages ?? [])
  const rootRoute = createRootRoute({ component: () => <BottomTabs pathname={pathname} /> })
  const router = createRouter({ routeTree: rootRoute.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }) })
  await router.load()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe("BottomTabs", () => {
  it("offers Needs you first, then Chats, Projects, Office and More", async () => {
    await renderTabs("/p/faztudo")
    const nav = await screen.findByRole("navigation", { name: "Main" })
    expect(nav).toBeInTheDocument()
    expect(within(nav).getAllByRole("link")[0]).toHaveTextContent("Needs you")
    expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "Office" })).toHaveAttribute("href", "/office")
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument()
  })

  it("keeps Lanes, Organization, Routines and Devices under More", async () => {
    const user = userEvent.setup()
    await renderTabs("/")
    await user.click(await screen.findByRole("button", { name: "More" }))
    for (const name of ["Lanes", "Organization", "Routines", "Devices"]) {
      expect(await screen.findByRole("menuitem", { name })).toBeInTheDocument()
    }
  })

  it("shows no badge on More when nothing waits", async () => {
    await renderTabs("/")
    expect(await screen.findByRole("button", { name: "More" })).toBeInTheDocument()
    expect(screen.queryByLabelText(/waiting/)).not.toBeInTheDocument()
  })

  it("badges Needs you with its pending count", async () => {
    await renderTabs("/", [ask("a", "pending"), ask("b", "pending"), ask("c", "resolved")])
    const needs = await screen.findByTestId("needs-tab")
    expect(needs).toHaveTextContent("2")
    expect(within(needs).getByLabelText("2 waiting for you")).toBeInTheDocument()
  })

  it("counts unanswered questions and failed runs that have not been retried", async () => {
    const channel: Channel = { id: "c1", name: "team", kind: "team", visibility: "public", member_ids: [], unread: 0 }
    const agent: Member = { id: "agent", kind: "agent", handle: "coder", display_name: "Coder", presence: "idle" }
    const question: Message = { id: "q1", channel_id: "c1", author_id: agent.id, body: "Choose", options: ["A", "B"], mentions: [], created_at: new Date().toISOString() }
    const failed: Run = { id: "f1", channel_id: "c1", trigger_message_id: "m1", agent_id: agent.id, lane_id: "codex/default", mode: "write", state: "failed" }
    const retried: Run = { ...failed, id: "f2", retry_of: "f1", state: "queued" }
    const stillFailed: Run = { ...failed, id: "f3" }
    await renderTabs("/", [ask("a", "pending")], { channels: [channel], members: [agent], messages: [question], runs: [failed, retried, stillFailed] })
    expect(await screen.findByTestId("needs-tab")).toHaveTextContent("3")
  })

  it("cycles the theme from More without closing the menu", async () => {
    localStorage.clear()
    const user = userEvent.setup()
    await renderTabs("/")
    await user.click(await screen.findByRole("button", { name: "More" }))
    await user.click(await screen.findByRole("menuitem", { name: "Theme: System. Switch to Light." }))
    expect(await screen.findByRole("menuitem", { name: "Theme: Light. Switch to Dark." })).toBeInTheDocument()
    await user.click(screen.getByRole("menuitem", { name: "Theme: Light. Switch to Dark." }))
    await user.click(screen.getByRole("menuitem", { name: "Theme: Dark. Switch to System." }))
    expect(screen.getByRole("menuitem", { name: "Theme: System. Switch to Light." })).toBeInTheDocument()
  })
})
