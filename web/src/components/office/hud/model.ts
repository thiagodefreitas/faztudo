import { ulidTime } from "../../../lib/all-work"
import type { Approval, ID, Member, Run } from "../../../types"

export interface FeedEvent {
  id: string
  agentId: ID
  name: string
  initial: string
  at: number
  text: string
}

function stamp(value: string | undefined): number | undefined {
  if (!value) return undefined
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : undefined
}

function short(value: string | undefined, limit = 45): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim()
  if (!text) return undefined
  return text.length > limit ? `${text.slice(0, limit - 3).trimEnd()}...` : text
}

export function feedEvents(
  runs: readonly Run[],
  approvals: readonly Approval[],
  members: readonly Member[],
  options: { titles?: ReadonlyMap<ID, string>; authors?: ReadonlyMap<ID, ID> } = {},
): FeedEvent[] {
  const byId = new Map(members.map((member) => [member.id, member]))
  const approvalsByRun = new Map(approvals.filter((a) => a.run_id).map((a) => [a.run_id, a]))
  const events: FeedEvent[] = []
  const add = (id: string, agentId: ID, at: number | undefined, text: string) => {
    const member = byId.get(agentId)
    if (!member || at === undefined) return
    events.push({ id, agentId, at, name: member.display_name, initial: (member.display_name[0] ?? member.handle[0] ?? "?").toUpperCase(), text })
  }
  for (const run of runs) {
    const title = short(options.titles?.get(run.trigger_message_id))
    const start = stamp(run.started_at)
    const end = stamp(run.ended_at)
    const author = options.authors?.get(run.trigger_message_id)
    if (run.handoff && author && byId.has(author) && author !== run.agent_id) {
      add(`${run.id}:handoff`, author, start, `handed work to ${byId.get(run.agent_id)?.display_name ?? "an agent"}`)
    }
    add(`${run.id}:start`, run.agent_id, start, `started${title ? `: ${title}` : " a run"}`)
    if (run.state === "waiting_approval") {
      const approval = approvalsByRun.get(run.id)
      add(`${run.id}:waiting`, run.agent_id, (approval ? ulidTime(approval.id) : undefined) ?? start, `is waiting for you${approval ? `: ${short(approval.title) ?? "approval"}` : ""}`)
    }
    if (run.state === "done") {
      const files = run.diff_stat?.files
      add(`${run.id}:done`, run.agent_id, end, `${run.verification?.ok === true ? "verified" : "done"}${files ? `, ${files} ${files === 1 ? "file" : "files"}` : ""}`)
    }
    if (run.state === "failed") add(`${run.id}:failed`, run.agent_id, end, `failed${run.failure_reason ? `: ${short(run.failure_reason)}` : ""}`)
  }
  return events.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, 20)
}

export interface MyDayRow {
  agentId: ID
  name: string
  runs: number
  workingMs: number
  waitingMs: number
  failures: number
}

export function myDayRows(runs: readonly Run[], approvals: readonly Approval[], members: readonly Member[], now: number): MyDayRow[] {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const startOfDay = day.getTime()
  const approvalsByRun = new Map(approvals.filter((approval) => approval.state === "pending" && approval.run_id).map((approval) => [approval.run_id, approval]))
  return members.filter((member) => member.kind === "agent").map((member) => {
    const own = runs.filter((run) => run.agent_id === member.id && (stamp(run.started_at) ?? -Infinity) >= startOfDay && (stamp(run.started_at) ?? Infinity) <= now)
    let workingMs = 0
    let waitingMs = 0
    for (const run of own) {
      const start = stamp(run.started_at) ?? now
      const end = Math.min(now, stamp(run.ended_at) ?? now)
      const duration = Math.max(0, end - start)
      if (run.state === "waiting_approval" && !run.ended_at) {
        const asked = approvalsByRun.get(run.id)
        const waitStart = Math.min(end, Math.max(start, asked ? ulidTime(asked.id) ?? start : start))
        workingMs += waitStart - start
        waitingMs += end - waitStart
      } else workingMs += duration
    }
    return { agentId: member.id, name: member.display_name, runs: own.length, workingMs, waitingMs, failures: own.filter((run) => run.state === "failed").length }
  }).sort((a, b) => b.waitingMs - a.waitingMs || b.workingMs - a.workingMs || a.name.localeCompare(b.name))
}
