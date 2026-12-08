import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { motion } from "motion/react"
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { api } from "../api/client"
import { cx } from "../lib/cx"
import { qk } from "../state/keys"
import { useApprovals, useChannels, useMe, useMembers, useOutput, useRuns } from "../state/queries"
import { ConnectedApproval } from "./approvals/approvals-page"
import { DiffView } from "./diff-view"
import { RunContext } from "./run-context"
import { RunTimeline } from "./run-timeline"
import type { Run } from "../types"

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      if (typeof matchMedia !== "function") return () => undefined
      const media = matchMedia("(prefers-reduced-motion: reduce)")
      media.addEventListener?.("change", listener)
      return () => media.removeEventListener?.("change", listener)
    },
    () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  )
}

export function RunPanel({
  channelId,
  runId,
  view,
}: {
  channelId: string
  runId: string
  view?: "diff" | "timeline" | "context"
}) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [actionError, setActionError] = useState("")
  const [busy, setBusy] = useState(false)
  const reduced = useReducedMotion()
  const runs = useRuns()
  const approvals = useApprovals()
  const output = useOutput(runId)
  const diff = useQuery({
    queryKey: qk.diff(runId),
    queryFn: () => api.diff(runId),
    enabled: view === "diff",
    retry: false,
  })
  const prompt = useQuery({
    queryKey: qk.prompt(runId),
    queryFn: () => api.prompt(runId),
    enabled: view === "context",
    retry: false,
  })
  const run = runs.data?.find((item) => item.id === runId)
  const waiting = approvals.data?.find((item) => item.run_id === runId && item.state === "pending")
  const me = useMe()
  const members = useMembers()
  const channels = useChannels()
  const agentName = members.data?.find((item) => item.id === run?.agent_id)?.display_name ?? "Agent"
  const channelName = channels.data?.find((item) => item.id === channelId)?.name ?? channelId
  // Lessons are the Director's; an agent viewer sees the plain text.
  const persona = me.data?.kind === "human" ? members.data?.find((item) => item.id === run?.agent_id)?.handle : undefined
  const boxRef = useRef<HTMLPreElement>(null)
  const lines = output.data ?? []
  const tail = lines.map((line) => line.seq).join(",")

  useEffect(() => {
    const el = boxRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [tail, view])

  function close() {
    void navigate({
      to: "/c/$channelId",
      params: { channelId },
      search: {},
    })
  }

  async function dismiss() {
    if (!run) return
    setBusy(true)
    setActionError("")
    const previous = qc.getQueryData<Run[]>(qk.runs)
    qc.setQueryData<Run[]>(qk.runs, (list = []) => list.map((item) => item.id === run.id ? { ...item, dismissed_at: new Date().toISOString() } : item))
    try {
      const next = await api.dismissRun(run.id)
      qc.setQueryData<Run[]>(qk.runs, (list = []) => list.map((item) => item.id === next.id ? next : item))
    } catch (cause) {
      qc.setQueryData(qk.runs, previous)
      setActionError(cause instanceof Error ? cause.message : "Could not dismiss this run.")
    } finally {
      setBusy(false)
    }
  }

  async function retry() {
    if (!run) return
    setBusy(true)
    setActionError("")
    try {
      const next = await api.retryRun(run.id)
      if (next.id) {
        qc.setQueryData<Run[]>(qk.runs, (list = []) => [...list.filter((item) => item.id !== next.id), next])
      } else {
        await qc.invalidateQueries({ queryKey: qk.runs })
      }
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not retry this run.")
    } finally {
      setBusy(false)
    }
  }

  function show(next: "output" | "diff" | "timeline" | "context") {
    void navigate({
      to: "/c/$channelId",
      params: { channelId },
      search: next === "output" ? { run: runId } : { run: runId, view: next },
    })
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      const target = event.target
      if (target instanceof HTMLElement && target.closest("input, textarea, select")) return
      void navigate({
        to: "/c/$channelId",
        params: { channelId },
        search: {},
      })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [channelId, navigate])

  const body = (
    <>
      <header className="flex items-center gap-2 border-b border-line px-3 py-2">
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium">{run ? `Run ${run.state}` : "Run"}</h2>
        {run?.dismissed_at && <span data-testid="run-dismissed" className="text-[12px] text-muted">Dismissed</span>}
        <button type="button" onClick={close} className="min-h-8 rounded px-2 text-[12px]">
          Close
        </button>
      </header>
      {run?.state === "failed" && (
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <button type="button" disabled={busy} onClick={() => void retry()} className="min-h-9 rounded-md bg-danger-soft px-3 text-[12px] font-medium text-danger disabled:opacity-50">Retry</button>
          {!run.dismissed_at && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void dismiss()}
              aria-label={`Dismiss failed run ${agentName} in ${channelName}`}
              title="Hide from Needs you; the run stays in the log"
              data-testid={`dismiss-failed-run-${run.id}`}
              className="min-h-9 rounded-md border border-line px-3 text-[12px] text-muted disabled:opacity-50"
            >Dismiss</button>
          )}
          {actionError && <span role="alert" className="text-[12px] text-danger">{actionError}</span>}
        </div>
      )}
      <div className="flex gap-1 border-b border-line px-2 py-1">
        <Tab pressed={view === undefined} onClick={() => show("output")}>
          Output
        </Tab>
        <Tab pressed={view === "context"} onClick={() => show("context")}>
          Context
        </Tab>
        <Tab pressed={view === "diff"} onClick={() => show("diff")}>
          Diff
        </Tab>
        <Tab pressed={view === "timeline"} onClick={() => show("timeline")}>
          Timeline
        </Tab>
      </div>
      {waiting && (
        <section aria-label="Approval waiting for you" data-testid="run-panel-approval" className="max-h-[45vh] overflow-y-auto border-b border-line px-3 pb-3">
          <ConnectedApproval approval={waiting} />
        </section>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        {view === "timeline" ? (
          run ? (
            <RunTimeline run={run} channelId={channelId} onShowDiff={() => show("diff")} onShowLog={() => show("output")} onShowContext={() => show("context")} />
          ) : (
            <p className="p-3 text-[13px] text-muted">The run is not loaded yet.</p>
          )
        ) : view === "context" ? (
          prompt.data ? <RunContext data={prompt.data} {...(persona ? { persona } : {})} /> : <p className="p-3 text-[13px] text-muted">{prompt.isError ? "Context is not available for this run." : "Loading context"}</p>
        ) : view === "diff" ? (
          <div className="p-2">
            {diff.isPending && <p className="text-[13px] text-muted">Loading diff</p>}
            {diff.isError && <div className="flex items-center gap-2 text-[13px] text-muted"><span>The diff is not ready.</span><button type="button" onClick={() => void diff.refetch()} className="min-h-8 rounded border border-line px-2 text-accent">Retry</button></div>}
            {diff.data && <DiffView diff={diff.data.diff} />}
          </div>
        ) : (
          <pre ref={boxRef} className="h-full overflow-auto px-3 py-2 font-mono text-[12px] leading-5">
            {lines.length === 0 ? (
              <span className="text-faint">No output yet.</span>
            ) : (
              lines.map((line) => (
                <span key={line.seq} className={line.stream === "stderr" ? "text-danger" : undefined}>
                  {line.text}
                </span>
              ))
            )}
          </pre>
        )}
      </div>
    </>
  )

  const className =
    "fixed inset-0 z-30 flex min-h-0 flex-col bg-surface xl:static xl:z-auto xl:w-[22rem] xl:shrink-0 xl:border-l xl:border-line"

  if (reduced) return <aside className={className}>{body}</aside>
  return (
    <motion.aside
      className={className}
      initial={{ opacity: 0, x: 12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.16 }}
    >
      {body}
    </motion.aside>
  )
}

function Tab({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cx("min-h-8 rounded px-2 text-[12px]", pressed ? "bg-accent-soft text-ink" : "text-muted")}
    >
      {children}
    </button>
  )
}
