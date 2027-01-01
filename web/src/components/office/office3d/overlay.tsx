import { type ReactNode, useId, useState } from "react"
import { cx } from "../../../lib/cx"
import type { Member } from "../../../types"
import { type AgentLink, type OfficeMoment, WAIT_STAGE_LABEL, type WaitStage } from "../life"
import type { DeskInfo } from "../state"
import type { HandoffAnimation } from "./animations"
import type { DeliveryVisit } from "./life"
import type { LaneMeterBar, TaskBoardNote } from "./poses"

function nameOf(members: readonly Member[], id: string): string {
  const member = members.find((item) => item.id === id)
  return member ? member.display_name.trim() || member.handle : id
}

function handleOf(members: readonly Member[], id: string): string {
  return members.find((item) => item.id === id)?.handle ?? id
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

// The text layer of the 3D office: one row in a bar above the canvas (never over the
// room, where it hid the pills of the far row), or a block above the 2D fallback. What
// needs a person (a wait, a failure) is always in view as buttons that
// open the desk. Everything else (task board, lane meter, lounge, links, deliveries,
// finished runs, the hour of the day) folds into one small Room panel.
export function RoomOverlay({
  placement,
  defaultOpen = false,
  openRequest = 0,
  cameraControls,
  members,
  desks,
  taskNotes,
  laneBars,
  handoffs,
  loungeIds,
  gathering,
  waitByMember,
  moments,
  links,
  visits,
  period,
  onSelect,
  onResetView,
}: {
  // A bar above the canvas, its Room panel dropping over the canvas when opened; or a
  // block above the 2D fallback.
  placement: "bar" | "block"
  defaultOpen?: boolean
  openRequest?: number | undefined
  cameraControls?: ReactNode
  members: readonly Member[]
  desks: readonly DeskInfo[]
  taskNotes: readonly TaskBoardNote[]
  laneBars: readonly LaneMeterBar[]
  handoffs: readonly HandoffAnimation[]
  loungeIds: readonly string[]
  gathering: boolean
  waitByMember: ReadonlyMap<string, WaitStage>
  moments: readonly OfficeMoment[]
  links: readonly AgentLink[]
  visits: readonly DeliveryVisit[]
  period: string
  onSelect: (desk: DeskInfo) => void
  onResetView: () => void
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [seenRequest, setSeenRequest] = useState(openRequest)
  if (seenRequest !== openRequest) {
    setSeenRequest(openRequest)
    setOpen(true)
  }
  const panelId = useId()
  const deskOf = (id: string) => desks.find((desk) => desk.member.id === id)
  const alarms = moments.filter((moment) => moment.kind === "alarm")
  const cheers = moments.filter((moment) => moment.kind === "celebrate")
  const summary = [
    taskNotes.length > 0 ? plural(taskNotes.length, "task", "tasks") : null,
    laneBars.length > 0 ? plural(laneBars.length, "lane", "lanes") : null,
    loungeIds.length > 0 ? `${loungeIds.length} in the lounge` : null,
  ]
    .filter(Boolean)
    .join(", ")

  return (
    <div
      data-testid="office3d-overlay"
      data-placement={placement}
      className={cx(
        "flex gap-1.5 text-[12px]",
        placement === "bar"
          ? "relative z-20 flex-row flex-wrap items-center border-b border-line bg-surface p-2"
          : "flex-col items-start",
      )}
    >
      {cameraControls}
      {!cameraControls && (waitByMember.size > 0 || alarms.length > 0) && (
        <ul
          data-testid="office3d-needs-you"
          aria-label="Needs you"
          className="pointer-events-auto flex max-w-full flex-wrap gap-1"
        >
          {[...waitByMember.entries()].map(([id, stage]) => {
            const desk = deskOf(id)
            return (
              <li key={id}>
                <button
                  type="button"
                  data-testid={`wait-stage3d-${id}`}
                  data-stage={stage}
                  onClick={() => desk && onSelect(desk)}
                  className="inline-flex min-h-7 items-center gap-1.5 rounded-md border border-warn bg-warn-soft px-2 py-0.5 text-[12px] font-medium text-warn shadow-xs hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
                  {nameOf(members, id)}: {WAIT_STAGE_LABEL[stage]}
                </button>
              </li>
            )
          })}
          {alarms.map((moment) => {
            const desk = deskOf(moment.agentId)
            return (
              <li key={moment.runId}>
                <button
                  type="button"
                  data-testid={`moment3d-${moment.runId}`}
                  data-kind={moment.kind}
                  onClick={() => desk && onSelect(desk)}
                  className="inline-flex min-h-7 items-center gap-1.5 rounded-md border border-danger bg-danger-soft px-2 py-0.5 text-[12px] font-medium text-danger shadow-xs hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
                  {nameOf(members, moment.agentId)}: {moment.label}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div
        className={cx(
          "pointer-events-auto flex min-h-0 max-w-full flex-col rounded-lg border border-line bg-surface shadow-xs",
          placement === "block" && "overflow-hidden",
        )}
      >
        <button
          type="button"
          data-testid="office3d-overlay-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-7 items-center gap-2 px-2 py-0.5 text-left text-ink hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="font-medium">Room</span>
          {/* On a phone the bar keeps one row: the summary is in the panels sections anyway. */}
          {summary && <span className="truncate text-muted max-sm:hidden">{summary}</span>}
          <span aria-hidden="true" className="text-faint">
            {open ? "-" : "+"}
          </span>
        </button>
        <div
          id={panelId}
          data-testid="office3d-life"
          hidden={!open}
          className={cx(
            "flex min-h-0 flex-col gap-2 overflow-y-auto px-2 py-1.5",
            placement === "bar"
              ? "absolute inset-x-2 top-full mt-1 max-h-[50dvh] max-w-96 rounded-lg border border-line bg-surface shadow-md"
              : "border-t border-line",
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="office3d-day-period"
              data-period={period}
              className="rounded-md bg-sidebar px-1.5 py-0.5 text-[11px] text-muted"
            >
              {period}
            </span>
            <button
              type="button"
              data-testid="office3d-reset-view"
              onClick={onResetView}
              className="min-h-7 rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent"
            >
              Reset view
            </button>
            <span className="text-[11px] text-muted max-sm:hidden">
              Arrows orbit, +/- zoom, [ and ] cycle desks, F fits the room
            </span>
          </div>

          {taskNotes.length > 0 && (
            <section data-testid="office3d-task-board" aria-label="Back wall task board" className="flex flex-col gap-0.5">
              <h3 className="text-[11px] font-medium text-faint">Tasks</h3>
              {taskNotes.map((note) => (
                <span
                  key={note.id}
                  data-testid={`task-note3d-${note.id}`}
                  data-hue={note.hue}
                  title={`@${note.handle}: ${note.title}`}
                  className="inline-flex min-w-0 items-center gap-1.5 text-ink"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: note.accent }} aria-hidden="true" />
                  <span className="truncate">
                    @{note.handle} {note.title}
                  </span>
                </span>
              ))}
            </section>
          )}

          {laneBars.length > 0 && (
            <section data-testid="office3d-lane-strip" aria-label="Side wall lane meter" className="flex flex-col gap-0.5">
              <h3 className="text-[11px] font-medium text-faint">Lanes</h3>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                {laneBars.map((bar) => (
                  <span
                    key={bar.id}
                    data-testid={`lane-bar3d-${bar.id}`}
                    data-health={bar.health}
                    title={`${bar.id} (${bar.health})`}
                    className="inline-flex max-w-40 items-center gap-1.5 text-muted"
                  >
                    <span
                      style={{ backgroundColor: bar.color }}
                      className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <span className="truncate">{bar.id}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {loungeIds.length > 0 && (
            <section data-testid="office3d-lounge" aria-label="Lounge" className="flex flex-col gap-0.5">
              <h3 className="text-[11px] font-medium text-faint">{gathering ? "Lounge, chatting" : "Lounge"}</h3>
              <div className="flex flex-wrap gap-1">
                {loungeIds.map((id) => {
                  const desk = deskOf(id)
                  if (!desk) return null
                  // Buttons, so the lounge is in reach from the keyboard and on a phone,
                  // where the figures in the canvas carry no chips.
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`lounge3d-${id}`}
                      data-whereabouts="lounge"
                      onClick={() => onSelect(desk)}
                      className="min-h-7 rounded px-1.5 text-ink hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      {desk.member.display_name.trim() || desk.member.handle}
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {(handoffs.length > 0 || links.length > 0 || visits.length > 0 || cheers.length > 0) && (
            <section aria-label="Happening now" className="flex flex-col gap-0.5">
              <h3 className="text-[11px] font-medium text-faint">Now</h3>
              {handoffs.map((anim) => (
                <span key={anim.id} data-testid={`handoff-walk3d-${anim.id}`} className="text-accent">
                  @{anim.fromHandle} -&gt; @{anim.toHandle}
                </span>
              ))}
              {links.map((link) => (
                <span key={link.runId} data-testid={`link3d-${link.runId}`} className="text-accent">
                  @{handleOf(members, link.fromId)} -&gt; @{handleOf(members, link.toId)}
                </span>
              ))}
              {visits.map((visit) => (
                <span
                  key={visit.runId}
                  data-testid={`courier3d-${visit.runId}`}
                  data-ok={visit.ok ? "true" : "false"}
                  className="truncate text-muted"
                >
                  {nameOf(members, visit.fromId)} brings {visit.title} to {nameOf(members, visit.toId)}
                </span>
              ))}
              {cheers.map((moment) => (
                <span
                  key={moment.runId}
                  data-testid={`moment3d-${moment.runId}`}
                  data-kind={moment.kind}
                  className="text-ok"
                >
                  {nameOf(members, moment.agentId)}: {moment.label}
                </span>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
