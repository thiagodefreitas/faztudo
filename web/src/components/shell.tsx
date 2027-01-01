import { Outlet, useRouterState } from "@tanstack/react-router"
import { cx } from "../lib/cx"
import { useLiveStream } from "../state/live"
import { BottomTabs, showTabs } from "./bottom-tabs"
import { LaneGauges } from "./lane-gauges"
import { Notifier } from "./notifier"
import { CommandPalette } from "./palette"
import { SearchDialog } from "./search-dialog"
import { Sidebar } from "./sidebar"
import { PwaStatus } from "./pwa-status"
import { ProfileSheet } from "./profile/profile-sheet"

function LiveStreamBridge() {
  useLiveStream()
  return null
}

export function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const officePath = pathname.replace(/\/$/, "")
  const officeStudio = officePath === "/office" || officePath === "/office/3d"
  const channelChat = pathname.startsWith("/c/")
  const standalone = pathname === "/login" || pathname === "/pair"
  if (standalone) {
    return <Outlet />
  }
  return (
    <div className={cx("flex h-full min-h-0 bg-canvas text-ink", officeStudio && "office-studio", channelChat && "workspace-chat")}>
      <LiveStreamBridge />
      {!officeStudio && <Sidebar />}
      <CommandPalette />
      <ProfileSheet />
      <SearchDialog />
      <Notifier />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <LaneGauges />
        <Outlet />
        <PwaStatus />
        {showTabs(pathname) && <BottomTabs pathname={pathname} />}
      </div>
    </div>
  )
}

