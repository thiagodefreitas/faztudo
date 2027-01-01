import { useFrame } from "@react-three/fiber"
import { createContext, useEffect, useMemo, type ReactNode } from "react"
import { CanvasTexture, RepeatWrapping } from "three"
import { nextCodeScroll } from "./life"
import { studioCanvasTexture } from "./studio-textures"

const STATUS = {
  approval: { title: "Awaiting approval", short: "WAITING", color: "#f6be69" },
  error: { title: "Run failed", short: "FAILED", color: "#f8a69e" },
  clock: { title: "Queued", short: "QUEUED", color: "#9bc6e4" },
  dim: { title: "Desk ready", short: "READY", color: "#95d4bd" },
} as const

type DeskStatusScreen = keyof typeof STATUS
interface OfficeScreens {
  code: CanvasTexture | null
  status: Partial<Record<DeskStatusScreen, CanvasTexture>>
}

export const CodeScreenContext = createContext<OfficeScreens>({ code: null, status: {} })

const CODE_LINES = [
  "const pose = state()",
  "if (working) {",
  "  hands.type()",
  "  screen.scroll()",
  "}",
  "lane.ok && commit",
  "return frame + 1",
  "agent.step(now)",
]

function createCodeTexture() {
  const screen = studioCanvasTexture(128, 256)
  if (!screen) return null
  const { ctx, texture } = screen
  ctx.fillStyle = "#102027"
  ctx.fillRect(0, 0, 128, 256)
  ctx.font = "12px ui-monospace, monospace"
  const lineH = 16
  for (let pass = 0; pass < 2; pass += 1) {
    CODE_LINES.forEach((line, index) => {
      const y = 14 + index * lineH + pass * CODE_LINES.length * lineH
      ctx.fillStyle = index % 3 === 0 ? "#7dcea0" : "#d5e7ef"
      ctx.fillText(line, 6, y)
    })
  }
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  return texture
}

function createStatusTextures(): OfficeScreens["status"] {
  const textures: OfficeScreens["status"] = {}
  for (const [mode, { title, short, color }] of Object.entries(STATUS)) {
    const screen = studioCanvasTexture(384, 144)
    if (!screen) continue
    const { ctx, texture } = screen
    ctx.fillStyle = "#14262f"
    ctx.fillRect(0, 0, 384, 144)
    ctx.fillStyle = "#243944"
    ctx.fillRect(0, 0, 384, 36)
    ctx.fillStyle = color
    ctx.fillRect(0, 36, 384, 3)
    ctx.beginPath()
    ctx.arc(20, 19, 4, 0, 2 * Math.PI)
    ctx.fill()
    ctx.font = "bold 15px ui-monospace, monospace"
    ctx.fillText(short, 33, 24)
    ctx.fillStyle = "#f3f5ef"
    ctx.font = "bold 31px sans-serif"
    ctx.fillText(title, 18, 92, 350)
    textures[mode as DeskStatusScreen] = texture
  }
  return textures
}

export function CodeScreenDriver({ scrolling, children }: { scrolling: boolean; children: ReactNode }) {
  const screens = useMemo(() => ({ code: createCodeTexture(), status: createStatusTextures() }), [])

  useEffect(() => () => {
    screens.code?.dispose()
    Object.values(screens.status).forEach((texture) => texture.dispose())
  }, [screens])

  useFrame((_, delta) => {
    if (!screens.code || !scrolling) return
    screens.code.offset.setY(nextCodeScroll(screens.code.offset.y, delta, false))
  })

  return <CodeScreenContext.Provider value={screens}>{children}</CodeScreenContext.Provider>
}
