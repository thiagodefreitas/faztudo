import * as Tooltip from "@radix-ui/react-tooltip"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "../api/client"
import { identityOf } from "../lib/avatar"
import { cx } from "../lib/cx"
import { directPeer, findDirect, isDirect } from "../lib/direct"
import { HEALTH_META, summarizeLanes } from "../lib/lane-health"
import { primaryWindow } from "../lib/lanes"
import { groupChannels, pendingApprovals, projectCounts } from "../lib/projects"
import { THEME_LABEL, nextTheme, useTheme, type ThemePreference } from "../lib/theme"
import { formatAge } from "../lib/time"
import { qk } from "../state/keys"
import { useNow } from "../state/now"
import { useOpenDirect } from "../state/direct"
import { useApprovals, useChannels, useLanes, useMe, useMembers, useOrg, useRuns } from "../state/queries"
import { useStreamStatus } from "../state/status"
import type { Approval, Channel, Lane, LaneHealth, Member, OutputLine, Presence, Project } from "../types"
import { WORKSPACE_NAME } from "../types"
import { CreateChannelDialog } from "./channel-dialogs"
import { CreateProjectDialog } from "./project-dialogs"
import { TeamIcon } from "./team-icon"
import { healthDotClass } from "./lane-chip"
import { AgentAvatar, type AvatarState } from "./agent-avatar"
import { ACTIVITY_LABEL, activityOf, lastActivityAt } from "./office/life"
import { deriveMemberDesk, laneBorrower, type DeskInfo, type DeskState } from "./office/state"
import { useLanesShortcut } from "./lanes"
import { useProfileNavigation } from "./profile/navigation"

const PRESENCE: Record<Presence, string> = {
  online: "bg-ok",
  idle: "bg-warn",
  busy: "bg-accent",
  offline: "bg-faint",
}

// The avatar follows the run, never the lane's quota dot.
function avatarForRun(state: DeskState): AvatarState | undefined {
  switch (state) {
    case "working":
      return "working"
    case "waiting_approval":
      return "waiting"
    case "failed":
      return "failed"
    case "out_of_quota":
      return "off"
    default:
      return undefined
  }
}

export interface ActivityCopy {
  text: string
  title: string
}

function idleCopy(elapsedMs: number): ActivityCopy {
  const min = Math.floor(Math.max(0, elapsedMs) / 60000)
  if (min < 1) return { text: "idle just now", title: "Idle just now" }
  if (min < 60) return { text: `idle ${min} min`, title: `Idle ${min} min` }
  const hours = Math.floor(min / 60)
  if (hours < 48) {
    const title = `Idle ${hours} hr`
    return { text: title.toLowerCase(), title }
  }
  const days = Math.floor(hours / 24)
  const title = `Idle ${days} day`
  return { text: title.toLowerCase(), title }
}

// The line under an agent's name. Working agents use the office's activity
// labels (testing, editing, ...). Waiting and failure stay plain and loud.
export function liveActivityLine(desk: DeskInfo, lines: readonly string[] | undefined, now: number): ActivityCopy {
  if (desk.state === "waiting_approval") {
    const ask = desk.pendingApproval?.title
    return { text: "waiting on you", title: ask ? `Waiting on you: ${ask}` : "Waiting on you" }
  }
  if (desk.state === "failed") {
    const reason = desk.currentRun?.failure_reason
    return { text: "failed", title: reason ? `Failed: ${reason}` : "Failed" }
  }
  if (desk.state === "working" || desk.state === "queued") {
    const activity = activityOf(lines)
    if (activity) {
      const label = ACTIVITY_LABEL[activity.kind]
      return { text: label.toLowerCase(), title: `${label}: ${activity.line}` }
    }
    if (desk.state === "queued") return { text: "queued to start", title: "Queued to start" }
    const task = desk.runTitle
    return { text: "on a run", title: task ? `On a run: ${task}` : "On a run" }
  }
  if (desk.busyFor) {
    const title = `Busy for @${desk.busyFor.handle}`
    return { text: title.toLowerCase(), title }
  }
  if (desk.state === "out_of_quota") return { text: "out of quota", title: "Out of quota" }
  const since = lastActivityAt(desk)
  if (since === undefined) return { text: "idle", title: "Idle" }
  return idleCopy(now - since)
}

