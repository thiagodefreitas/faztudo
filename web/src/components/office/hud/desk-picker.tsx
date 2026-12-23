import * as Dialog from "@radix-ui/react-dialog"
import { useRef, useState } from "react"
import type { ID } from "../../../types"
import { AgentAvatar } from "../../agent-avatar"
import { avatarState } from "../avatar"
import { DeskStateBadge } from "../desk"
import type { DeskInfo } from "../state"

export function DeskPicker({
  desks,
  onSelect,
}: {
  desks: readonly DeskInfo[]
  onSelect: (id: ID) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const picked = useRef(false)
  const search = query.trim().replace(/^@/, "").toLowerCase()
  const matches = desks.filter(({ member }) =>
    member.display_name.toLowerCase().includes(search) || member.handle.toLowerCase().includes(search),
  )
  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) setQuery("")
  }
  function choose(id: ID) {
    picked.current = true
    onSelect(id)
    changeOpen(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger
        data-office-desk-picker=""
        disabled={desks.length === 0}
        className="min-h-8 rounded-md border border-line bg-surface px-2.5 text-ink hover:bg-sidebar disabled:text-faint"
      >
        Find a desk
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/40" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            if (!picked.current) return
            picked.current = false
            event.preventDefault()
          }}
          className="fixed left-1/2 top-[10dvh] z-50 flex max-h-[80dvh] w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-xl"
        >
          <Dialog.Title className="text-[15px] font-semibold text-ink">Find a desk</Dialog.Title>
          <Dialog.Description className="sr-only">Search by name or handle. If one desk matches, press Enter to open its details.</Dialog.Description>
          <input
            type="search"
            aria-label="Search desks"
            placeholder="Name or @handle"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              const match = matches[0]
              if (event.key !== "Enter" || event.nativeEvent.isComposing || matches.length !== 1 || !match) return
              event.preventDefault()
              choose(match.member.id)
            }}
            className="min-h-10 rounded-md border border-line bg-canvas px-3 text-[14px] text-ink focus-visible:outline-2 focus-visible:outline-accent"
          />
          {matches.length === 0 ? (
            <p role="status" className="py-2 text-[13px] text-muted">No desks match your search.</p>
          ) : (
            <ul className="min-h-0 space-y-1 overflow-y-auto">
              {matches.map((desk) => (
                <li key={desk.member.id}>
                  <button
                    type="button"
                    onClick={() => choose(desk.member.id)}
                    className="flex min-h-11 w-full items-center gap-2 rounded-md p-2 text-left hover:bg-sidebar focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  >
                    <AgentAvatar member={desk.member} state={avatarState(desk.state)} size={28} decorative />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                      {desk.member.display_name || desk.member.handle}
                      <span className="font-normal text-muted"> @{desk.member.handle}</span>
                    </span>
                    <DeskStateBadge state={desk.state} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Dialog.Close className="min-h-9 self-end rounded-md px-3 text-[13px] text-accent hover:bg-accent-soft">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
