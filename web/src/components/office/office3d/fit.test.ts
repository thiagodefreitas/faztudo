import { describe, expect, it } from "vitest"
import type { CharacterPoseName } from "./poses"
import {
  defaultCameraPose,
  HOME_HEAD_TOP,
  HOME_PAD_M,
  HOME_PILL_TOP,
  homeCameraPose,
  isPortrait,
  overviewDir,
  poseRadius,
  projectPoint,
  workstationCameraPose,
} from "./camera"
import { DESK_GEOM, MONITOR_TOP_Y } from "./coords"
import {
  chatTurn,
  DESK_LABEL_Y,
  FIGURE_HALF_D,
  FIGURE_HALF_W,
  FIGURE_SCALE,
  gatherGroups,
  gatherSlots,
  HOURGLASS_HEAD_Y,
  isGathering,
  placeLounge,
  rectsOverlap,
  SOFA_ARM_W,
  sofaSeatCount,
  waitAgeLabel,
  walkOrigin,
} from "./life"
import { ARM_DESK, RIG, type RigInput, sampleRig } from "./motion"

// The seated figure in the world, for a desk at scale 1 whose sitter faces +z, with the
// seat at the origin. Pure trigonometry over the rig's proportions, as rig.tsx builds it.
const F = FIGURE_SCALE
const g = DESK_GEOM

function rotX(y: number, z: number, angle: number): [number, number] {
  return [y * Math.cos(angle) - z * Math.sin(angle), y * Math.sin(angle) + z * Math.cos(angle)]
}

// A point in the torso group (y up, z forward) leaned by `lean`, in world y and z.
function torsoToWorld(y: number, z: number, lean: number): [number, number] {
  const [ry, rz] = rotX(y, z, lean)
  return [g.sitY + (RIG.torsoY + ry) * F, g.chairZ + rz * F]
}

// The center of the hand end of an arm swung to armX, and the arm's radius, in the world.
function hand(lean: number, armX: number): { y: number; z: number; r: number } {
  const reach = -RIG.armCenterY + RIG.armLength / 2
  const [ay, az] = rotX(-reach, 0, armX)
  const [y, z] = torsoToWorld(RIG.shoulderY + ay, az, lean)
  return { y, z, r: RIG.armRadius * F }
}

function seatedPose(pose: CharacterPoseName) {
  const input: RigInput = {
    mode: "seated",
    pose,
    wait: null,
    animated: false,
    walkPhase: 0,
    walkSpeed: 0,
    carrying: false,
    cheerAgeMs: null,
  }
  return sampleRig(input, 0, 0)
}

const deskNear = g.offsetZ - g.d / 2
const deskUnder = g.topY - g.topH
const monitorFront = g.offsetZ - g.monitorT / 2
const bodyNear = g.offsetZ + g.d / 2 - 0.03 - g.bodyD
const chairBackFront = g.chairZ + g.backZ + g.backT / 2

it.each(["up", "down"] as const)("shows the monitor from the sitter side of a %s-facing desk", (facing) => {
  const x = 1.2
  const z = -0.5
  const forward = facing === "up" ? -1 : 1
  const pose = workstationCameraPose({ x, z, facing })
  const monitorZ = z + DESK_GEOM.offsetZ * forward
  expect((pose.position[2] - monitorZ) * forward).toBeLessThan(0)
  expect(pose.position[1]).toBeGreaterThan(MONITOR_TOP_Y)
  const radius = poseRadius(pose)
  const direction = pose.position.map((coordinate, index) => (coordinate - pose.target[index]!) / radius) as [number, number, number]
  const monitor = projectPoint([x, MONITOR_TOP_Y, monitorZ], pose.target, direction, radius, 0.62)
  expect(Math.abs(monitor!.x)).toBeLessThan(1)
  expect(Math.abs(monitor!.y)).toBeLessThan(1)
})

