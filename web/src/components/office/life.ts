// Office life: the pure rules both the 2D and the 3D office follow, so the two views
// never disagree about where an agent is, how long it has waited or what just happened.
import { ulidTime } from "../../lib/all-work"
import type { ID, Run, RunState } from "../../types"
import type { DeskInfo } from "./state"

export const CELEBRATE_MS = 12_000
export const ALARM_MS = 10 * 60 * 1000
export const COURIER_MS = 8_000
export const LINK_MS = 2 * 60 * 1000
export const LOUNGE_AFTER_MS = 5 * 60 * 1000

// Waits escalate the way a person's patience does: fresh, restless, cobwebs, asleep.
export type WaitStage = "fresh" | "restless" | "cobweb" | "dozing"

export const WAIT_STAGE_AT: Record<WaitStage, number> = {
  fresh: 0,
  restless: 3 * 60 * 1000,
  cobweb: 10 * 60 * 1000,
  dozing: 25 * 60 * 1000,
}

export const WAIT_STAGE_LABEL: Record<WaitStage, string> = {
  fresh: "just asked",
  restless: "waiting a while",
  cobweb: "waiting a long time",
  dozing: "fell asleep waiting",
}

function at(value: string | undefined): number | undefined {
  if (!value) return undefined
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

export function waitStage(elapsedMs: number): WaitStage {
  if (elapsedMs >= WAIT_STAGE_AT.dozing) return "dozing"
  if (elapsedMs >= WAIT_STAGE_AT.cobweb) return "cobweb"
  if (elapsedMs >= WAIT_STAGE_AT.restless) return "restless"
  return "fresh"
}

// When the desk started waiting on a person: the approval's id is a ULID, so it carries
// the moment it was asked. Without one, the run's start stands in, which reads longer.
export function waitingSince(desk: DeskInfo): number | undefined {
  if (desk.state !== "waiting_approval") return undefined
  const asked = desk.pendingApproval ? ulidTime(desk.pendingApproval.id) : undefined
  return asked ?? at(desk.currentRun?.started_at)
}

export function deskWaitStage(desk: DeskInfo, now: number): WaitStage | undefined {
  const since = waitingSince(desk)
  return since === undefined ? undefined : waitStage(Math.max(0, now - since))
}

// Where an agent is in the room. Only an agent with nothing running, nothing waiting and
// nothing failed for a while goes to the lounge; anything that needs a person stays at the desk.
export type Whereabouts = "desk" | "lounge"

export function lastActivityAt(desk: DeskInfo, lastMessageAt?: number): number | undefined {
  const run = desk.currentRun
  const times = [at(run?.ended_at), at(run?.started_at), lastMessageAt].filter((t): t is number => t !== undefined)
  return times.length > 0 ? Math.max(...times) : undefined
}

export function whereabouts(desk: DeskInfo, now: number, lastMessageAt?: number): Whereabouts {
  if (desk.isDirector) return "desk"
  if (desk.state !== "idle" || desk.busyFor || desk.doneRecently) return "desk"
  const last = lastActivityAt(desk, lastMessageAt)
  if (last === undefined) return "lounge"
  return now - last >= LOUNGE_AFTER_MS ? "lounge" : "desk"
}

// Moments a zone reacts to: a verified run is a small party, a failed check an alarm that
// holds until the same agent verifies a later run or ten minutes pass.
export type MomentKind = "celebrate" | "alarm"

export interface OfficeMoment {
  kind: MomentKind
  runId: ID
  agentId: ID
  at: number
  label: string
}

const TERMINAL = new Set<RunState>(["done", "failed", "cancelled"])

export function officeMoments(runs: readonly Run[], now: number): OfficeMoment[] {
  const moments: OfficeMoment[] = []
  const lastVerifiedAt = new Map<ID, number>()
  for (const run of runs) {
    const ended = at(run.ended_at)
    if (ended === undefined || run.state !== "done" || run.verification?.ok === false) continue
    lastVerifiedAt.set(run.agent_id, Math.max(lastVerifiedAt.get(run.agent_id) ?? -Infinity, ended))
  }
  for (const run of runs) {
    if (!TERMINAL.has(run.state)) continue
    const ended = at(run.ended_at)
    if (ended === undefined || ended > now) continue
    const age = now - ended
    if (run.state === "done" && run.verification?.ok !== false && age < CELEBRATE_MS) {
      moments.push({ kind: "celebrate", runId: run.id, agentId: run.agent_id, at: ended, label: celebrateLabel(run) })
    }
    if (run.state === "failed" && age < ALARM_MS && (lastVerifiedAt.get(run.agent_id) ?? -Infinity) < ended) {
      moments.push({ kind: "alarm", runId: run.id, agentId: run.agent_id, at: ended, label: alarmLabel(run) })
    }
  }
  return moments.sort((a, b) => b.at - a.at)
}

function celebrateLabel(run: Run): string {
  const stat = run.diff_stat
  if (stat && stat.files > 0) return `Verified, ${stat.files} ${stat.files === 1 ? "file" : "files"} changed`
  return "Verified"
}

function alarmLabel(run: Run): string {
  if (run.verification?.ok === false) return "Checks failed"
  if (run.failure_class === "transient") return "Failed, can retry"
  return "Failed"
}

// Handoffs: a delegated run carries work from the agent who asked to the one who does it.
// While it runs the two are linked; when it ends the result travels back as a courier.
export interface AgentLink {
  runId: ID
  fromId: ID
  toId: ID
  active: boolean
}

export interface Courier {
  runId: ID
  fromId: ID
  toId: ID
  progress: number
  ok: boolean
}

function delegator(run: Run, authors: ReadonlyMap<ID, ID>): ID | undefined {
  if (!run.handoff) return undefined
  const author = authors.get(run.trigger_message_id)
  return author && author !== run.agent_id ? author : undefined
}

export function agentLinks(runs: readonly Run[], authors: ReadonlyMap<ID, ID>, now: number): AgentLink[] {
  const links: AgentLink[] = []
  for (const run of runs) {
    const from = delegator(run, authors)
    if (!from) continue
    const active = !TERMINAL.has(run.state)
    const ended = at(run.ended_at)
    if (!active && (ended === undefined || now - ended > LINK_MS)) continue
    links.push({ runId: run.id, fromId: from, toId: run.agent_id, active })
  }
  return links
}

export function couriers(runs: readonly Run[], authors: ReadonlyMap<ID, ID>, now: number): Courier[] {
  const list: Courier[] = []
  for (const run of runs) {
    if (!TERMINAL.has(run.state)) continue
    const from = delegator(run, authors)
    const ended = at(run.ended_at)
    if (!from || ended === undefined || ended > now || now - ended >= COURIER_MS) continue
    // The result goes back: from the delegate to the agent who asked.
    list.push({
      runId: run.id,
      fromId: run.agent_id,
      toId: from,
      progress: (now - ended) / COURIER_MS,
      ok: run.state === "done" && run.verification?.ok !== false,
    })
  }
  return list
}

// What an agent is doing right now, read from the last lines of its output. A guess from
// text, so it only ever picks an icon and a short line; it never changes the desk state.
export type ActivityKind = "test" | "edit" | "read" | "search" | "shell" | "think"

const ACTIVITY_RULES: [ActivityKind, RegExp][] = [
  ["test", /\b(go test|vitest|pytest|jest|npm (run )?test|make test|PASS|FAIL|ok\s+\S+\s+\d)/],
  ["edit", /\b(edit(ed|ing)?|writ(e|ing|ten)|apply_patch|patch(ed|ing)?|updated? file)\b/i],
  ["search", /\b(grep|rg|search(ed|ing)?|find|glob)\b/i],
  ["read", /\b(read(ing)?|cat|open(ed|ing)?|sed -n|head|tail)\b/i],
  ["shell", /^\s*(\$|>|bash|sh|zsh|make|npm|go|git|cargo|python3?)\b/],
]

export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  test: "Testing",
  edit: "Editing",
  read: "Reading",
  search: "Searching",
  shell: "Running a command",
  think: "Thinking",
}

