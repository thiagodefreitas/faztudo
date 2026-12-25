import { cx } from "../../lib/cx"
import type { ID, Member } from "../../types"
import { AgentAvatar } from "../agent-avatar"
import { avatarState, deriveCharacterIdentity } from "./avatar"
import { CharacterHead2D } from "./character-head-2d"
import { DeskStateBadge, hueVars } from "./desk"
import { ActivityFeed } from "./hud/activity-feed"
import { desksNeedingAttention } from "./life"
import type { DeskInfo } from "./state"

const VIEWS = ["Work", "Team", "Activity"] as const
export type StudioWorkView = typeof VIEWS[number]

interface StudioWorkProps {
  mode: "2d" | "3d"
  desks: readonly DeskInfo[]
  members: readonly Member[]
  titles: ReadonlyMap<ID, string>
  authors: ReadonlyMap<ID, ID>
  channelIds?: ReadonlySet<ID> | undefined
  view: StudioWorkView
  onView: (view: StudioWorkView) => void
  onSelect: (id: ID) => void
}

export function StudioPortrait({ desk }: { desk: DeskInfo }) {
  const { headSilhouette } = deriveCharacterIdentity(desk)
  const { accent } = hueVars(desk)
  return (
    <svg aria-hidden="true" viewBox="-21 -25 42 42" className="office-studio-portrait">
      <rect x="-20.5" y="-24.5" width="41" height="41" rx="8" fill="var(--color-sidebar)" stroke="var(--color-line)" />
      <CharacterHead2D silhouette={headSilhouette} accent={accent} expression="friendly" />
    </svg>
  )
}

export function StudioWork({ mode, desks, members, titles, authors, channelIds, view, onView, onSelect }: StudioWorkProps) {
  const attention = desksNeedingAttention(desks)
  const underway = desks.filter(({ state }) => state === "working" || state === "queued")

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="group" aria-label="Live office views" className="office-studio-views">
        {VIEWS.map((item) => (
          <button key={item} type="button" aria-pressed={view === item} onClick={() => onView(item)}>
            {item}
            {item === "Work" && attention.length > 0 && <span className="office-studio-alert-count">{attention.length}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
        {view === "Activity" ? (
          <ActivityFeed embedded members={members} titles={titles} authors={authors} channelIds={channelIds} onSelect={onSelect} />
        ) : view === "Team" ? (
          <DeskGroup mode={mode} title="Desks" desks={desks} empty="No workspace members yet" onSelect={onSelect} />
        ) : (
          <div className="space-y-5">
            <DeskGroup mode={mode} title="Needs you" desks={attention} empty="No approvals or failures to review" onSelect={onSelect} />
            <DeskGroup mode={mode} title="In progress" desks={underway} empty="No active or queued runs" onSelect={onSelect} />
          </div>
        )}
      </div>
    </div>
  )
}

function DeskGroup({ mode, title, desks, empty, onSelect }: {
  mode: "2d" | "3d"
  title: string
  desks: readonly DeskInfo[]
  empty: string
  onSelect: (id: ID) => void
}) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 flex items-center justify-between px-1 text-[12px] font-semibold text-muted">
        {title} <span className="font-mono font-normal tabular-nums text-faint">{desks.length}</span>
      </h3>
      {desks.length === 0 ? (
        <p className="office-studio-empty">{empty}</p>
      ) : (
        <ul className="office-studio-desk-list">
          {desks.map((desk) => {
            const label = desk.pendingApproval?.title || (desk.state !== "idle" ? desk.runTitle : undefined)
            return (
              <li key={desk.member.id}>
                <button type="button" onClick={() => onSelect(desk.member.id)} className="office-studio-desk-row">
                  {mode === "2d" ? <StudioPortrait desk={desk} /> :
                    <AgentAvatar member={desk.member} size={36} state={avatarState(desk.state)} decorative />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">{desk.member.display_name}</span>
                    {label && <span className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted">{label}</span>}
                    <span className={cx("block", label ? "mt-2" : "mt-1")}>
                      <DeskStateBadge state={desk.state} />
                    </span>
                  </span>
                  <span aria-hidden="true" className="self-center text-muted">›</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
