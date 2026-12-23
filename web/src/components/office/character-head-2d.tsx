import type { HeadSilhouette } from "./avatar"

type Expression = "friendly" | "focused" | "resting"

// Original pixel masks. The shell shades are assigned at render time so each
// agent keeps its lane color in every pose, including when its expression changes.
const ROBOT = [
  "....OOOOOOO....",
  "..OOHHHHHHHOO..",
  ".OHHLLLLLLLMMO.",
  ".OLLLLLLLLLMMO.",
  "OTLLDDDDDDDMMSO",
  "OTLDDVVVVVDDMSO",
  "OTLDVVVVVVVDMSO",
  "OSLDVVVVVVVDMSO",
  ".OLDDVVVVVDDMO.",
  ".OLMDDDDDDDMMO.",
  "..OMMLLLMMMO...",
  "...OOOOOOOO....",
]
const ROUND = [
  ".....OOOOO.....",
  "...OOHHHHHOO...",
  "..OHLLLLLLLMO..",
  ".OHLLLLLLLLMMO.",
  ".OLDDDDDDDDMMO.",
  "OTDDVVVVVVDDMSO",
  "OTDVVVVVVVVDMSO",
  ".ODVVVVVVVVDMO.",
  ".OLDDVVVVDDMMO.",
  "..OLMDDDDMMMO..",
  "...OMLLLLMMO...",
  "....OOOOOOO....",
]
const HUMAN = [
  "....OOOOOOO....",
  "..OOHHHHHHHOO..",
  ".OHHHLLLLHMMMO.",
  ".OHLLLLLHHHMMO.",
  ".OLLLLHHHHHMMO.",
  "OTLLHHFFFFFFMSO",
  "OTLFFFFFFFFFMSO",
  ".OFFFFFFFFFFSO.",
  ".OFFWFFFFFFWSO.",
  "..OFFFFJFFFMO..",
  "...OMFFFFMO....",
  "....OOOOOO.....",
]

function makeSprite(rows: readonly string[]) {
  const paths = new Map<string, string>()
  rows.forEach((row, y) => {
    for (const match of row.matchAll(/([A-Z])\1*/g)) {
      const [run, color] = match
      if (!color || match.index === undefined) continue
      paths.set(color, (paths.get(color) ?? "") + `M${match.index} ${y}h${run.length}v1h-${run.length}Z`)
    }
  })
  return [...paths]
}

const ROBOT_SPRITE = makeSprite(ROBOT)
const ROUND_SPRITE = makeSprite(ROUND)
const HUMAN_SPRITE = makeSprite(HUMAN)
const ROUND_HEADS: readonly HeadSilhouette[] = ["round_one_antenna", "round_pointed_ears", "one_big_eye"]
const EYE_LIGHT = "#d4f7d9"

export function CharacterHead2D({ silhouette, accent, soft, expression }: {
  silhouette: HeadSilhouette
  accent: string
  soft: string
  expression: Expression
}) {
  const human = silhouette === "human"
  const sprite = human ? HUMAN_SPRITE : ROUND_HEADS.includes(silhouette) ? ROUND_SPRITE : ROBOT_SPRITE
  const colors: Record<string, string> = human
    ? { O: "#292737", H: "#545064", L: "#393449", M: "#8e5446", T: "#da885d", S: "#a76556", F: "#f0b887", W: "#e49172", J: "#a94e53" }
    : {
        O: "#233440", H: soft,
        L: `color-mix(in srgb, ${accent} 46%, #f7e3b2)`,
        M: `color-mix(in srgb, ${accent} 77%, #314759)`,
        T: "#a9e3ce", S: "#475c72", D: "#243847", V: "#162d37",
      }
  const resting = expression === "resting"
  const focused = expression === "focused"
  const scaleX = silhouette === "wide_two_antennae" ? 1.82 : 1.66
  return (
    <g transform={`translate(${-7.5 * scaleX} -10) scale(${scaleX} 1.66)`} shapeRendering="crispEdges" aria-hidden="true">
      {silhouette === "round_one_antenna" && (
        <path d="M7 0V-2H8V-3H10V-1H8V0Z" fill="#edb46f" />
      )}
      {silhouette === "wide_two_antennae" && (
        <path d="M3 2V0H2V-2H4V0H5V2ZM11 2V0H12V-2H14V0H13V2Z" fill="#77caba" />
      )}
      {silhouette === "round_pointed_ears" && (
        <path d="M1 4V0H2V1H3V2H4V3ZM11 3V2H12V1H13V0H14V4Z" fill={colors.M} />
      )}
      {silhouette === "square_side_bolts" && (
        <path d="M-1 5H1V8H-1ZM14 5H16V8H14Z" fill="#8ca7b2" />
      )}
      {sprite.map(([color, path]) => <path key={color} d={path} fill={colors[color]} />)}
      {human ? (
        <path d={resting ? "M5 7h2v1H5ZM9 7h2v1H9Z" : "M6 7h1v2H6ZM9 7h1v2H9Z"} fill="#473746" />
      ) : silhouette === "one_big_eye" ? (
        <path d={resting ? "M5 7h5v1H5Z" : "M6 5h3v1h1v2H9v1H6V8H5V6h1ZM7 6v2h1V6Z"} fill={EYE_LIGHT} fillRule="evenodd" />
      ) : (
        <>
          <path
            d={resting ? "M4 7h2v1H4ZM9 7h2v1H9Z" : focused ? "M4 6h2v2H4ZM9 6h2v2H9Z" : "M4 5h2v3H4ZM9 5h2v3H9Z"}
            fill={EYE_LIGHT}
          />
          <path d="M7 8h1v1H7Z" fill="#669f95" />
        </>
      )}
    </g>
  )
}
