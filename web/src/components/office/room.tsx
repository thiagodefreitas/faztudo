import { useId } from "react"
import type { LaneMeterBar, TaskBoardNote } from "./avatar"
import type { LoungeSlot, PlacedLaneStrip, PlacedTaskBoard, PlacedZone, Rect } from "./layout"
import { LOUNGE_LABEL_W, LOUNGE_SLOT_W, layoutWallFixtures, ROOM_W, STUDIO_WINDOW_H, WALL_H } from "./layout"
import type { DayPhase } from "./life"
import studioSkyline from "./studio-skyline-pixel.webp"
import { StudioProp } from "./studio-props-2d"

const SANS = "Inter, ui-sans-serif, system-ui, sans-serif"
const ZONE_TINTS = [
  "var(--office-sage)",
  "var(--office-sand)",
  "var(--office-blue)",
  "var(--office-rose)",
]

// The room around the desks: floor, wall, task board, lane meter strip, rug
// and a few plants. Everything uses the brand CSS variables, so light and dark
// both work.

function clipText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 2)}..` : text
}

function Plant({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} aria-hidden="true">
      <ellipse cx="2" cy="1" rx="13" ry="4" fill="#2b2525" fillOpacity="0.26" />
      <StudioProp sprite="plant" x={-16} y={-44} width={32} height={45} />
    </g>
  )
}

function StudioWindow({ x, width, phase }: { x: number; width: number; phase: DayPhase }) {
  const glassHeight = STUDIO_WINDOW_H - 14
  const panes = [0.25, 0.5, 0.75]
  return (
    <g transform={`translate(${x} 7)`} aria-hidden="true">
      <rect x="-4" y="2" width={width + 9} height={glassHeight + 9} fill="#291b1c" opacity="0.28" />
      <rect x="-3" y="-2" width={width + 6} height={glassHeight + 8} fill="var(--office-wood-edge)" />
      <rect width={width} height={glassHeight + 4} fill="#232e39" />
      <svg x="2" y="2" width={width - 4} height={glassHeight} overflow="hidden">
        <image className="office-pixel-sprite" href={studioSkyline} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
        {phase === "night" && <rect width="100%" height="100%" fill="#142143" opacity="0.34" />}
      </svg>
      {panes.map((pane) => (
        <g key={pane} transform={`translate(${Math.round(width * pane)} 0)`}>
          <path d={`M0 1V${glassHeight + 3}`} stroke="var(--office-wood-edge)" strokeWidth="4" />
          <path d={`M-1 1V${glassHeight + 3}`} stroke="var(--office-wood-highlight)" strokeOpacity="0.75" />
        </g>
      ))}
      <path d={`M-3 -1H${width + 3}M-5 ${glassHeight + 5}H${width + 5}`} stroke="var(--office-wood-highlight)" strokeWidth="2" />
    </g>
  )
}

function WallLight({ x, glow }: { x: number; glow: string }) {
  return (
    <g transform={`translate(${x} 18)`} aria-hidden="true">
      <ellipse cx="0" cy="12" rx="36" ry="25" fill={`url(#${glow})`} opacity="0.64" />
      <path d="M-5 0H5V3H8V13H4V17H-4V13H-8V3H-5Z" fill="#574033" />
      <path d="M-5 4H5V11H-5Z" fill="#ffe2a6" />
      <path d="M-4 4H4V6H-4Z" fill="#fff1ce" />
      <path d="M-3 12H3V15H-3Z" fill="#b98756" />
    </g>
  )
}

function Shelf({ x }: { x: number }) {
  const books = ["var(--color-agent-1)", "var(--color-agent-4)", "var(--color-agent-3)", "var(--color-agent-2)", "var(--color-agent-5)"]
  return (
    <g aria-hidden="true">
      <rect x={x + 2} y="42" width="84" height="7" rx="2" fill="#211915" opacity="0.17" />
      <rect x={x} y="41" width="84" height="5" rx="1.5" fill="var(--office-wood-edge)" />
      <rect x={x} y="38" width="84" height="4" rx="1.5" fill="var(--office-wood-highlight)" />
      {books.map((fill, i) => (
        <g key={fill} transform={`translate(${x + 7 + i * 12} ${i % 2 === 0 ? 18 : 23})`}>
          <rect width="9" height={i % 2 === 0 ? 20 : 15} rx="1.2" fill={fill} fillOpacity="0.86" />
          <path d="M2 4H7M2 8H5" stroke="var(--office-paper)" strokeWidth="0.8" />
        </g>
      ))}
    </g>
  )
}

