import { motion } from "motion/react"
import type { KeyboardEvent, MouseEvent } from "react"
import { identityOf } from "../../lib/avatar"
import { cx } from "../../lib/cx"
import {
  type Character2DView,
  derive2DCharacterView,
  type PinMotif,
} from "./avatar"
import { CharacterHead2D } from "./character-head-2d"
import { DESK_H, DESK_W } from "./layout"
import { type DayPhase, deskWaitStage, type WaitStage, WAIT_STAGE_LABEL } from "./life"
import type { DeskInfo, DeskState } from "./state"
import { StudioProp } from "./studio-props-2d"

const SANS = "Inter, ui-sans-serif, system-ui, sans-serif"

export interface OfficeDeskProps {
  desk: DeskInfo
  selected: boolean
  reducedMotion: boolean
  onSelect: (desk: DeskInfo) => void
  onOpenApproval: (desk: DeskInfo) => void
}

const BADGE_CLASS: Record<DeskState, string> = {
  idle: "bg-sidebar text-muted border-line",
  working: "bg-accent-soft text-accent border-accent/30",
  queued: "bg-sidebar text-muted border-line",
  waiting_approval: "bg-warn-soft text-warn border-warn/40",
  failed: "bg-danger-soft text-danger border-danger/40",
  out_of_quota: "bg-danger-soft text-danger border-danger/40",
}

const BADGE_TEXT: Record<DeskState, string> = {
  idle: "Idle",
  working: "Working",
  queued: "Queued",
  waiting_approval: "Waiting for approval",
  failed: "Failed",
  out_of_quota: "Out of quota",
}

export function DeskStateIcon({ state, className }: { state: DeskState; className?: string }) {
  switch (state) {
    case "idle":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="3.5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )
    case "working":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <path d="M4 2.8 9.2 6 4 9.2Z" fill="currentColor" />
        </svg>
      )
    case "queued":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="4.2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6 3.6V6l1.7 1.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
    case "waiting_approval":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <path
            d="M3.6 6.8V3.2M5.2 6.8V2.2M6.8 6.8V2.6M8.4 6.8V3.8M3.6 6.8c0 2 4.8 2 4.8 0"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      )
    case "failed":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <rect x="1.8" y="1.8" width="8.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4.1 4.1 7.9 7.9M7.9 4.1 4.1 7.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
    case "out_of_quota":
      return (
        <svg viewBox="0 0 12 12" className={className} fill="none" aria-hidden="true">
          <circle cx="6" cy="6" r="4.2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M3.1 8.9 8.9 3.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
  }
}

export function DeskStateBadge({
  state,
  onClick,
  testId,
}: {
  state: DeskState
  onClick?: (event: MouseEvent<HTMLElement>) => void
  testId?: string
}) {
  return (
    <span
      data-testid={testId}
      data-state-badge={state}
      onClick={onClick}
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        BADGE_CLASS[state],
        onClick && "cursor-pointer underline-offset-2 hover:underline",
      )}
    >
      <DeskStateIcon state={state} className="h-3 w-3 shrink-0" />
      <span>{BADGE_TEXT[state]}</span>
    </span>
  )
}

// The accent and soft tint of a desk, as CSS variables so light and dark work.
// A human Director has no hue of its own and uses the brand accent.
export function hueVars(desk: DeskInfo): { accent: string; soft: string } {
  if (desk.isDirector) return { accent: "var(--color-accent)", soft: "var(--color-accent-soft)" }
  const slot = (identityOf(desk.member).slot % 6) + 1
  return { accent: `var(--color-agent-${slot})`, soft: `var(--color-agent-${slot}-soft)` }
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text
}

// Keep the visible line short enough for the desk and add an ellipsis before SVG clipping.
const RUN_LINE_SHOWN = 17

export function runLineOf(request: string | undefined): string | undefined {
  if (!request) return undefined
  return clip(request, RUN_LINE_SHOWN)
}

function wrapHoverText(value: string, max = 28): string[] {
  const lines: string[] = []
  let line = ""
  for (const word of value.split(/\s+/)) {
    if (line && `${line} ${word}`.length > max) {
      lines.push(line)
      line = word
    } else {
      line = line ? `${line} ${word}` : word
    }
  }
  if (line) lines.push(line)
  return lines
}

const SCREEN_STROKE: Partial<Record<DeskState, string>> = {
  waiting_approval: "var(--color-warn)",
  failed: "var(--color-danger)",
}

function seedFromId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return hash
}

