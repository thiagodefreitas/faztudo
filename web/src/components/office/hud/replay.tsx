import { useEffect, useMemo, useState } from "react"
import { replayBounds, replayDensity } from "../life"
import { useReducedMotion } from "../state"
import type { Run } from "../../../types"

export type ReplaySpeed = 60 | 180 | 600

export function useReplay(runs: readonly Run[], now: number) {
  const bounds = useMemo(() => replayBounds(runs, now), [runs, now])
  const reducedMotion = useReducedMotion()
  const [active, setActive] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<ReplaySpeed>(180)
  const [t, setT] = useState(now)
  const isPlaying = playing && Boolean(bounds && t < bounds.end) && !reducedMotion
  const start = () => { if (bounds) { setT(bounds.start); setActive(true); setPlaying(!reducedMotion) } }
  const backToLive = () => { setActive(false); setPlaying(false) }
  useEffect(() => {
    if (!active || !isPlaying || !bounds) return
    let previous = Date.now()
    const timer = setInterval(() => {
      const current = Date.now()
      const elapsed = current - previous
      previous = current
      setT((value) => Math.min(bounds.end, value + elapsed * speed))
    }, 250)
    return () => clearInterval(timer)
  }, [active, isPlaying, bounds, speed])
  return { active, t, playing: isPlaying, speed, bounds, start, backToLive, setT, setPlaying, setSpeed }
}

export type ReplayController = ReturnType<typeof useReplay>

export function Replay({ runs, replay }: { runs: readonly Run[]; replay: ReplayController }) {
  const { active, t, playing, speed, bounds, start, backToLive, setT, setPlaying, setSpeed } = replay
  const density = useMemo(() => bounds ? replayDensity(runs, bounds) : [], [runs, bounds])
  const max = Math.max(1, ...density)
  return <section aria-label="Office replay" data-testid="office-replay" className="border border-line bg-surface rounded-lg p-2 text-[12px]">
    {!active ? <button type="button" onClick={start} disabled={!bounds} className="min-h-9 rounded px-2 text-accent hover:bg-accent-soft disabled:text-muted focus-visible:outline-2 focus-visible:outline-accent">Replay today</button> : <>
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="office-replay-badge" className="rounded bg-accent-soft px-2 py-1 font-medium text-accent">Replay {new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        <button type="button" onClick={() => setPlaying(!playing)} className="min-h-9 rounded px-2 hover:bg-sidebar focus-visible:outline-2 focus-visible:outline-accent">{playing ? "Pause" : "Play"}</button>
        <label>Speed <select aria-label="Replay speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value) as ReplaySpeed)} className="min-h-9 rounded border border-line bg-surface px-1">{([60, 180, 600] as const).map((value) => <option key={value} value={value}>{value}x</option>)}</select></label>
        <button type="button" onClick={backToLive} className="min-h-9 rounded px-2 text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent">Back to live</button>
      </div>
      {bounds && <><input type="range" aria-label="Replay time" min={bounds.start} max={bounds.end} value={Math.min(bounds.end, t)} onChange={(event) => { setPlaying(false); setT(Number(event.target.value)) }} className="mt-2 w-full accent-accent" data-testid="office-replay-scrubber" />
        <div role="img" aria-label={`Busy agents over the replay, peak ${max} at once`} data-testid="office-replay-density" className="flex h-4 items-end gap-px">{density.map((count, index) => <span key={index} aria-hidden="true" className="flex-1 bg-accent/50" style={{ height: `${Math.max(1, count / max * 100)}%` }} />)}</div></>}
      <p className="mt-1 text-muted">rebuilt from runs, approvals not shown</p>
    </>}
  </section>
}