function mergeOutput(server: readonly OutputLine[], local: readonly OutputLine[]): OutputLine[] {
  const bySeq = new Map<number, OutputLine>()
  for (const line of server) bySeq.set(line.seq, line)
  for (const line of local) if (!bySeq.has(line.seq)) bySeq.set(line.seq, line)
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq)
}

// Lines already in the output cache, plus a fetch while a run is live.
// A few seconds of cache keeps a burst of stream lines from refetching.
export function useAgentOutputLines(runId: string | undefined): readonly string[] | undefined {
  const qc = useQueryClient()
  const output = useQuery({
    queryKey: qk.output(runId ?? ""),
    enabled: Boolean(runId),
    staleTime: 5_000,
    queryFn: async () => mergeOutput((await api.output(runId ?? "")).lines, qc.getQueryData<OutputLine[]>(qk.output(runId ?? "")) ?? []),
  })
  if (!runId) return undefined
  return output.data?.map((line) => line.text)
}

// Waiting is loudest, then a failure, then a live run. Lane health is not a rank.
function deskRank(state: DeskState | undefined): number {
  switch (state) {
    case "waiting_approval":
      return 0
    case "failed":
      return 1
    case "working":
      return 2
    case "queued":
      return 3
    case "out_of_quota":
      return 4
    default:
      return 5
  }
}

// What the lane dot means, for its tooltip.
const LANE_MEANING: Record<LaneHealth, string> = {
  available: "Has room to start runs.",
  conserve: "Close to its limit. Runs may be held back.",
  exhausted: "Out of quota. No runs until it resets.",
  unavailable: "Cannot run right now.",
  unknown: "No usage reading yet, so it may still run.",
}

// More agents than this and the idle ones fold under "Show all".
export const AGENT_FOLD_AT = 8
// A folded list still shows at least this many agents, idle ones first in
// configured order, so a quiet day does not leave the section empty.
export const AGENT_MIN_SHOWN = 5

const STATUS_LABEL = {
  open: "",
  connecting: "Reconnecting...",
  closed: "Offline",
} as const

const ROW = "relative flex min-h-10 items-center gap-2 rounded-md px-2 text-[13px] transition-colors md:min-h-7"
// The open row is tinted with a left accent; a row with unread messages is
// ink and semibold, a read one is muted.
const ACTIVE_ROW =
  "bg-accent-soft font-medium text-ink before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent"
const IDLE_ROW = "text-muted hover:bg-canvas hover:text-ink"
const UNREAD_ROW = "font-semibold text-ink"
const HEADING = "px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-faint"
const PLUS = "inline-flex h-10 w-10 items-center justify-center rounded text-[16px] text-muted transition-colors hover:bg-canvas hover:text-ink md:h-7 md:w-7"
const BADGE = "min-w-5 rounded-full px-1.5 text-center text-[11px] font-medium leading-[18px] tabular-nums text-canvas"

function rowClass(active: boolean, unread: number): string {
  return active ? ACTIVE_ROW : cx(IDLE_ROW, unread > 0 && UNREAD_ROW)
}

const COLLAPSED_KEY = "faztudo-rail-collapsed"

// Which projects the rail shows folded. Kept per browser; a wiped store
// means every project is open.
function readCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY)
    const list: unknown = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [])
  } catch {
    return new Set()
  }
}

function writeCollapsed(set: Set<string>) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...set]))
  } catch {
    // Private mode or a full store: the fold is forgotten on reload.
  }
}

export function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-sidebar md:flex">
      <WorkspaceNav />
    </aside>
  )
}