describe("office 3D seated figures fit their desks", () => {
  it("rests the forearms on the desk top, over the desk and short of the monitor", () => {
    const lean = seatedPose("working").lean
    // Across the typing swing and the pause to read the screen.
    for (const [l, armX] of [
      [lean, ARM_DESK - 0.1],
      [lean, ARM_DESK],
      [lean, ARM_DESK + 0.1],
      [0.06, ARM_DESK + 0.18],
    ] as const) {
      const h = hand(l, armX)
      expect(h.z).toBeGreaterThan(deskNear)
      expect(h.z + h.r).toBeLessThan(monitorFront)
      // The hand's underside touches the top: never floating far above it, never deep in it.
      expect(h.y - h.r).toBeGreaterThan(g.topY - 0.035)
      expect(h.y - h.r).toBeLessThan(g.topY + 0.035)
    }
  })

  it("keeps the torso behind the desk edge and in front of the chair back in every seated state", () => {
    const poses: CharacterPoseName[] = ["working", "idle", "done_recently", "failed", "waiting_approval", "queued"]
    for (const pose of poses) {
      const { lean } = seatedPose(pose)
      for (let i = 0; i <= 20; i += 1) {
        const yt = (RIG.torsoCenterY - RIG.torsoH / 2) + (RIG.torsoH * i) / 20
        const [frontY, frontZ] = torsoToWorld(yt, RIG.torsoD / 2, lean)
        // Level with the desk top, the chest stays behind the desk's near edge.
        if (frontY > deskUnder - 0.01 && frontY < g.topY + 0.01) expect(frontZ).toBeLessThan(deskNear)
        const [backY, backZ] = torsoToWorld(yt, -RIG.torsoD / 2, lean)
        // Level with the chair back, the back stays in front of it.
        if (backY < g.seatY + g.seatH / 2 + g.backH) expect(backZ).toBeGreaterThan(chairBackFront)
      }
    }
  })

  it("puts the knees under the desk top, clear of the desk body", () => {
    const { legLX } = seatedPose("idle")
    const reach = -RIG.legCenterY + RIG.legLength / 2
    const [ly, lz] = rotX(-reach, 0, legLX)
    const kneeY = g.sitY + ly * F
    const kneeZ = g.chairZ + lz * F
    expect(kneeZ + RIG.legRadius * F).toBeLessThan(bodyNear)
    // The thigh's top, at the hip, is under the desk top's underside.
    expect(g.sitY + RIG.legRadius * F).toBeLessThan(deskUnder)
    expect(kneeY + RIG.legRadius * F).toBeLessThan(deskUnder)
  })

  it("shows the head above the monitor and never through it", () => {
    for (const pose of ["working", "idle", "failed", "waiting_approval"] as CharacterPoseName[]) {
      const { lean } = seatedPose(pose)
      const [headY, headZ] = torsoToWorld(RIG.headY, 0, lean)
      const radius = RIG.headRadius * RIG.headScale * F
      // Not into the monitor.
      expect(headZ + radius).toBeLessThan(monitorFront)
      // The eyes clear the monitor top, and from a camera 30 degrees up the chin does too.
      if (pose !== "failed") expect(headY).toBeGreaterThan(MONITOR_TOP_Y + 0.1)
      const chin = headY - radius
      expect(chin + Math.tan(Math.PI / 6) * (monitorFront - headZ)).toBeGreaterThan(MONITOR_TOP_Y)
    }
  })

  it("puts one pill above the head and the hourglass, not over them", () => {
    const [headY] = torsoToWorld(RIG.headY, 0, 0)
    const headScale = RIG.headScale * F
    const hourglassTop = headY + (HOURGLASS_HEAD_Y + 0.09) * headScale
    expect(hourglassTop).toBeLessThan(DESK_LABEL_Y)
    // Head and its tallest antenna are below the hourglass.
    expect(headY + 0.31 * headScale).toBeLessThan(headY + (HOURGLASS_HEAD_Y - 0.09) * headScale)
    expect(waitAgeLabel(6 * 60_000 + 5_000)).toBe("6 min")
    expect(waitAgeLabel(125 * 60_000)).toBe("2 h 5 min")
  })
})

