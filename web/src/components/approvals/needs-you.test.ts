import { describe, expect, it } from "vitest"
import type { Approval, Channel, Member, Message, Run, Task } from "../../types"
import { selectNeedsYou } from "./needs-you"

const agent: Member = { id: "agent", kind: "agent", handle: "coder", display_name: "Coder", presence: "idle" }
const channel: Channel = { id: "dev", name: "dev", kind: "team", visibility: "public", member_ids: [agent.id], unread: 0 }
const question: Message = { id: "question", channel_id: channel.id, author_id: agent.id, body: "Which test?", options: ["Go", "Wait"], mentions: [], created_at: "2026-10-18T12:00:00Z" }
const run = (id: string, patch: Partial<Run> = {}): Run => ({
  id, channel_id: channel.id, trigger_message_id: "request", agent_id: agent.id,
  lane_id: "codex/default", mode: "write", state: "failed", ...patch,
})

describe("selectNeedsYou", () => {
  it("counts pending approvals, unanswered questions and unretried failures once", () => {
    const approvals: Approval[] = [
      { id: "ask", channel_id: channel.id, requested_by: agent.id, title: "Merge", detail: "", options: [], state: "pending" },
      { id: "done", channel_id: channel.id, requested_by: agent.id, title: "Old", detail: "", options: [], state: "resolved" },
    ]
    const selected = selectNeedsYou({
      approvals,
      messages: [question],
      replies: new Map(),
      channels: [channel],
      projects: [],
      members: [agent],
      runs: [run("failed"), run("retried"), run("retry", { state: "queued", retry_of: "retried" })],
    })
    expect(selected).toMatchObject({ count: 3 })
    expect(selected.approvals.map((item) => item.id)).toEqual(["ask"])
    expect(selected.questions.map((item) => item.message.id)).toEqual(["question"])
    expect(selected.failed.map((item) => item.id)).toEqual(["failed"])
  })

  it("excludes dismissed runs and failed runs linked to a dismissed task", () => {
    const task: Task = {
      id: "task", channel_id: channel.id, title: "Fix", assignee: agent.handle,
      mode: "write", scope: [], checks: [], acceptance: [], status: "failed", order: 1,
      run_ids: ["task-run"], created_by: "human", created_at: "2026-10-18T12:00:00Z",
      updated_at: "2026-10-18T12:00:00Z", dismissed_at: "2026-10-18T12:01:00Z",
    }
    const selected = selectNeedsYou({
      approvals: [], messages: [], replies: new Map(), channels: [channel],
      projects: [], members: [agent], tasks: [task],
      runs: [run("dismissed", { dismissed_at: "2026-10-18T12:01:00Z" }), run("task-run"), run("active")],
    })
    expect(selected.failed.map((item) => item.id)).toEqual(["active"])
    expect(selected.count).toBe(1)
  })
})