function WallTaskBoard({ board }: { board: PlacedTaskBoard }) {
  return (
    <g data-testid="office-task-board" aria-label="Task board">
      <rect
        x={board.x}
        y={board.y}
        width={board.w}
        height={board.h}
        rx="6"
        fill="var(--color-surface)"
        stroke="var(--color-line)"
      />
      <text
        x={board.x + 10}
        y={board.y + 28}
        fontSize="12"
        fontFamily={SANS}
        fontWeight="600"
        fill="var(--color-faint)"
      >
        Tasks
      </text>
      {board.notes.map(({ note, x, y, w, h }) => (
        <g
          key={note.id}
          data-testid={`task-note-${note.id}`}
          data-hue={note.hue}
        >
          <title>{`@${note.handle}: ${note.title}`}</title>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx="3.5"
            fill={note.bg}
            stroke={note.accent}
            strokeWidth="1"
          />
          <rect x={x} y={y} width={w} height="5" rx="2" fill={note.accent} />
          <text
            x={x + 6}
            y={y + 16}
            fontSize="12"
            fontFamily={SANS}
            fontWeight="600"
            fill="var(--color-ink)"
          >
            {clipText(`@${note.handle}`, 14)}
          </text>
          <text x={x + 6} y={y + 30} fontSize="11" fontFamily={SANS} fill="var(--color-muted)">
            {clipText(note.title, 16)}
          </text>
        </g>
      ))}
    </g>
  )
}

function WallLaneStrip({ strip }: { strip: PlacedLaneStrip }) {
  return (
    <g data-testid="office-lane-strip" aria-label="Lane meter strip">
      <rect
        x={strip.x}
        y={strip.y}
        width={strip.w}
        height={strip.h}
        rx="6"
        fill="var(--color-surface)"
        stroke="var(--color-line)"
      />
      <text
        x={strip.x + 10}
        y={strip.y + 28}
        fontSize="12"
        fontFamily={SANS}
        fontWeight="600"
        fill="var(--color-faint)"
      >
        Lanes
      </text>
      {strip.bars.map(({ bar, x, y, w, h, fillH }) => {
        const shortLabel = bar.id.split("/")[0] ?? bar.id
        const meterW = Math.max(8, w - 12)
        const meterH = 4
        const filled = Math.max(3, Math.min(meterW, Math.round(meterW * (fillH / Math.max(h, 1)))))
        return (
          <g
            key={bar.id}
            data-testid={`lane-bar-${bar.id}`}
            data-health={bar.health}
          >
            <title>{`${bar.id} (${bar.health})`}</title>
            <circle cx={x + 8} cy={y + 10} r="3.5" fill={bar.color} />
            <text x={x + 16} y={y + 14} fontSize="12" fontFamily={SANS} fill="var(--color-ink)">
              {clipText(shortLabel, 8)}
            </text>
            <rect x={x + 6} y={y + h - 8} width={meterW} height={meterH} rx="2" fill="var(--color-sidebar)" />
            <rect x={x + 6} y={y + h - 8} width={filled} height={meterH} rx="2" fill={bar.color} />
          </g>
        )
      })}
    </g>
  )
}

const AREA_CLICK_STYLE = { cursor: "zoom-in" } as const

