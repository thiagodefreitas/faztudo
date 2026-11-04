import { useMemo, useState } from "react"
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

export function ActivityFeed({ members, onSelect, titles, authors }: {
  members: readonly Member[]
  onSelect: (agentId: ID) => void
  titles?: ReadonlyMap<ID, string>
  authors?: ReadonlyMap<ID, ID>
}) {
  const runs = useRuns().data ?? EMPTY_RUNS
  const approvals = useApprovals().data ?? EMPTY_APPROVALS
  const events = useMemo(() => feedEvents(runs, approvals, members, { titles, authors }), [runs, approvals, members, titles, authors])
  const [collapsed, setCollapsed] = useState(savedCollapsed)

  function toggle() {
    setCollapsed((value) => {
      try { localStorage.setItem(STORAGE_KEY, String(!value)) } catch { /* Storage may be unavailable. */ }
      return !value
    })
  }

  return (
    <section aria-label="Office activity" data-testid="office-activity-feed" className="border-t border-line bg-surface text-[12px]">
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
      {!collapsed && (
        <div id="office-activity-items" className="max-h-28 overflow-y-auto border-t border-line" data-testid="office-activity-items">
          {events.length === 0 && <p className="px-3 py-2 text-muted">No activity yet</p>}
          {events.map((event) => (
            <button
              key={event.id}
              type="button"
              onClick={() => onSelect(event.agentId)}
              className="flex min-h-9 w-full items-center gap-2 border-b border-line/50 px-3 text-left hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent"
              data-testid="office-activity-event"
              aria-label={`${timeText(event.at)} ${event.name} ${event.text}`}
            >
              <time className="w-[4.5rem] shrink-0 whitespace-nowrap tabular-nums text-muted" dateTime={new Date(event.at).toISOString()}>
                {timeText(event.at)}
              </time>
              <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-semibold text-accent">
                {event.initial}
              </span>
              <span className="min-w-0 truncate">
                <span className="font-medium text-ink">{event.name}</span> <span className="text-muted">{event.text}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
