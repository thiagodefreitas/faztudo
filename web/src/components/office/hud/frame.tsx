// One HUD for both office pages: selection the feed and shortcuts can drive, the replay
// that rebuilds the whole office at a past moment, and the toolbar with replay, My day
// and the shortcut help. The page keeps its scene; this only decides what it is fed.
import * as Dialog from "@radix-ui/react-dialog"
import { useMemo, useState } from "react"
import type { ThemeChoice } from "../../../lib/theme"
import type { Approval, ID, Lane, Member, Run } from "../../../types"
import { useApprovals } from "../../../state/queries"
import { runsAt } from "../life"
import { type DeskInfo, deriveOfficeDesks } from "../state"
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

  useOfficeShortcuts({
    desks,
    selectedId,
    onSelect: (id) => {
      setSelectedId(id)
      onSelect?.(id)
    },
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

// The controls that sit in the page header: replay, My day and the shortcut help.
export function OfficeHudControls({ hud }: { hud: OfficeHud }) {
  return (
    <div data-testid="office-hud-controls" className="flex items-center gap-1.5 text-[12px]">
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
      <OfficeShortcutHelp open={hud.helpOpen} onOpenChange={hud.setHelpOpen} />
    </div>
  )
}

// The replay bar, shown under the header only while a replay runs.
export function OfficeReplayBar({ hud }: { hud: OfficeHud }) {
  if (!hud.replay.active) return null
  return (
    <div className="px-3 pt-2">
      <Replay runs={hud.liveRuns} replay={hud.replay} />
    </div>
  )
}