const floorW = 14
const floorD = 9
const desks = [
  { x: -3, z: -2, w: 2.4, d: 2.16 },
  { x: 0, z: -2, w: 2.4, d: 2.16 },
  { x: 3, z: -2, w: 2.4, d: 2.16 },
  { x: -3, z: 1, w: 2.4, d: 2.16 },
  { x: 0, z: 1, w: 2.4, d: 2.16 },
]
const lounge = placeLounge(floorW, floorD, desks)

function figureBox(slot: { x: number; z: number }) {
  return { x: slot.x, z: slot.z, w: FIGURE_HALF_W * 2 - 0.04, d: FIGURE_HALF_D * 2 - 0.04 }
}

describe("office 3D lounge fits the figures", () => {
  it("seats sitters between the sofa's arms, apart, in front of the backrest", () => {
    const seats = lounge.slots.filter((slot) => slot.seated)
    expect(seats.length).toBe(sofaSeatCount(lounge.sofa.w))
    const backFront = lounge.sofa.z - lounge.facing * (lounge.sofa.d * 0.38 - 0.04)
    for (const seat of seats) {
      expect(seat.x - FIGURE_HALF_W).toBeGreaterThanOrEqual(lounge.sofa.x - lounge.sofa.w / 2 - 0.001)
      expect(seat.x + FIGURE_HALF_W).toBeLessThanOrEqual(lounge.sofa.x + lounge.sofa.w / 2 + 0.001)
      expect(seat.y).toBeCloseTo(lounge.sofa.y + lounge.sofa.h / 2 + 0.01)
      // The sitter's back is on the cushion's side of the backrest.
      const back = seat.z - lounge.facing * RIG.torsoD / 2 * F
      expect((back - backFront) * lounge.facing).toBeGreaterThanOrEqual(0)
    }
    for (let i = 0; i < seats.length; i += 1) {
      for (let j = i + 1; j < seats.length; j += 1) {
        expect(Math.abs(seats[i]!.x - seats[j]!.x)).toBeGreaterThanOrEqual(FIGURE_HALF_W * 2)
      }
    }
  })

  it("keeps standing spots clear of the table and the sofa", () => {
    const sofa = { x: lounge.sofa.x, z: lounge.sofa.z, w: lounge.sofa.w + SOFA_ARM_W * 2, d: lounge.sofa.d }
    for (const slot of lounge.slots.filter((item) => !item.seated)) {
      expect(rectsOverlap(figureBox(slot), lounge.table)).toBe(false)
      expect(rectsOverlap(figureBox(slot), sofa)).toBe(false)
    }
  })
})

describe("office 3D gatherings up to eight", () => {
  it("keeps gathering and chatting from two to eight, in one group up to four and two above", () => {
    expect(isGathering(1)).toBe(false)
    expect(isGathering(5)).toBe(true)
    expect(isGathering(8)).toBe(true)
    expect(isGathering(9)).toBe(false)
    expect(gatherGroups(["a", "b", "c", "d"])).toHaveLength(1)
    expect(gatherGroups(["a", "b", "c", "d", "e"]).map((group) => group.length)).toEqual([3, 2])
    expect(gatherGroups(["a", "b", "c", "d", "e", "f", "g", "h"]).map((group) => group.length)).toEqual([4, 4])
    for (let n = 2; n <= 8; n += 1) {
      const ids = Array.from({ length: n }, (_, i) => `m-${i}`)
      expect(chatTurn(ids, 10)).not.toBeNull()
    }
  })

  it("gives every figure its own spot, clear of the furniture and the desks, facing its group", () => {
    const sofa = { x: lounge.sofa.x, z: lounge.sofa.z, w: lounge.sofa.w + SOFA_ARM_W * 2, d: lounge.sofa.d }
    for (let n = 2; n <= 8; n += 1) {
      const ids = Array.from({ length: n }, (_, i) => `m-${i}`)
      const slots = gatherSlots(ids, lounge, desks)
      expect(slots.size).toBe(n)
      const spots = [...slots.values()]
      for (const spot of spots) {
        expect(spot.seated).toBe(false)
        expect(rectsOverlap(figureBox(spot), lounge.table)).toBe(false)
        expect(rectsOverlap(figureBox(spot), sofa)).toBe(false)
        for (const desk of desks) expect(rectsOverlap(figureBox(spot), desk)).toBe(false)
        expect(Math.abs(spot.x)).toBeLessThan(floorW / 2)
        expect(Math.abs(spot.z)).toBeLessThan(floorD / 2)
      }
      for (let i = 0; i < spots.length; i += 1) {
        for (let j = i + 1; j < spots.length; j += 1) {
          expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z)).toBeGreaterThan(FIGURE_HALF_W * 2 - 0.01)
        }
      }
      // Everyone in a group faces the same middle: lines of sight meet near one point.
      const [front] = gatherGroups(ids)
      for (const id of front ?? []) {
        const spot = slots.get(id)!
        const fx = Math.sin(spot.yaw)
        const fz = Math.cos(spot.yaw)
        const tx = lounge.table.x - spot.x
        const tz = lounge.table.z - spot.z
        expect((fx * tx + fz * tz) / Math.hypot(tx, tz)).toBeCloseTo(1)
      }
    }
  })
})

