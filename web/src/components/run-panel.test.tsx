import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { api } from "../api/client"
import { qk } from "../state/keys"
import type { Approval, Run, RunPrompt } from "../types"
import { RunPanel } from "./run-panel"

describe("RunPanel context tab", () => {
  it("shows dismissal in the channel panel and rolls back when it fails", async () => {
    const user = userEvent.setup()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    const run: Run = { id: "run", channel_id: "channel", trigger_message_id: "m1", agent_id: "agent", lane_id: "codex/default", mode: "write", state: "failed" }
    client.setQueryData(qk.runs, [run])
    client.setQueryData(qk.output("run"), [])
    client.setQueryData(qk.approvals, [])
    client.setQueryData(qk.members, [{ id: "agent", kind: "agent", handle: "coder", display_name: "Coder" }])
    client.setQueryData(qk.channels, [{ id: "channel", name: "dev", kind: "team", visibility: "public", member_ids: [], unread: 0 }])
    let rejectRequest: (error: Error) => void = () => undefined
    const dismiss = vi.spyOn(api, "dismissRun").mockReturnValue(new Promise((_, reject) => { rejectRequest = reject }))
    const root = createRootRoute({ component: () => <RunPanel channelId="channel" runId="run" /> })
    const router = createRouter({ routeTree: root.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }), context: {} })
    await router.load()
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    await user.click(await screen.findByRole("button", { name: "Dismiss failed run Coder in dev" }))
    expect(screen.getByTestId("run-dismissed")).toHaveTextContent("Dismissed")
    expect(dismiss).toHaveBeenCalledWith("run")
    rejectRequest(new Error("Dismiss failed"))
    await waitFor(() => expect(screen.queryByTestId("run-dismissed")).not.toBeInTheDocument())
    expect(screen.getByRole("alert")).toHaveTextContent("Dismiss failed")
    dismiss.mockRestore()
  })
  it("shows actions for the run's pending approval", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    const run: Run = { id: "run", channel_id: "channel", trigger_message_id: "m1", agent_id: "agent", lane_id: "codex/default", mode: "write", state: "waiting_approval" }
    const approval: Approval = { id: "ap1", run_id: "run", channel_id: "channel", requested_by: "agent", title: "Review change", detail: "Ready", options: [{ key: "approve", label: "Approve" }, { key: "drop", label: "Drop" }], state: "pending" }
    client.setQueryData(qk.runs, [run])
    client.setQueryData(qk.approvals, [approval])
    client.setQueryData(qk.output("run"), [])
    const root = createRootRoute({ component: () => <RunPanel channelId="channel" runId="run" /> })
    const router = createRouter({ routeTree: root.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }), context: {} })
    await router.load()
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    expect(await screen.findByRole("region", { name: "Approval waiting for you" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Approve/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Drop/ })).toBeInTheDocument()
  })

  it("retries a diff that was not ready", async () => {
    const user = userEvent.setup()
    const fetchDiff = vi.spyOn(api, "diff").mockRejectedValueOnce(new Error("Not ready")).mockResolvedValue({ diff: "+ready" })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    client.setQueryData(qk.runs, [])
    client.setQueryData(qk.output("run"), [])
    const root = createRootRoute({ component: () => <RunPanel channelId="channel" runId="run" view="diff" /> })
    const router = createRouter({ routeTree: root.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }), context: {} })
    await router.load()
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    await user.click(await screen.findByRole("button", { name: "Retry" }))
    await waitFor(() => expect(fetchDiff).toHaveBeenCalledTimes(2))
    expect(await screen.findByText("+ready")).toBeInTheDocument()
    fetchDiff.mockRestore()
  })

  it("shows stored prompt sections when Context is selected", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    const request = "\nRequest:\nCheck context"
    const payload: RunPrompt = {
      run_id: "run",
      prompt: request,
      sections: [{ name: "request", bytes: request.length, spans: [{ offset: 0, bytes: request.length }] }],
    }
    client.setQueryData(qk.runs, [])
    client.setQueryData(qk.output("run"), [])
    client.setQueryData(qk.prompt("run"), payload)
    const root = createRootRoute({ component: () => <RunPanel channelId="channel" runId="run" view="context" /> })
    const router = createRouter({ routeTree: root.addChildren([]), history: createMemoryHistory({ initialEntries: ["/"] }), context: {} })
    await router.load()
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
    expect(screen.getByRole("button", { name: "Context" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Request, 23 B")).toBeInTheDocument()
  })
})
