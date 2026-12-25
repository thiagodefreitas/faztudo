import { useMemo, useState } from "react"
import { cx } from "../../../lib/cx"
import { useApprovals, useRuns } from "../../../state/queries"
import type { ID, Member } from "../../../types"
import { feedEvents } from "./model"

const STORAGE_KEY = "faztudo.office.feed.collapsed"
const EMPTY_RUNS: NonNullable<ReturnType<typeof useRuns>["data"]> = []
const EMPTY_APPROVALS: NonNullable<ReturnType<typeof useApprovals>["data"]> = []

function savedCollapsed(): boolean {
  // Phones start with the feed folded, so the room keeps the screen.
  const narrow = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 640px)").matches
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === null ? narrow : saved === "true"
  } catch {
    return narrow
  }
}

function timeText(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

export function ActivityFeed({ members, onSelect, titles, authors, channelIds, embedded = false }: {
  members: readonly Member[]
  onSelect: (agentId: ID) => void
  titles?: ReadonlyMap<ID, string>
  authors?: ReadonlyMap<ID, ID>
  channelIds?: ReadonlySet<ID> | undefined
  embedded?: boolean
}) {
  const runs = useRuns().data ?? EMPTY_RUNS
  const approvals = useApprovals().data ?? EMPTY_APPROVALS
  const events = useMemo(() => feedEvents(
    channelIds ? runs.filter((run) => channelIds.has(run.channel_id)) : runs,
    channelIds ? approvals.filter((approval) => channelIds.has(approval.channel_id)) : approvals,
    members,
    { titles, authors },
  ), [runs, approvals, members, titles, authors, channelIds])
  const [collapsed, setCollapsed] = useState(savedCollapsed)

  function toggle() {
    setCollapsed((value) => {
      try { localStorage.setItem(STORAGE_KEY, String(!value)) } catch { /* Storage may be unavailable. */ }
      return !value
    })
  }

  return (
    <section aria-label="Office activity" data-testid="office-activity-feed" className={cx("text-[12px]", !embedded && "border-t border-line bg-surface")}>
      {!embedded && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5">
          <h2 className="font-semibold text-ink">
            Activity <span className="font-normal text-muted">{events.length}</span>
          </h2>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls="office-activity-items"
            className="min-h-8 rounded px-2 text-muted hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent"
          >
            {collapsed ? "Show" : "Hide"}
          </button>
        </div>
      )}
      {(embedded || !collapsed) && (
        <div id="office-activity-items" className={embedded ? "office-studio-feed" : "max-h-28 overflow-y-auto border-t border-line"} data-testid="office-activity-items">
          {events.length === 0 && <p className="px-3 py-2 text-muted">No activity yet</p>}
          {events.map((event) => (
            <button
              key={event.id}
              type="button"
              onClick={() => onSelect(event.agentId)}
              className={cx(
                "flex min-h-9 w-full items-center gap-2 text-left hover:bg-sidebar focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
                embedded ? "office-studio-feed-row" : "border-b border-line/50 px-3",
              )}
              data-testid="office-activity-event"
              aria-label={`${timeText(event.at)} ${event.name} ${event.text}`}
            >
              <time className={cx("shrink-0 whitespace-nowrap tabular-nums text-muted", embedded ? "text-[10px]" : "w-[4.5rem]")} dateTime={new Date(event.at).toISOString()}>
                {timeText(event.at)}
              </time>
              <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-semibold text-accent">
                {event.initial}
              </span>
              <span className={cx("min-w-0", embedded ? "line-clamp-2" : "truncate")}>
                <span className="font-medium text-ink">{event.name}</span> <span className="text-muted">{event.text}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
