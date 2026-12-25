// One HUD for both office pages: selection the feed and shortcuts can drive, the replay
// that rebuilds the whole office at a past moment, and the toolbar with replay, My day
// and the shortcut help. The page keeps its scene; this only decides what it is fed.
import * as Dialog from "@radix-ui/react-dialog"
import { type MouseEvent, type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import type { ThemeChoice } from "../../../lib/theme"
import type { Approval, ID, Lane, Member, Run } from "../../../types"
import { useApprovals } from "../../../state/queries"
import { desksNeedingAttention, nextNeedsYou, runsAt } from "../life"
import { type DeskInfo, deriveOfficeDesks } from "../state"
import { DeskPicker } from "./desk-picker"
import { MyDay } from "./my-day"
import { Replay, useReplay } from "./replay"
import { OfficeShortcutHelp, useOfficeShortcuts } from "./shortcuts"

export interface OfficeHudInput {
  desks: DeskInfo[]
  runs: Run[]
  approvals?: Approval[]
  members: Member[]
  lanes: Lane[]
  triggerMessages?: ReadonlyMap<ID, string>
  now: number
  theme: ThemeChoice
  // Called with every selection the shortcuts make, for a scene that is told, not controlled.
  onSelect?: (id: ID | null) => void
}

export function useOfficeHud({ desks: liveDesks, runs: liveRuns, approvals, members, lanes, triggerMessages, now, theme, onSelect }: OfficeHudInput) {
  const cachedApprovals = useApprovals().data
  const liveApprovals = approvals ?? cachedApprovals ?? []
  const replay = useReplay(liveRuns, now)
  const [selectedId, setSelectedId] = useState<ID | null>(null)
  const [fitRequest, setFitRequest] = useState(0)
  const [helpOpen, setHelpOpen] = useState(false)
  const [myDayOpen, setMyDayOpen] = useState(false)

  const t = replay.active ? replay.t : now
  const runs = useMemo(() => (replay.active ? runsAt(liveRuns, t) : liveRuns), [replay.active, liveRuns, t])
  // Approvals have no history, so the past office shows waits only through the runs.
  const desks = useMemo(
    () => (replay.active ? deriveOfficeDesks({ members, runs, approvals: [], lanes, triggerMessages, now: t, theme }) : liveDesks),
    [replay.active, members, runs, lanes, triggerMessages, t, theme, liveDesks],
  )

  function selectDesk(id: ID | null) {
    setSelectedId(id)
    onSelect?.(id)
  }

  useOfficeShortcuts({
    desks: replay.active ? [] : desks,
    selectedId,
    onSelect: selectDesk,
    onFit: () => setFitRequest((n) => n + 1),
    onReplay: () => (replay.active ? replay.backToLive() : replay.start()),
    onHelp: () => setHelpOpen(true),
  })

  return {
    replay,
    desks,
    runs,
    now: t,
    selectedId,
    setSelectedId,
    selectDesk,
    fitRequest,
    helpOpen,
    setHelpOpen,
    myDayOpen,
    setMyDayOpen,
    liveRuns,
    liveApprovals,
    members,
    liveNow: now,
  }
}

export type OfficeHud = ReturnType<typeof useOfficeHud>

let officeFullscreen = false

function releaseFullscreenOutsideOffice() {
  const path = window.location.pathname.replace(/\/$/, "")
  if (path === "/office" || path === "/office/3d" || !officeFullscreen) return
  officeFullscreen = false
  if (document.fullscreenElement === document.documentElement) {
    void document.exitFullscreen().catch(() => undefined)
  }
}

function subscribeFullscreen(listener: () => void) {
  function onChange() {
    if (!document.fullscreenElement) officeFullscreen = false
    listener()
  }
  document.addEventListener("fullscreenchange", onChange)
  return () => document.removeEventListener("fullscreenchange", onChange)
}

function OfficeExpandButton() {
  const expanded = useSyncExternalStore(
    subscribeFullscreen,
    () => document.fullscreenElement === document.documentElement,
    () => false,
  )
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => () => {
    queueMicrotask(releaseFullscreenOutsideOffice)
  }, [])
  if (typeof document === "undefined" || !document.fullscreenEnabled || unavailable) return null

  async function toggle(event: MouseEvent<HTMLButtonElement>) {
    if (!event.currentTarget.closest("[data-office-page]")) return
    try {
      if (expanded) await document.exitFullscreen()
      // Radix portals are mounted under body, so the document enters fullscreen.
      else {
        await document.documentElement.requestFullscreen()
        officeFullscreen = true
        releaseFullscreenOutsideOffice()
      }
    } catch {
      setUnavailable(true)
    }
  }

  const label = expanded ? "Exit full screen" : "Expand office"
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => void toggle(event)}
      className="flex min-h-8 min-w-8 items-center justify-center rounded-md border border-line bg-surface text-ink hover:bg-sidebar"
    >
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={expanded ? "M2 5h3V2m6 0v3h3m0 6h-3v3m-6 0v-3H2" : "M6 2H2v4m8-4h4v4m0 4v4h-4m-4 0H2v-4"} />
      </svg>
    </button>
  )
}

