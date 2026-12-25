import * as Dialog from "@radix-ui/react-dialog"
import { useEffect, useRef } from "react"
import type { ID } from "../../../types"
import { nextNeedsYou } from "../life"
import type { DeskInfo } from "../state"

export interface OfficeShortcutOptions {
  desks: readonly DeskInfo[]
  selectedId: ID | null
  onSelect: (id: ID | null) => void
  onFit: () => void
  onReplay: () => void
  onHelp: () => void
}

export function handleOfficeShortcut(event: KeyboardEvent, options: OfficeShortcutOptions): boolean {
  const target = event.target
  if (
    event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
    document.querySelector("[role='dialog']") ||
    (target instanceof HTMLElement && (
      target.isContentEditable ||
      (event.key === "Escape" && target.closest("[data-office-floor-map]")) ||
      Boolean(target.closest("input, textarea, select, [contenteditable='true']"))
    ))
  ) return false

  switch (event.key.toLowerCase()) {
    case "p": {
      const next = nextNeedsYou(options.desks, options.selectedId)
      if (!next) return false
      options.onSelect(next.member.id)
      break
    }
    case "f":
      options.onFit()
      break
    case "r":
      options.onReplay()
      break
    case "?":
      options.onHelp()
      break
    case "escape":
      if (options.selectedId === null) return false
      options.onSelect(null)
      break
    default:
      return false
  }
  event.preventDefault()
  return true
}

export function useOfficeShortcuts(options: OfficeShortcutOptions) {
  const latest = useRef(options)
  useEffect(() => { latest.current = options }, [options])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { handleOfficeShortcut(event, latest.current) }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])
}

export function OfficeShortcutHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Content
          aria-describedby="office-shortcut-description"
          data-testid="office-shortcut-help"
          className="fixed left-1/2 top-1/2 z-50 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-4 shadow-xl"
        >
          <Dialog.Title className="text-base font-semibold">Office shortcuts</Dialog.Title>
          <Dialog.Description id="office-shortcut-description" className="mt-1 text-[12px] text-muted">
            These work when you are not typing.
          </Dialog.Description>
          <dl className="mt-3 grid grid-cols-[3rem_1fr] gap-y-2 text-[13px]" data-testid="office-shortcut-list">
            <dt>P</dt><dd>Next desk that needs you</dd>
            <dt>F</dt><dd>Fit office</dd>
            <dt>R</dt><dd>Replay today</dd>
            <dt>?</dt><dd>Show shortcuts</dd>
            <dt>Esc</dt><dd>Clear desk selection</dd>
          </dl>
          <Dialog.Close className="mt-4 min-h-9 rounded px-3 text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
            Close
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
