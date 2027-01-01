import { useFrame, useThree } from "@react-three/fiber"
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Color, type Group } from "three"
import type { WaitVisual } from "./life"
import { basicMat, GEO, stdMat } from "./materials"
import {
  damp,
  inLifeWindow,
  isCheering,
  isContinuousPose,
  lifeSeconds,
  RIG,
  type RigInput,
  type RigMode,
  type RigTargets,
  sampleRig,
  type SceneClock,
  sceneNowAt,
} from "./motion"
import type { CharacterIdentity, CharacterPoseName } from "./poses"

// The page clock, provided inside the canvas so short effects can interpolate it. A ref,
// written in a layout effect, so wall time is never read during render.
const DEFAULT_CLOCK: RefObject<SceneClock> = { current: { now: 0, at: 0 } }
export const SceneClockContext = createContext<RefObject<SceneClock>>(DEFAULT_CLOCK)

export interface WalkDrive {
  mode: RigMode
  phase: number
  speed: number
  carrying?: boolean
}

export function seedFromId(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return hash
}

const JOINTS = [
  "hipY",
  "lean",
  "sway",
  "breath",
  "headPitch",
  "headYaw",
  "headRoll",
  "armLX",
  "armLZ",
  "armRX",
  "armRZ",
  "legLX",
  "legRX",
] as const satisfies readonly (keyof RigTargets)[]

// How fast each joint follows its target, per second. Hands that type follow fast,
// the body and head slower, so a change of pose reads as a movement, not a cut.
const LAMBDA: Record<(typeof JOINTS)[number], number> = {
  hipY: 18,
  lean: 7,
  sway: 6,
  breath: 10,
  headPitch: 8,
  headYaw: 7,
  headRoll: 7,
  armLX: 16,
  armLZ: 12,
  armRX: 16,
  armRZ: 12,
  legLX: 18,
  legRX: 18,
}

// Heads are drawn a little large for the body, so faces and silhouettes read from
// across the room.
const HEAD_SCALE = RIG.headScale