// The controls that sit in the page header: replay, My day and the shortcut help.
export function OfficeHudControls({ hud, workControl }: { hud: OfficeHud; workControl?: ReactNode }) {
  const needsAttention = hud.replay.active ? [] : desksNeedingAttention(hud.desks)
  return (
    <div data-testid="office-hud-controls" className="flex flex-wrap items-center gap-1.5 text-[12px]">
      <DeskPicker desks={hud.desks} onSelect={hud.selectDesk} />
      {needsAttention.length > 0 && (
        <button
          type="button"
          onClick={() => {
            const next = nextNeedsYou(hud.desks, hud.selectedId)
            if (next) hud.selectDesk(next.member.id)
          }}
          title="Next desk that needs you (P)"
          className="min-h-8 rounded-md border border-warn bg-warn-soft px-2.5 font-medium text-warn hover:bg-surface"
        >
          Needs you ({needsAttention.length})
        </button>
      )}
      {workControl && (
        <>
          {workControl}
          <span className="office-studio-console-break" aria-hidden="true" />
        </>
      )}
      {!hud.replay.active && (
        <button
          type="button"
          onClick={hud.replay.start}
          disabled={!hud.replay.bounds}
          title={hud.replay.bounds ? "Replay today (R)" : "No runs today yet"}
          className="min-h-8 rounded-md border border-line bg-surface px-2.5 text-ink hover:bg-sidebar disabled:text-faint"
        >
          Replay today
        </button>
      )}
      <Dialog.Root open={hud.myDayOpen} onOpenChange={hud.setMyDayOpen}>
        <Dialog.Trigger className="min-h-8 rounded-md border border-line bg-surface px-2.5 text-ink hover:bg-sidebar">
          My day
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/40" />
          <Dialog.Content className="fixed left-1/2 top-[12vh] z-50 max-h-[76vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-y-auto rounded-xl border border-line bg-surface p-4 shadow-lg">
            <Dialog.Title className="sr-only">My day</Dialog.Title>
            <Dialog.Description className="mb-3 text-[12px] text-muted">
              Today per agent, from the runs. Waiting on you is sorted first.
            </Dialog.Description>
            <MyDay runs={hud.liveRuns} approvals={hud.liveApprovals} members={hud.members} now={hud.liveNow} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <button
        type="button"
        onClick={() => hud.setHelpOpen(true)}
        aria-label="Office shortcuts"
        title="Office shortcuts (?)"
        className="min-h-8 min-w-8 rounded-md border border-line bg-surface px-2 font-mono text-muted hover:bg-sidebar hover:text-ink"
      >
        ?
      </button>
      <OfficeExpandButton />
      <OfficeShortcutHelp open={hud.helpOpen} onOpenChange={hud.setHelpOpen} />
    </div>
  )
}

// The replay bar, shown under the header only while a replay runs.
export function OfficeReplayBar({ hud }: { hud: OfficeHud }) {
  if (!hud.replay.active) return null
  return (
    <div className="shrink-0 px-3 pt-2">
      <Replay runs={hud.liveRuns} replay={hud.replay} />
    </div>
  )
}
