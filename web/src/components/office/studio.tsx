import * as Dialog from "@radix-ui/react-dialog"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useSearch } from "@tanstack/react-router"
import { lazy, type ReactNode, Suspense, useMemo, useRef, useState } from "react"
import { api } from "../../api/client"
import { cx } from "../../lib/cx"
import { channelsOfProject, isAssigned } from "../../lib/projects"
import type { ThemeChoice } from "../../lib/theme"
import { useOpenDirect } from "../../state/direct"
import { qk } from "../../state/keys"
import { replaceById } from "../../state/merge"
import { useMe } from "../../state/queries"
import type { Approval, Channel, Department, ID, Lane, Member, Message, Run } from "../../types"
import { WorkspaceNav } from "../sidebar"
import { OfficeHudControls, OfficeReplayBar, SteerBox, useOfficeHud } from "./hud"
import { deriveOfficeDesks, type DeskInfo, STUDIO_WIDE, useOfficeDesks, useOfficeMedia, useReducedMotion } from "./state"
import { StudioWork, type StudioWorkView } from "./studio-work"

const OfficeTaskBuilder = lazy(() => import("../tasks/task-builder").then(({ TaskBuilder }) => ({ default: TaskBuilder })))

interface OfficeStudioSceneProps {
  scope: string
  playerId: ID | undefined
  channelIds: ReadonlySet<ID> | undefined
  workRail: ReactNode
  deskReturnFocus: HTMLElement | undefined
  desks: DeskInfo[]
  channels: Channel[]
  lanes: Lane[]
  departments: Department[]
  messages: Message[]
  runs: Run[]
  messageAuthors: ReadonlyMap<ID, ID>
  titles: ReadonlyMap<ID, string>
  now: number
  liveNow: number
  theme: ThemeChoice
  reducedMotion: boolean
  replaying: boolean
  selectedId: ID | null
  onSelectedChange: (id: ID | null) => void
  fitRequest: number
  selectRequest: { id: ID | null; nonce: number } | undefined
  renderDeskExtra: ((desk: DeskInfo) => ReactNode) | undefined
  onResolveApproval: (approval: Approval, option: string, commitMessage?: string) => Promise<void>
  onMessage: (member: Member) => void
}

function OfficeViewToggle({ mode, project }: { mode: "2d" | "3d"; project: string | undefined }) {
  const search = project ? { project } : {}
  return (
    <nav aria-label="Office view mode" className="ml-auto inline-flex items-center rounded-lg border border-line bg-sidebar p-0.5 text-[12px] sm:ml-0">
      <Link
        to="/office"
        search={search}
        aria-current={mode === "2d" ? "page" : undefined}
        className={cx(
          "rounded-md px-2.5 py-1 font-medium transition-colors",
          mode === "2d" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
        )}
      >
        2D
      </Link>
      <Link
        to="/office/3d"
        search={search}
        aria-current={mode === "3d" ? "page" : undefined}
        className={cx(
          "rounded-md px-2.5 py-1 font-medium transition-colors",
          mode === "3d" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
        )}
      >
        3D
      </Link>
    </nav>
  )
}

