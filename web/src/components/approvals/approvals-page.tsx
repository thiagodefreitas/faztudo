import { useQueryClient } from "@tanstack/react-query"
import { Link, getRouteApi } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { api } from "../../api/client"
import { approvalSummary, deciderName } from "../../lib/approval"
import { approvalRows, filterQuestions, filterRows, type ApprovalRow } from "../../lib/approval-inbox"
import { cx } from "../../lib/cx"
import { plainPreview, relativeTime } from "../../lib/inbox"
import { qk } from "../../state/keys"
import { replaceById } from "../../state/merge"
import { useNow } from "../../state/now"
import { useApprovals, useChannels, useMembers, useOrg, useRunDiff, useRuns } from "../../state/queries"
import type { Approval, Message, Run } from "../../types"
import { AgentAvatar } from "../agent-avatar"
import { ApprovalCard } from "../approval-card"
import { MessageChoices } from "../message-list"
import { CARD, PageHeader } from "../page-header"
import { useNeedsYou } from "./needs-you"

const routeApi = getRouteApi("/approvals")

const SELECT = "min-h-10 rounded-md border border-line bg-surface px-2 text-[13px] md:min-h-8"

/** The card for one pending approval, with the run, diff and people it needs. */
export function ConnectedApproval({ approval }: { approval: Approval }) {
  const qc = useQueryClient()
  const [resolveError, setResolveError] = useState("")
  const runs = useRuns()
  const members = useMembers()
  const run = approval.run_id ? runs.data?.find((item) => item.id === approval.run_id) : undefined
  const agent = members.data?.find((item) => item.id === (run?.agent_id ?? approval.requested_by))
  const diff = useRunDiff(approval.run_id, approval.state === "pending" && approval.commit_message !== undefined)
  return (
    <div>
      <ApprovalCard
        approval={approval}
        run={run}
        agentName={agent?.display_name}
        agentHandle={agent?.handle}
        diff={diff.data?.diff}
        decider={deciderName(approval, members.data ?? [])}
        onResolve={(option, commitMessage) => {
          setResolveError("")
          const body = approval.signal_draft && option === "edit_send" ? { option, text: commitMessage } : commitMessage ? { option, commit_message: commitMessage } : { option }
          void api.resolveApproval(approval.id, body).then((next) => {
            qc.setQueryData<Approval[]>(qk.approvals, (list = []) => replaceById(list, next))
          }).catch((error: unknown) => {
            setResolveError(error instanceof Error ? error.message : "Approval could not be applied.")
          })
        }}
      />
      {resolveError && <p role="alert" className="mt-2 rounded-md border border-danger bg-danger-soft p-2 text-[13px] text-danger">{resolveError}</p>}
    </div>
  )
}

function Row({ row, open, onToggle, now }: { row: ApprovalRow; open: boolean; onToggle: () => void; now: number }) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView?.({ block: "nearest" })
  }, [open])
  const { approval, agent, channel, project, run } = row
  return (
    <li ref={ref} data-approval={approval.id} data-testid="needs-approval" className="px-3 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-2 text-left md:min-h-9"
      >
        <AgentAvatar member={agent} size={28} decorative />
        <span className="min-w-0 flex-1">
          <span className={cx("truncate text-[14px] font-medium", open ? "sr-only" : "block")}>{approvalSummary(approval, run, agent?.display_name)}</span>
          <span className="block truncate text-[12px] text-muted">
            {project ? `${project.name} / ` : ""}#{channel?.name ?? "unknown"}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[11px] text-faint">{relativeTime(run?.ended_at ?? run?.started_at, now)}</span>
      </button>
      {open && <ConnectedApproval approval={approval} />}
    </li>
  )
}

function QuestionRow({ message, channelName, agentName, now }: { message: Message; channelName: string; agentName: string; now: number }) {
  return (
    <li data-question={message.id} data-testid="needs-question" className="px-3 py-3">
      <p className="break-words text-[14px] font-medium">{plainPreview(message.body) || "A question"}</p>
      <p className="mt-1 text-[12px] text-muted">
        {agentName} in #{channelName} {relativeTime(message.created_at, now)}{" "}
        <Link to="/c/$channelId" params={{ channelId: message.channel_id }} className="text-accent hover:underline">
          Open channel
        </Link>
      </p>
      <div className="mt-2">
        <MessageChoices message={message} channelId={message.channel_id} />
      </div>
    </li>
  )
}