// One character: legs, torso, arms and head, about nine meshes sharing module-level
// geometry and materials. All motion happens in useFrame on refs.
export function CharacterRig({
  identity,
  seed,
  pose,
  wait = null,
  animated,
  seated,
  walkRef,
  carrying = false,
  cheerAt = null,
  headExtra,
  armExtra,
}: {
  identity: CharacterIdentity
  seed: number
  pose: CharacterPoseName
  wait?: WaitVisual | null
  animated: boolean
  seated: boolean
  walkRef?: RefObject<WalkDrive> | undefined
  carrying?: boolean
  // Scene time a verified run ended, for the cheer; null when there is none.
  cheerAt?: number | null
  headExtra?: ReactNode
  armExtra?: ReactNode
}) {
  const clock = useContext(SceneClockContext)
  const pelvis = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const head = useRef<Group>(null)
  const eyes = useRef<Group>(null)
  const armL = useRef<Group>(null)
  const armR = useRef<Group>(null)
  const legL = useRef<Group>(null)
  const legR = useRef<Group>(null)
  const current = useRef<RigTargets | null>(null)
  const hipBase = seated ? 0 : RIG.standHip

  useFrame((state, delta) => {
    const walk = walkRef?.current
    const mode: RigMode = walk ? walk.mode : seated ? "seated" : "standing"
    const cheerAgeMs = cheerAt === null ? null : sceneNowAt(clock.current, performance.now()) - cheerAt
    const input: RigInput = {
      mode,
      pose,
      wait,
      animated,
      walkPhase: walk?.phase ?? 0,
      walkSpeed: walk?.speed ?? 0,
      carrying: walk?.carrying ?? carrying,
      cheerAgeMs,
    }
    const t = lifeSeconds()
    const cheering = isCheering(cheerAgeMs)
    const continuous = animated && (mode === "walking" || cheering || isContinuousPose(pose, wait))
    const lively = animated && (continuous || inLifeWindow(t))
    // Outside a life beat a still pose aims at its held targets, so it settles and stops.
    const target = sampleRig(lively ? input : { ...input, animated: false }, t, seed)
    const dt = Math.min(delta, 0.25)
    const prev = current.current
    let next: RigTargets
    let moving = false
    if (!prev || !animated) {
      next = target
    } else {
      next = { ...prev }
      for (const key of JOINTS) {
        next[key] = damp(prev[key], target[key], LAMBDA[key], dt)
        if (Math.abs(next[key] - target[key]) > 0.002) moving = true
      }
      next.blink = target.blink
    }
    current.current = next

    if (pelvis.current) pelvis.current.position.y = hipBase + next.hipY
    if (torso.current) {
      torso.current.rotation.set(next.lean, 0, next.sway)
      torso.current.scale.y = 1 + next.breath
    }
    if (head.current) head.current.rotation.set(next.headPitch, next.headYaw, next.headRoll)
    if (eyes.current) eyes.current.scale.y = next.blink
    if (armL.current) armL.current.rotation.set(next.armLX, 0, next.armLZ)
    if (armR.current) armR.current.rotation.set(next.armRX, 0, next.armRZ)
    if (legL.current) legL.current.rotation.x = next.legLX
    if (legR.current) legR.current.rotation.x = next.legRX

    if (moving && !continuous) state.invalidate()
  })

  // A change of state asks for a frame; the loop then moves the joints (damped, or at
  // once under reduced motion) and keeps asking until they settle.
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [pose, wait, seated, animated, carrying, cheerAt, invalidate])

  const body = stdMat(identity.mainColor, 0.52)
  const legs = stdMat(identity.isDirector ? identity.fgColor : "#34455b", 0.66)
  // The joints' first pose. Read once: after mount only the frame loop moves them, so a
  // re-render never snaps a joint back to a rest pose for a frame.
  const [rest] = useState(() =>
    sampleRig(
      {
        mode: seated ? "seated" : "standing",
        pose,
        wait,
        animated: false,
        walkPhase: 0,
        walkSpeed: 0,
        carrying,
        cheerAgeMs: null,
      },
      0,
      seed,
    ),
  )

  return (
    // dispose={null}: the geometry and materials are shared, so unmounting must not free them.
    <group ref={pelvis} position={[0, hipBase, 0]} dispose={null}>
      <group ref={legL} position={[-RIG.legX, 0, 0]} rotation={[rest.legLX, 0, 0]}>
        <mesh geometry={GEO.leg} material={legs} position={[0, RIG.legCenterY, 0]} />
      </group>
      <group ref={legR} position={[RIG.legX, 0, 0]} rotation={[rest.legRX, 0, 0]}>
        <mesh geometry={GEO.leg} material={legs} position={[0, RIG.legCenterY, 0]} />
      </group>
      <group ref={torso} position={[0, RIG.torsoY, 0]} rotation={[rest.lean, 0, 0]}>
        <mesh geometry={GEO.torso} material={body} position={[0, RIG.torsoCenterY, 0]} />
        {!identity.isDirector && (
          <mesh geometry={GEO.furnitureBox} material={stdMat("#263540", 0.45)} position={[0, 0.193, RIG.torsoD / 2 - 0.006]} scale={[0.162, 0.087, 0.032]} />
        )}
        {identity.pinMotif && (
          <mesh
            geometry={GEO.pin}
            material={basicMat(identity.softColor)}
            position={[0.09, 0.22, 0.126]}
            rotation={[Math.PI / 2, 0, 0]}
          />
        )}
        <group ref={armL} position={[-RIG.shoulderX, RIG.shoulderY, 0]} rotation={[rest.armLX, 0, rest.armLZ]}>
          <mesh geometry={GEO.arm} material={identity.isDirector ? body : legs} position={[0, RIG.armCenterY, 0]} />
        </group>
        <group ref={armR} position={[RIG.shoulderX, RIG.shoulderY, 0]} rotation={[rest.armRX, 0, rest.armRZ]}>
          <mesh geometry={GEO.arm} material={identity.isDirector ? body : legs} position={[0, RIG.armCenterY, 0]} />
          {armExtra}
        </group>
        <group
          ref={head}
          position={[0, RIG.headY, 0]}
          rotation={[rest.headPitch, rest.headYaw, rest.headRoll]}
          scale={HEAD_SCALE}
        >
          <CharacterHead identity={identity} eyesRef={eyes} />
          {headExtra}
        </group>
      </group>
    </group>
  )
}