export interface Activity {
  kind: ActivityKind
  line: string
}

export function activityOf(lines: readonly string[] | undefined, maxChars = 48): Activity | undefined {
  if (!lines || lines.length === 0) return undefined
  for (let i = lines.length - 1; i >= Math.max(0, lines.length - 6); i--) {
    const raw = lines[i]?.replace(/\s+/g, " ").trim()
    if (!raw) continue
    const kind = ACTIVITY_RULES.find(([, rule]) => rule.test(raw))?.[0] ?? "think"
    const line = raw.length > maxChars ? `${raw.slice(0, maxChars - 3).trimEnd()}...` : raw
    return { kind, line }
  }
  return undefined
}

// Replay: the state each agent's desk was in at a moment of the day, rebuilt from the runs
// alone. Coarser than live (no approvals history), so the replay badge says so.
export type ReplayState = "idle" | "working" | "waiting" | "failed" | "done"

export function replayStateAt(runs: readonly Run[], agentId: ID, t: number): ReplayState {
  let state: ReplayState = "idle"
  let latestStart = -Infinity
  for (const run of runs) {
    if (run.agent_id !== agentId) continue
    const start = at(run.started_at)
    if (start === undefined || start > t || start < latestStart) continue
    const end = at(run.ended_at)
    latestStart = start
    if (end === undefined || end > t) {
      state = run.state === "waiting_approval" && end === undefined ? "waiting" : "working"
    } else if (t - end < DONE_REPLAY_MS) {
      state = run.state === "failed" ? "failed" : run.state === "done" ? "done" : "idle"
    } else {
      state = "idle"
    }
  }
  return state
}