// Keyboard and screen reader targets for the area names. They are drawn after
// the desks so the desks stay first in the tab order, and sit over the names
// the backdrop already paints. Enter or Space zooms to the area.
export function AreaLabelTargets({
  zones,
  rug,
  onSelect,
}: {
  zones: readonly PlacedZone[]
  rug: Rect | null
  onSelect: (area: Rect) => void
}) {
  const targets: { key: string; label: string; box: Rect; area: Rect }[] = zones.map((zone) => ({
    key: zone.id,
    label: zone.label,
    area: zone,
    box: { x: zone.x + 12, y: zone.y + 5, w: Math.min(zone.w - 24, zone.label.length * 9 + 16), h: 22 },
  }))
  if (rug) targets.push({ key: "director", label: "Director", area: rug, box: { x: rug.x + 14, y: rug.y + 6, w: 84, h: 20 } })
  return (
    <g>
      {targets.map(({ key, label, box, area }) => (
        <rect
          key={key}
          data-testid={`area-label-${key}`}
          role="button"
          tabIndex={0}
          aria-label={`Zoom to ${label}`}
          x={box.x}
          y={box.y}
          width={Math.max(box.w, 24)}
          height={box.h}
          rx="6"
          fill="transparent"
          stroke="transparent"
          strokeWidth="1.5"
          style={AREA_CLICK_STYLE}
          className="outline-none focus-visible:stroke-accent"
          onClick={() => onSelect(area)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return
            event.preventDefault()
            onSelect(area)
          }}
        />
      ))}
    </g>
  )
}

// The strip where agents with nothing to do wait. It says how many are free, so the number
// reads at a glance; the figures themselves are drawn by LoungeFigures after the desks.
function LoungeBackdrop({ lounge, free, seats, onClick }: {
  lounge: Rect
  free: number
  seats: readonly LoungeSlot[]
  onClick: ((area: Rect) => void) | undefined
}) {
  const base = lounge.y + lounge.h - 28
  const sx = lounge.x + LOUNGE_LABEL_W + 2
  const sw = Math.max(0, lounge.w - LOUNGE_LABEL_W - 16)
  const moduleWidth = LOUNGE_SLOT_W * 2
  const lastSeat = seats.at(-1)
  const sofaCount = lastSeat ? Math.max(1, Math.ceil((lastSeat.x - sx) / moduleWidth)) : 1
  const propX = sx + sofaCount * moduleWidth
  return (
    <g data-testid="lounge" role="group" aria-label={`Lounge, ${free} free`}>
      <rect
        x={lounge.x}
        y={lounge.y}
        width={lounge.w}
        height={lounge.h}
        rx="3"
        fill="var(--office-lounge)"
        stroke="var(--office-seam)"
        {...(onClick ? { onClick: () => onClick(lounge), style: AREA_CLICK_STYLE } : {})}
      />
      <rect x={lounge.x + 5} y={lounge.y + 5} width={lounge.w - 10} height={lounge.h - 10} rx="2" fill="none" stroke="var(--office-paper)" strokeOpacity="0.55" pointerEvents="none" />
      <path d={`M${lounge.x + 10} ${lounge.y + lounge.h - 11}h${lounge.w - 20}`} stroke="var(--office-label)" strokeOpacity="0.3" strokeDasharray="2 4" pointerEvents="none" />
      <text x={lounge.x + 14} y={lounge.y + 20} fontSize="17" fontFamily={SANS} fontWeight="700" fill="var(--color-ink)">
        Lounge
      </text>
      <text data-testid="lounge-free" x={lounge.x + 14} y={lounge.y + 37} fontSize="12" fontFamily={SANS} fontWeight="600" fill="var(--color-muted)">
        Free: {free}
      </text>
      {/* Each sofa sits under two fixed character slots. */}
      <g aria-hidden="true" pointerEvents="none">
        <ellipse cx={lounge.x + 37} cy={base + 15} rx="22" ry="7" fill="#fdcf8f" opacity="0.28" />
        <StudioProp sprite="readingLamp" x={lounge.x + 13} y={base - 25} width={47} height={43} />
        {Array.from({ length: sofaCount }, (_, index) => {
          const x = sx + index * moduleWidth
          const width = Math.min(moduleWidth - 3, sw - index * moduleWidth)
          return (
            <g key={x}>
              <ellipse cx={x + width / 2} cy={base + 4} rx={width / 2} ry="6" fill="#253b3e" opacity="0.28" />
              <StudioProp sprite="sofa" x={x} y={base - 47} width={width} height={54} />
            </g>
          )
        })}
        {sw - sofaCount * moduleWidth >= 83 ? (
          <g>
            <ellipse cx={propX + 41} cy={base + 12} rx="33" ry="5" fill="#253b3e" opacity="0.32" />
            <StudioProp sprite="coffee" x={propX + 5} y={base - 49} width={73} height={62} />
          </g>
        ) : sw - sofaCount * moduleWidth >= 53 && (
          <g transform={`translate(${propX + 6} ${base - 17})`} shapeRendering="crispEdges">
            <path d="M4 13H40V22H36V26H33V22H11V26H8V22H4Z" fill="#594232" />
            <path d="M4 11H39V13H43V18H0V13H4Z" fill="#b68e64" />
            <path d="M5 13H35V14H5Z" fill="#e1ba7d" />
            <path d="M9 10h12v5H9Z" fill="#547d83" />
            <path d="M9 10h12v1H9ZM12 12h6v1h-6Z" fill="#d4d8b8" />
            <path d="M28 7h6v2h2v3h-2v2h-6Zm6 1v3h1V8Z" fill="#e8c891" fillRule="evenodd" />
          </g>
        )}
        {sw - sofaCount * moduleWidth >= 118 && <Plant x={sx + sw - 10} y={base + 9} size={0.82} />}
      </g>
    </g>
  )
}

