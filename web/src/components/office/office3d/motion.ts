// Character motion for the 3D office: pure samplers plus small damping helpers.
//
// The rig in rig.tsx reads these every frame and damps its joints toward the targets
// with the frame delta, so motion is the same at 30, 60 or 144 fps and nothing goes
// through React state. Every sampler is a function of time and a per-agent seed, so
// two agents never move in sync and tests can check a pose at a given second.

import type { CharacterPoseName } from "./poses"
import type { WaitVisual } from "./life"

// One wall clock for all idle life, in seconds. performance.now() and not the R3F
// clock: reading clock.getElapsedTime() outside the loop steals the next frame's delta.
const LIFE_EPOCH = typeof performance !== "undefined" ? performance.now() : 0

export function lifeSeconds(): number {
  return typeof performance === "undefined" ? 0 : (performance.now() - LIFE_EPOCH) / 1000
}

// Idle life runs in short beats so a still room does not draw every frame: every
// LIFE_BEAT_S seconds a LIFE_WINDOW_S window opens in which some agents look around,
// stretch or blink, then everyone settles and the canvas stops again.
export const LIFE_BEAT_S = 12
export const LIFE_WINDOW_S = 2.4

export function inLifeWindow(t: number): boolean {
  const local = ((t % LIFE_BEAT_S) + LIFE_BEAT_S) % LIFE_BEAT_S
  return local < LIFE_WINDOW_S
}

// Deterministic 0..1 noise from an integer pair.
export function hash01(a: number, b = 0): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt))
}

export function wrapAngle(angle: number): number {
  let a = (angle + Math.PI) % (Math.PI * 2)
  if (a < 0) a += Math.PI * 2
  return a - Math.PI
}

// Damps an angle the short way round, so a figure turning from 170 to -170 degrees
// turns 20 degrees, not 340.
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  return current + wrapAngle(target - current) * (1 - Math.exp(-lambda * dt))
}

export function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

// A bump that rises and falls over [0, 1] and is 0 outside it.
function envelope(t: number): number {
  if (t <= 0 || t >= 1) return 0
  return Math.sin(Math.PI * t)
}

export interface RigTargets {
  hipY: number
  lean: number
  sway: number
  breath: number
  headPitch: number
  headYaw: number
  headRoll: number
  armLX: number
  armLZ: number
  armRX: number
  armRZ: number
  legLX: number
  legRX: number
  blink: number
}

export type RigMode = "seated" | "standing" | "walking"

export interface RigInput {
  mode: RigMode
  pose: CharacterPoseName
  wait: WaitVisual | null
  // False under reduced motion: the rig holds the rest pose of the state, no cycles.
  animated: boolean
  // Walk cycle phase in radians, advanced by distance walked, and speed 0..1.
  walkPhase: number
  walkSpeed: number
  carrying: boolean
  // Milliseconds since a verified run ended for this agent, or null.
  cheerAgeMs: number | null
}

// The character's proportions in its own units; the scene draws it FIGURE_SCALE times
// the furniture scale. rig.tsx and materials.ts build the figure from these, and the
// seating tests check them against the desk.
export const RIG = {
  // Standing pelvis height above the feet.
  standHip: 0.31,
  // The torso group sits on the pelvis; the box's center is above the group origin.
  torsoY: 0.02,
  torsoCenterY: 0.17,
  torsoW: 0.32,
  torsoH: 0.34,
  torsoD: 0.24,
  // Shoulders on the torso group; the arm capsule hangs from the shoulder.
  shoulderX: 0.2,
  shoulderY: 0.3,
  armRadius: 0.04,
  armLength: 0.17,
  armCenterY: -0.12,
  // Hips on the pelvis; the leg capsule hangs from the hip.
  legX: 0.08,
  legRadius: 0.045,
  legLength: 0.19,
  legCenterY: -0.14,
  // The head on the torso group, drawn a little large; the roundest head's radius.
  headY: 0.53,
  headScale: 1.14,
  headRadius: 0.18,
} as const