// A shared glass face gives the bots a family resemblance. Shells and fittings
// still follow the provider silhouettes used on the 2D floor and avatars.
export function CharacterHead({
  identity,
  eyesRef,
}: {
  identity: CharacterIdentity
  eyesRef?: RefObject<Group | null>
}) {
  const { headSilhouette, mainColor, fgColor } = identity
  const { shell, edge, eyes } = useMemo(() => ({
    shell: stdMat(`#${new Color(mainColor).lerp(new Color("#c4d2cc"), 0.25).getHexString()}`, 0.29),
    edge: stdMat(`#${new Color(mainColor).lerp(new Color("#a5bdc0"), 0.58).getHexString()}`, 0.28),
    eyes: basicMat(`#${new Color("#c8fff4").lerp(new Color(mainColor), 0.16).getHexString()}`),
  }), [mainColor])
  if (headSilhouette === "human") {
    const ink = basicMat(fgColor)
    return (
      <group dispose={null}>
        <mesh geometry={GEO.headHuman} material={stdMat("#eab68c", 0.55)} />
        <mesh geometry={GEO.hair} material={stdMat(fgColor, 0.75)} position={[0, 0.055, -0.015]} />
        <mesh geometry={GEO.glass} material={stdMat("#d99770", 0.64)} position={[0, -0.021, 0.154]} scale={[0.026, 0.036, 0.028]} />
        <group ref={eyesRef} position={[0, 0.01, 0.152]}>
          <mesh geometry={GEO.eyeSmall} material={ink} position={[-0.055, 0, 0]} />
          <mesh geometry={GEO.eyeSmall} material={ink} position={[0.055, 0, 0]} />
        </group>
      </group>
    )
  }

  const wide = headSilhouette === "wide_two_antennae"
  const orb = headSilhouette === "one_big_eye"
  const round = orb || headSilhouette === "round_one_antenna" || headSilhouette === "round_pointed_ears"
  const headGeometry = wide ? GEO.headWide : round ? GEO.headRound : GEO.headSquare
  return (
    <group dispose={null}>
      <mesh geometry={headGeometry} material={shell} />
      {headSilhouette === "round_one_antenna" && (
        <>
          <mesh geometry={GEO.antenna} material={shell} position={[0, 0.16, 0]} />
          <mesh geometry={GEO.antennaTip} material={eyes} position={[0, 0.202, 0]} />
        </>
      )}
      {headSilhouette === "round_pointed_ears" && (
        <>
          <mesh geometry={GEO.ear} material={shell} position={[-0.108, 0.13, 0]} rotation={[0, 0, 0.32]} />
          <mesh geometry={GEO.ear} material={shell} position={[0.108, 0.13, 0]} rotation={[0, 0, -0.32]} />
        </>
      )}
      {headSilhouette === "square_side_bolts" && (
        <>
          <mesh geometry={GEO.bolt} material={shell} position={[-0.145, 0, 0]} />
          <mesh geometry={GEO.bolt} material={shell} position={[0.145, 0, 0]} />
        </>
      )}
      {wide && (
        <>
          <mesh geometry={GEO.antenna} material={shell} position={[-0.1, 0.134, 0]} rotation={[0, 0, 0.32]} />
          <mesh geometry={GEO.antenna} material={shell} position={[0.1, 0.134, 0]} rotation={[0, 0, -0.32]} />
        </>
      )}
      <mesh geometry={GEO.glass} material={edge} position={[0, 0.006, 0.119]} scale={orb ? [0.087, 0.085, 0.026] : [0.132, 0.071, 0.026]} />
      <mesh
        geometry={GEO.glass}
        material={stdMat("#132939", 0.19)}
        position={[0, 0.006, 0.124]}
        scale={orb ? [0.074, 0.073, 0.025] : [0.119, 0.06, 0.025]}
      />
      <mesh geometry={GEO.glass} material={basicMat("#a0c6d6")} position={[orb ? -0.02 : -0.051, 0.036, 0.142]} scale={[0.021, 0.005, 0.008]} />
      <group ref={eyesRef} position={[0, 0.008, 0.147]}>
        {orb ? (
          <mesh geometry={GEO.glass} material={eyes} scale={[0.042, 0.042, 0.014]} />
        ) : (
          <mesh geometry={GEO.eyePair} material={eyes} />
        )}
      </group>
    </group>
  )
}
