import spriteAtlas from "./studio-furniture-pixel.webp"

const SPRITES = {
  desk: "43 202 730 346",
  chair: "865 91 303 491",
  sofa: "35 756 747 381",
  plant: "851 673 360 490",
} as const

// Coordinates are in the atlas's original grid. The compressed WebP is
// displayed in those coordinates, so all four cropped sprites share one image.
export function StudioProp({ sprite, x, y, width, height }: {
  sprite: keyof typeof SPRITES
  x: number
  y: number
  width: number
  height: number
}) {
  return (
    <svg
      x={x}
      y={y}
      width={width}
      height={height}
      viewBox={SPRITES[sprite]}
      preserveAspectRatio="none"
      className="office-pixel-prop overflow-hidden"
      aria-hidden="true"
      pointerEvents="none"
    >
      <image className="office-pixel-sprite" href={spriteAtlas} width="1254" height="1254" />
    </svg>
  )
}
