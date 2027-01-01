import type { CSSProperties } from "react"
import type { HeadSilhouette } from "./avatar"
import atlas from "./studio-character-pixel.webp"

type Expression = "friendly" | "focused" | "resting"

const TILE = 48
const SPRITES = {
  square_visor: 0,
  round_one_antenna: 0,
  round_pointed_ears: 1,
  wide_two_antennae: 2,
  one_big_eye: 3,
  square_side_bolts: 4,
  neutral: 4,
  human: 5,
} satisfies Record<HeadSilhouette, number>

// Coordinates are in the sprite sheet's logical pixels. Each lid covers only
// the illuminated part of the face, leaving its frame and reflections intact.
const LIDS = [
  { cover: "M16 28h6v10h-6ZM28 28h6v10h-6Z", eyes: "M17 33h4v1h-4ZM29 33h4v1h-4Z", glass: "#21484d" },
  { cover: "M17 34h5v6h-5ZM27 34h5v6h-5Z", eyes: "M18 37h3v1h-3ZM28 37h3v1h-3Z", glass: "#182f3a" },
  { cover: "M14 30h6v7h-6ZM27 30h6v7h-6Z", eyes: "M15 34h4v1h-4ZM28 34h4v1h-4Z", glass: "#202e39" },
  { cover: "M19 23h10v3h3v12h-3v2H19v-2h-2V26h2Z", eyes: "M19 32h10v1H19Z", glass: "#2b5560" },
  { cover: "M14 30h6v8h-6ZM27 30h6v8h-6Z", eyes: "M15 34h4v1h-4ZM28 34h4v1h-4Z", glass: "#20323c" },
  { cover: "M10 31h9v9h-9ZM26 30h9v9h-9Z", eyes: "M11 35h7v1h-7ZM27 34h7v1h-7Z", glass: "#cc886b" },
] as const

export function CharacterHead2D({ silhouette, accent, expression, blink = false, seed = 0, facing = "front" }: {
  silhouette: HeadSilhouette
  accent: string
  expression: Expression
  blink?: boolean
  seed?: number
  facing?: "front" | "side" | "back"
}) {
  const sprite = SPRITES[silhouette]
  const lids = LIDS[sprite]
  const resting = expression === "resting"
  const antenna = silhouette === "round_one_antenna"
  const filter = antenna ? "hue-rotate(43deg)" : silhouette === "neutral" ? "saturate(0.35)" : undefined
  const rearPlate = silhouette === "human" ? "#433139" : "#273e4c"
  return (
    <g aria-hidden="true">
      {antenna && (
        <path d="M-1 -14v-7h4v-3h4v4H2v6Z" fill={accent} stroke="#263441" strokeWidth="1" shapeRendering="crispEdges" />
      )}
      <svg x="-17.5" y="-21" width="35" height="35" viewBox="0 0 48 48" overflow="hidden">
        <image
          href={atlas}
          x={-sprite * TILE}
          width={TILE * LIDS.length}
          height={TILE}
          className="office-pixel-sprite"
          style={{ filter }}
        />
        {facing !== "front" && (
          <g shapeRendering="crispEdges">
            {facing === "back" ? (
              <>
                <path d="M8 28h32v9h-3v4H11v-4H8Z" fill={rearPlate} />
                <path d="M14 30h20v2H14Zm0 4h15v2H14Z" fill={silhouette === "human" ? "#6c473c" : "#68898a"} opacity=".76" />
                <path d="M33 35h3v3h-3Z" fill={silhouette === "human" ? "#503339" : accent} />
              </>
            ) : (
              <>
                <path d={lids.cover} fill={lids.glass} />
                <path d="M24 28h6v2h4v6h-4v2h-6Z" fill={silhouette === "human" ? "#c98969" : "#354e59"} />
                <path d="M31 31h3v4h-3Z" fill={silhouette === "human" ? "#3d2734" : "#b6ebd6"} />
              </>
            )}
          </g>
        )}
        {facing === "front" && (resting || blink) && (
          <g
            className={resting ? undefined : "office-character-blink"}
            style={{ "--blink-period": `${4.9 + (seed % 8) * 0.39}s`, "--blink-offset": `-${(seed % 13) * 0.32}s` } as CSSProperties}
            shapeRendering="crispEdges"
          >
            <path d={lids.cover} fill={lids.glass} />
            <path d={lids.eyes} fill={silhouette === "human" ? "#513a3c" : "#7fa89f"} />
          </g>
        )}
      </svg>
    </g>
  )
}