// Arm rotation about x: 0 hangs down, negative swings forward and up.
const ARM_LAP = -0.55
export const ARM_DESK = -1.2
const ARM_UP = -2.8
const LEG_SEATED = -1.45

function restTargets(input: RigInput): RigTargets {
  const seated = input.mode === "seated"
  return {
    hipY: 0,
    lean: 0,
    sway: 0,
    breath: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    armLX: seated ? ARM_LAP : 0,
    armLZ: -0.06,
    armRX: seated ? ARM_LAP : 0,
    armRZ: 0.06,
    legLX: seated ? LEG_SEATED : 0,
    legRX: seated ? LEG_SEATED : 0,
    blink: 1,
  }
}

// The held pose of a state, used as is under reduced motion and as the base the
// cycles add to otherwise. Waiting and failed read from across the room even still.
function statePose(input: RigInput, base: RigTargets): RigTargets {
  const out = { ...base }
  const { pose, wait } = input
  if (input.mode !== "seated") {
    if (input.carrying) out.armRX = -1.0
    return out
  }
  switch (pose) {
    case "working":
      out.lean = 0.14
      out.headPitch = 0.12
      out.armLX = ARM_DESK
      out.armRX = ARM_DESK
      out.armLZ = 0.12
      out.armRZ = -0.12
      break
    case "waiting_approval":
      if (wait?.dozing) {
        out.lean = 0.22
        out.headPitch = 0.5
        out.headRoll = 0.12
      } else if (wait?.cobweb) {
        // Still asking, but tired: the hand is propped half up.
        out.lean = 0.06
        out.headPitch = 0.16
        out.armRX = -1.9
        out.armRZ = 0.1
      } else {
        out.headPitch = -0.1
        out.armRX = ARM_UP
        out.armRZ = 0.16
      }
      if (wait?.tapping) {
        out.armLX = ARM_DESK
        out.armLZ = 0.1
      }
      break
    case "failed":
      // Slumped forward, the chest short of the desk edge, the head hanging.
      out.lean = 0.26
      out.headPitch = 0.56
      out.headYaw = -0.08
      out.armLX = -0.18
      out.armRX = -0.18
      out.armLZ = -0.02
      out.armRZ = 0.02
      break
    case "done_recently":
      out.lean = -0.12
      out.headPitch = -0.1
      break
    case "queued":
      out.headPitch = 0.05
      break
    case "busy_for_persona":
      out.lean = 0.05
      out.headPitch = 0.06
      break
    default:
      out.lean = -0.04
      break
  }
  return out
}

