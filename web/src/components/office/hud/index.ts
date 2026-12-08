// Wire ActivityFeed beneath either office view with members and onSelect. Keep one
// useReplay controller in the page and pass its t to the scene while active.
// Both office pages use the shared HUD controls, replay and activity feed.
export { ActivityFeed } from "./activity-feed"
export { Replay, useReplay } from "./replay"
export type { ReplayController, ReplaySpeed } from "./replay"
export { OfficeShortcutHelp, useOfficeShortcuts } from "./shortcuts"
export { SteerBox } from "./steer-box"
export { MyDay } from "./my-day"
export { feedEvents, myDayRows } from "./model"
export { OfficeHudControls, OfficeReplayBar, useOfficeHud } from "./frame"
export type { OfficeHud } from "./frame"
