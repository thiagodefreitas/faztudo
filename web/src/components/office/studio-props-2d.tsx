import fixtureAtlas from "./studio-fixtures-pixel.webp"
import furnitureAtlas from "./studio-furniture-pixel.webp"
import deskAtlas from "./studio-workshop-desks.webp"

const FURNITURE = {
  chair: "865 91 303 491",
  sofa: "35 756 747 381",
  plant: "851 673 360 490",
} as const

const DESKS = { deskWalnut: 0, deskOak: 1, deskSlate: 2 } as const

const FIXTURES = { coffee: 0, shelves: 1, readingLamp: 2, planter: 3 } as const

type Sprite = keyof typeof FURNITURE | keyof typeof FIXTURES | keyof typeof DESKS

function spriteFrame(sprite: Sprite) {
  if (sprite in FIXTURES) {
    return { atlas: fixtureAtlas, frame: `${FIXTURES[sprite as keyof typeof FIXTURES] * 72} 0 72 72`, w: 288, h: 72 }
  }
  if (sprite in DESKS) {
    return { atlas: deskAtlas, frame: `${DESKS[sprite as keyof typeof DESKS] * 240} 0 240 100`, w: 720, h: 100 }
  }
  return { atlas: furnitureAtlas, frame: FURNITURE[sprite as keyof typeof FURNITURE], w: 1254, h: 1254 }
}

// Coordinates stay in the selected atlas's logical grid so the pieces share
// their respective image and the browser can reuse it across the whole room.
export function StudioProp({ sprite, x, y, width, height }: {
  sprite: Sprite
  x: number
  y: number
  width: number
  height: number
}) {
  const { atlas, frame, w, h } = spriteFrame(sprite)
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
        href={atlas}
        width={w}
        height={h}
      />
    </svg>
  )
}