// Faint washes: the hour should be felt, never muddy the floor. Dark canvases take a bit more.
const PHASE_TINT: Record<DayPhase, { fill: string; light: number; dark: number } | null> = {
  dawn: { fill: "#f6b26b", light: 0.04, dark: 0.07 },
  day: null,
  dusk: { fill: "#e8845a", light: 0.05, dark: 0.08 },
  night: { fill: "#2a3f7a", light: 0.06, dark: 0.12 },
}

// A soft wash over the floor for the hour of the day. The desks are drawn after it, so
// nothing that needs a person is dimmed.
function DayTint({ width, height, phase }: { width: number; height: number; phase: DayPhase }) {
  const tint = PHASE_TINT[phase]
  return (
    <g data-testid="day-tint" data-phase={phase} aria-hidden="true">
      {tint && (
        <>
          <rect className="dark:hidden" width={width} height={height} fill={tint.fill} fillOpacity={tint.light} pointerEvents="none" />
          <rect className="hidden dark:block" width={width} height={height} fill={tint.fill} fillOpacity={tint.dark} pointerEvents="none" />
        </>
      )}
    </g>
  )
}

export function RoomBackdrop({
  width = ROOM_W,
  height,
  zones,
  rug,
  taskNotes = [],
  laneBars = [],
  lounge = null,
  loungeFree = 0,
  loungeSeats = [],
  phase = "day",
  alarmZoneIds,
  onAreaClick,
}: {
  width?: number
  height: number
  zones: PlacedZone[]
  rug: Rect | null
  taskNotes?: readonly TaskBoardNote[]
  laneBars?: readonly LaneMeterBar[]
  lounge?: Rect | null
  // Agents standing in the lounge, for the "Free: N" count.
  loungeFree?: number
  loungeSeats?: readonly LoungeSlot[]
  phase?: DayPhase
  // Zones whose floor is tinted red while a failed check has not cleared.
  alarmZoneIds?: ReadonlySet<string>
  // Clicking bare floor of a zone, a pod or the Director rug zooms to it.
  onAreaClick?: (area: Rect) => void
}) {
  const areaProps = (area: Rect) =>
    onAreaClick ? { onClick: () => onAreaClick(area), style: AREA_CLICK_STYLE } : {}
  const compact = width < 640
  const fixtures = layoutWallFixtures(width, taskNotes, laneBars)
  const fixtureOffset = lounge ? STUDIO_WINDOW_H : 0
  const wallHeight = WALL_H + fixtureOffset
  const windowWidth = Math.min(width - 28, 540, width * 0.78)
  const wallFlank = (width - windowWidth) / 2
  const floorPattern = useId()
  const wallLight = useId()
  const weave = useId()
  const wallBricks = useId()
  const lightBands = useId()
  const roomShade = useId()
  const sconceGlow = useId()
  return (
    <g>
      <defs>
        <pattern id={floorPattern} width="192" height="48" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
          <path d="M0 0H58V16H0ZM58 16H130V32H58ZM22 32H118V48H22Z" fill="var(--office-wood-highlight)" opacity="0.24" />
          <path d="M58 0H134V16H58ZM130 16H192V32H130ZM118 32H192V48H118Z" fill="var(--office-wood-edge)" opacity="0.14" />
          <path d="M0 0H192V1H0ZM0 16H192V17H0ZM0 32H192V33H0ZM57 1H59V16H57ZM133 1H135V16H133ZM129 17H131V32H129ZM21 33H23V48H21ZM117 33H119V48H117Z" fill="var(--office-seam)" opacity="0.54" />
          <path d="M5 4H46V5H5ZM72 11H98V12H72ZM141 5H184V6H141ZM10 24H36V25H10ZM77 21H119V22H77ZM142 26H171V27H142ZM26 37H64V38H26ZM83 43H109V44H83ZM132 36H175V37H132Z" fill="var(--office-paper)" opacity="0.19" />
          <path d="M21 11h7v1h-7Zm88-4h13v1h-13ZM41 24h9v1h-9Zm125-4h11v1h-11ZM33 42h10v1H33Zm122 0h19v1h-19Z" fill="var(--office-seam)" opacity="0.28" />
        </pattern>
        <pattern id={weave} width="12" height="8" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
          <path d="M1 1H7V2H1ZM6 5H11V6H6Z" fill="var(--office-paper)" opacity="0.26" />
          <path d="M2 3H6V4H2ZM6 7H10V8H6Z" fill="var(--office-label)" opacity="0.18" />
        </pattern>
        <pattern id={wallBricks} width="62" height="26" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
          <path d="M0 0H62V1H0ZM0 13H62V14H0ZM12 0H13V13H12ZM44 13H45V26H44Z" fill="var(--office-seam)" opacity="0.2" />
          <path d="M2 3H11V4H2ZM16 3H53V4H16ZM3 16H38V17H3ZM47 16H62V17H47Z" fill="var(--office-paper)" opacity="0.26" />
        </pattern>
        <linearGradient id={lightBands} x2="0" y2="1">
          <stop stopColor="var(--office-floor-light)" stopOpacity={phase === "night" ? 0.05 : 0.38} />
          <stop offset="1" stopColor="var(--office-floor-light)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={sconceGlow}>
          <stop stopColor="#ffc970" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffba72" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={roomShade} x2="0" y2="1">
          <stop stopColor="#221d28" stopOpacity="0.2" />
          <stop offset="0.45" stopColor="#221d28" stopOpacity="0" />
          <stop offset="0.83" stopColor="#221d28" stopOpacity="0" />
          <stop offset="1" stopColor="#221d28" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id={wallLight} x2="0" y2="1">
          <stop stopColor="var(--office-wall)" />
          <stop offset="1" stopColor="var(--office-floor)" />
        </linearGradient>
      </defs>
      <rect width={width} height={height} fill="var(--office-floor)" />
      <rect width={width} height={height} fill={`url(#${floorPattern})`} />
      <rect y={wallHeight} width={width} height={height - wallHeight} fill={`url(#${roomShade})`} pointerEvents="none" />
      {lounge && [0, 1, 2, 3].map((pane) => {
        const x = (width - windowWidth) / 2 + pane * windowWidth / 4
        const beam = windowWidth / 4 - 8
        return <path key={pane} d={`M${x + 4} ${wallHeight}h${beam}l-62 183h-${beam + 30}Z`} fill={`url(#${lightBands})`} pointerEvents="none" />
      })}

      <rect width={width} height={wallHeight} fill={`url(#${wallLight})`} />
      <rect width={width} height={wallHeight} fill={`url(#${wallBricks})`} />
      <path d={`M0 4H${width}M0 ${wallHeight - 11}H${width}`} stroke="var(--office-paper)" strokeOpacity="0.6" strokeWidth="2" />
      <rect y={wallHeight - 6} width={width} height="6" fill="var(--office-wood-edge)" />
      <rect y={wallHeight} width={width} height="4" fill="#3c2415" opacity="0.15" />
      <path d={`M0 0H${width}V4H0ZM0 ${wallHeight}h3V${height}H0ZM${width - 3} ${wallHeight}h3V${height}h-3Z`} fill="var(--office-frame)" />
      {lounge && <StudioWindow x={wallFlank} width={windowWidth} phase={phase} />}
      {lounge && wallFlank > 50 && (
        <>
          <WallLight x={wallFlank / 2} glow={sconceGlow} />
          <WallLight x={width - wallFlank / 2} glow={sconceGlow} />
        </>
      )}
      {lounge && wallFlank >= 180 && (
        <>
          <StudioProp sprite="shelves" x={wallFlank - 78} y={5} width={66} height={43} />
          <StudioProp sprite="planter" x={width - wallFlank + 12} y={9} width={77} height={39} />
        </>
      )}
      <g transform={`translate(0 ${fixtureOffset})`}>
        {fixtures.shelves.map((x) => <Shelf key={x} x={x} />)}
        {fixtures.taskBoard && <WallTaskBoard board={fixtures.taskBoard} />}
        {fixtures.laneStrip && <WallLaneStrip strip={fixtures.laneStrip} />}
        <Plant x={compact ? 26 : 36} y={WALL_H - 6} size={1.1} />
      </g>

      {zones.map((zone, index) => (
        <g key={zone.id} data-testid={`zone-${zone.id}`}>
          <rect
            x={zone.x}
            y={zone.y}
            width={zone.w}
            height={zone.h}
            rx="3"
            fill={ZONE_TINTS[index % ZONE_TINTS.length]}
            stroke="var(--office-seam)"
            {...areaProps(zone)}
            style={{ filter: "drop-shadow(1px 2px 0 rgb(53 42 37 / 19%))", ...(onAreaClick ? AREA_CLICK_STYLE : {}) }}
          />
          <rect x={zone.x + 4} y={zone.y + 4} width={zone.w - 8} height={zone.h - 8} rx="1" fill={`url(#${weave})`} stroke="var(--office-paper)" strokeOpacity="0.46" pointerEvents="none" />
          <text x={zone.x + 14} y={zone.y + 19} fontSize="13" fontFamily="ui-monospace, monospace" fontWeight="700" fill="var(--color-ink)">
            {zone.label}
          </text>
          {alarmZoneIds?.has(zone.id) && (
            <rect
              data-testid={`alarm-floor-${zone.id}`}
              x={zone.x}
              y={zone.y}
              width={zone.w}
              height={zone.h}
              rx="16"
              fill="var(--color-danger)"
              fillOpacity="0.14"
              pointerEvents="none"
            />
          )}
          {zone.pods.map((pod) => (
            <g key={`${pod.x}-${pod.y}`} aria-hidden="true">
              <rect
                x={pod.x}
                y={pod.y}
                width={pod.w}
                height={pod.h}
                rx="12"
                fill="var(--office-paper)"
                fillOpacity="0.1"
                {...areaProps(pod)}
              />
            </g>
          ))}
        </g>
      ))}

      {rug && (
        <g aria-hidden="true">
          <rect x={rug.x + 2} y={rug.y + 3} width={rug.w} height={rug.h} rx="13" fill="#352a25" opacity="0.19" pointerEvents="none" />
          <rect x={rug.x} y={rug.y} width={rug.w} height={rug.h} rx="3" fill="var(--office-sage)" stroke="var(--office-seam)" {...areaProps(rug)} />
          <rect x={rug.x + 4} y={rug.y + 4} width={rug.w - 8} height={rug.h - 8} rx="1" fill={`url(#${weave})`} stroke="var(--office-paper)" strokeOpacity="0.48" pointerEvents="none" />
          <text x={rug.x + 16} y={rug.y + 16} fontSize="13" fontFamily={SANS} fontWeight="600" fill="var(--color-accent)">
            Director
          </text>
        </g>
      )}

      {lounge && <LoungeBackdrop lounge={lounge} free={loungeFree} seats={loungeSeats} onClick={onAreaClick} />}
      <DayTint width={width} height={height} phase={phase} />

      {!compact && <Plant x={width - 30} y={wallHeight - 6} size={0.85} />}
      <path d={`M3 ${height - 4}H${width - 3}v4H3Z`} fill="var(--office-wood-edge)" pointerEvents="none" />
    </g>
  )
}