const DONE_REPLAY_MS = 10 * 60 * 1000

export interface ReplayBounds {
  start: number
  end: number
}

export function replayBounds(runs: readonly Run[], now: number): ReplayBounds | undefined {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const startOfDay = day.getTime()
  let first = Infinity
  for (const run of runs) {
    const start = at(run.started_at)
    if (start !== undefined && start >= startOfDay && start < first) first = start
  }
  return first === Infinity ? undefined : { start: first, end: now }
}

// Busy agents over the day, for the bar under the replay scrubber.
export function replayDensity(runs: readonly Run[], bounds: ReplayBounds, buckets = 48): number[] {
  const span = Math.max(1, bounds.end - bounds.start)
  const counts = new Array<number>(buckets).fill(0)
  for (const run of runs) {
    const start = at(run.started_at)
    if (start === undefined) continue
    const end = at(run.ended_at) ?? bounds.end
    if (end < bounds.start || start > bounds.end) continue
    const from = Math.max(0, Math.floor(((Math.max(start, bounds.start) - bounds.start) / span) * buckets))
    const to = Math.min(buckets - 1, Math.floor(((Math.min(end, bounds.end) - bounds.start) / span) * buckets))
    for (let i = from; i <= to; i++) counts[i] = (counts[i] ?? 0) + 1
  }
  return counts
}

// Night follows the local clock, so the office dims in the evening like a real room.
export type DayPhase = "dawn" | "day" | "dusk" | "night"

export function dayPhase(now: number): DayPhase {
  const h = new Date(now).getHours()
  if (h >= 5 && h < 7) return "dawn"
  if (h >= 7 && h < 17) return "day"
  if (h >= 17 && h < 19) return "dusk"
  return "night"
}

// The next desk that needs a person, after the one in focus, for the P shortcut.
export function nextNeedsYou(desks: readonly DeskInfo[], currentId: ID | null): DeskInfo | undefined {
  const waiting = desks.filter((desk) => desk.state === "waiting_approval" || desk.state === "failed")
  if (waiting.length === 0) return undefined
  const index = currentId ? waiting.findIndex((desk) => desk.member.id === currentId) : -1
  return waiting[(index + 1) % waiting.length]
}

// The runs as they stood at a past moment: later runs are gone and a run that had not ended
// yet is still live. Feeding these to the desk derivation replays the whole office, lounge,
// moments and handoffs included, with the same rules as live.
export function runsAt(runs: readonly Run[], t: number): Run[] {
  const list: Run[] = []
  for (const run of runs) {
    const start = at(run.started_at)
    if (start === undefined || start > t) continue
    const end = at(run.ended_at)
    if (end !== undefined && end <= t) {
      list.push(run)
      continue
    }
    const live = run.state === "waiting_approval" ? "waiting_approval" : "running"
    const { ended_at: _end, verification: _check, exit_code: _exit, failure_class: _class, failure_reason: _reason, diff_stat: _stat, ...rest } = run
    list.push({ ...rest, state: live })
  }
  return list
}
