import { OrbitControls } from "@react-three/drei"
import { useFrame, useThree } from "@react-three/fiber"
import { useEffect, useRef, type RefObject } from "react"
import { Matrix4, Vector3 } from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"
import {
  applyCameraOrbit,
  CAMERA_LIMITS,
  GLIDE_MS,
  INTRO_MS,
  introCameraPose,
  sampleCameraGlide,
  type CameraPose,
  type OrbitDelta,
} from "./camera"
import { layoutNameLabels, type NameLabelBox, type NameLabelPlacement } from "./labels"

// A short glide for one orbit or zoom key press.
const ORBIT_GLIDE_MS = 220

function readPose(controls: OrbitControlsImpl): CameraPose {
  const position = controls.object.position
  const target = controls.target
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z],
  }
}

function writePose(controls: OrbitControlsImpl, pose: CameraPose) {
  controls.target.set(pose.target[0], pose.target[1], pose.target[2])
  controls.object.position.set(pose.position[0], pose.position[1], pose.position[2])
  controls.update()
}

export function CameraRig({
  overview,
  destination,
  moveToken,
  orbitNonce,
  reducedMotion,
  orbitDeltaRef,
  onMovingChange,
}: {
  overview: CameraPose
  destination: CameraPose
  moveToken: number
  orbitNonce: number
  reducedMotion: boolean
  orbitDeltaRef: RefObject<OrbitDelta>
  onMovingChange: (moving: boolean) => void
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null)
  const glideRef = useRef<{ from: CameraPose; to: CameraPose; start: number; dur: number; quiet?: boolean } | null>(null)
  const introDone = useRef(false)
  const moveSeen = useRef(0)
  const invalidate = useThree((state) => state.invalidate)

  // A new destination or an orbit key changes no three object, so nothing else would ask
  // for a frame in demand mode: ask here, and the glide keeps asking until it lands.
  useEffect(() => {
    invalidate()
  }, [moveToken, orbitNonce, invalidate])

  useFrame((state) => {
    const controls = controlsRef.current
    const delta = orbitDeltaRef.current
    if (!controls || !delta || orbitNonce < 0) return
    if (delta.yaw !== 0 || delta.pitch !== 0 || delta.radiusDelta !== 0) {
      // Orbit keys glide a short way instead of jumping; repeated presses add up from
      // where the last glide was going.
      const base = glideRef.current?.quiet ? glideRef.current.to : readPose(controls)
      const next = applyCameraOrbit(base, delta)
      delta.yaw = 0
      delta.pitch = 0
      delta.radiusDelta = 0
      introDone.current = true
      moveSeen.current = moveToken
      if (reducedMotion) {
        glideRef.current = null
        writePose(controls, next)
        onMovingChange(false)
        return
      }
      if (glideRef.current && !glideRef.current.quiet) onMovingChange(false)
      glideRef.current = { from: readPose(controls), to: next, start: performance.now(), dur: ORBIT_GLIDE_MS, quiet: true }
      state.invalidate()
      return
    }
    if (!introDone.current) {
      introDone.current = true
      moveSeen.current = moveToken
      if (reducedMotion) {
        writePose(controls, destination)
        glideRef.current = null
        onMovingChange(false)
        return
      }
      const from = introCameraPose(overview)
      writePose(controls, from)
      glideRef.current = { from, to: destination, start: performance.now(), dur: INTRO_MS }
      onMovingChange(true)
      return
    }
    if (moveSeen.current !== moveToken) {
      moveSeen.current = moveToken
      if (reducedMotion) {
        writePose(controls, destination)
        glideRef.current = null
        onMovingChange(false)
        return
      }
      const from = readPose(controls)
      glideRef.current = { from, to: destination, start: performance.now(), dur: GLIDE_MS }
      onMovingChange(true)
    }
    const glide = glideRef.current
    if (!glide) return
    const t = (performance.now() - glide.start) / glide.dur
    if (t >= 1) {
      writePose(controls, glide.to)
      glideRef.current = null
      if (!glide.quiet) onMovingChange(false)
      return
    }
    writePose(controls, sampleCameraGlide(glide.from, glide.to, t))
    state.invalidate()
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan
      enableZoom
      enableRotate
      enableDamping={!reducedMotion}
      minPolarAngle={CAMERA_LIMITS.minPolar}
      maxPolarAngle={CAMERA_LIMITS.maxPolar}
      minDistance={CAMERA_LIMITS.minDistance}
      maxDistance={CAMERA_LIMITS.maxDistance}
      onStart={() => {
        if (!glideRef.current) return
        glideRef.current = null
        onMovingChange(false)
      }}
    />
  )
}

export interface LabelAnchor {
  id: string
  x: number
  y: number
  z: number
  // Zone names yield to desk labels, so a far desk name is hidden before a zone title covers it.
  yield?: boolean
  // Screen-space half size. A name is one line; approval and quota stacks are taller.
  halfW?: number
  halfH?: number
  // A label drawn above its anchor (its bottom edge on the anchor) has its center this
  // many pixels higher on screen.
  liftPx?: number
}

export function NameLabelDriver({
  anchors,
  placementsRef,
}: {
  anchors: readonly LabelAnchor[]
  placementsRef: RefObject<Map<string, NameLabelPlacement>>
}) {
  const cache = useRef({
    world: new Vector3(),
    ndc: new Vector3(),
    view: new Matrix4(),
    projection: new Matrix4(),
    anchors: null as readonly LabelAnchor[] | null,
    width: 0,
    height: 0,
  })
  const lastSignature = useRef("")

  useFrame(({ camera, size, invalidate }) => {
    const map = placementsRef.current
    if (!map) return
    const scratch = cache.current
    // Typing and idle animations leave the desk anchors and camera unchanged.
    if (scratch.anchors === anchors && scratch.width === size.width && scratch.height === size.height &&
      scratch.view.equals(camera.matrixWorldInverse) && scratch.projection.equals(camera.projectionMatrix)) return
    scratch.anchors = anchors
    scratch.width = size.width
    scratch.height = size.height
    scratch.view.copy(camera.matrixWorldInverse)
    scratch.projection.copy(camera.projectionMatrix)
    const boxes: NameLabelBox[] = anchors.map((anchor) => {
      scratch.world.set(anchor.x, anchor.y, anchor.z)
      const depth = camera.position.distanceTo(scratch.world) + (anchor.yield ? 800 : 0)
      scratch.ndc.copy(scratch.world).project(camera)
      return {
        id: anchor.id,
        x: (scratch.ndc.x * 0.5 + 0.5) * size.width,
        y: (-scratch.ndc.y * 0.5 + 0.5) * size.height - (anchor.liftPx ?? 0),
        halfW: anchor.halfW ?? (anchor.yield ? 40 : 52),
        halfH: anchor.halfH ?? (anchor.yield ? 11 : 14),
        depth,
        yield: anchor.yield,
      }
    })
    map.clear()
    let signature = ""
    for (const item of layoutNameLabels(boxes, size)) {
      map.set(item.id, item)
      signature += `${item.id}:${item.opacity}:${Math.round(item.offsetX)}:${Math.round(item.offsetY)}|`
    }
    // The labels read their placement before this driver runs in a frame. When the
    // placements change (a chip shows on hover, say) ask for one more frame so they
    // catch up even when the room is otherwise still.
    if (signature !== lastSignature.current) {
      lastSignature.current = signature
      invalidate()
    }
  })

  return null
}

// Apply collision shifts in the canvas frame loop after the DOM label mounts.
export function LabelPlacement<T extends HTMLElement>({
  id,
  placementsRef,
  targetRef,
}: {
  id: string
  placementsRef: RefObject<Map<string, NameLabelPlacement>>
  targetRef: RefObject<T | null>
}) {
  const last = useRef<{ element: T; place: NameLabelPlacement | undefined } | null>(null)
  useFrame(() => {
    const el = targetRef.current
    if (!el) return
    const place = placementsRef.current?.get(id)
    if (last.current?.element === el && last.current.place === place) return
    last.current = { element: el, place }
    if (!place) {
      // Not in the collision set (a chip that only shows on hover): no shift, no fade.
      if (el.style.visibility || el.style.transform) {
        el.style.opacity = ""
        el.style.visibility = ""
        el.style.pointerEvents = ""
        el.style.transform = ""
      }
      return
    }
    const hidden = place.opacity < 0.5
    el.style.opacity = hidden ? "0" : "1"
    el.style.visibility = hidden ? "hidden" : "visible"
    // Leave pointer events to the element's own classes unless the label is hidden.
    el.style.pointerEvents = hidden ? "none" : ""
    el.style.transform =
      place.offsetX === 0 && place.offsetY === 0 ? "" : `translate(${place.offsetX}px, ${place.offsetY}px)`
  })
  return null
}
