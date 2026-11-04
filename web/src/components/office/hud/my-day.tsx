import { useMemo } from "react"
import type { Approval, Member, Run } from "../../../types"
import { myDayRows } from "./model"

function minutes(ms: number): string {
  return `${Math.round(ms / 60_000)}m`
}

export function MyDay({ runs, approvals, members, now }: {
  runs: readonly Run[]
  approvals: readonly Approval[]
  members: readonly Member[]
  now: number
}) {
  const rows = useMemo(() => myDayRows(runs, approvals, members, now), [runs, approvals, members, now])
  return (
    <section aria-label="My day" data-testid="office-my-day" className="rounded-lg border border-line bg-surface p-3 text-[12px]">
      <h2 className="font-semibold text-ink">My day</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="text-muted">
            <tr>
              <th className="pr-2 font-medium">Agent</th>
              <th className="px-2 font-medium">Runs</th>
              <th className="px-2 font-medium">Working</th>
              <th className="px-2 font-medium">Waiting on you, about</th>
              <th className="pl-2 font-medium">Failures</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.agentId} data-testid="office-my-day-row" className="border-t border-line">
                <th scope="row" className="py-1 pr-2 font-medium text-ink">{row.name}</th>
                <td className="px-2">{row.runs}</td>
                <td className="px-2">{minutes(row.workingMs)}</td>
                <td className="px-2">{minutes(row.waitingMs)}</td>
                <td className="pl-2">{row.failures}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="mt-2 text-muted">No agents yet</p>}
    </section>
  )
}