// Samples the target pose at time t (seconds) for one agent. seed spreads agents apart.
export function sampleRig(input: RigInput, t: number, seed: number): RigTargets {
  const base = statePose(input, restTargets(input))
  if (!input.animated) return base
  const out = { ...base }
  const offset = (seed % 997) * 0.0617
  const tt = t + offset
  const breathRate = input.pose === "failed" ? 0.55 : input.wait?.dozing ? 0.8 : 1.6
  out.breath = Math.sin(tt * breathRate) * (input.wait?.dozing ? 0.03 : 0.016)

  // Blinks: every 3 to 5.5 s per agent, about 130 ms with the eyes almost shut.
  const blinkEvery = 3 + hash01(seed, 1) * 2.5
  const blinkLocal = ((tt % blinkEvery) + blinkEvery) % blinkEvery
  out.blink = blinkLocal < 0.13 && !input.wait?.dozing ? 0.1 : input.wait?.dozing ? 0.15 : 1

  if (isCheering(input.cheerAgeMs)) {
    // The success beat: stand up, stretch with one hand raised high, sit back down.
    const age = input.cheerAgeMs ?? 0
    const rise = cheerRise(age)
    const stretch = envelope((age - CHEER_UP_MS) / CHEER_HOLD_MS)
    if (input.mode === "seated") {
      out.legLX = LEG_SEATED * (1 - rise)
      out.legRX = LEG_SEATED * (1 - rise)
    }
    out.armRX = base.armRX + (ARM_UP - base.armRX) * rise
    out.armRZ = 0.18 * rise
    out.armLX = base.armLX + (-0.4 - base.armLX) * rise
    out.armLZ = -0.2 * rise - 0.9 * stretch
    out.lean = base.lean * (1 - rise) - 0.16 * stretch
    out.headPitch = base.headPitch * (1 - rise) - 0.24 * stretch
    out.headRoll = 0.08 * stretch
    return out
  }

  if (input.mode === "walking") {
    const s = Math.min(1, Math.max(0, input.walkSpeed))
    const swing = Math.sin(input.walkPhase)
    out.legLX = -swing * 0.62 * s
    out.legRX = swing * 0.62 * s
    out.armLX = swing * 0.5 * s
    out.armRX = input.carrying ? -1.0 : -swing * 0.5 * s
    out.armLZ = -0.08
    out.armRZ = 0.08
    // Body is highest as the legs pass each other, twice per cycle.
    out.hipY = ((Math.cos(input.walkPhase * 2) + 1) / 2) * 0.035 * s
    out.lean = 0.1 * s
    out.sway = Math.sin(input.walkPhase) * 0.045 * s
    out.headPitch = -0.04 * s
    out.headYaw = -Math.sin(input.walkPhase) * 0.04 * s
    return out
  }

  if (input.mode === "standing") {
    out.sway = Math.sin(tt * 0.7) * 0.02
    out.headYaw = idleLook(tt, seed) * 0.8
    return out
  }

  const beat = Math.floor(t / LIFE_BEAT_S)
  const beatLocal = t - beat * LIFE_BEAT_S
  // In each beat window about a third of the agents act; which ones changes every beat.
  const acts = hash01(seed, beat) < 0.38
  const act = hash01(seed + 7, beat)
  const actEnv = acts ? envelope(beatLocal / 1.9) : 0

  switch (input.pose) {
    case "working": {
      // Typing in bursts of a few seconds with a short pause to read the screen.
      const burst = 4.2 + hash01(seed, 2) * 2.2
      const local = ((tt % burst) + burst) % burst
      const typing = local < burst - 1.1
      if (typing) {
        out.armLX = ARM_DESK + Math.sin(tt * 17) * 0.1
        out.armRX = ARM_DESK + Math.sin(tt * 17 + Math.PI * 0.9) * 0.1
        out.headYaw = Math.sin(tt * 0.9) * 0.05
      } else {
        out.armLX = ARM_DESK + 0.18
        out.armRX = ARM_DESK + 0.18
        out.headPitch = 0.02
        out.lean = 0.06
        out.headYaw = Math.sin(local * 2.4) * 0.12
      }
      out.sway = Math.sin(tt * 0.8) * 0.015
      return out
    }
    case "waiting_approval": {
      if (input.wait?.dozing) {
        out.headRoll = 0.12 + Math.sin(tt * 0.4) * 0.04
        return out
      }
      if (input.wait?.cobweb) {
        out.headYaw = idleLook(tt, seed) * 0.6
        return out
      }
      // Waving the raised hand, slower once restless, while looking out at the room.
      const restless = Boolean(input.wait?.tapping)
      out.armRZ = 0.16 + Math.sin(tt * (restless ? 3.4 : 5.6)) * 0.28
      out.armRX = ARM_UP + Math.sin(tt * 2.1) * 0.08
      out.headYaw = Math.sin(tt * (restless ? 1.3 : 0.9)) * (restless ? 0.4 : 0.22)
      out.headRoll = Math.sin(tt * 1.1) * 0.06
      if (restless) {
        out.armLX = ARM_DESK + Math.abs(Math.sin(tt * 9)) * 0.16
        out.legLX = LEG_SEATED + Math.sin(tt * 11) * 0.07
        out.sway = Math.sin(tt * 1.7) * 0.03
      }
      return out
    }
    case "failed": {
      // A slow sigh and now and then a small shake of the head.
      out.lean = base.lean + Math.sin(tt * 0.55) * 0.03
      out.headYaw = base.headYaw + Math.sin(beatLocal * 9) * 0.16 * actEnv
      return out
    }
    default: {
      out.sway = Math.sin(tt * 0.6) * 0.02
      if (!acts) return out
      if (act < 0.22 && input.pose !== "queued") {
        // A stretch: arms up, lean back, head tipped up.
        out.armLX = base.armLX + (ARM_UP - base.armLX) * actEnv
        out.armRX = base.armRX + (ARM_UP - base.armRX) * actEnv
        out.armLZ = -0.38 * actEnv
        out.armRZ = 0.38 * actEnv
        out.lean = base.lean - 0.2 * actEnv
        out.headPitch = base.headPitch - 0.25 * actEnv
      } else if (act < 0.6) {
        // A look to one side.
        out.headYaw = (hash01(seed, beat + 3) < 0.5 ? -1 : 1) * 0.55 * actEnv
        out.headPitch = base.headPitch - 0.05 * actEnv
      } else {
        // A fidget: shift in the chair, a hand to the chin.
        out.sway = 0.06 * actEnv
        out.armRX = base.armRX + (-1.9 - base.armRX) * actEnv
        out.armRZ = -0.25 * actEnv
        out.headRoll = 0.1 * actEnv
      }
      return out
    }
  }
}