describe("office 3D walks start where the figure stands", () => {
  const goal = { mode: "lounge" as const, walkIn: false, start: { x: 4, z: 1 }, end: { x: -3, z: 2 } }

  it("walks from here to a new lounge spot instead of going back to the desk", () => {
    // Already in the lounge, the headcount changes and the spot moves: start right here.
    const here = { x: -2.6, z: 2.1 }
    expect(walkOrigin(true, { ...goal, end: { x: -3.4, z: 1.8 } }, here)).toEqual({ from: here, placed: false })
    expect(walkOrigin(true, { ...goal, mode: "returning", end: goal.start }, here).from).toEqual(here)
  })

  it("starts a first walk at the chair, or in place when the page opens on the lounge", () => {
    expect(walkOrigin(false, { ...goal, walkIn: true }, { x: 0, z: 0 })).toEqual({ from: goal.start, placed: false })
    expect(walkOrigin(false, goal, { x: 0, z: 0 })).toEqual({ from: goal.end, placed: true })
  })
})

function inView(points: [number, number, number][], pose: { position: number[]; target: number[] }, aspect: number) {
  const dir = pose.position.map((v, i) => v - pose.target[i]!)
  const radius = Math.hypot(dir[0]!, dir[1]!, dir[2]!)
  const unit = [dir[0]! / radius, dir[1]! / radius, dir[2]! / radius] as [number, number, number]
  const target = pose.target as [number, number, number]
  return points.map((point) => projectPoint(point, target, unit, radius, aspect))
}

function floorCorners(w: number, d: number, top: number): [number, number, number][] {
  const out: [number, number, number][] = []
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) for (const y of [0, top]) out.push([x, y, z])
  return out
}

