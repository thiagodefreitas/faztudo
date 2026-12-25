import { useState } from "react"
import { api } from "../../../api/client"
import { ulid } from "../../../lib/id"
import { useOutput } from "../../../state/queries"
import type { Channel } from "../../../types"
import { activityOf, ACTIVITY_LABEL } from "../life"
import type { DeskInfo } from "../state"

export function steerMessageBody(handle: string, text: string): string {
  return `@${handle} ${text.trim()}`
}

export function SteerBox({ desk, channels }: { desk: DeskInfo; channels: readonly Channel[] }) {
  const run = desk.currentRun
  const active = run && ["queued", "running", "verifying", "waiting_approval"].includes(run.state) ? run : null
  const channel = active && channels.find((item) => item.id === active.channel_id)
  const output = useOutput(active?.id ?? "", Boolean(active))
  const activity = activityOf(output.data?.map((line) => line.text))
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState("")
  const disabledReason = !active ? "No current run" : !channel ? "Run channel unavailable" : undefined

  async function send() {
    const body = text.trim()
    if (!body || !active || !channel || sending) return
    setSending(true)
    setStatus("")
    try {
      await api.postMessage(channel.id, {
        body: steerMessageBody(desk.member.handle, body),
        ...(active.thread_id ? { thread_id: active.thread_id } : {}),
        idempotency_key: ulid(),
      })
      setText("")
      setStatus("Follow-up posted")
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Send failed")
    } finally {
      setSending(false)
    }
  }

  return (
    <section aria-label={`Follow-up for ${desk.member.display_name}`} data-testid="office-steer-box" className="rounded-lg border border-line bg-surface p-3 text-[12px]">
      <h3 className="font-semibold text-ink">Follow up in {channel ? `#${channel.name}` : "the run's channel"}</h3>
      <p data-testid="office-steer-activity" className="mt-1 truncate text-muted" title={activity?.line}>
        {activity ? `${ACTIVITY_LABEL[activity.kind]}: ${activity.line}` : active ? "No output yet" : disabledReason}
      </p>
      <div className="mt-2 flex gap-1">
        <input
          type="text"
          aria-label={`Follow-up for ${desk.member.display_name}`}
          placeholder={`Message @${desk.member.handle}...`}
          value={text}
          onChange={(event) => { setText(event.target.value); setStatus("") }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              void send()
            }
          }}
          disabled={Boolean(disabledReason) || sending}
          title={disabledReason}
          className="min-h-9 min-w-0 flex-1 rounded border border-line bg-surface px-2 text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={Boolean(disabledReason) || sending || !text.trim()}
          className="min-h-9 rounded bg-accent px-3 text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent"
        >
          Send
        </button>
      </div>
      <p aria-live="polite" data-testid="office-steer-status" className="mt-1 text-muted">
        {status || disabledReason || ""}
      </p>
    </section>
  )
}
