import { useFrame, useThree } from "@react-three/fiber"
import { type ReactNode, useLayoutEffect, useMemo, useRef } from "react"
import { createRoot, type Root } from "react-dom/client"
import { type Group, PerspectiveCamera, Vector3 } from "three"

// A screen-space label anchored to the room. Keep its DOM root separate from
// the Three renderer and defer disposal until that renderer has committed.
export function SceneLabel({ position, center = false, layer, interactive = true, children }: {
  position: [number, number, number]
  center?: boolean
  layer: number
  interactive?: boolean
  children: ReactNode
}) {
  const anchor = useRef<Group>(null)
  const label = useRef<{ element: HTMLDivElement; root: Root } | null>(null)
  const canvas = useThree((state) => state.gl.domElement)
  const scratch = useMemo(() => ({ world: new Vector3(), screen: new Vector3() }), [])

  useLayoutEffect(() => {
    const host = canvas.parentElement
    if (!host) return
    const element = document.createElement("div")
    Object.assign(element.style, { position: "absolute", top: "0", left: "0", display: "none" })
    const root = createRoot(element)
    label.current = { element, root }
    host.append(element)
    return () => {
      label.current = null
      element.remove()
      queueMicrotask(() => root.unmount())
    }
  }, [canvas])

  useLayoutEffect(() => {
    const current = label.current
    if (!current) return
    current.element.style.pointerEvents = interactive ? "auto" : "none"
    current.root.render(children)
  }, [canvas, children, interactive])

  useFrame(({ camera, size }) => {
    const element = label.current?.element
    if (!element || !anchor.current) return
    anchor.current.getWorldPosition(scratch.world)
    scratch.screen.copy(scratch.world).project(camera)
    const visible = scratch.screen.z >= -1 && scratch.screen.z <= 1
    const display = visible ? "" : "none"
    if (element.style.display !== display) element.style.setProperty("display", display)
    if (!visible) return

    const x = Math.round((scratch.screen.x + 1) * size.width / 2)
    const y = Math.round((1 - scratch.screen.y) * size.height / 2)
    const transform = `translate3d(${x}px, ${y}px, 0)${center ? " translate(-50%, -50%)" : ""}`
    if (element.style.transform !== transform) element.style.setProperty("transform", transform)
    const depth = camera instanceof PerspectiveCamera
      ? (scratch.world.distanceTo(camera.position) - camera.near) / (camera.far - camera.near)
      : 0
    const stacking = String(Math.max(0, Math.round(layer * (1 - depth))))
    if (element.style.zIndex !== stacking) element.style.setProperty("z-index", stacking)
  })

  return <group ref={anchor} position={position} />
}
