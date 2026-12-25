// Types mirror docs/api.md. Response envelopes that the page does not
// specify are named here and listed in LANE_NOTES.md.

export type ID = string

export type MemberKind = "human" | "agent"
export type Presence = "online" | "idle" | "busy" | "offline"

export interface AgentInfo {
  lanes: string[]
  role?: string
  description?: string
  mode?: RunMode
  /** Receives messages nobody is addressed in, in channels that opted in. */
  chief_of_staff?: boolean
}

export interface Member {
  id: ID
  kind: MemberKind
  handle: string
  display_name: string
  avatar?: string
  agent?: AgentInfo
  presence: Presence
}

export type ChannelKind = "team" | "department" | "project" | "agent" | "direct"
export type Visibility = "public" | "private" | "direct"

export interface Channel {
  id: ID
  name: string
  kind: ChannelKind
  visibility: Visibility
  topic?: string
  repo_path?: string
  test_command?: string
  default_agent_id?: ID
  /** Persona handle to preferred lane id, set with /lane <persona> <lane>. */
  lane_overrides?: Record<string, string>
  member_ids: ID[]
  unread: number
  last_seq?: number
}

/** An uploaded file, addressed by the SHA-256 of its content. */
export interface Attachment {
  id: string
  name: string
  /** Sniffed by the server from the bytes. */
  content_type: string
  size: number
}

export interface Message {
  id: ID
  channel_id: ID
  thread_id?: ID
  author_id: ID
  body: string
  mentions: ID[]
  options?: string[]
  attachments?: Attachment[]
  run_id?: ID
  /** Set when an agent handed work to another agent with the delegate tool. */
  handoff?: Handoff
  /** Handle of the routine that posted this message. */
  routine?: string
  /** Id of the task whose start posted this message. */
  task?: ID
  /** Set on the digest that starts the collect run for that delegating run. */
  collect_for_run_id?: ID
  created_at: string
  edited_at?: string
  reply_count?: number
}

export type TaskStatus = "todo" | "running" | "review" | "done" | "failed" | "cancelled"

/** A directive for one agent. Runs and the approval report back to it. */
export interface Task {
  id: ID
  channel_id: ID
  title: string
  body?: string
  /** The handle of the agent it is for. */
  assignee: string
  lane?: string
  mode: RunMode
  scope: string[]
  checks: string[]
  acceptance: string[]
  status: TaskStatus
  /** Sorts the Todo column. */
  order: number
  message_id?: ID
  run_ids: ID[]
  approval_id?: ID
  created_by: ID
  created_at: string
  updated_at: string
  dismissed_at?: string
  dismissed_by?: ID
}

/** What the task builder sends. start also runs it at once. */
export interface TaskInput {
  channel_id: ID
  title: string
  body?: string
  assignee: string
  lane?: string
  mode: RunMode
  scope: string[]
  checks: string[]
  acceptance: string[]
  start?: boolean
}

export type TaskPatch = Partial<Omit<TaskInput, "channel_id" | "start">> & { order?: number }

export interface Handoff {
  request_id: ID
  from: string
  to: string
  /** 1 for the first handoff of a request, 2 for a lead splitting it. */
  depth: number
}

export interface Pin {
  channel_id: ID
  message_id: ID
  pinned_by: ID
  pinned_at: string
  message: Message
}

/** A search result. In snippet each match sits between U+0001 and U+0002. */
export interface SearchHit {
  message: Message
  snippet: string
}

export type RunState =
  | "queued"
  | "running"
  | "waiting_approval"
  | "verifying"
  | "done"
  | "failed"
  | "cancelled"

export type RunMode = "read" | "write"
export type FailureClass = "transient" | "semantic" | "unknown"

export interface Verification {
  ok: boolean
  detail: string
}

export interface DiffStat {
  files: number
  insertions: number
  deletions: number
}

export interface Run {
  id: ID
  /** For a decided write run: merge, keep or discard. */
  approval_option?: string
  channel_id: ID
  trigger_message_id: ID
  /** Thread of the trigger message; absent for a root or for a run recorded before it was kept. */
  thread_id?: ID
  /** True when the trigger message handed work over with the delegate tool. */
  handoff?: boolean
  agent_id: ID
  base_commit?: string
  lane_id: string
  mode: RunMode
  state: RunState
  worktree?: string
  started_at?: string
  ended_at?: string
  exit_code?: number
  failure_class?: FailureClass
  failure_reason?: string
  dismissed_at?: string
  dismissed_by?: ID
  /** The failed run this one retried on the next lane. */
  retry_of?: ID
  verification?: Verification
  diff_stat?: DiffStat
  /** What the CLI's own log says this run used. Absent means unknown. */
  tokens?: RunTokens
  /** Estimate from the lane's configured prices. Never billing. */
  cost_usd?: number
}

export interface CompareCandidate {
  lane_id: string
  run?: Run
  output_tail?: string[]
}

export interface CompareGroup {
  id: ID
  channel_id: ID
  message_id: ID
  agent_id: ID
  candidates: [CompareCandidate, CompareCandidate]
  decision?: "merge_a" | "merge_b" | "discard_both" | "combine"
  winner_lane?: string
}

