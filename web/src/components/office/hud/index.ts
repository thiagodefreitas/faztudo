// Wire ActivityFeed beneath either office view with members and onSelect. Keep one
// useReplay controller in the page and pass its t to the scene while active.
// Add SteerBox to the selected desk panel, MyDay near the office controls, and
// call useOfficeShortcuts once per page with the scene's selection callbacks.
export { ActivityFeed } from "./activity-feed"
export { Replay, useReplay } from "./replay"
export type { ReplayController, ReplaySpeed } from "./replay"
export { OfficeShortcutHelp, useOfficeShortcuts } from "./shortcuts"
export { SteerBox } from "./steer-box"
export { MyDay } from "./my-day"
export { feedEvents, myDayRows, replayDeskStates } from "./model"
export { OfficeHudControls, OfficeReplayBar, useOfficeHud } from "./frame"
export type { OfficeHud } from "./frame"
