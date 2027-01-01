import { useId } from "react"
import { loungeFurniture } from "./floor-path"
import type { LaneMeterBar, TaskBoardNote } from "./avatar"
import type { LoungeSlot, PlacedLaneStrip, PlacedTaskBoard, PlacedZone, Rect } from "./layout"
import { layoutWallFixtures, roomWindowHeight, ROOM_W, WALL_H } from "./layout"
import type { DayPhase } from "./life"
import studioLoft from "./studio-loft-pixel.webp"
import workshopWall from "./studio-workshop-wall.webp"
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

function StudioFacade({ width, height, phase, studio }: { width: number; height: number; phase: DayPhase; studio: boolean }) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      <image href={studio ? workshopWall : studioLoft} width={width} height={height} preserveAspectRatio={width < 640 ? "xMidYMax slice" : "none"} className="office-pixel-sprite" />
      {phase === "night" && <rect width={width} height={height} fill="#17254c" opacity={studio ? 0.13 : 0.28} />}
      <path d={`M0 ${height - 4}H${width}v4H0Z`} fill="#20191c" />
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

function WallTaskBoard({ board, onOpen }: { board: PlacedTaskBoard; onOpen?: ((memberId: string) => void) | undefined }) {
  return (
    <g data-testid="office-task-board" aria-label="Task board">
      <rect
        x={board.x}
        y={board.y}
        width={board.w}
        height={board.h}
        rx="6"
        fill="#25272c"
        stroke="#a57a55"
      />
      <text
        x={board.x + 10}
        y={board.y + 28}
        fontSize="12"
        fontFamily={SANS}
        fontWeight="600"
        fill="#f3d9ac"
      >
        Tasks
      </text>
      {board.notes.map(({ note, x, y, w, h }) => (
        <g
          key={note.id}
          data-testid={`task-note-${note.id}`}
          data-hue={note.hue}
          role={onOpen ? "button" : undefined}
          tabIndex={onOpen ? 0 : undefined}
          aria-label={onOpen ? `Open @${note.handle}'s desk: ${note.title}` : undefined}
          className={onOpen ? "office-wall-note" : undefined}
          onClick={onOpen ? (event) => {
            event.stopPropagation()
            onOpen(note.memberId)
          } : undefined}
          onKeyDown={onOpen ? (event) => {
            if (event.key !== "Enter" && event.key !== " ") return
            event.preventDefault()
            event.stopPropagation()
            onOpen(note.memberId)
          } : undefined}
        >
          <title>{`@${note.handle}: ${note.title}`}</title>
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx="2.5"
            className="office-note-paper"
            fill={`var(--office-note-bg, ${note.bg})`}
            stroke={note.accent}
            strokeWidth="1"
          />
          <path d={`M${x + 2} ${y + 3}h${w - 4}v2h-${w - 4}Z`} fill={note.accent} />
          <text
            x={x + 6}
            y={y + 16}
            fontSize="12"
            fontFamily={SANS}
            fontWeight="600"
            fill="var(--office-note-ink, var(--color-ink))"
          >
            {clipText(`@${note.handle}`, 14)}
          </text>
          <text x={x + 6} y={y + 30} fontSize="11" fontFamily={SANS} fill="var(--office-note-caption, var(--color-muted))">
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
        fill="#25272c"
        stroke="#a57a55"
      />
      <text
        x={strip.x + 10}
        y={strip.y + 28}
        fontSize="12"
        fontFamily={SANS}
        fontWeight="600"
        fill="#f3d9ac"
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
            <text x={x + 16} y={y + 14} fontSize="12" fontFamily={SANS} fill="#f8e9cf">
              {clipText(shortLabel, 8)}
            </text>
            <rect x={x + 6} y={y + h - 8} width={meterW} height={meterH} rx="2" fill="#45434a" />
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
  const { base, x: sx, width: sw, sofaWidth: moduleWidth, sofas: sofaCount, propX, spare, coffee } = loungeFurniture(lounge, seats)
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
      <text x={lounge.x + 14} y={lounge.y + 20} fontSize="17" fontFamily={SANS} fontWeight="700" fill="var(--office-name)">
        Lounge
      </text>
      <text data-testid="lounge-free" x={lounge.x + 14} y={lounge.y + 37} fontSize="12" fontFamily={SANS} fontWeight="600" fill="var(--office-caption)">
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
        {coffee ? (
          <g>
            <ellipse cx={propX + 41} cy={base + 12} rx="33" ry="5" fill="#253b3e" opacity="0.32" />
            <StudioProp sprite="coffee" x={coffee.x} y={coffee.y} width={coffee.w} height={coffee.h} />
          </g>
        ) : spare >= 53 && (
          <g transform={`translate(${propX + 6} ${base - 17})`} shapeRendering="crispEdges">
            <path d="M4 13H40V22H36V26H33V22H11V26H8V22H4Z" fill="#594232" />
            <path d="M4 11H39V13H43V18H0V13H4Z" fill="#b68e64" />
            <path d="M5 13H35V14H5Z" fill="#e1ba7d" />
            <path d="M9 10h12v5H9Z" fill="#547d83" />
            <path d="M9 10h12v1H9ZM12 12h6v1h-6Z" fill="#d4d8b8" />
            <path d="M28 7h6v2h2v3h-2v2h-6Zm6 1v3h1V8Z" fill="#e8c891" fillRule="evenodd" />
          </g>
        )}
        {spare >= 118 && <Plant x={sx + sw - 10} y={base + 9} size={0.82} />}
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
  onOpenTask,
  studio = false,
  compactLayout = false,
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
  onAreaClick?: ((area: Rect) => void) | undefined
  onOpenTask?: ((memberId: string) => void) | undefined
  studio?: boolean
  compactLayout?: boolean
}) {
  const areaProps = (area: Rect) =>
    onAreaClick ? { onClick: () => onAreaClick(area), style: AREA_CLICK_STYLE } : {}
  const compact = width < 640
  const fixtures = layoutWallFixtures(width, taskNotes, laneBars)
  const fixturesStart = Math.min(fixtures.taskBoard?.x ?? width, fixtures.laneStrip?.x ?? width)
  const fixturesEnd = Math.max(
    fixtures.taskBoard ? fixtures.taskBoard.x + fixtures.taskBoard.w : 0,
    fixtures.laneStrip ? fixtures.laneStrip.x + fixtures.laneStrip.w : 0,
  )
  const windowHeight = roomWindowHeight(studio, compactLayout)
  const fixtureOffset = lounge ? windowHeight : 0
  const wallHeight = WALL_H + fixtureOffset
  const floorPattern = useId()
  const wallLight = useId()
  const weave = useId()
  const wallBricks = useId()
  const lightBands = useId()
  const roomShade = useId()
  const rugLight = useId()
  const windowPool = useId()
  const oak = useId()
  const dado = useId()
  const aisle = useId()
  return (
    <g>
      <defs>
        <pattern id={floorPattern} width="192" height="48" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
          <path d="M0 0H58V16H0ZM58 16H130V32H58ZM22 32H118V48H22Z" fill="var(--office-wood-highlight)" opacity="0.24" />
          <path d="M58 0H134V16H58ZM130 16H192V32H130ZM118 32H192V48H118Z" fill="var(--office-wood-edge)" opacity="0.14" />
          <path d="M0 0H192V1H0ZM0 16H192V17H0ZM0 32H192V33H0ZM57 1H59V16H57ZM133 1H135V16H133ZM129 17H131V32H129ZM21 33H23V48H21ZM117 33H119V48H117Z" fill="var(--office-seam)" opacity="0.54" />
          <path d="M5 4H46V5H5ZM72 11H98V12H72ZM141 5H184V6H141ZM10 24H36V25H10ZM77 21H119V22H77ZM142 26H171V27H142ZM26 37H64V38H26ZM83 43H109V44H83ZM132 36H175V37H132Z" fill="var(--office-paper)" opacity={studio ? "0.12" : "0.19"} />
          <path d="M21 11h7v1h-7Zm88-4h13v1h-13ZM41 24h9v1h-9Zm125-4h11v1h-11ZM33 42h10v1H33Zm122 0h19v1h-19Z" fill="var(--office-seam)" opacity="0.28" />
        </pattern>
        {studio && (
          <>
            <pattern id={oak} width="144" height="96" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
              <path d="M0 0h48v24H0Zm96 0h48v24H96Zm-48 24h48v24H48ZM0 48h48v24H0Zm96 0h48v24H96Zm-48 24h48v24H48Z" fill="#ca9363" fillOpacity=".22" />
              <path d="M0 24h48v24H0Zm96 0h48v24H96ZM48 48h48v24H48ZM0 72h48v24H0Zm96 0h48v24H96ZM48 0h48v24H48Z" fill="#3e2525" fillOpacity=".11" />
              <path d="M0 0h144M0 48h144M0 0v96M48 0v96M96 0v96M0 12h48m-48 12h48m-48 12h48m-48 24h48m-48 12h48m-48 12h48m48-72h48m-48 12h48m-48 12h48m-48 24h48m-48 12h48m-48 12h48M60 0v96M72 0v96M84 0v96" stroke="#483129" strokeOpacity=".44" fill="none" />
              <path d="M5 5h24m-15 14h25m-33 10h16m5 13h16M55 8v22m10-15v18m13 1v10m12-39v27m12-17h11m12-10h13m-33 23h21m-16 13h10M4 54h23m-12 11h29m-36 13h13m8 13h13M55 60v21m10-30v26m11-1v15m15-31v20m13-24h25m-9 12h16m-34 11h19m4 10h12" stroke="#f4cb9a" strokeOpacity=".21" fill="none" />
            </pattern>
            <linearGradient id={dado} x2="0" y2="1">
              <stop stopColor="#284543" />
              <stop offset=".18" stopColor="#1f3838" />
              <stop offset="1" stopColor="#172b30" />
            </linearGradient>
            <linearGradient id={aisle} x2="0" y2="1">
              <stop stopColor="#422e27" stopOpacity=".48" />
              <stop offset="1" stopColor="#8b6445" stopOpacity=".12" />
            </linearGradient>
          </>
        )}
        <pattern id={weave} width="12" height="8" patternUnits="userSpaceOnUse" shapeRendering="crispEdges">
          <path d="M1 1H7V2H1ZM6 5H11V6H6Z" fill="var(--office-paper)" opacity="var(--office-weave-light, 0.26)" />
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
        <linearGradient id={roomShade} x2="0" y2="1">
          <stop stopColor="#221d28" stopOpacity="0.2" />
          <stop offset="0.45" stopColor="#221d28" stopOpacity="0" />
          <stop offset="0.83" stopColor="#221d28" stopOpacity="0" />
          <stop offset="1" stopColor="#221d28" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id={rugLight} x2="1" y2="1">
          <stop stopColor="#f4d8ac" stopOpacity=".16" />
          <stop offset=".55" stopColor="#102029" stopOpacity="0" />
          <stop offset="1" stopColor="#0d1926" stopOpacity=".24" />
        </linearGradient>
        <linearGradient id={windowPool} x2="0" y2="1">
          <stop stopColor={phase === "night" ? "#8fafd9" : "#ffd498"} stopOpacity={phase === "night" ? 0.13 : 0.24} />
          <stop offset=".64" stopColor={phase === "night" ? "#7596d0" : "#fbc799"} stopOpacity=".08" />
          <stop offset="1" stopColor="#f2bc83" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={wallLight} x2="0" y2="1">
          <stop stopColor="var(--office-wall)" />
          <stop offset="1" stopColor="var(--office-floor)" />
        </linearGradient>
      </defs>
      <rect width={width} height={height} fill="var(--office-floor)" />
      <rect width={width} height={height} fill={`url(#${studio ? oak : floorPattern})`} />
      <rect y={wallHeight} width={width} height={height - wallHeight} fill={`url(#${roomShade})`} pointerEvents="none" />
      {!studio && lounge && [0.17, 0.42, 0.67].map((pane) => {
        const x = width * pane
        const beam = width * 0.17
        return (
          <g key={pane} fill={`url(#${lightBands})`} pointerEvents="none">
            <path d={`M${x} ${wallHeight}h${beam}l-76 208h-${beam + 40}Z`} />
            <path d={`M${x + 4} ${wallHeight}h5l-93 201h-5Z`} opacity="0.65" />
          </g>
        )
      })}

      <rect width={width} height={wallHeight} fill={`url(#${wallLight})`} />
      <rect width={width} height={wallHeight} fill={`url(#${wallBricks})`} />
      <path d={`M0 4H${width}M0 ${wallHeight - 11}H${width}`} stroke="var(--office-paper)" strokeOpacity="0.6" strokeWidth="2" />
      <rect y={wallHeight - 6} width={width} height="6" fill="var(--office-wood-edge)" />
      <rect y={wallHeight} width={width} height="4" fill="#3c2415" opacity="0.15" />
      <path d={`M0 0H${width}V4H0ZM0 ${wallHeight}h3V${height}H0ZM${width - 3} ${wallHeight}h3V${height}h-3Z`} fill="var(--office-frame)" />
      {lounge && <StudioFacade width={width} height={studio ? windowHeight : wallHeight} phase={phase} studio={studio} />}
      {studio && (
        <g aria-hidden="true" pointerEvents="none">
          <rect y={fixtureOffset} width={width} height={WALL_H} fill={`url(#${dado})`} />
          <rect y={fixtureOffset} width={width} height={WALL_H} fill={`url(#${wallBricks})`} opacity=".55" />
          <path d={`M0 ${fixtureOffset + 1}H${width}M0 ${wallHeight - 4}H${width}`} stroke="#b09b69" strokeOpacity=".65" strokeWidth="2" />
          <path d={`M0 ${wallHeight}H${width}v18H0Z`} fill={`url(#${aisle})`} />
          <path d={`M8 ${wallHeight + 3}H${width - 8}`} stroke="#edba83" strokeOpacity=".48" />
        </g>
      )}
      <g transform={`translate(0 ${fixtureOffset})`}>
        {fixtures.shelves.map((x) => <Shelf key={x} x={x} />)}
        {fixtures.taskBoard && <WallTaskBoard board={fixtures.taskBoard} onOpen={onOpenTask} />}
        {fixtures.laneStrip && <WallLaneStrip strip={fixtures.laneStrip} />}
        {(compact || fixturesStart >= 58) && <Plant x={compact ? 26 : 36} y={WALL_H - 6} size={1.1} />}
      </g>

      {zones.map((zone, index) => (
        <g key={zone.id} data-testid={`zone-${zone.id}`}>
          {studio && (
            <rect x={zone.x - 1} y={zone.y + 3} width={zone.w + 2} height={zone.h + 2} rx="5" fill="#231c25" fillOpacity=".42" pointerEvents="none" />
          )}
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
          {studio && (
            <rect x={zone.x + 1} y={zone.y + 1} width={zone.w - 2} height={zone.h - 2} rx="3" fill={`url(#${rugLight})`} pointerEvents="none" />
          )}
          <rect x={zone.x + 5} y={zone.y + 5} width={zone.w - 10} height={zone.h - 10} rx="2" fill={`url(#${weave})`} stroke="var(--office-paper)" strokeOpacity="0.42" pointerEvents="none" />
          <path d={`M${zone.x + 10} ${zone.y + zone.h - 11}h${zone.w - 20}`} fill="none" stroke="var(--office-paper)" strokeOpacity="0.42" strokeDasharray={studio ? "7 2 2 2" : "2 5"} pointerEvents="none" />
          {studio && (
            <path
              d={`M${zone.x + 10} ${zone.y + 13}v-3h6m${zone.w - 32} 0h6v3m0 ${zone.h - 26}v3h-6m-${zone.w - 32} 0h-6v-3`}
              fill="none" stroke="#f0c894" strokeOpacity=".64" strokeWidth="1.5" pointerEvents="none"
            />
          )}
          <rect x={zone.x + 9} y={zone.y + 6} width={Math.min(zone.w - 18, zone.label.length * 8 + 14)} height="19" rx="3" fill="#222c32" stroke="#ad805a" strokeOpacity="0.72" pointerEvents="none" />
          <text x={zone.x + 15} y={zone.y + 19} fontSize="12" fontFamily="ui-monospace, monospace" fontWeight="700" fill="var(--office-name)" pointerEvents="none">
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
                fillOpacity="var(--office-pod-tint, 0.1)"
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
          <text x={rug.x + 16} y={rug.y + 16} fontSize="13" fontFamily={SANS} fontWeight="600" fill="var(--office-name)">
            Director
          </text>
        </g>
      )}

      {lounge && <LoungeBackdrop lounge={lounge} free={loungeFree} seats={loungeSeats} onClick={onAreaClick} />}
      {studio && lounge && (
        <g pointerEvents="none" aria-hidden="true">
          {[0.13, 0.38, 0.63].map((pane) => {
            const x = width * pane
            const beam = width * 0.2
            const skew = Math.min(87, width * 0.125)
            const depth = Math.min(height - wallHeight, 240)
            return (
              <path
                key={pane}
                d={`M${x} ${wallHeight}h${beam}l-${skew} ${depth}h-${beam + 34}Z`}
                fill={`url(#${windowPool})`}
              />
            )
          })}
        </g>
      )}
      <DayTint width={width} height={height} phase={phase} />

      {!compact && (
        <g aria-hidden="true" pointerEvents="none">
          {fixturesStart >= 84 && <StudioProp sprite="shelves" x={7} y={wallHeight - 50} width={75} height={53} />}
          {fixturesEnd <= width - 89 && <StudioProp sprite="planter" x={width - 87} y={wallHeight - 42} width={80} height={45} />}
        </g>
      )}
      {studio && (
        <g pointerEvents="none" aria-hidden="true">
          <path d={`M1 ${wallHeight}h5v${height - wallHeight - 4}h${width - 13}v-${height - wallHeight - 4}h6v${height - wallHeight}H1Z`} fill="#201a24" opacity=".65" />
          <path d={`M7 ${wallHeight + 4}V${height - 8}H${width - 8}V${wallHeight + 4}`} stroke="#e0b587" strokeOpacity=".48" fill="none" />
          <path d={`M0 ${height - 7}H${width}v7H0ZM0 ${wallHeight}h4V${height}H0ZM${width - 4} ${wallHeight}h4V${height}h-4Z`} fill="#243337" />
          <path d={`M4 ${height - 7}H${width - 4}`} stroke="#9d8057" />
        </g>
      )}
      <path d={`M3 ${height - 4}H${width - 3}v4H3Z`} fill="var(--office-wood-edge)" pointerEvents="none" />
    </g>
  )
}