/** Cached input is not part of `input`. */
export interface RunTokens {
  input: number
  output: number
  cache_read: number
  cache_write: number
  /** CLI total when it does not report an input/output split. */
  total_only?: number
}

export type ApprovalStyle = "primary" | "danger"

export interface ApprovalOption {
  key: string
  label: string
  style?: ApprovalStyle
}

export type ApprovalState = "pending" | "resolved" | "expired"

export interface ApprovalResolution {
  option: string
  by: ID
  at: string
  note?: string
}

export interface Approval {
  id: ID
  run_id?: ID
  channel_id: ID
  requested_by: ID
  title: string
  detail: string
  commit_message?: string
  options: ApprovalOption[]
  state: ApprovalState
  resolution?: ApprovalResolution
  signal_draft?: { conversation: string; message_id: ID; text: string; recipients: string; attachments?: Attachment[] }
}

export interface BridgeBinding {
  conversation: string
  recipients: string
  outbound_agents: "send" | "draft" | "off"
}

export interface ApprovalRule {
  id: ID
  channel_id: ID
  persona: string
  paths: string[]
  max_lines: number
  created_by: ID
  created_at: string
}

export type ApprovalRuleInput = Pick<ApprovalRule, "channel_id" | "persona" | "paths" | "max_lines">

export type LaneHealth = "available" | "conserve" | "exhausted" | "unavailable" | "unknown"
export type LaneCLI = "claude" | "codex" | "grok" | "kimi" | "agy" | "opencode" | "custom"
export type CostClass = "premium" | "standard" | "cheap" | "local"
export type WindowName = "5h" | "day" | "week" | "month"
export type UsageSource = "cli-log" | "probe" | "error" | "manual" | "unknown"

export interface LaneWindow {
  name: WindowName
  used_pct?: number
  tokens?: number
  resets_at?: string
  source: UsageSource
  measured_at?: string
}

export interface LaneError {
  class: string
  message: string
  at: string
}

export interface Lane {
  id: string
  cli: LaneCLI
  model?: string
  cost_class: CostClass
  capacity: number
  running: number
  health: LaneHealth
  health_reason?: string
  windows: LaneWindow[]
  runs_today: number
  runs_date?: string
  tokens_last_hour?: number
  cost_today_usd?: number
  alerted?: boolean
  last_error?: LaneError
}

export interface LaneUsageReading {
  lane_id: string
  window: LaneWindow
  read_at: string
}

export interface OutputLine {
  seq: number
  stream: "stdout" | "stderr"
  text: string
}

export interface RunOutputPayload extends OutputLine {
  run_id: ID
}

export interface OutputPage {
  lines: OutputLine[]
}

export interface PromptSpan {
  offset: number
  bytes: number
}

export interface PromptSection {
  name: string
  bytes: number
  spans: PromptSpan[]
}

export interface RunPrompt {
  run_id: ID
  prompt: string
  sections: PromptSection[]
}

export interface DiffPage {
  diff: string
}

export interface ThreadPage {
  root: Message
  replies: Message[]
}

export interface Health {
  ok: boolean
  version: string
}

export interface ReadResult {
  ok: boolean
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
  }
}

export type EventType =
  | "message.posted"
  | "message.edited"
  | "message.pinned"
  | "message.unpinned"
  | "channel.created"
  | "channel.updated"
  | "member.updated"
  | "presence.changed"
  | "run.created"
  | "run.updated"
  | "run.output"
  | "approval.requested"
  | "approval.resolved"
  | "compare.started"
  | "compare.decided"
  | "lane.updated"
  | "lane.switched"
  | "department.updated"
  | "project.updated"
  | "routine.updated"
  | "routine.removed"
  | "lesson.added"
  | "lesson.updated"
  | "lesson.removed"
  | "routine.cursor"
  | "task.created"
  | "task.updated"
  | "suggestion.created"
  | "suggestion.resolved"
  | "handoff.created"
  | "notice"

export interface StreamEvent<T = unknown> {
  seq: number
  id: ID
  version: number
  type: EventType | (string & {})
  actor: string
  channel_id?: ID
  ts: string
  payload: T
}

export interface ChannelCreate {
  name: string
  kind: ChannelKind
  visibility: Visibility
  topic?: string
  repo_path?: string
  member_ids?: ID[]
  project_handle?: string
  default_agent_id?: ID
}

export interface ChannelPatch {
  name?: string
  topic?: string
  repo_path?: string
  test_command?: string
  default_agent_id?: ID
  member_ids?: ID[]
}

export interface AttachmentRef {
  id: string
  name: string
}

export interface MessageCreate {
  body: string
  attachments?: AttachmentRef[]
  thread_id?: ID
  idempotency_key?: string
}

export interface ReadCursor {
  seq: number
}

export interface RetryBody {
  lane_id?: string
}

export interface ResolveBody {
  option: string
  note?: string
  commit_message?: string
  text?: string
}

