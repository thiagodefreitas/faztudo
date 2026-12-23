import fixtureAtlas from "./studio-fixtures-pixel.webp"
import furnitureAtlas from "./studio-furniture-pixel.webp"

const FURNITURE = {
  desk: "43 202 730 346",
  chair: "865 91 303 491",
  sofa: "35 756 747 381",
  plant: "851 673 360 490",
} as const

const FIXTURES = { coffee: 0, shelves: 1, readingLamp: 2, planter: 3 } as const

function isFixture(sprite: keyof typeof FURNITURE | keyof typeof FIXTURES): sprite is keyof typeof FIXTURES {
  return Object.hasOwn(FIXTURES, sprite)
}

// Coordinates stay in the selected atlas's logical grid so the pieces share
// their respective image and the browser can reuse it across the whole room.
export function StudioProp({ sprite, x, y, width, height }: {
  sprite: keyof typeof FURNITURE | keyof typeof FIXTURES
  x: number
  y: number
  width: number
  height: number
}) {
  const fixture = isFixture(sprite)
  const frame = fixture ? `${FIXTURES[sprite] * 72} 0 72 72` : FURNITURE[sprite]
  return (
    <svg
      x={x}
      y={y}
      width={width}
      height={height}
      viewBox={frame}
      preserveAspectRatio="none"
      className="office-pixel-prop overflow-hidden"
      aria-hidden="true"
      pointerEvents="none"
    >
      <image
        className="office-pixel-sprite"
        href={fixture ? fixtureAtlas : furnitureAtlas}
        width={fixture ? 288 : 1254}
        height={fixture ? 72 : 1254}
      />
    </svg>
  )
}