function MotifGlyph({
  motif,
  cx: x,
  cy: y,
  color,
  scale = 1,
}: {
  motif: PinMotif
  cx: number
  cy: number
  color: string
  scale?: number
}) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${scale})`}
      stroke={color}
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {motif === "</>" && (
        <path d="M-2.2 -1.6 -3.8 0 -2.2 1.6M2.2 -1.6 3.8 0 2.2 1.6M0.9 -2.2 -0.9 2.2" />
      )}
      {motif === "magnifier" && (
        <>
          <circle cx="-0.7" cy="-0.7" r="2" />
          <path d="M0.8 0.8 2.6 2.6" />
        </>
      )}
      {motif === "compass" && (
        <>
          <path d="M0 -2.4 -2 2.4M0 -2.4 2 2.4M-1.3 1H1.3" />
          <circle cx="0" cy="-2.5" r="0.4" fill={color} />
        </>
      )}
      {motif === "quill" && (
        <path d="M2.4 -2.4C-1.2 -2.4 -2.4 0 -2.4 2.4 0.4 2.2 2.4 0.6 2.4 -2.4ZM-2.4 2.4 -0.4 0.4" />
      )}
      {motif === "dot" && <circle cx="0" cy="0" r="1.3" fill={color} stroke="none" />}
    </g>
  )
}

function DeskChair2D({
  faceUp,
  empty,
  memberId,
}: {
  faceUp: boolean
  empty: boolean
  memberId: string
}) {
  const backY = faceUp ? 47 : 3
  return (
    <g data-testid={empty ? `empty-chair-${memberId}` : `chair-${memberId}`}>
      <g transform={empty ? `rotate(${faceUp ? 9 : -9} 60 ${backY + 16})` : undefined}>
        <StudioProp sprite="chair" x={43} y={backY} width={34} height={faceUp ? 34 : 43} />
      </g>
    </g>
  )
}

// A thin cobweb in the top left corner of the chair: someone has waited a long time.
function ChairCobweb({ faceUp, memberId }: { faceUp: boolean; memberId: string }) {
  const top = faceUp ? 54 : 3
  const sign = faceUp ? -1 : 1
  return (
    <g data-testid={`cobweb-${memberId}`} fill="none" stroke="var(--color-muted)" strokeWidth="0.9" strokeOpacity="0.8" strokeLinecap="round">
      <title>Cobweb: waiting a long time</title>
      <path d={`M39 ${top}L55 ${top}M39 ${top}L39 ${top + 16 * sign}M39 ${top}L51 ${top + 12 * sign}`} />
      <path d={`M45 ${top}Q45 ${top + 6 * sign} 39 ${top + 6 * sign}M50 ${top}Q49 ${top + 10 * sign} 39 ${top + 11 * sign}`} />
    </g>
  )
}

function SeatedCharacter2D({
  view,
  memberId,
  hue,
  busyForHandle,
  glanceDelay,
  waitStage,
}: {
  view: Character2DView
  memberId: string
  hue: { accent: string; soft: string }
  busyForHandle: string | undefined
  glanceDelay: number
  waitStage?: WaitStage | undefined
}) {
  const {
    figure,
    identity,
    pose,
    headCenter,
    torsoRect,
    leftShoulder,
    rightShoulder,
    leftHand,
    rightHand,
    eyesClosed,
    idleGlance,
  } = view
  const animate = pose.animated
  const isHuman = figure === "human"
  // Past the first minutes of a wait the raised hand gives way to crossed arms, and a
  // long wait ends with the head down. The Approve badge stays either way.
  const impatient = pose.pose === "waiting_approval" && waitStage !== undefined && waitStage !== "fresh"
  const dozing = pose.pose === "waiting_approval" && waitStage === "dozing"

  return (
    <g data-testid={`character-${memberId}`} data-figure={figure} data-pose={pose.pose}>
      {busyForHandle && (
        <rect
          data-testid={`busy-ring-${memberId}`}
          x="39"
          y={view.facing === "up" ? "38" : "1"}
          width="42"
          height="39"
          rx="19"
          fill="none"
          stroke={hue.accent}
          strokeOpacity="0.38"
          strokeWidth="1.5"
        />
      )}

      {/* Seated torso (human clothes with collar/lapel for the Director, robot torso for agents) */}
      {isHuman ? (
        <g data-testid={`human-clothes-${memberId}`}>
          {/* Neck */}
          <rect
            x="57.5"
            y={torsoRect.y - 3.5}
            width="5"
            height="5"
            rx="2"
            fill={hue.soft}
            stroke={hue.accent}
            strokeWidth="1.1"
          />
          {/* Rounded shoulders and jacket */}
          <path
            d={`M${torsoRect.x} ${torsoRect.y + torsoRect.h}V${torsoRect.y + 6}C${torsoRect.x} ${torsoRect.y + 1.5} ${torsoRect.x + 4} ${torsoRect.y} ${torsoRect.x + 8} ${torsoRect.y}H${torsoRect.x + torsoRect.w - 8}C${torsoRect.x + torsoRect.w - 4} ${torsoRect.y} ${torsoRect.x + torsoRect.w} ${torsoRect.y + 1.5} ${torsoRect.x + torsoRect.w} ${torsoRect.y + 6}V${torsoRect.y + torsoRect.h}Z`}
            fill={hue.accent}
          />
          {/* Shirt V-collar and lapel */}
          <path
            d={`M55.5 ${torsoRect.y + 0.5}L60 ${torsoRect.y + 7.5}L64.5 ${torsoRect.y + 0.5}Z`}
            fill="var(--color-surface)"
          />
          <path
            d={`M55.5 ${torsoRect.y + 0.8}L60 ${torsoRect.y + 7.5}L64.5 ${torsoRect.y + 0.8}M60 ${torsoRect.y + 7.5}V${torsoRect.y + torsoRect.h - 1.5}`}
            stroke={hue.soft}
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </g>
      ) : (
        <>
          <g transform={`translate(${torsoRect.x} ${torsoRect.y}) scale(${torsoRect.w / 28} ${torsoRect.h / 15})`} shapeRendering="crispEdges">
            <path d="M5 0H23V2H26V5H28V13H25V15H3V13H0V5H2V2H5Z" fill="#263e4d" />
            <path d="M5 2H23V4H26V12H23V13H5V12H2V4H5Z" fill={`color-mix(in srgb, ${hue.accent} 62%, #b6cba8)`} />
            <path d="M4 5H6V3H19V5H8V8H4Z" fill={hue.soft} fillOpacity="0.72" />
            <path d="M19 11H24V7H26V12H23V13H5V12H19Z" fill={hue.accent} />
            <path d="M8 8H16V12H8Z" fill="#375260" />
            <path d="M9 9H12V10H9Z" fill="#98d3be" />
          </g>
        </>
      )}

      {/* Persona role chest pin */}
      {identity.pinMotif && (
        <g
          data-testid={`role-pin-${memberId}`}
          data-motif={identity.pinMotif}
          transform={`translate(${torsoRect.x + torsoRect.w - 6} ${torsoRect.y + 7.5})`}
        >
          <circle r="4.6" fill={hue.soft} stroke={hue.accent} strokeWidth="1" />
          <MotifGlyph motif={identity.pinMotif} cx={0} cy={0} color={hue.accent} scale={0.78} />
        </g>
      )}

      {/* Non-typing arm poses (rest, raised, stretch, slumped) */}
      {impatient && (
        <g data-testid={`crossed-arms-${memberId}`} stroke={hue.accent} strokeWidth="3.6" strokeLinecap="round">
          <title>Arms crossed, waiting</title>
          <path d={`M${leftShoulder.x + 3} ${leftShoulder.y + 1}L${rightShoulder.x - 3} ${rightShoulder.y + 9}`} />
          <path d={`M${rightShoulder.x - 3} ${rightShoulder.y + 1}L${leftShoulder.x + 3} ${leftShoulder.y + 9}`} />
        </g>
      )}

      {pose.pose !== "working" && !impatient && (
        <g
          data-testid={
            pose.pose === "done_recently"
              ? `stretch-pose-${memberId}`
              : pose.pose === "failed"
                ? `slumped-pose-${memberId}`
                : `arms-${memberId}`
          }
        >
          <path
            d={`M${leftShoulder.x} ${leftShoulder.y}L${leftHand.x} ${leftHand.y}`}
            stroke={hue.accent}
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          <circle
            cx={leftHand.x}
            cy={leftHand.y}
            r="2.8"
            fill={isHuman ? hue.soft : hue.accent}
            stroke={isHuman ? hue.accent : hue.soft}
            strokeWidth="1.1"
          />

          <motion.g
            data-testid={pose.rightArm === "raised" ? `raised-arm-${memberId}` : undefined}
            style={{ transformOrigin: `${rightShoulder.x}px ${rightShoulder.y}px` }}
            animate={pose.rightArm === "raised" && animate ? { rotate: [0, -9, 0, 0] } : undefined}
            transition={
              pose.rightArm === "raised" && animate
                ? { duration: 2.2, repeat: Infinity, ease: "easeInOut", times: [0, 0.25, 0.5, 1] }
                : undefined
            }
          >
            <path
              d={`M${rightShoulder.x} ${rightShoulder.y}L${rightHand.x} ${rightHand.y}`}
              stroke={hue.accent}
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <circle
              cx={rightHand.x}
              cy={rightHand.y}
              r="2.8"
              fill={isHuman ? hue.soft : hue.accent}
              stroke={isHuman ? hue.accent : hue.soft}
              strokeWidth="1.1"
            />
          </motion.g>
        </g>
      )}

      {/* Character head derived from AgentAvatar silhouettes (or friendly human head for the Director) */}
      <g
        data-testid={dozing ? `drooped-head-${memberId}` : undefined}
        transform={`translate(${headCenter.x} ${headCenter.y + (dozing ? 3 : 0)}) rotate(${dozing ? 10 : 0})`}
      >
        <motion.g
          data-testid={`desk-avatar-${memberId}`}
          data-glance={idleGlance ? "true" : "false"}
          data-silhouette={identity.headSilhouette}
          animate={idleGlance ? { rotate: [0, 0, -7, 5, 0, 0] } : undefined}
          transition={
            idleGlance
              ? {
                  duration: 6.4,
                  delay: glanceDelay,
                  repeat: Infinity,
                  ease: "easeInOut",
                  times: [0, 0.68, 0.76, 0.86, 0.94, 1],
                }
              : undefined
          }
        >
          <g transform={isHuman ? "translate(0 -1) scale(1.13)" : "translate(0 -1) scale(1.25)"}>
            <CharacterHead2D
              silhouette={identity.headSilhouette}
              accent={hue.accent}
              expression={eyesClosed || dozing ? "resting" : pose.pose === "working" ? "focused" : "friendly"}
              blink={animate && !eyesClosed && !dozing}
              seed={seedFromId(memberId)}
            />
          </g>
        </motion.g>
      </g>
    </g>
  )
}

