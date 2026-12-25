import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { api } from "../../../api/client"
import { ulid } from "../../../lib/id"
import { qk } from "../../../state/keys"
import type { Approval, Channel, Member, Run } from "../../../types"
import type { DeskInfo } from "../state"
import { ActivityFeed } from "./activity-feed"
import { OfficeHudControls, useOfficeHud } from "./frame"
import { feedEvents, myDayRows } from "./model"
import { MyDay } from "./my-day"
import { Replay, useReplay } from "./replay"
import { handleOfficeShortcut, OfficeShortcutHelp, useOfficeShortcuts } from "./shortcuts"
import { SteerBox, steerMessageBody } from "./steer-box"

const NOW = Date.parse("2026-11-03T15:00:00Z")
const iso = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString()
const coder: Member = { id: "coder", kind: "agent", handle: "coder", display_name: "Coder", presence: "busy" }
const architect: Member = { id: "architect", kind: "agent", handle: "architect", display_name: "Architect", presence: "online" }
const channel: Channel = { id: "c1", kind: "team", visibility: "public", name: "General", member_ids: ["coder", "architect"], unread: 0 }
const run: Run = { id: "r1", channel_id: "c1", trigger_message_id: "m1", thread_id: "thread1", agent_id: "coder", lane_id: "codex/default", mode: "write", state: "running", started_at: iso(-10) }
const desk = (member: Member, state: DeskInfo["state"] = "idle", currentRun: Run | null = null) => ({ member, state, currentRun, isDirector: false, busyFor: null }) as DeskInfo
function client() { return new QueryClient({ defaultOptions: { queries: { retry: false } } }) }
function provider(qc: QueryClient) { return ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> }

beforeEach(() => { localStorage.clear(); vi.restoreAllMocks() })

describe("office HUD data", () => {
  it("sorts and limits feed events, including handoff, approval and verification", () => {
    const approval: Approval = { id: "a1", run_id: "r1", channel_id: "c1", requested_by: "coder", title: "Approve merge", detail: "", options: [], state: "pending" }
    const events = feedEvents([
      { ...run, handoff: true, state: "waiting_approval" },
      { ...run, id: "r2", state: "done", started_at: iso(-8), ended_at: iso(-2), verification: { ok: true, detail: "" }, diff_stat: { files: 3, insertions: 1, deletions: 1 } },
      { ...run, id: "r3", state: "failed", started_at: iso(-7), ended_at: iso(-1), failure_reason: "checks failed" },
    ], [approval], [coder, architect], { titles: new Map([["m1", "Make the run card"]]), authors: new Map([["m1", "architect"]]) })
    expect(events[0]?.text).toBe("failed: checks failed")
    expect(events.map((event) => event.text)).toContain("verified, 3 files")
    expect(events.map((event) => event.text)).toContain("is waiting for you: Approve merge")
    expect(events.map((event) => event.text)).toContain("handed work to Coder")
    expect(events.map((event) => event.text)).toContain("started: Make the run card")
    const many = Array.from({ length: 30 }, (_, index) => ({ ...run, id: `run${index}` }))
    expect(feedEvents(many, [], [coder])).toHaveLength(20)
  })

  it("sorts today's summary by approximate wait", () => {
    const waiting = { ...run, state: "waiting_approval" as const }
    const rows = myDayRows([waiting, { ...run, id: "r2", agent_id: "architect", state: "failed", started_at: iso(-30), ended_at: iso(-20) }], [], [architect, coder], NOW)
    expect(rows[0]).toMatchObject({ agentId: "coder", runs: 1, waitingMs: 600_000 })
    expect(rows[1]).toMatchObject({ agentId: "architect", failures: 1, workingMs: 600_000 })
  })

  it("counts work before the approval request separately from waiting", () => {
    const waiting = { ...run, state: "waiting_approval" as const, started_at: iso(-40) }
    const approval: Approval = { id: ulid(NOW - 2 * 60_000), run_id: run.id, channel_id: "c1", requested_by: "coder", title: "Approve", detail: "", options: [], state: "pending" }
    expect(myDayRows([waiting], [approval], [coder], NOW)[0]).toMatchObject({ workingMs: 38 * 60_000, waitingMs: 2 * 60_000 })
  })

  it("calls an unverified completed run done in the feed", () => {
    const done = { ...run, state: "done" as const, ended_at: iso(-1) }
    expect(feedEvents([done], [], [coder]).find((event) => event.id === "r1:done")?.text).toBe("done")
  })

  it("formats a steer message with one agent mention", () => {
    expect(steerMessageBody("coder", "  check CI  ")).toBe("@coder check CI")
  })
})