export interface LanePatch {
  capacity?: number
  health_override?: LaneHealth
  manual_window?: {
    name: WindowName
    used_pct?: number
    resets_at?: string
  }
}

// A button on a notice: "assign" lets the Director put `agent` (a handle)
// into `project` (a handle).
export type NoticeAction =
  | { kind: "assign"; label: string; project: string; agent: string }
  | { kind: "approval_rule_remove"; label: string; rule_id: ID }

export interface NoticeItem {
  id: ID
  channel_id?: ID
  ts: string
  level: "info" | "warn" | "error"
  text: string
  action?: NoticeAction
  /** The run a lane notice is about, so its card can say why the lane was picked. */
  run_id?: ID
}

/** The rolling summary of a channel (GET /lanes/channel-summary/{id}). */
export interface ChannelSummary {
  channel_id: ID
  lane_id?: string
  text: string
  through_message_id?: ID
  updated_at?: string
}

export interface Department {
  handle: string
  display_name: string
  lead?: string
  members: string[]
}

export interface Project {
  handle: string
  name: string
  archived?: boolean
  repo_path?: string
  lead?: string
  channels: string[]
  departments: string[]
  specialists: string[]
}

export interface Org {
  director_id: ID
  departments: Department[]
  projects: Project[]
}

export interface Computer {
  id: string
  state: "off" | "idle" | "running" | "full"
  disk_bytes: number
  disk_soft_max: number
  last_reset?: string
}

export type RoutineStatus = "ok" | "failed" | "skipped"

export interface RoutineResult {
  at: string
  status: RoutineStatus
  detail?: string
  run_id?: ID
}

/** A prompt that runs on a schedule (cron) or when a human posts in a channel. */
export interface Routine {
  handle: string
  name: string
  prompt: string
  persona: string
  channel: string
  schedule?: string
  trigger?: "message" | "ci_failed" | "issue_opened" | "pr_opened"
  template?: "debrief" | "scout"
  enabled: boolean
  /** "config" for a routine in lanes.toml, "app" for one made in the app; only an app routine can be deleted. */
  source: RoutineSource
  created_by?: ID
  created_at?: string
  next_run?: string
  last?: RoutineResult
  last_poll?: string
  repo?: string
}

export type RoutineSource = "config" | "app"

/** A short correction the Director teaches a persona; every later run of that persona sees it. */
export interface Lesson {
  id: ID
  persona: string
  /** Empty applies in every channel. */
  channel_id: ID | ""
  text: string
  source_message_id: ID | ""
  created_by: ID
  created_at: string
  updated_at: string
}

/** POST /lessons. The persona is an agent handle. */
export interface LessonCreate {
  persona: string
  text: string
  channel_id?: ID
  source_message_id?: ID
}

/** PATCH /lessons/{id}. An empty channel_id makes the lesson global. */
export interface LessonPatch {
  text?: string
  channel_id?: ID | ""
}

export type SuggestionState = "open" | "accepted" | "dismissed"

/** Something a scout run found. It changes nothing until the Director makes a task of it or dismisses it. */
export interface Suggestion {
  id: ID
  channel_id: ID
  /** The handle of the agent that filed it. */
  persona: string
  run_id?: ID
  title: string
  /** Markdown, up to 2000 characters. */
  detail: string
  /** Links or file:line references. */
  evidence: string[]
  state: SuggestionState
  created_at: string
  resolved_by?: ID
  resolved_at?: string
  /** Set once accepted: the task it became. */
  task_id?: ID
  /** Set when dismissed with a reason. */
  reason?: string
}

/** POST /routines. The persona is an agent handle and the channel a channel name. */
export interface RoutineCreate {
  name: string
  prompt: string
  persona: string
  channel: string
  schedule?: string
  trigger?: "message" | "ci_failed" | "issue_opened" | "pr_opened"
}

export type AssignKind = "department" | "specialist"

/** POST /projects. Channels are names; lead, departments and specialists are handles. */
export interface ProjectCreate {
  handle: string
  name?: string
  repo_path?: string
  lead?: string
  channels?: string[]
  reserve_channels?: string[]
  departments?: string[]
  specialists?: string[]
}

/** PATCH /projects/{handle}. Assignments change through assign and unassign. */
export interface ProjectPatch {
  name?: string
  repo_path?: string
  lead?: string
  channels?: string[]
  reserve_channels?: string[]
  archived?: boolean
}

export interface AssignBody {
  kind: AssignKind
  handle: string
}

export interface Device {
  id: ID
  device_name: string
  user_agent: string
  created_at: string
  last_seen_at: string
  current?: boolean
  ok?: boolean
}

export interface LoginBody {
  password: string
  device_name?: string
}

export interface PairBody {
  token: string
  device_name: string
}

export interface PairingTicket {
  token: string
  url: string
  qr_svg: string
  ca_fingerprint: string
  ca_http_url?: string
  expires_at: string
}

export interface CAInfo {
  ca_fingerprint: string
  ca_http_url?: string
  lan_urls?: string[]
}

export const WORKSPACE_NAME = "faztudo"