describe("office 3D framing", () => {
  const room = { width: 1200, height: 800 }
  const fw = room.width * 0.02
  const fd = room.height * 0.02
  const deskBounds = { minX: -9, maxX: 9, minZ: -5, maxZ: 5 }

  it("opens on the desks, clearly closer than Fit all, with every desk and head in view", () => {
    const fit = defaultCameraPose(room.width, room.height, 1.6)
    const home = homeCameraPose(deskBounds, fit, 1.6, { x: -10, z: 6 })
    expect(poseRadius(home)).toBeLessThan(poseRadius(fit) * 0.9)
    const corners: [number, number, number][] = []
    for (const x of [deskBounds.minX, deskBounds.maxX]) {
      for (const z of [deskBounds.minZ, deskBounds.maxZ]) corners.push([x, 0, z], [x, 1.45, z])
    }
    for (const p of inView(corners, home, 1.6)) {
      expect(p).not.toBeNull()
      expect(Math.abs(p!.x)).toBeLessThanOrEqual(1.001)
      expect(Math.abs(p!.y)).toBeLessThanOrEqual(1.001)
    }
  })

  it("shows the whole room on Fit all, wide, on a small laptop and on a phone", () => {
    for (const aspect of [1.6, 1.33, 0.9, 0.62, 0.55]) {
      const fit = defaultCameraPose(room.width, room.height, aspect)
      for (const p of inView(floorCorners(fw, fd, 1.35), fit, aspect)) {
        expect(p).not.toBeNull()
        expect(Math.abs(p!.x)).toBeLessThanOrEqual(0.97)
        expect(Math.abs(p!.y)).toBeLessThanOrEqual(0.97)
      }
    }
  })

  it("turns a wide room on a phone held upright so it uses the height", () => {
    expect(isPortrait(0.55)).toBe(true)
    expect(isPortrait(1.6)).toBe(false)
    expect(overviewDir(fw, fd, 0.55)[0]).toBeGreaterThan(0.5)
    expect(overviewDir(fw, fd, 1.6)[0]).toBe(0)
    const fit = defaultCameraPose(room.width, room.height, 0.55)
    const ys = inView(floorCorners(fw, fd, 0), fit, 0.55).map((p) => p!.y)
    // The floor spans well over a third of the canvas height (seen from the front it was
    // about a quarter).
    expect((Math.max(...ys) - Math.min(...ys)) / 2).toBeGreaterThan(0.4)
    const home = homeCameraPose(deskBounds, fit, 0.55)
    expect(poseRadius(home)).toBeLessThan(poseRadius(fit))
  })

  // What the home view frames: the padded desk box up to the heads, and the pills.
  const pad = HOME_PAD_M
  const body = (): [number, number, number][] => {
    const out: [number, number, number][] = []
    for (const x of [deskBounds.minX - pad, deskBounds.maxX + pad]) {
      for (const z of [deskBounds.minZ - pad, deskBounds.maxZ + pad]) out.push([x, 0, z], [x, HOME_HEAD_TOP, z])
    }
    return out
  }
  const pills = (): [number, number, number][] =>
    body()
      .filter((p) => p[1] === 0)
      .map((p) => [p[0], HOME_PILL_TOP, p[2]])

  it("centers the home view on the desks, so no band of the canvas is left empty", () => {
    // Canvases on 1440x900, 1280x800 and 1024x768 desktops, a near-square one, and phones.
    for (const aspect of [1.75, 1.6, 1.33, 0.95, 0.62, 0.5]) {
      const fit = defaultCameraPose(room.width, room.height, aspect)
      const home = homeCameraPose(deskBounds, fit, aspect)
      const seen = inView(body(), home, aspect)
      // The far row's pills are the highest thing on screen; the near floor the lowest.
      const top = Math.max(...[...seen, ...inView(pills(), home, aspect)].map((p) => p!.y))
      const low = Math.min(...seen.map((p) => p!.y))
      expect(Math.abs(top + low)).toBeLessThan(0.03)
      for (const p of seen) {
        expect(Math.abs(p!.x)).toBeLessThanOrEqual(1.001)
        expect(Math.abs(p!.y)).toBeLessThanOrEqual(1.001)
      }
      // As close as it can be: one axis reaches the canvas edge.
      const wide = Math.max(...seen.map((p) => Math.abs(p!.x)))
      expect(Math.max(wide, top)).toBeGreaterThan(0.95)
    }
  })

  it("fills the height of an upright phone on the home view", () => {
    for (const aspect of [0.62, 0.5]) {
      const fit = defaultCameraPose(room.width, room.height, aspect)
      const home = homeCameraPose(deskBounds, fit, aspect)
      const ys = inView([...body(), ...pills()], home, aspect).map((p) => p!.y)
      // The room is wider than an upright phone, so the width binds: the desks span about
      // 70 percent of the height (measured 0.70 at 0.62), centered, where the off-center
      // fit left the lower third empty.
      expect((Math.max(...ys) - Math.min(...ys)) / 2).toBeGreaterThan(0.65)
      // Still closer than Fit all.
      expect(poseRadius(home)).toBeLessThan(poseRadius(fit))
    }
    expect(isPortrait(0.95)).toBe(true)
    expect(isPortrait(1)).toBe(false)
  })
})