describe("office HUD components", () => {
  it("finds desks by handle and cycles attention from the current selection", () => {
    const qc = client()
    qc.setQueryData(qk.approvals, [])
    const onSelect = vi.fn()
    const desks = [desk(coder, "waiting_approval"), desk(architect, "failed")]
    function Harness() {
      const hud = useOfficeHud({ desks, runs: [], members: [coder, architect], lanes: [], now: NOW, theme: "light", onSelect })
      return <OfficeHudControls hud={hud} />
    }

    render(<Harness />, { wrapper: provider(qc) })
    fireEvent.click(screen.getByRole("button", { name: "Find a desk" }))
    const search = screen.getByRole("searchbox", { name: "Search desks" })
    fireEvent.change(search, { target: { value: "unknown" } })
    expect(screen.getByRole("status")).toHaveTextContent("No desks match your search.")
    fireEvent.change(search, { target: { value: " @CODER " } })
    expect(screen.queryByRole("button", { name: /Architect/ })).toBeNull()
    expect(screen.getByRole("button", { name: /Coder.*waiting/i })).toBeVisible()
    fireEvent.keyDown(search, { key: "Enter" })
    expect(onSelect).toHaveBeenLastCalledWith("coder")
    fireEvent.click(screen.getByRole("button", { name: "Needs you (2)" }))
    expect(onSelect).toHaveBeenLastCalledWith("architect")
    fireEvent.keyDown(window, { key: "p" })
    expect(onSelect).toHaveBeenLastCalledWith("coder")
    fireEvent.click(screen.getByRole("button", { name: "Find a desk" }))
    expect(screen.getByRole("searchbox")).toHaveValue("")
  })

  it("renders feed events, selects an agent and persists collapse", () => {
    const qc = client()
    qc.setQueryData(qk.runs, [run])
    qc.setQueryData(qk.approvals, [])
    const onSelect = vi.fn()
    render(<ActivityFeed members={[coder]} onSelect={onSelect} />, { wrapper: provider(qc) })
    fireEvent.click(screen.getByTestId("office-activity-event"))
    expect(onSelect).toHaveBeenCalledWith("coder")
    expect(screen.getByTestId("office-activity-event").getAttribute("aria-label")).toMatch(/^\d{1,2}:\d{2}/)
    fireEvent.click(screen.getByRole("button", { name: "Hide" }))
    expect(screen.queryByTestId("office-activity-items")).toBeNull()
    expect(localStorage.getItem("faztudo.office.feed.collapsed")).toBe("true")
  })

  it("opens replay, pauses, scrubs, changes speed and returns live", () => {
    function Harness() { const replay = useReplay([run], NOW); return <Replay runs={[run]} replay={replay} /> }
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Replay today" }))
    expect(screen.getByTestId("office-replay-badge")).toBeInTheDocument()
    expect(screen.getByRole("slider", { name: "Replay time" })).toHaveAttribute("aria-valuetext")
    fireEvent.click(screen.getByRole("button", { name: "Pause" }))
    fireEvent.change(screen.getByRole("combobox", { name: "Replay speed" }), { target: { value: "600" } })
    fireEvent.change(screen.getByRole("slider", { name: "Replay time" }), { target: { value: String(NOW) } })
    expect(screen.getByTestId("office-replay-density").children.length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole("button", { name: "Play again" }))
    expect(screen.getByRole("slider", { name: "Replay time" })).toHaveValue(String(NOW - 10 * 60_000))
    expect(screen.getByRole("button", { name: "Pause" })).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Back to live" }))
    expect(screen.getByRole("button", { name: "Replay today" })).toBeInTheDocument()
  })

  it("keeps replay playback running across live clock ticks", () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(NOW)
      const intervals = vi.spyOn(globalThis, "setInterval")
      const replayRuns = [run]
      function Harness({ now }: { now: number }) {
        const replay = useReplay(replayRuns, now)
        return <><button onClick={replay.start}>Start</button><output data-testid="replay-t">{replay.t}</output></>
      }
      const view = render(<Harness now={NOW} />)
      fireEvent.click(screen.getByRole("button", { name: "Start" }))
      act(() => { vi.advanceTimersByTime(250) })
      view.rerender(<Harness now={NOW + 1000} />)
      act(() => { vi.advanceTimersByTime(250) })
      expect(intervals).toHaveBeenCalledTimes(1)
      expect(Number(screen.getByTestId("replay-t").textContent)).toBe(NOW - 10 * 60_000 + 500 * 180)
      view.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps the replay endpoint fixed while new live time passes", () => {
    const replayRuns = [{ ...run, started_at: iso(-1) }]
    function Harness({ now }: { now: number }) {
      return <Replay runs={replayRuns} replay={useReplay(replayRuns, now)} />
    }
    const view = render(<Harness now={NOW} />)
    fireEvent.click(screen.getByRole("button", { name: "Replay today" }))
    view.rerender(<Harness now={NOW + 1000} />)
    expect(screen.getByRole("slider", { name: "Replay time" })).toHaveAttribute("max", String(NOW))
  })

  it("plays replay when reduced motion is requested", () => {
    vi.useFakeTimers()
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      vi.setSystemTime(NOW)
      function Harness() {
        const replay = useReplay([run], NOW)
        return <><Replay runs={[run]} replay={replay} /><output data-testid="replay-t">{replay.t}</output></>
      }
      render(<Harness />)
      fireEvent.click(screen.getByRole("button", { name: "Replay today" }))
      expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(250) })
      expect(Number(screen.getByTestId("replay-t").textContent)).toBeGreaterThan(NOW - 10 * 60_000)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it("handles office shortcuts and ignores typing", () => {
    const onSelect = vi.fn(), onFit = vi.fn(), onReplay = vi.fn(), onHelp = vi.fn()
    const options = { desks: [desk(coder, "waiting_approval"), desk(architect, "failed")], selectedId: "coder", onSelect, onFit, onReplay, onHelp }
    const key = (value: string) => new KeyboardEvent("keydown", { key: value, bubbles: true })
    handleOfficeShortcut(key("p"), options)
    expect(onSelect).toHaveBeenCalledWith("architect")
    for (const value of ["f", "r", "?", "Escape"]) handleOfficeShortcut(key(value), options)
    expect(onFit).toHaveBeenCalledTimes(1)
    expect(onReplay).toHaveBeenCalledTimes(1)
    expect(onHelp).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(null)
    expect(handleOfficeShortcut(key("Escape"), { ...options, selectedId: null })).toBe(false)
    const input = document.createElement("input")
    input.addEventListener("keydown", (event) => expect(handleOfficeShortcut(event, options)).toBe(false))
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "p", bubbles: true }))
  })

  it("installs the shortcut listener while mounted", () => {
    const onFit = vi.fn()
    function Harness() { useOfficeShortcuts({ desks: [], selectedId: null, onSelect: vi.fn(), onFit, onReplay: vi.fn(), onHelp: vi.fn() }); return <input aria-label="Typing" /> }
    const { unmount } = render(<Harness />)
    fireEvent.keyDown(window, { key: "f" })
    expect(onFit).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Typing" }), { key: "f" })
    expect(onFit).toHaveBeenCalledTimes(1)
    unmount()
    fireEvent.keyDown(window, { key: "f" })
    expect(onFit).toHaveBeenCalledTimes(1)
  })

  it("keeps one shortcut listener and uses the latest callbacks", () => {
    const add = vi.spyOn(window, "addEventListener")
    const remove = vi.spyOn(window, "removeEventListener")
    const first = vi.fn()
    const second = vi.fn()
    function Harness({ onFit }: { onFit: () => void }) {
      useOfficeShortcuts({ desks: [], selectedId: null, onSelect: vi.fn(), onFit, onReplay: vi.fn(), onHelp: vi.fn() })
      return null
    }
    const view = render(<Harness onFit={first} />)
    view.rerender(<Harness onFit={second} />)
    expect(add.mock.calls.filter(([name]) => name === "keydown")).toHaveLength(1)
    expect(remove.mock.calls.filter(([name]) => name === "keydown")).toHaveLength(0)
    fireEvent.keyDown(window, { key: "f" })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
    view.unmount()
    expect(remove.mock.calls.filter(([name]) => name === "keydown")).toHaveLength(1)
  })

  it("leaves shortcuts alone while a dialog is open", () => {
    const onFit = vi.fn()
    const dialog = document.createElement("div")
    dialog.setAttribute("role", "dialog")
    document.body.append(dialog)
    try {
      expect(handleOfficeShortcut(new KeyboardEvent("keydown", { key: "f" }), { desks: [], selectedId: null, onSelect: vi.fn(), onFit, onReplay: vi.fn(), onHelp: vi.fn() })).toBe(false)
      expect(onFit).not.toHaveBeenCalled()
    } finally {
      dialog.remove()
    }
  })

  it("renders shortcut help", () => {
    render(<OfficeShortcutHelp open onOpenChange={vi.fn()} />)
    expect(within(screen.getByTestId("office-shortcut-help")).getByText("Next desk that needs you")).toBeInTheDocument()
  })

  it("posts a threaded steer message, clears input and reports success", async () => {
    const qc = client()
    qc.setQueryData(qk.output(run.id), [{ seq: 1, stream: "stdout", text: "Running vitest tests" }])
    const post = vi.spyOn(api, "postMessage").mockResolvedValue({ id: "reply", channel_id: "c1", author_id: "coder", body: "", mentions: [], created_at: iso(0) })
    render(<SteerBox desk={desk(coder, "working", run)} channels={[channel]} />, { wrapper: provider(qc) })
    expect(screen.getByTestId("office-steer-activity")).toHaveTextContent("Testing")
    const input = screen.getByRole("textbox", { name: "Follow-up for Coder" })
    fireEvent.change(input, { target: { value: "check CI" } })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(await screen.findByText("Follow-up posted")).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith("c1", expect.objectContaining({ body: "@coder check CI", thread_id: "thread1" }))
    expect(input).toHaveValue("")
  })

  it("drops a draft when the selected agent changes", () => {
    const qc = client()
    function Harness({ member }: { member: Member }) {
      const current = { ...run, agent_id: member.id }
      return <SteerBox key={member.id} desk={desk(member, "working", current)} channels={[channel]} />
    }
    const view = render(<Harness member={coder} />, { wrapper: provider(qc) })
    fireEvent.change(screen.getByRole("textbox", { name: "Follow-up for Coder" }), { target: { value: "fix Coder's tests" } })
    view.rerender(<Harness member={architect} />)
    expect(screen.getByRole("textbox", { name: "Follow-up for Architect" })).toHaveValue("")
  })

  it("shows why steering is disabled and renders My day", () => {
    render(<><SteerBox desk={desk(coder)} channels={[channel]} /><MyDay runs={[run]} approvals={[]} members={[coder]} now={NOW} /></>, { wrapper: provider(client()) })
    expect(screen.getByTestId("office-steer-status")).toHaveTextContent("No current run")
    expect(screen.getByRole("textbox", { name: "Follow-up for Coder" })).toBeDisabled()
    expect(within(screen.getByTestId("office-my-day-row")).getByText("Coder")).toBeInTheDocument()
  })
})
