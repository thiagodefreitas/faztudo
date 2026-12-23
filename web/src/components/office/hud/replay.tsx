import { useEffect, useMemo, useRef, useState } from "react"
import { replayBounds, replayDensity, type ReplayBounds } from "../life"
import type { Run } from "../../../types"

export type ReplaySpeed = 60 | 180 | 600

function clockTime(t: number): string {
  return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

export function useReplay(runs: readonly Run[], now: number) {
  const [snapshot, setSnapshot] = useState<ReplayBounds>()
  const bounds = useMemo(() => snapshot ?? replayBounds(runs, now), [snapshot, runs, now])
  const previousRef = useRef(now)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<ReplaySpeed>(180)
  const [t, setT] = useState(now)
  const active = snapshot !== undefined
  const end = snapshot?.end ?? now
  const isPlaying = playing && Boolean(bounds) && t < end

  const start = () => {
    if (!bounds) return
    setT(bounds.start)
    setSnapshot(bounds)
    setPlaying(true)
  }
  const backToLive = () => {
    setSnapshot(undefined)
    setPlaying(false)
  }
  const togglePlayback = () => {
    if (!snapshot || snapshot.start === end) return
    if (t >= end) {
      setT(snapshot.start)
      setPlaying(true)
    } else {
      setPlaying(!isPlaying)
    }
  }

  useEffect(() => {
    if (!active || !isPlaying) return
    previousRef.current = Date.now()
    const timer = setInterval(() => {
      const current = Date.now()
      const elapsed = current - previousRef.current
      previousRef.current = current
      setT((value) => Math.min(end, value + elapsed * speed))
    }, 250)
    return () => clearInterval(timer)
  }, [active, end, isPlaying, speed])

  return { active, t, playing: isPlaying, speed, bounds, end, start, backToLive, togglePlayback, setT, setPlaying, setSpeed }
}

export type ReplayController = ReturnType<typeof useReplay>

export function Replay({ runs, replay }: { runs: readonly Run[]; replay: ReplayController }) {
  const { active, t, playing, speed, bounds, end, start, backToLive, togglePlayback, setT, setPlaying, setSpeed } = replay
  const density = useMemo(() => bounds ? replayDensity(runs, { start: bounds.start, end }) : [], [runs, bounds, end])
  const max = Math.max(1, ...density)
  return (
    <section aria-label="Office replay" data-testid="office-replay" className="rounded-lg border border-line bg-surface p-2 text-[12px]">
      {!active ? (
        <button
          type="button"
          onClick={start}
          disabled={!bounds}
          className="min-h-9 rounded px-2 text-accent hover:bg-accent-soft disabled:text-muted focus-visible:outline-2 focus-visible:outline-accent"
        >
          Replay today
        </button>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="office-replay-badge" className="rounded bg-accent-soft px-2 py-1 font-medium text-accent">
              Replay {clockTime(t)}
            </span>
            <button type="button" onClick={togglePlayback} disabled={bounds?.start === end} className="min-h-9 rounded px-2 hover:bg-sidebar disabled:text-muted focus-visible:outline-2 focus-visible:outline-accent">
              {playing ? "Pause" : t >= end && bounds?.start !== end ? "Play again" : "Play"}
            </button>
            <label>
              Speed
              <select aria-label="Replay speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value) as ReplaySpeed)} className="min-h-9 rounded border border-line bg-surface px-1">
                {([60, 180, 600] as const).map((value) => <option key={value} value={value}>{value}x</option>)}
              </select>
            </label>
            <button type="button" onClick={backToLive} className="min-h-9 rounded px-2 text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">
              Back to live
            </button>
          </div>
          {bounds && (
            <>
              <input
                type="range"
                aria-label="Replay time"
                aria-valuetext={clockTime(t)}
                min={bounds.start}
                max={end}
                value={t}
                onChange={(event) => { setPlaying(false); setT(Number(event.target.value)) }}
                className="mt-2 w-full accent-accent"
                data-testid="office-replay-scrubber"
              />
              <div role="img" aria-label={`Busy agents over the replay, peak ${max} at once`} data-testid="office-replay-density" className="flex h-4 items-end gap-px">
                {density.map((count, index) => (
                  <span key={index} aria-hidden="true" className="flex-1 bg-accent/50" style={{ height: `${Math.max(1, count / max * 100)}%` }} />
                ))}
              </div>
            </>
          )}
          <p className="mt-1 text-muted">Waits use run start times; lane quota reflects today.</p>
        </>
      )}
    </section>
  )
}