/**
 * Everything that waits for the human: write approvals and other approvals
 * oldest first, then questions an agent asked with options. `focus` is an
 * approval to open, set by a notification.
 */
export function ApprovalsInbox({ focus, home = false }: { focus?: string | undefined; home?: boolean }) {
  const now = useNow()
  const needs = useNeedsYou()
  const approvals = useApprovals()
  const channels = useChannels()
  const members = useMembers()
  const org = useOrg()
  const runs = useRuns()
  const [project, setProject] = useState("")
  const [agent, setAgent] = useState("")
  // What the person toggled; a row nobody touched is open only if it is the focus.
  const [toggled, setToggled] = useState<Map<string, boolean>>(() => new Map())

  const projects = org.data?.projects ?? []
  const people = members.data ?? []
  const channelList = channels.data ?? []
  const all = approvalRows(approvals.data ?? [], channelList, projects, runs.data ?? [], people)
  const filter = { ...(project ? { project } : {}), ...(agent ? { agent } : {}) }
  const filteredRows = filterRows(all, filter)
  const focusedRow = all.find((row) => row.approval.id === focus)
  const rows = focusedRow && !filteredRows.includes(focusedRow) ? [focusedRow, ...filteredRows] : filteredRows
  const isOpen = (id: string) => id === focus || (toggled.get(id) ?? (home && id === rows[0]?.approval.id))

  const questions = filterQuestions(needs.questions, filter)

  const agentsHere = people.filter((member) => member.kind === "agent")
  const total = needs.count
  const failed = needs.failed.filter((run) => {
    const channel = channelList.find((item) => item.id === run.channel_id)
    return (!filter.project || (channel && projects.some((item) => item.handle === filter.project && item.channels.includes(channel.id)))) &&
      (!filter.agent || run.agent_id === filter.agent)
  })
  const nothing = rows.length === 0 && questions.length === 0 && failed.length === 0
  const checking = needs.checking

  function toggle(id: string) {
    setToggled((current) => new Map(current).set(id, !isOpen(id)))
  }

  return (
    <section aria-label="Needs you" data-testid={home ? "home-needs" : "approvals-inbox"} className={home ? "px-4 pt-2" : "flex min-h-0 min-w-0 flex-1 flex-col"}>
      {home ? (
        <h2 className="mb-2 text-[15px] font-semibold">Needs you</h2>
      ) : (
        <PageHeader
        title="Needs you"
        description={
          <span className="tabular-nums">
            {needs.approvals.length} {needs.approvals.length === 1 ? "approval" : "approvals"}, {needs.questions.length} {needs.questions.length === 1 ? "question" : "questions"}, {needs.failed.length} failed {needs.failed.length === 1 ? "run" : "runs"}
          </span>
        }
        actions={
        <div className="flex flex-wrap gap-2">
          <select aria-label="Project" value={project} onChange={(event) => setProject(event.target.value)} className={SELECT}>
            <option value="">All projects</option>
            {projects.map((item) => (
              <option key={item.handle} value={item.handle}>
                {item.name}
              </option>
            ))}
          </select>
          <select aria-label="Agent" value={agent} onChange={(event) => setAgent(event.target.value)} className={SELECT}>
            <option value="">All agents</option>
            {agentsHere.map((item) => (
              <option key={item.id} value={item.id}>
                {item.display_name}
              </option>
            ))}
          </select>
        </div>
        }
        />
      )}
      <div className={home ? "" : "min-h-0 flex-1 overflow-y-auto p-4"}>
        {nothing && checking && (
          <p role="status" className="py-3 text-[13px] text-muted">Checking what needs you...</p>
        )}
        {nothing && !checking && (
          home ? (
            <p className="pb-2 text-[13px] text-muted">Nothing waits for you.</p>
          ) : (
            <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[13px] text-muted">
              <p className="font-medium text-ink">{total > 0 ? "Nothing matches these filters." : "Nothing needs you right now."}</p>
              <p className="mt-0.5">{total > 0 ? "Clear the project or agent filter to see the rest." : "Approvals and questions from the team land here."}</p>
            </div>
          )
        )}
        {rows.length > 0 && (
          <section aria-label="Approvals waiting" className="mb-5">
            {!home && <h2 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-faint">Approvals waiting</h2>}
            <ul className={cx("divide-y divide-line overflow-hidden", CARD)}>
              {rows.map((row) => (
                <Row key={row.approval.id} row={row} now={now} open={isOpen(row.approval.id)} onToggle={() => toggle(row.approval.id)} />
              ))}
            </ul>
          </section>
        )}
        {questions.length > 0 && (
          <section aria-label="Questions waiting">
            {!home && <h2 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-faint">Questions waiting</h2>}
            <ul className={cx("divide-y divide-line overflow-hidden", CARD)}>
              {questions.map((question) => (
                <QuestionRow
                  key={question.message.id}
                  message={question.message}
                  channelName={question.channel?.name ?? "unknown"}
                  agentName={question.agent?.display_name ?? "An agent"}
                  now={now}
                />
              ))}
            </ul>
          </section>
        )}
        {failed.length > 0 && (
          <section aria-label="Failed runs needing a decision" className="mt-3">
            <ul className={cx("divide-y divide-line overflow-hidden", CARD)}>
              {failed.map((run) => (
                <FailedRunRow
                  key={run.id}
                  run={run}
                  agentName={people.find((item) => item.id === run.agent_id)?.display_name ?? "Agent"}
                  channelName={channelList.find((item) => item.id === run.channel_id)?.name ?? "unknown"}
                  request={plainPreview(needs.messages.find((item) => item.id === run.trigger_message_id)?.body.split(/\r?\n/)[0] ?? "") || "Request unavailable"}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </section>
  )
}

function FailedRunRow({ run, agentName, channelName, request }: { run: Run; agentName: string; channelName: string; request: string }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function retry() {
    setBusy(true)
    setError("")
    try {
      const next = await api.retryRun(run.id)
      if (next.id) {
        qc.setQueryData<Run[]>(qk.runs, (list = []) => [...list.filter((item) => item.id !== next.id), next])
      } else {
        await qc.invalidateQueries({ queryKey: qk.runs })
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not retry this run.")
    } finally {
      setBusy(false)
    }
  }

  async function dismiss() {
    setBusy(true)
    setError("")
    const previous = qc.getQueryData<Run[]>(qk.runs)
    qc.setQueryData<Run[]>(qk.runs, (list = []) => list.map((item) => item.id === run.id ? { ...item, dismissed_at: new Date().toISOString() } : item))
    try {
      const next = await api.dismissRun(run.id)
      qc.setQueryData<Run[]>(qk.runs, (list = []) => list.map((item) => item.id === next.id ? next : item))
    } catch (cause) {
      qc.setQueryData(qk.runs, previous)
      setError(cause instanceof Error ? cause.message : "Could not dismiss this run.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <li data-testid="needs-failed-run" className="flex flex-wrap items-center gap-2 px-3 py-3">
      <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
        <p className="text-[13px] font-medium text-danger">{agentName} failed in #{channelName}</p>
        <p className="break-words text-[12px] text-ink">{request}</p>
        <p className="break-words text-[12px] text-muted">{run.failure_reason ?? run.failure_class ?? run.lane_id}</p>
      </div>
      <Link
        to="/c/$channelId"
        params={{ channelId: run.channel_id }}
        search={{ run: run.id }}
        className="min-h-9 rounded-md border border-line px-3 py-2 text-[12px]"
      >
        Inspect
      </Link>
      <button
        type="button"
        disabled={busy}
        onClick={() => void retry()}
        className="min-h-9 rounded-md bg-danger-soft px-3 text-[12px] font-medium text-danger disabled:opacity-50"
      >
        Retry
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void dismiss()}
        aria-label={`Dismiss failed run ${agentName} in ${channelName}`}
        title="Hide from Needs you; the run stays in the log"
        data-testid={`dismiss-failed-run-${run.id}`}
        className="min-h-9 rounded-md border border-line px-3 text-[12px] text-muted disabled:opacity-50"
      >
        Dismiss
      </button>
      {error && <p role="alert" className="w-full text-[12px] text-danger">{error}</p>}
    </li>
  )
}

/** The /approvals route. */
export function ApprovalsPage() {
  const { a } = routeApi.useSearch()
  return <ApprovalsInbox focus={a} />
}