export function OfficeStudio({ mode, renderScene }: {
  mode: "2d" | "3d"
  renderScene: (props: OfficeStudioSceneProps) => ReactNode
}) {
  const me = useMe().data
  const { desks: workspaceDesks, channels, lanes, runs: workspaceRuns, approvals: workspaceApprovals, members: workspaceMembers, org, triggerMessages, messageAuthors, departments, isPending, now: liveNow, theme } =
    useOfficeDesks()
  const path = mode === "2d" ? "/office" : "/office/3d"
  const projectHandle = useSearch({ from: path, select: (search) => search.project })
  const navigate = useNavigate()
  const [taskOpen, setTaskOpen] = useState(false)
  const projects = org?.projects.filter((project) => !project.archived) ?? []
  const project = projects.find((item) => item.handle === projectHandle)
  const projectChannels = useMemo(() => project ? channelsOfProject(project, channels) : undefined, [project, channels])
  const channelIds = useMemo(() => projectChannels ? new Set(projectChannels.map(({ id }) => id)) : undefined, [projectChannels])
  const members = project
    ? workspaceMembers.filter((member) => member.kind === "human" || isAssigned(project, departments, member.handle))
    : workspaceMembers
  const liveRuns = channelIds ? workspaceRuns.filter((run) => channelIds.has(run.channel_id)) : workspaceRuns
  const approvals = channelIds ? workspaceApprovals.filter((approval) => channelIds.has(approval.channel_id)) : workspaceApprovals
  const liveDesks = project ? deriveOfficeDesks({ members, runs: liveRuns, approvals, lanes, triggerMessages, now: liveNow, theme }) : workspaceDesks
  const taskChannels = (projectChannels ?? channels).filter((channel) => channel.kind !== "direct")
  const [selectRequest, setSelectRequest] = useState<OfficeStudioSceneProps["selectRequest"]>()
  const selectionNonce = useRef(0)
  function locateDesk(id: ID | null) {
    setSelectRequest({ id, nonce: ++selectionNonce.current })
  }
  const hud = useOfficeHud({ desks: liveDesks, runs: liveRuns, approvals, members, lanes, triggerMessages, now: liveNow, theme, onSelect: locateDesk })
  const { desks, runs, now } = hud
  const reducedMotion = useReducedMotion()
  const openDirect = useOpenDirect()
  const qc = useQueryClient()
  const [navOpen, setNavOpen] = useState(false)
  const wide = useOfficeMedia(STUDIO_WIDE)
  const [railOpen, setRailOpen] = useState(false)
  const [previousWide, setPreviousWide] = useState(wide)
  if (previousWide !== wide) {
    setPreviousWide(wide)
    setRailOpen(false)
  }
  const [workView, setWorkView] = useState<StudioWorkView>("Work")
  const [deskOpener, setDeskOpener] = useState<{ id: ID; element: HTMLElement }>()
  const railTrigger = useRef<HTMLButtonElement>(null)
  const queuedRailDesk = useRef<ID | null>(null)

  function selectFromWork(id: ID) {
    if (!wide) {
      queuedRailDesk.current = id
      setRailOpen(false)
      return
    }
    const active = document.activeElement
    setDeskOpener(active instanceof HTMLElement && active.closest(".office-studio-rail-slot") ? { id, element: active } : undefined)
    hud.selectDesk(id)
  }

  function finishWorkDialog(event: Event) {
    const id = queuedRailDesk.current
    if (id === null) return
    queuedRailDesk.current = null
    event.preventDefault()
    if (railTrigger.current) setDeskOpener({ id, element: railTrigger.current })
    hud.selectDesk(id)
  }

  // Read on every render (the clock ticks it) so the Director's typing pose follows new messages.
  const cachedMessages: Message[] = []
  for (const ch of projectChannels ?? channels) {
    const msgs = qc.getQueryData<Message[]>(qk.messages(ch.id))
    if (!Array.isArray(msgs)) continue
    // In a replay only what had been said by then counts.
    cachedMessages.push(...(hud.replay.active ? msgs.filter((msg) => Date.parse(msg.created_at) <= now) : msgs))
  }

  async function handleResolveApproval(approval: Approval, option: string, commitMessage?: string) {
    const body = commitMessage ? { option, commit_message: commitMessage } : { option }
    const next = await api.resolveApproval(approval.id, body)
    qc.setQueryData<Approval[]>(qk.approvals, (list = []) => replaceById(list, next))
  }

  function handleMessage(member: Member) {
    void openDirect(member)
  }

  const work = !isPending && !hud.replay.active && (
    <StudioWork mode={mode} desks={desks} members={members} titles={triggerMessages} authors={messageAuthors} channelIds={channelIds} view={workView} onView={setWorkView} onSelect={selectFromWork} />
  )

  return (
    <section data-office-page="" className="office-studio office-studio-page flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="office-studio-header">
        <div className="office-studio-identity">
          <Dialog.Root open={navOpen} onOpenChange={setNavOpen}>
            <Dialog.Trigger className="office-studio-button" aria-label="Workspace navigation">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
                <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="2" />
                <path d="M6 2.25v11.5M3.3 5.2h1.2m-1.2 2.5h1.2" strokeLinecap="round" />
              </svg>
              <span className="hidden sm:inline">Workspace</span>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="office-studio-scrim" />
              <Dialog.Content className="office-studio office-studio-nav" aria-describedby={undefined}>
                <header className="office-studio-panel-heading">
                  <Dialog.Title>Workspace</Dialog.Title>
                  <Dialog.Close className="office-studio-button" aria-label="Close workspace navigation">×</Dialog.Close>
                </header>
                <WorkspaceNav onNavigate={() => setNavOpen(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <h1>Office</h1>
          {import.meta.env.VITE_USE_MOCK === "1" && <span className="office-studio-demo">Demo workspace</span>}
        </div>

        {!isPending && (
          <div className="office-studio-context">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-[12px] font-medium text-muted">
              Project
              <select
                className="office-studio-project"
                value={project?.handle ?? ""}
                onChange={(event) => {
                  const handle = event.target.value
                  void navigate({ to: path, search: handle ? { project: handle } : {}, replace: true })
                  setDeskOpener(undefined)
                  hud.selectDesk(null)
                  if (hud.replay.active) hud.replay.backToLive()
                }}
              >
                <option value="">All workspace</option>
                {projects.map((item) => <option key={item.handle} value={item.handle}>{item.name}</option>)}
              </select>
            </label>
            {project && <Link to="/p/$handle" params={{ handle: project.handle }} className="shrink-0 text-[12px] font-medium text-accent hover:underline">Project overview</Link>}
          </div>
        )}

        <div className="office-studio-actions">
          <OfficeViewToggle mode={mode} project={project?.handle} />
          {!isPending && !hud.replay.active && taskChannels.length > 0 && (
            <button type="button" onClick={() => setTaskOpen(true)} className="office-studio-button office-studio-primary">
              <span aria-hidden="true" className="text-[16px] leading-none">+</span>
              New task
            </button>
          )}
        </div>
      </header>

      <div className="office-studio-console">
        <OfficeHudControls hud={hud} workControl={!wide && work && (
          <Dialog.Root open={railOpen} onOpenChange={setRailOpen}>
            <Dialog.Trigger ref={railTrigger} className="office-studio-button office-studio-work-trigger">Live office</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="office-studio-scrim" />
              <Dialog.Content className="office-studio office-studio-work-dialog" aria-describedby={undefined} onCloseAutoFocus={finishWorkDialog}>
                <header className="office-studio-panel-heading">
                  <Dialog.Title>Live office</Dialog.Title>
                  <Dialog.Close className="office-studio-button" aria-label="Close live office">×</Dialog.Close>
                </header>
                {work}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        )} />
      </div>

      {isPending ? (
        <p className="p-4 text-[13px] text-muted">Loading office</p>
      ) : (
        <>
          <OfficeReplayBar hud={hud} />
          {renderScene({
            scope: project?.handle ?? "",
            playerId: me?.id,
            channelIds,
            workRail: wide && work ? (
              <aside aria-label="Live office" className="office-studio-rail">
                <header className="office-studio-panel-heading">
                  <h2>Live office</h2>
                  <span className="text-[12px] font-normal tabular-nums text-muted">{desks.length} {desks.length === 1 ? "desk" : "desks"}</span>
                </header>
                {work}
              </aside>
            ) : undefined,
            deskReturnFocus: deskOpener?.id === hud.selectedId ? deskOpener.element : undefined,
            desks,
            channels,
            lanes,
            departments,
            messages: cachedMessages,
            runs,
            messageAuthors,
            titles: triggerMessages,
            now,
            liveNow,
            theme,
            reducedMotion,
            replaying: hud.replay.active,
            selectedId: hud.selectedId,
            onSelectedChange: (id) => {
              setSelectRequest(undefined)
              if (id !== deskOpener?.id) setDeskOpener(undefined)
              hud.setSelectedId(id)
            },
            fitRequest: hud.fitRequest,
            selectRequest,
            renderDeskExtra: hud.replay.active ? undefined : (desk) => <SteerBox key={desk.member.id} desk={desk} channels={channels} />,
            onResolveApproval: handleResolveApproval,
            onMessage: handleMessage,
          })}
          {taskOpen && (
            <Suspense fallback={null}>
              <OfficeTaskBuilder open onOpenChange={setTaskOpen} channels={taskChannels} />
            </Suspense>
          )}
        </>
      )}
    </section>
  )
}