// One compact desk of the room, drawn in a 120x108 box at (x, y). Each agent
// is drawn as a 2D flat character sitting at its desk (or an empty chair with
// a reset note when out of quota), matching the 3D office poses.
export function RoomDesk({
  desk,
  x,
  y,
  scale,
  facing = "down",
  lastMessageAt,
  now,
  selected,
  reducedMotion,
  onSelect,
  onOpenApproval,
  inLounge = false,
  walking = false,
  phase = "day",
}: OfficeDeskProps & {
  x: number
  y: number
  scale: number
  facing?: "up" | "down"
  lastMessageAt?: number | string | undefined
  now?: number | undefined
  // The agent is in the lounge: the chair is empty and a mug stays on the desk.
  inLounge?: boolean
  walking?: boolean
  phase?: DayPhase
}) {
  const { member, state: deskState, outOfQuota, elapsedText, runTitle } = desk
  const hue = hueVars(desk)
  const view = derive2DCharacterView(desk, { reducedMotion, facing, lastMessageAt, now })
  const { figure, initials, identity, pose } = view
  const state: DeskState = pose.pose === "working" ? "working" : deskState
  const stateLabel = state === "working" ? "working" : desk.stateLabel
  const isHuman = figure === "human"
  const dimmed = state === "out_of_quota" || outOfQuota
  const animate = pose.animated
  const screenStroke =
    pose.monitorMode === "glow" || pose.monitorMode === "persona_badge"
      ? hue.accent
      : (SCREEN_STROKE[state] ?? "var(--color-line)")
  const lineStroke =
    pose.monitorMode === "glow" ? `color-mix(in srgb, ${hue.accent} 40%, #d2f3dd)` : "var(--office-paper)"
  const lit =
    pose.monitorMode === "glow" ||
    pose.monitorMode === "approval" ||
    pose.monitorMode === "error" ||
    pose.monitorMode === "persona_badge"
  const faceUp = facing === "up"
  const glanceDelay = (seedFromId(member.id) % 7) * 0.45
  // Waiting on a person escalates with time; only a desk that shows the approval card does.
  const waitStage = pose.showApprovalCard && now !== undefined ? deskWaitStage(desk, now) : undefined
  const waitLabel = waitStage ? WAIT_STAGE_LABEL[waitStage] : undefined
  const seated = view.seated && !inLounge && !walking
  const lampLit = phase === "night" && !pose.showRedLamp && !dimmed
  const describe = [inLounge ? "in the lounge, free" : undefined, waitLabel].filter(Boolean).join(", ")

  const ariaParts = [member.display_name, stateLabel]
  if (state === "working" && elapsedText) ariaParts.push(`elapsed ${elapsedText}`)
  if (dimmed && state !== "out_of_quota") ariaParts.push("out of quota")
  const busyFor = desk.busyFor
  if (busyFor) ariaParts.push(`busy for @${busyFor.handle}`)
  const baseHover = busyFor
    ? `${member.display_name} - busy for @${busyFor.handle}`
    : state === "working" && elapsedText
      ? `${member.display_name} - working (${elapsedText})`
      : `${member.display_name} - ${stateLabel}`
  const request = desk.runRequest ?? runTitle
  const hoverTitle = request ? `${baseHover}: ${request}` : baseHover
  const activeRun = state === "working" || state === "queued" || state === "waiting_approval"
  const runLine = activeRun && desk.currentRun ? runLineOf(request) : undefined
  const statusColor =
    state === "working"
      ? hue.accent
      : state === "waiting_approval"
        ? "var(--color-warn)"
        : state === "failed"
          ? "var(--color-danger)"
          : dimmed
            ? "var(--color-faint)"
            : "var(--color-line)"
  const sentence = request || stateLabel
  const laneLabel = desk.lane?.id ?? desk.laneId ?? "No lane"
  const hoverMeta = elapsedText ? `${laneLabel} - ${elapsedText}` : laneLabel
  const hoverLines = wrapHoverText(sentence)
  const hoverHeight = 28 + hoverLines.length * 15
  const hoverTop = -hoverHeight - 10

  // An exhausted agent keeps its face so the team stays recognizable; it is dimmed and greyed.
  const character = (
    <g
      data-testid={dimmed ? `dimmed-avatar-${member.id}` : undefined}
      opacity={dimmed ? 0.55 : 1}
      style={dimmed ? { filter: "grayscale(0.8)" } : undefined}
    >
      <SeatedCharacter2D
        view={view}
        memberId={member.id}
        hue={hue}
        busyForHandle={busyFor?.handle}
        glanceDelay={glanceDelay}
        waitStage={waitStage}
      />
    </g>
  )

  function handleApprovalClick(event: MouseEvent<SVGGElement>) {
    event.stopPropagation()
    onOpenApproval(desk)
  }

  function handleKeyDown(event: KeyboardEvent<SVGGElement>) {
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    onSelect(desk)
  }

  const deskTop = faceUp ? 15 : 37
  const deskSprite = isHuman ? "deskOak" : view.identity.pinMotif ? "deskWalnut" : "deskSlate"
  const deskElement = (
    <g opacity={dimmed ? 0.65 : 1}>
      <ellipse cx="62" cy={deskTop + 35} rx="51" ry="8" fill="#201f24" fillOpacity=".42" />
      <ellipse cx="61" cy={deskTop + 35} rx="41" ry="5" fill="#201f24" fillOpacity=".24" />
      <StudioProp sprite={deskSprite} x={7} y={deskTop} width={106} height={40} />
      <g transform={`translate(0 ${deskTop})`} shapeRendering="crispEdges" aria-hidden="true">
        <path d="M37 9H82L85 22H34Z" fill="#243739" fillOpacity=".82" />
        <path d="M16 13h16v6H15Zm2-4h13v4H17Z" fill="#3b3631" />
        <path d="M16 12h16v4H16Zm2-4h13v4H18Z" fill={isHuman ? "#b3744f" : hue.accent} />
        <path d="M16 16h16v2H16Zm2-4h13v1H18Zm3-3h5v1h-5Z" fill="#ead7ad" />
        {!isHuman && !pose.showRedLamp && !inLounge && (
          <>
            <path d="M94 14h10v3H94Z" fill="#46332a" />
            <path d="M99 14v-7l-4-3" stroke="#483630" strokeWidth="2" fill="none" />
            <path d="M91 3h7v3h-7Z" fill={lampLit ? "#ffdb87" : "#cba16a"} />
            <path d="M92 3h5v1h-5Z" fill="#f3d09b" />
          </>
        )}
      </g>
      {isHuman ? (
        <g data-testid={`nameplate-${member.id}`}>
          <rect
            x="88"
            y={faceUp ? "19" : "43"}
            width="20"
            height="12"
            rx="3"
            fill={hue.soft}
            stroke={hue.accent}
            strokeWidth="1.2"
          />
          <text
            x="98"
            y={faceUp ? "27.5" : "51.5"}
            textAnchor="middle"
            fontSize="7.5"
            fontFamily="monospace"
            fontWeight="700"
            fill={hue.accent}
          >
            {initials}
          </text>
        </g>
      ) : null}

      {pose.monitorMode === "glow" && (
        <motion.ellipse
          data-testid={`monitor-glow-${member.id}`}
          cx="60"
          cy={faceUp ? 26 : 50}
          rx="36"
          ry="16"
          fill={hue.accent}
          fillOpacity={0.18}
          animate={animate ? { fillOpacity: [0.1, 0.26, 0.1] } : undefined}
          transition={animate ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : undefined}
        />
      )}

      {/* Failed state: red desk lamp with soft red pool on the desk corner */}
      {pose.showRedLamp && (
        <g data-testid={`red-lamp-${member.id}`}>
          <ellipse
            cx="94"
            cy={faceUp ? "26" : "49"}
            rx="14"
            ry="8"
            fill="var(--color-danger)"
            fillOpacity="0.22"
          />
          <rect x="93" y={faceUp ? "27" : "50"} width="8" height="2.5" rx="1" fill="var(--color-line)" />
          <path
            d={faceUp ? "M97 27L99 17L92 15" : "M97 50L99 40L92 38"}
            stroke="var(--color-faint)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d={faceUp ? "M88 18L94 12L96 19Z" : "M88 41L94 35L96 42Z"}
            fill="var(--color-danger)"
          />
        </g>
      )}

      {/* A mug left behind: the agent is in the lounge. */}
      {inLounge && (
        <g data-testid={`mug-${member.id}`}>
          <title>Mug left on the desk</title>
          <rect x="80" y={faceUp ? "20" : "44"} width="8" height="9" rx="2" fill="var(--color-surface)" stroke="var(--color-muted)" strokeWidth="1.2" />
          <path d={faceUp ? "M88 22.5H91V26.5H88" : "M88 46.5H91V50.5H88"} fill="none" stroke="var(--color-muted)" strokeWidth="1.2" />
          <path d={faceUp ? "M82 18Q83 16 82 14M85 18Q86 16 85 14" : "M82 42Q83 40 82 38M85 42Q86 40 85 38"} fill="none" stroke="var(--color-faint)" strokeWidth="1" strokeLinecap="round" />
        </g>
      )}

      {/* At night the desk lamp is on: a warm pool on the desk. */}
      {lampLit && (
        <g data-testid={`desk-lamp-${member.id}`} aria-hidden="true">
          <ellipse cx="94" cy={faceUp ? "26" : "49"} rx="15" ry="8" fill="#ffd27a" fillOpacity="0.42" />
          <rect x="92" y={faceUp ? "27" : "50"} width="7" height="2.5" rx="1" fill="var(--color-line)" />
          <circle cx="97" cy={faceUp ? "22" : "45"} r="2.4" fill="#ffd27a" />
        </g>
      )}

      <rect x="56" y={faceUp ? "32" : "54"} width="8" height="3" rx="1" fill="#3d494a" />
      <rect
        x="44"
        y={faceUp ? "17" : "39"}
        width="32"
        height="16"
        rx="0.5"
        fill={pose.monitorMode === "persona_badge" ? hue.soft : "var(--office-monitor)"}
        stroke={lit ? screenStroke : "var(--office-wood-edge)"}
        strokeWidth={lit ? 1.6 : 1.2}
      />

      {pose.monitorMode === "glow" ? (
        <g data-testid={`monitor-lines-${member.id}`}>
          <motion.path
            d={faceUp ? "M49 22H66" : "M49 44H66"}
            stroke={lineStroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            animate={animate ? { opacity: [0.4, 1, 0.4] } : undefined}
            transition={animate ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" } : undefined}
          />
          <path d={faceUp ? "M49 27H60" : "M49 49H60"} stroke="var(--office-paper)" strokeOpacity="0.72" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      ) : pose.monitorMode === "persona_badge" && pose.personaBadgeMotif ? (
        <g
          data-testid={`monitor-persona-badge-${member.id}`}
          data-motif={pose.personaBadgeMotif}
          data-persona-role={pose.personaBadgeRole ?? undefined}
        >
          <MotifGlyph
            motif={pose.personaBadgeMotif}
            cx={60}
            cy={faceUp ? 25 : 47}
            color={hue.accent}
            scale={1.25}
          />
        </g>
      ) : pose.monitorMode === "approval" || pose.monitorMode === "error" ? (
        <g transform={`translate(60 ${deskTop + 10})`} shapeRendering="crispEdges">
          <path d="M-11-3h2v6h-2Z" fill={screenStroke} />
          <path d={pose.monitorMode === "approval" ? "M-4-3H0V-1H-1V2H0V4H-4V2H-3V-1H-4Z" : "M-4-3h5v2h-1v3h-3v-3h-1Zm1 6h3v1h-3Z"} fill={screenStroke} />
          <path d="M3-2h6v1H3Zm0 3h8v1H3Z" fill="#ded6ad" />
        </g>
      ) : pose.monitorMode === "clock" ? (
        <g data-testid={`monitor-clock-${member.id}`} transform={`translate(60 ${faceUp ? 25 : 47})`}>
          <circle r="4.5" fill="none" stroke="var(--color-muted)" strokeWidth="1.2" />
          <path d="M0 -2.5V0L1.8 1.2" stroke="var(--color-muted)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        </g>
      ) : (
        <g strokeLinecap="round" strokeWidth="1.5" stroke={lineStroke} strokeOpacity={pose.monitorMode === "off" ? 0.25 : 0.6}>
          <path d={faceUp ? "M49 22H68" : "M49 44H68"} />
          <path d={faceUp ? "M49 27H60" : "M49 49H60"} />
        </g>
      )}
      <g transform={`translate(46 ${faceUp ? 35 : 57})`} shapeRendering="crispEdges">
        <path d="M2 0H26L28 5H0Z" fill="#3f514f" stroke="#304240" strokeWidth="0.65" />
        <path d="M3 2H25M2 3.5H26" stroke="#ccdbc9" strokeWidth="0.7" strokeDasharray="1.15 1.15" />
      </g>

      {/* Small progress pulse on the desk front while running. */}
      {state === "working" && (
        <g data-testid={`progress-pulse-${member.id}`} data-animated={animate ? "true" : "false"}>
          <rect x="34" y={faceUp ? "12" : "66"} width="52" height="3" rx="1.5" fill={hue.soft} />
          <motion.rect
            x="34"
            y={faceUp ? "12" : "66"}
            width="22"
            height="3"
            rx="1.5"
            fill={hue.accent}
            animate={animate ? { x: [34, 64, 34], opacity: [0.65, 1, 0.65] } : undefined}
            transition={animate ? { duration: 1.5, repeat: Infinity, ease: "easeInOut" } : undefined}
          />
        </g>
      )}
    </g>
  )

  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g
        role="button"
        tabIndex={0}
        aria-label={ariaParts.join(", ")}
        aria-pressed={selected}
        data-testid={`desk-${member.id}`}
        data-figure={figure}
        data-state={state}
        data-pose={pose.pose}
        data-cli={identity.cli}
        data-head={identity.headSilhouette}
        data-role-pin={identity.rolePin ?? undefined}
        aria-description={describe || undefined}
        data-whereabouts={inLounge ? "lounge" : "desk"}
        data-wait-stage={waitStage}
        data-seated={seated ? "true" : "false"}
        data-monitor-mode={pose.monitorMode}
        data-busy-for={busyFor?.handle}
        data-director={desk.isDirector ? "true" : "false"}
        data-facing={facing}
        data-out-of-quota={dimmed ? "true" : "false"}
        onClick={() => onSelect(desk)}
        onKeyDown={handleKeyDown}
        className="group cursor-pointer outline-none"
      >
        <title>{hoverTitle}</title>
        <defs>
          <clipPath id={`desk-copy-${member.id}`}>
            <rect x="4" y={faceUp ? "90" : "86"} width="112" height="18" />
          </clipPath>
        </defs>
        <rect width={DESK_W} height={DESK_H} fill="transparent" />
        <rect
          x="1"
          y="1"
          width={DESK_W - 2}
          height={DESK_H - 2}
          rx="12"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2"
          className="opacity-0 group-focus-visible:opacity-100"
        />
        {selected && (
          <rect
            x="1"
            y="1"
            width={DESK_W - 2}
            height={DESK_H - 2}
            rx="12"
            fill="var(--color-accent-soft)"
            fillOpacity="0.5"
            stroke="var(--color-accent)"
            strokeWidth="1.5"
          />
        )}

        <g className="transition-transform duration-150 ease-out group-hover:-translate-y-[3px] motion-reduce:transition-none">
          {faceUp ? (
            <>
              {deskElement}
              <DeskChair2D faceUp={faceUp} empty={!seated} memberId={member.id} />
              {seated && character}
            </>
          ) : (
            <>
              <DeskChair2D faceUp={faceUp} empty={!seated} memberId={member.id} />
              {seated && character}
              {waitStage && waitStage !== "fresh" && waitStage !== "restless" && <ChairCobweb faceUp={faceUp} memberId={member.id} />}
              {deskElement}
            </>
          )}
          {faceUp && waitStage && waitStage !== "fresh" && waitStage !== "restless" && <ChairCobweb faceUp={faceUp} memberId={member.id} />}

          {state === "working" && seated && (
            <g data-testid={`typing-hands-${member.id}`} data-animated={animate ? "true" : "false"}>
              <path
                d={`M${view.leftShoulder.x} ${view.leftShoulder.y}Q${view.leftHand.x - 4} ${view.leftHand.y} ${view.leftHand.x} ${view.leftHand.y}`}
                stroke={hue.accent}
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeOpacity="0.85"
              />
              <path
                d={`M${view.rightShoulder.x} ${view.rightShoulder.y}Q${view.rightHand.x + 4} ${view.rightHand.y} ${view.rightHand.x} ${view.rightHand.y}`}
                stroke={hue.accent}
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeOpacity="0.85"
              />
              <motion.circle
                cx={view.leftHand.x}
                cy={view.leftHand.y}
                r="3"
                fill={isHuman ? hue.soft : hue.accent}
                stroke={isHuman ? hue.accent : undefined}
                strokeWidth={isHuman ? "1.1" : undefined}
                animate={animate ? { y: [0, -1.3, 0] } : undefined}
                transition={animate ? { duration: 0.52, repeat: Infinity, ease: "easeInOut" } : undefined}
              />
              <motion.circle
                cx={view.rightHand.x}
                cy={view.rightHand.y}
                r="3"
                fill={isHuman ? hue.soft : hue.accent}
                stroke={isHuman ? hue.accent : undefined}
                strokeWidth={isHuman ? "1.1" : undefined}
                animate={animate ? { y: [-1.3, 0, -1.3] } : undefined}
                transition={animate ? { duration: 0.52, repeat: Infinity, ease: "easeInOut" } : undefined}
              />
            </g>
          )}

          {state === "working" && elapsedText && (
            <g data-testid={`elapsed-${member.id}`}>
              <rect x="87" y="2" width="44" height="16" rx="8" fill={hue.soft} />
              <text x="109" y="13.5" textAnchor="middle" fontSize="10" fontFamily={SANS} fontWeight="600" fill={hue.accent}>
                {elapsedText}
              </text>
            </g>
          )}

          {state === "queued" && (
            <g data-testid={`clock-badge-${member.id}`} transform="translate(90 12)">
              <circle r="8.5" fill="var(--color-surface)" stroke="var(--color-line)" strokeWidth="1.4" />
              <circle r="5" fill="none" stroke="var(--color-muted)" strokeWidth="1.2" />
              <path d="M0 -3V0L2 1.3" stroke="var(--color-muted)" strokeWidth="1.2" strokeLinecap="round" fill="none" />
            </g>
          )}

          {/* Waiting for approval: raised hand + small floating card above the desk */}
          {pose.showApprovalCard && (
            <g
              data-testid={`approval-card-${member.id}`}
              onClick={handleApprovalClick}
              className="cursor-pointer"
            >
              <g data-testid={`raised-hand-badge-${member.id}`} data-wait-stage={waitStage}>
                {waitLabel && <title>{`Approve: ${waitLabel}`}</title>}
                <rect x="90" y="1" width="40" height="18" rx="9" fill="var(--color-warn-soft)" />
                <text x="110" y="13" textAnchor="middle" fontSize="10" fontFamily={SANS} fontWeight="600" fill="var(--color-warn)">
                  Approve
                </text>
              </g>
              {waitStage && waitStage !== "fresh" && (
                <g data-testid={`wait-hourglass-${member.id}`} transform="translate(86 32)">
                  <title>{`Waiting: ${waitLabel}`}</title>
                  <path d="M-4 -6H4M-4 6H4M-3.2 -6C-3.2 -1 3.2 -1 3.2 -6M-3.2 6C-3.2 1 3.2 1 3.2 6" fill="none" stroke="var(--color-warn)" strokeWidth="1.3" strokeLinecap="round" />
                  <path d="M-1.6 5H1.6L0 2.6Z" fill="var(--color-warn)" />
                </g>
              )}
              {waitStage === "dozing" && (
                <g data-testid={`dozing-z-${member.id}`}>
                  <title>Fell asleep waiting</title>
                  <text x="80" y="9" fontSize="11" fontFamily={SANS} fontWeight="700" fill="var(--color-muted)">z</text>
                  <text x="86" y="2" fontSize="8" fontFamily={SANS} fontWeight="700" fill="var(--color-faint)">z</text>
                </g>
              )}
            </g>
          )}

          {state === "failed" && (
            <g data-testid={`danger-badge-${member.id}`} transform="translate(90 12)">
              <rect x="-8.5" y="-8.5" width="17" height="17" rx="4" fill="var(--color-danger-soft)" stroke="var(--color-danger)" strokeWidth="1.4" />
              <path d="M-3 -3L3 3M3 -3L-3 3" stroke="var(--color-danger)" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          )}

        </g>

        <g
          data-testid={`status-ring-${member.id}`}
          data-status={state}
          transform={`translate(${view.headCenter.x} ${view.headCenter.y})`}
        >
          {!inLounge && state !== "idle" && (
            <circle cx="24" cy="-7" r="3" fill={statusColor} stroke="var(--office-paper)" strokeWidth="1.4" />
          )}
        </g>
        <g
          data-testid={`desk-hover-${member.id}`}
          className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none"
        >
          <rect x="-40" y={hoverTop} width="200" height={hoverHeight} rx="8" fill="var(--color-surface)" stroke="var(--color-line)" />
          {hoverLines.map((line, index) => (
            <text key={`${index}-${line}`} x="-30" y={hoverTop + 18 + index * 15} fontSize="12" fontFamily={SANS} fontWeight="600" fill="var(--color-ink)">
              {line}
            </text>
          ))}
          <text x="-30" y={hoverTop + 18 + hoverLines.length * 15} fontSize="11" fontFamily={SANS} fill="var(--color-muted)">
            {hoverMeta}
          </text>
        </g>
        <text x="60" y={faceUp ? "91" : "85"} textAnchor="middle" fontSize="15" fontFamily={SANS} fontWeight="700" fill="var(--office-name, var(--color-ink))">
          {clip(member.display_name, 12)}
        </text>
        {runLine && !dimmed && (
          <text
            data-testid={`run-line-${member.id}`}
            x="60"
            y={faceUp ? "106" : "100"}
            textAnchor="middle"
            fontSize="11"
            fontFamily={SANS}
            fill="var(--office-caption, var(--color-muted))"
            clipPath={`url(#desk-copy-${member.id})`}
          >
            {runLine}
          </text>
        )}
        {dimmed && (
          <g data-testid={`quota-tag-${member.id}`}>
            <rect x="10" y="88" width="100" height="16" rx="8" fill="var(--color-danger-soft)" />
            <text x="60" y="99.5" textAnchor="middle" fontSize="11" fontFamily={SANS} fontWeight="600" fill="var(--color-danger)">
              {pose.quotaNote ?? "out of quota"}
            </text>
          </g>
        )}
      </g>
    </g>
  )
}