export function WorkspaceNav({ onNavigate }: { onNavigate?: () => void }) {
  const channels = useChannels()
  const members = useMembers()
  const lanes = useLanes()
  const runs = useRuns()
  const org = useOrg()
  const approvals = useApprovals()
  const me = useMe()
  const openDirect = useOpenDirect()
  const now = useNow()
  const status = useStreamStatus()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [creatingProject, setCreatingProject] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(readCollapsed)
  const [showAllAgents, setShowAllAgents] = useState(false)
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const meId = me.data?.id
  const all = channels.data ?? []
  const rooms = all.filter((channel) => !isDirect(channel))
  const grouped = groupChannels(rooms, org.data?.projects ?? [])
  const waiting = pendingApprovals(approvals.data ?? [])
  const others = (members.data ?? []).filter((member) => member.id !== meId)
  const people = others.filter((member) => member.kind === "human")
  const agents = others.filter((member) => member.kind === "agent")
  // Waiting agents first, then failures, then live runs. With many agents the
  // idle ones fold, except the one whose chat is open and a CLI borrowed by someone.
  const laneList = lanes.data ?? []
  const runList = runs.data ?? []
  const memberList = members.data ?? []
  const deskById = new Map(
    agents.map((member) => {
      const desk = deriveMemberDesk({
        member,
        runs: runList,
        approvals: approvals.data ?? [],
        lanes: laneList,
        now,
        members: memberList,
      })
      // A raw CLI can be out of quota and still hosting someone else's run.
      if (desk.state === "out_of_quota" && !desk.busyFor) {
        const borrowed = laneBorrower(member, runList, memberList)
        if (borrowed) return [member.id, { ...desk, busyFor: borrowed }] as const
      }
      return [member.id, desk] as const
    }),
  )
  const orderedAgents = agents
    .map((member, index) => ({ member, index }))
    .sort((a, b) => deskRank(deskById.get(a.member.id)?.state) - deskRank(deskById.get(b.member.id)?.state) || a.index - b.index)
    .map((item) => item.member)
  const foldAgents = orderedAgents.length > AGENT_FOLD_AT
  const isOpenChat = (member: Member) => {
    const dm = meId ? findDirect(all, meId, member.id) : undefined
    return dm ? pathname === `/c/${dm.id}` : false
  }
  const foldable = foldAgents && !showAllAgents
    ? orderedAgents.filter((member) => {
        const desk = deskById.get(member.id)
        return (desk?.state ?? "idle") === "idle" && !desk?.busyFor && !isOpenChat(member)
      })
    : []
  const keepIdle = Math.max(0, AGENT_MIN_SHOWN - (orderedAgents.length - foldable.length))
  const hiddenAgents = foldable.slice(keepIdle)
  const visibleAgents = orderedAgents.filter((member) => !hiddenAgents.includes(member))
  // A DM whose peer is no longer a member still deserves a row.
  const orphans = all.filter((channel) => isDirect(channel) && !directPeer(channel, meId, members.data ?? []))
  function startDirect(member: Member) {
    onNavigate?.()
    void openDirect(member)
  }
  function directOf(member: Member): Channel | undefined {
    return meId ? findDirect(all, meId, member.id) : undefined
  }
  function toggleProject(handle: string) {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(handle)) next.delete(handle)
      else next.add(handle)
      writeCollapsed(next)
      return next
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Link to="/" onClick={onNavigate} className="px-3 py-3 text-[14px] font-semibold tracking-tight" aria-label={`${WORKSPACE_NAME}, all chats`}>
        {WORKSPACE_NAME}
      </Link>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <Link
          to="/approvals"
          onClick={onNavigate}
          className={cx(ROW, "mb-2 justify-between", waiting.length > 0 ? "bg-warn-soft font-medium text-warn" : IDLE_ROW)}
        >
          <span>Needs you</span>
          {waiting.length > 0 && (
            <span className={cx(BADGE, "bg-warn")} aria-label={`${waiting.length} waiting`}>
              {waiting.length}
            </span>
          )}
        </Link>
        {org.data && (
          <div className="flex items-center justify-between pb-1 pl-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-faint">Projects</p>
            <button type="button" aria-label="New project" title="New project" onClick={() => setCreatingProject(true)} className={PLUS}>
              +
            </button>
          </div>
        )}
        <CreateProjectDialog
          open={creatingProject}
          onOpenChange={setCreatingProject}
          onCreated={(project) => {
            onNavigate?.()
            void navigate({ to: "/p/$handle", params: { handle: project.handle } })
          }}
        />
        {grouped.groups.filter(({ project }) => !project.archived).map(({ project, channels }) => (
          <ProjectGroup
            key={project.handle}
            project={project}
            channels={channels}
            approvals={approvals.data ?? []}
            members={members.data ?? []}
            meId={meId}
            pathname={pathname}
            collapsed={collapsed.has(project.handle)}
            onToggle={() => toggleProject(project.handle)}
            onNavigate={onNavigate}
          />
        ))}
        <div className="flex items-center justify-between pb-1 pl-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-faint">Channels</p>
          <button type="button" aria-label="Create channel" title="Create channel" onClick={() => setCreating(true)} className={PLUS}>
            +
          </button>
        </div>
        <CreateChannelDialog
          open={creating}
          onOpenChange={setCreating}
          onCreated={(channel) => {
            onNavigate?.()
            void navigate({ to: "/c/$channelId", params: { channelId: channel.id } })
          }}
        />
        <ul className="flex flex-col gap-px">
          {grouped.rest.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} pathname={pathname} onNavigate={onNavigate} members={members.data ?? []} meId={meId} />
          ))}
        </ul>
        {(people.length > 0 || orphans.length > 0) && (
          <div className="mt-4">
            <p className={HEADING}>Direct messages</p>
            <ul className="flex flex-col gap-px">
              {people.map((member) => (
                <PeerRow
                  key={member.id}
                  member={member}
                  channel={directOf(member)}
                  pathname={pathname}
                  now={now}
                  onNavigate={onNavigate}
                  onOpen={startDirect}
                />
              ))}
              {orphans.map((channel) => (
                <li key={channel.id}>
                  <Link
                    to="/c/$channelId"
                    params={{ channelId: channel.id }}
                    onClick={onNavigate}
                    aria-current={pathname === `/c/${channel.id}` ? "page" : undefined}
                    className={cx(ROW, rowClass(pathname === `/c/${channel.id}`, channel.unread))}
                  >
                    <span className={cx("h-2 w-2 shrink-0 rounded-full", PRESENCE.offline)} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                    <Unread count={channel.unread} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {agents.length > 0 && (
          <div className="mt-4">
            <p className={HEADING}>Agents</p>
            <ul className="flex flex-col gap-px">
              {visibleAgents.map((member) => (
                <PeerRow
                  key={member.id}
                  member={member}
                  channel={directOf(member)}
                  pathname={pathname}
                  now={now}
                  desk={deskById.get(member.id)}
                  onNavigate={onNavigate}
                  onOpen={startDirect}
                />
              ))}
            </ul>
            {foldAgents && (hiddenAgents.length > 0 || showAllAgents) && (
              <button
                type="button"
                aria-expanded={showAllAgents}
                onClick={() => setShowAllAgents((value) => !value)}
                className="mt-1 min-h-10 w-full rounded-md px-2 text-left text-[12px] text-muted transition-colors hover:bg-canvas hover:text-ink md:min-h-7"
              >
                {showAllAgents ? "Show fewer" : `Show all (${hiddenAgents.length})`}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="border-t border-line px-2 py-2">
        <LanesLink lanes={laneList} active={pathname === "/lanes"} onNavigate={onNavigate} />
        <Link
          to="/tasks"
          onClick={onNavigate}
          aria-current={pathname.endsWith("/tasks") ? "page" : undefined}
          className={cx(ROW, pathname.endsWith("/tasks") ? ACTIVE_ROW : IDLE_ROW)}
        >
          Tasks
        </Link>
        <Link
          to="/organization"
          onClick={onNavigate}
          aria-current={pathname === "/organization" ? "page" : undefined}
          className={cx(ROW, pathname === "/organization" ? ACTIVE_ROW : IDLE_ROW)}
        >
          Organization
        </Link>
        <Link
          to="/office"
          onClick={onNavigate}
          aria-current={pathname === "/office" ? "page" : undefined}
          className={cx(ROW, "justify-between", pathname === "/office" ? ACTIVE_ROW : IDLE_ROW)}
        >
          <span>Office</span>
          <span className="text-[11px] text-faint">2D</span>
        </Link>
        <Link
          to="/settings/devices"
          onClick={onNavigate}
          aria-current={pathname === "/settings/devices" ? "page" : undefined}
          className={cx(ROW, "justify-between", pathname === "/settings/devices" ? ACTIVE_ROW : IDLE_ROW)}
        >
          <span>Devices</span>
          <span className="text-[11px] text-faint">LAN</span>
        </Link>
        <div className="mt-1 flex items-center justify-between gap-2 px-2">
          <p className="flex items-center gap-1.5 text-[12px] text-muted" role="status">
            {status !== "open" && <span className={cx("h-1.5 w-1.5 rounded-full", status === "closed" ? "bg-danger" : "bg-warn motion-safe:animate-pulse")} aria-hidden />}
            {STATUS_LABEL[status]}
          </p>
          <ThemeButton />
        </div>
      </div>
    </div>
  )
}

const THEME_ICON_PROPS = {
  viewBox: "0 0 16 16",
  className: "h-4 w-4",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const

export function ThemeIcon({ choice }: { choice: ThemePreference }) {
  if (choice === "light") {
    return (
      <svg {...THEME_ICON_PROPS}>
        <circle cx="8" cy="8" r="3" />
        <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
      </svg>
    )
  }
  if (choice === "dark") {
    return (
      <svg {...THEME_ICON_PROPS}>
        <path d="M13.2 9.6A5.4 5.4 0 0 1 6.4 2.8a5.4 5.4 0 1 0 6.8 6.8Z" />
      </svg>
    )
  }
  return (
    <svg {...THEME_ICON_PROPS}>
      <rect x="2" y="3" width="12" height="8" rx="1.5" />
      <path d="M5.5 13.5h5M8 11v2.5" />
    </svg>
  )
}

// One icon button that cycles System, Light, Dark. The tooltip names the
// current choice and the next one.
function ThemeButton() {
  const theme = useTheme()
  const label = `Theme: ${THEME_LABEL[theme.preference]}. Switch to ${THEME_LABEL[nextTheme(theme.preference)]}.`
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          onClick={theme.cycle}
          aria-label={label}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink md:h-7 md:w-7"
        >
          <ThemeIcon choice={theme.preference} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="z-50 rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink shadow-md">
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

// The Lanes link in the footer: the worst lane health as a dot (shape and
// text come along for those who cannot tell colors apart) and the lane count.
function LanesLink({ lanes, active, onNavigate }: { lanes: Lane[]; active: boolean; onNavigate: (() => void) | undefined }) {
  useLanesShortcut()
  const summary = summarizeLanes(lanes)
  const meta = HEALTH_META[summary.health]
  return (
    <Link
      to="/lanes"
      onClick={onNavigate}
      title="Lanes (Alt+L)"
      aria-label={`Lane health: ${meta.label}, ${summary.total} lanes`}
      aria-current={active ? "page" : undefined}
      className={cx(ROW, active ? ACTIVE_ROW : IDLE_ROW)}
    >
      <span className={cx("h-2 w-2 shrink-0 rounded-full", healthDotClass(summary.health))} aria-hidden="true" />
      <span>Lanes</span>
      <span className="sr-only">{meta.label}</span>
      <span className="ml-auto text-[12px] tabular-nums text-faint">{summary.total}</span>
    </Link>
  )
}

// A project folds to one row that keeps its counts: unread messages and
// approvals waiting for the Director in its channels.
function ProjectGroup({
  project,
  channels,
  approvals,
  members,
  meId,
  pathname,
  collapsed,
  onToggle,
  onNavigate,
}: {
  project: Project
  channels: Channel[]
  approvals: Approval[]
  members: Member[]
  meId: string | undefined
  pathname: string
  collapsed: boolean
  onToggle: () => void
  onNavigate: (() => void) | undefined
}) {
  const counts = projectCounts(channels, approvals)
  const active = pathname === `/p/${project.handle}`
  const listId = `project-${project.handle}-channels`
  return (
    <div className="mb-2" data-project={project.handle}>
      <div className={cx(ROW, "gap-1 pl-0 pr-1", active ? ACTIVE_ROW : IDLE_ROW)}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-controls={listId}
          aria-label={`${collapsed ? "Expand" : "Collapse"} ${project.name}`}
          className="inline-flex h-10 w-8 shrink-0 items-center justify-center rounded text-faint hover:text-ink md:h-7 md:w-6"
        >
          <svg viewBox="0 0 12 12" className={cx("h-3 w-3 transition-transform duration-100 motion-reduce:transition-none", collapsed && "-rotate-90")} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 4.5 3 3 3-3" />
          </svg>
        </button>
        <Link
          to="/p/$handle"
          params={{ handle: project.handle }}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 font-medium text-ink md:min-h-7"
        >
          <span className="min-w-0 flex-1 truncate">{project.name}</span>
          {counts.waiting > 0 && (
            <span className={cx(BADGE, "bg-warn")} aria-label={`${counts.waiting} waiting for you`}>
              {counts.waiting}
            </span>
          )}
          {collapsed && <Unread count={counts.unread} />}
        </Link>
      </div>
      {!collapsed && (
        <ul id={listId} className="flex flex-col gap-px pl-3">
          {channels.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} pathname={pathname} onNavigate={onNavigate} members={members} meId={meId} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ChannelRow({
  channel,
  pathname,
  onNavigate,
  members,
  meId,
}: {
  channel: Channel
  pathname: string
  onNavigate: (() => void) | undefined
  members: Member[]
  meId: string | undefined
}) {
  const active = pathname === `/c/${channel.id}`
  // A channel with a team shows its faces; a channel with nobody else, a #.
  const team = channel.member_ids.filter((id) => id !== meId).length > 0
  return (
    <li>
      <Link
        to="/c/$channelId"
        params={{ channelId: channel.id }}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cx(ROW, rowClass(active, channel.unread))}
      >
        {team ? (
          <TeamIcon channel={channel} members={members} excludeId={meId} size={20} layout="cluster" className="shrink-0" />
        ) : (
          <span className="inline-flex w-5 justify-center text-faint">#</span>
        )}
        <span className="min-w-0 flex-1 truncate">{channel.name}</span>
        <Unread count={channel.unread} />
      </Link>
    </li>
  )
}

function Unread({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className={cx(BADGE, "bg-accent")} aria-label={`${count} unread`}>
      {count}
    </span>
  )
}

// One row per member. It links to the DM when there is one and opens it on
// click otherwise, so a member is never listed twice. A waiting agent opens
// the approval instead, because that is what needs the person.
function PeerRow({
  member,
  channel,
  pathname,
  now,
  desk,
  onNavigate,
  onOpen,
}: {
  member: Member
  channel: Channel | undefined
  pathname: string
  now: number
  desk?: DeskInfo | undefined
  onNavigate: (() => void) | undefined
  onOpen: (member: Member) => void
}) {
  const { openProfile } = useProfileNavigation()
  const waiting = desk?.state === "waiting_approval"
  const failed = desk?.state === "failed"
  const active = channel ? pathname === `/c/${channel.id}` : false
  const className = cx(
    ROW,
    "min-w-0 flex-1 text-left",
    member.kind === "agent" && "min-h-12 py-1 md:min-h-12",
    waiting ? "bg-warn-soft font-semibold text-warn" : failed ? "bg-danger-soft font-semibold text-danger" : rowClass(active, channel?.unread ?? 0),
  )
  const inner = (
    <>
      {member.kind === "agent" ? (
        <AgentFace member={member} desk={desk} />
      ) : (
        <span className={cx("h-2 w-2 shrink-0 rounded-full", PRESENCE[member.presence])} aria-label={member.presence} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{member.display_name}</span>
        {member.kind === "agent" && desk && <AgentActivity desk={desk} now={now} />}
      </span>
      {channel && <Unread count={channel.unread} />}
    </>
  )
  const approvalId = waiting ? desk?.pendingApproval?.id : undefined
  const waitChannel = waiting ? desk?.approvalChannelId ?? desk?.currentRun?.channel_id : undefined
  return (
    <li
      className={cx("group flex items-center gap-1 rounded-md", waiting && "bg-warn-soft", failed && "bg-danger-soft")}
      data-member={member.id}
      data-state={desk?.state}
      data-testid={member.kind === "agent" ? `agent-row-${member.id}` : undefined}
    >
      {approvalId ? (
        <Link
          to="/approvals"
          search={{ a: approvalId }}
          onClick={onNavigate}
          aria-label={`${member.display_name}, waiting on you`}
          data-testid={`agent-open-${member.id}`}
          className={className}
        >
          {inner}
        </Link>
      ) : waiting && waitChannel ? (
        <Link
          to="/c/$channelId"
          params={{ channelId: waitChannel }}
          onClick={onNavigate}
          aria-label={`${member.display_name}, waiting on you`}
          className={className}
        >
          {inner}
        </Link>
      ) : channel ? (
        <Link to="/c/$channelId" params={{ channelId: channel.id }} onClick={onNavigate} aria-current={active ? "page" : undefined} className={className}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={() => onOpen(member)} title={`Message ${member.display_name}`} className={className}>
          {inner}
        </button>
      )}
      <button type="button" onClick={() => openProfile(member.handle)} aria-label={`Profile: @${member.handle}`} title={`Profile: @${member.handle}`} className="shrink-0 rounded px-1 text-[11px] text-faint transition-opacity hover:bg-canvas hover:text-ink focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100">Profile</button>
    </li>
  )
}

function AgentFace({ member, desk }: { member: Member; desk: DeskInfo | undefined }) {
  const state = desk?.busyFor ? undefined : desk ? avatarForRun(desk.state) : undefined
  if (desk?.busyFor) {
    return (
      <span
        title={`Busy for @${desk.busyFor.handle}`}
        data-busy-for={desk.busyFor.handle}
        className="flex shrink-0 rounded-full"
        style={{
          boxShadow: `0 0 0 1.5px color-mix(in srgb, var(--color-agent-${(identityOf(member).slot % 6) + 1}) 35%, transparent)`,
        }}
      >
        <AgentAvatar member={member} size={20} state={state} decorative />
      </span>
    )
  }
  return <AgentAvatar member={member} size={20} state={state} decorative />
}

function AgentActivity({ desk, now }: { desk: DeskInfo; now: number }) {
  const live = desk.state === "working" || desk.state === "queued"
  const lines = useAgentOutputLines(live ? desk.currentRun?.id : undefined)
  const activity = liveActivityLine(desk, lines, now)
  const loud = desk.state === "waiting_approval" || desk.state === "failed"
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
      <span
        data-activity={desk.state}
        data-testid={`agent-activity-${desk.member.id}`}
        title={activity.title}
        className={cx("min-w-0 truncate text-[11px] font-normal", loud ? "text-current" : "text-muted")}
      >
        {activity.text}
      </span>
      <LaneLabel memberId={desk.member.id} lane={desk.lane} now={now} />
    </span>
  )
}

// Lane health is words, not a second status dot beside the run.
function LaneLabel({ memberId, lane, now }: { memberId: string; lane: Lane | undefined; now: number }) {
  if (!lane) return null
  const health: LaneHealth = lane.health
  const meta = HEALTH_META[health]
  const window = primaryWindow(lane)
  const age = formatAge(window?.measured_at, now)
  const title = `${lane.id}: ${meta.label}. ${LANE_MEANING[health]}`
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <span data-testid={`agent-lane-${memberId}`} data-lane-health={health} title={title} className="shrink-0 text-[10px] font-normal text-faint">
          Lane {meta.label.toLowerCase()}
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="z-50 max-w-56 rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink shadow-md">
          <p className="font-medium">{lane.id}</p>
          <p>
            {meta.label}. {LANE_MEANING[health]}
          </p>
          {lane.health_reason && <p>{lane.health_reason}</p>}
          <p className="text-muted">
            {window?.source ?? "unknown"}, {age}
          </p>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
