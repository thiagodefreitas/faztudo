import { useSyncExternalStore } from "react"
import type { Channel, Member, StreamEvent } from "../types"
import { plainPreview } from "./inbox"
import { isDirect } from "./direct"

// Events older than this are replays from a reconnect, not news.
const FRESH_MS = 60_000

// Per-agent switches live in this browser, beside the other notify settings.
const AGENTS_KEY = "faztudo.notify.agents"

export interface AgentNotify {
  /** Off until this device opts in. */
  finishes: boolean
  /** On until this device opts out. */
  waits: boolean
}

const DEFAULT_AGENT_NOTIFY: AgentNotify = { finishes: false, waits: true }

interface StoredAgent {
  finishes?: boolean
  waits?: boolean
}

function readAgents(): Record<string, StoredAgent> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(AGENTS_KEY) ?? "null")
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: Record<string, StoredAgent> = {}
    for (const [id, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue
      const row = value as StoredAgent
      out[id] = {
        ...(row.finishes === true ? { finishes: true } : row.finishes === false ? { finishes: false } : {}),
        ...(row.waits === true ? { waits: true } : row.waits === false ? { waits: false } : {}),
      }
    }
    return out
  } catch {
    return {}
  }
}

let storedAgents = readAgents()
const agentSnapshots = new Map<string, AgentNotify>()
const agentListeners = new Set<() => void>()

function notifyAgentListeners(): void {
  for (const listener of agentListeners) listener()
}

function writeAgents(): void {
  try {
    localStorage.setItem(AGENTS_KEY, JSON.stringify(storedAgents))
  } catch {
    // Private mode or a full disk: the choice lasts until the page closes.
  }
  notifyAgentListeners()
}

// What this device wants to hear about one agent. A missing row is the default.
export function agentNotify(agentId: string): AgentNotify {
  const row = storedAgents[agentId]
  const finishes = row?.finishes === true
  const waits = row?.waits !== false
  const prev = agentSnapshots.get(agentId)
  if (prev && prev.finishes === finishes && prev.waits === waits) return prev
  const next = { finishes, waits }
  agentSnapshots.set(agentId, next)
  return next
}

export function setAgentNotify(agentId: string, patch: Partial<AgentNotify>): void {
  const prev = agentNotify(agentId)
  const next = { finishes: patch.finishes ?? prev.finishes, waits: patch.waits ?? prev.waits }
  storedAgents = { ...storedAgents, [agentId]: next }
  agentSnapshots.set(agentId, next)
  writeAgents()
}

export function useAgentNotify(agentId: string): AgentNotify {
  return useSyncExternalStore(
    (listener) => {
      agentListeners.add(listener)
      return () => agentListeners.delete(listener)
    },
    () => agentNotify(agentId),
    () => DEFAULT_AGENT_NOTIFY,
  )
}

// Test hook: re-read storage after a test changed it.
export function reloadAgentNotify(): void {
  storedAgents = readAgents()
  agentSnapshots.clear()
  notifyAgentListeners()
}

export interface NotifyContext {
  meId: string
  members: Member[]
  channels: Channel[]
  muted: ReadonlySet<string>
  now: number
  /** Per agent. Absent means waits stay on and finishes stay off. */
  agentPref?: (agentId: string) => AgentNotify
}

export interface NotifyItem {
  title: string
  body: string
  channelId: string
  /** Set for an approval, so a click opens it in the approvals inbox. */
  approvalId?: string
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function clip(value: string, max = 140): string {
  const plain = plainPreview(value)
  return plain.length > max ? `${plain.slice(0, max - 1)}...` : plain
}

function wants(ctx: NotifyContext, agentId: string, kind: keyof AgentNotify): boolean {
  if (!agentId) return kind === "waits"
  const pref = ctx.agentPref?.(agentId) ?? DEFAULT_AGENT_NOTIFY
  return pref[kind]
}

// Decides whether an event deserves a desktop notification: a message that
// mentions me (or any message in a direct chat), an approval waiting for me,
// a run that failed, or a finished run when this device asked to hear about
// that agent. Muted channels never notify. "Waits on me" is on per agent
// until turned off; "finishes" is off until turned on.
export function notificationFor(event: StreamEvent, ctx: NotifyContext): NotifyItem | null {
  const at = Date.parse(event.ts)
  if (!Number.isFinite(at) || ctx.now - at > FRESH_MS) return null
  const payload = record(event.payload)
  const channelId = text(payload.channel_id) || event.channel_id || ""
  if (!channelId || ctx.muted.has(channelId)) return null
  const channel = ctx.channels.find((item) => item.id === channelId)
  const nameOf = (id: string) => ctx.members.find((member) => member.id === id)?.display_name ?? "Someone"

  switch (event.type) {
    case "message.posted": {
      const author = text(payload.author_id)
      if (!author || author === ctx.meId) return null
      const mentions = Array.isArray(payload.mentions) ? payload.mentions : []
      const mentioned = mentions.includes(ctx.meId)
      const dm = channel ? isDirect(channel) : false
      if (!mentioned && !dm) return null
      const where = dm || !channel ? "" : ` in #${channel.name}`
      const body = clip(text(payload.body)) || "Sent a file"
      return { title: mentioned ? `${nameOf(author)} mentioned you${where}` : nameOf(author), body, channelId }
    }
    case "approval.requested": {
      if (payload.state !== "pending") return null
      const agentId = text(payload.requested_by)
      if (!wants(ctx, agentId, "waits")) return null
      const approvalId = text(payload.id)
      return {
        title: "Approval waiting",
        body: clip(text(payload.title)) || "An agent needs your decision",
        channelId,
        ...(approvalId ? { approvalId } : {}),
      }
    }
    case "run.updated": {
      const agentId = text(payload.agent_id)
      if (payload.state === "done") {
        if (!wants(ctx, agentId, "finishes")) return null
        return { title: `${nameOf(agentId)} finished a run`, body: "The run is done", channelId }
      }
      if (payload.state !== "failed") return null
      const reason = clip(text(payload.failure_reason))
      return { title: `${nameOf(agentId)} could not finish a run`, body: reason || "The run failed", channelId }
    }
    default:
      return null
  }
}
