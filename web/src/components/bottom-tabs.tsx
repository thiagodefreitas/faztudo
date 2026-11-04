import * as Menu from "@radix-ui/react-dropdown-menu"
import { useQueries } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { api } from "../api/client"
import { questionsWaiting } from "../lib/approval-inbox"
import { cx } from "../lib/cx"
import { pendingApprovals } from "../lib/projects"
import { THEME_LABEL, nextTheme, useTheme } from "../lib/theme"
import { qk } from "../state/keys"
import { useAllMessages, useApprovals, useChannels, useMembers, useOrg, useRuns } from "../state/queries"
import type { Message } from "../types"
import { ThemeIcon } from "./sidebar"

const TAB = "relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 pt-0.5 text-[11px] font-medium transition-colors"
const ITEM = "flex min-h-10 cursor-default items-center gap-2 rounded px-2 text-[13px] text-ink outline-none data-[highlighted]:bg-accent-soft"

const ICON = {
  viewBox: "0 0 20 20",
  className: "h-5 w-5",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const

const ICONS: Record<"needs" | "chats" | "projects" | "office" | "more", ReactNode> = {
  needs: (
    <svg {...ICON}>
      <path d="M10 3.5 17 16H3L10 3.5Z" />
      <path d="M10 8v3.5M10 14v.2" />
    </svg>
  ),
  chats: (
    <svg {...ICON}>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5Z" />
    </svg>
  ),
  projects: (
    <svg {...ICON}>
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H8l1.5 1.8h6A1.5 1.5 0 0 1 17 8.3v6.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5Z" />
    </svg>
  ),
  office: (
    <svg {...ICON}>
      <rect x="4" y="3.5" width="12" height="13" rx="1.5" />
      <path d="M7.5 7h1M11.5 7h1M7.5 10h1M11.5 10h1M8.5 16.5v-3h3v3" />
    </svg>
  ),
  more: (
    <svg {...ICON}>
      <circle cx="5" cy="10" r="1" />
      <circle cx="10" cy="10" r="1" />
      <circle cx="15" cy="10" r="1" />
    </svg>
  ),
}

/** Needs you, Chats, Projects and Office are tabs on the phone. */
export function tabOf(pathname: string): "needs" | "chats" | "projects" | "office" | null {
  if (pathname === "/" || pathname === "/approvals") return "needs"
  if (pathname.startsWith("/c/")) return "chats"
  if (pathname === "/p" || pathname.startsWith("/p/")) return "projects"
  if (pathname.startsWith("/office")) return "office"
  return null
}

/**
 * The phone's bottom bar. A channel hides it so the composer keeps the bottom
 * edge; the channel header has its own back button.
 */
export function showTabs(pathname: string): boolean {
  return !pathname.startsWith("/c/") && pathname !== "/login" && pathname !== "/pair"
}

// The current tab gets a short bar on top as well as the accent color.
function Mark({ on }: { on: boolean }) {
  return on ? <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent" aria-hidden="true" /> : null
}

export function BottomTabs({ pathname }: { pathname: string }) {
  const theme = useTheme()
  const approvals = useApprovals()
  const channels = useChannels()
  const members = useMembers()
  const org = useOrg()
  const runs = useRuns()
  const channelList = channels.data ?? []
  const messages = useAllMessages(channelList.map((channel) => channel.id))
  const withOptions = messages.filter((message) => message.options?.length && !message.thread_id)
  const threads = useQueries({
    queries: withOptions.filter((message) => (message.reply_count ?? 0) > 0)
      .map((message) => ({ queryKey: qk.thread(message.id), queryFn: () => api.thread(message.id) })),
  })
  const replies = new Map<string, Message[]>()
  for (const thread of threads) if (thread.data) replies.set(thread.data.root.id, thread.data.replies)
  const questions = questionsWaiting(withOptions, replies, channelList, org.data?.projects ?? [], members.data ?? [])
  const retried = new Set((runs.data ?? []).map((run) => run.retry_of).filter(Boolean))
  const failed = (runs.data ?? []).filter((run) => run.state === "failed" && !retried.has(run.id))
  const count = pendingApprovals(approvals.data ?? []).length + questions.length + failed.length
  const active = tabOf(pathname)
  const tab = (name: "needs" | "chats" | "projects" | "office") => cx(TAB, active === name ? "text-accent" : "text-muted")
  return (
    <nav aria-label="Main" className="flex shrink-0 border-t border-line bg-surface md:hidden">
      <Link to="/" className={tab("needs")} aria-current={active === "needs" ? "page" : undefined} data-testid="needs-tab">
        <Mark on={active === "needs"} />
        {ICONS.needs}
        Needs you
        {count > 0 && (
          <span
            className="absolute left-1/2 top-1 ml-2 min-w-4 rounded-full bg-warn px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-canvas"
            aria-label={`${count} waiting for you`}
          >
            {count}
          </span>
        )}
      </Link>
      <a href="/#chats" className={tab("chats")} aria-current={active === "chats" ? "page" : undefined}>
        <Mark on={active === "chats"} />
        {ICONS.chats}
        Chats
      </a>
      <Link to="/p" className={tab("projects")} aria-current={active === "projects" ? "page" : undefined}>
        <Mark on={active === "projects"} />
        {ICONS.projects}
        Projects
      </Link>
      <Link to="/office" className={tab("office")} aria-current={active === "office" ? "page" : undefined}>
        <Mark on={active === "office"} />
        {ICONS.office}
        Office
      </Link>
      <Menu.Root>
        <Menu.Trigger className={cx(TAB, active === null ? "text-accent" : "text-muted")}>
          <Mark on={active === null} />
          {ICONS.more}
          More
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" side="top" sideOffset={6} className="z-50 min-w-44 rounded-md border border-line bg-surface p-1 shadow-lg">
            <Menu.Item asChild>
              <Link to="/lanes" className={ITEM}>
                Lanes
              </Link>
            </Menu.Item>
            <Menu.Item asChild>
              <Link to="/tasks" className={ITEM}>
                Tasks
              </Link>
            </Menu.Item>
            <Menu.Item asChild>
              <Link to="/organization" className={ITEM}>
                Organization
              </Link>
            </Menu.Item>
            <Menu.Item asChild>
              <Link to="/routines" className={ITEM}>
                Routines
              </Link>
            </Menu.Item>
            <Menu.Item asChild>
              <Link to="/settings/devices" className={ITEM}>
                Devices
              </Link>
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Item
              onSelect={(event) => {
                // Keep the menu open so System, Light and Dark can be tried in turn.
                event.preventDefault()
                theme.cycle()
              }}
              aria-label={`Theme: ${THEME_LABEL[theme.preference]}. Switch to ${THEME_LABEL[nextTheme(theme.preference)]}.`}
              className={ITEM}
            >
              <ThemeIcon choice={theme.preference} />
              <span>Theme: {THEME_LABEL[theme.preference]}</span>
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </nav>
  )
}