function idleLook(tt: number, seed: number): number {
  const every = 6 + hash01(seed, 4) * 4
  const local = ((tt % every) + every) % every
  const dir = hash01(seed, Math.floor(tt / every)) < 0.5 ? -1 : 1
  return dir * envelope(local / 1.6) * 0.45
}

// Poses that move all the time and keep the canvas drawing: typing, a waving hand,
// a walk, a cheer. Every other pose is still between life beats.
export function isContinuousPose(pose: CharacterPoseName, wait: WaitVisual | null): boolean {
  if (pose === "working") return true
  if (pose === "waiting_approval") return !wait?.cobweb && !wait?.dozing
  return false
}

// The success beat: CHEER_UP_MS to stand, CHEER_HOLD_MS of stretch with a raised
// hand, CHEER_DOWN_MS to sit back. CHEER_MS is the whole beat.
export const CHEER_UP_MS = 350
export const CHEER_HOLD_MS = 1200
export const CHEER_DOWN_MS = 350
export const CHEER_MS = CHEER_UP_MS + CHEER_HOLD_MS + CHEER_DOWN_MS

export function isCheering(ageMs: number | null): boolean {
  return ageMs !== null && ageMs >= 0 && ageMs < CHEER_MS
}

// 0 seated, 1 standing: eased up, held, eased down.
export function cheerRise(ageMs: number): number {
  if (ageMs < 0 || ageMs >= CHEER_MS) return 0
  if (ageMs < CHEER_UP_MS) return smoothstep(ageMs / CHEER_UP_MS)
  if (ageMs < CHEER_UP_MS + CHEER_HOLD_MS) return 1
  return smoothstep((CHEER_MS - ageMs) / CHEER_DOWN_MS)
}

// Walk speed, stride and timing. A stride is one step of one foot; the walk cycle
// phase advances by PI per stride, so feet do not slide whatever the speed.
export const WALK_SPEED_M_S = 1.4
export const STRIDE_M = 0.3

export function walkPhaseDelta(distance: number): number {
  return (distance / STRIDE_M) * Math.PI
}

// The scene clock is the page's `now`, updated about once a second (and far faster
// during a replay). Short effects interpolate between updates with wall time, capped
// so a stalled clock never runs an effect ahead by more than a moment.
export interface SceneClock {
  now: number
  at: number
}

export function sceneNowAt(clock: SceneClock, perfNow: number, capMs = 1500): number {
  // at 0 means the clock was never stamped: take the page time as it is.
  if (clock.at <= 0) return clock.now
  return clock.now + Math.min(capMs, Math.max(0, perfNow - clock.at))
}
