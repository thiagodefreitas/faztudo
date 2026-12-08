import { Object3D, Vector3 } from "three"
import { describe, expect, it } from "vitest"
import type { Member, StreamEvent } from "../../../types"
import { layoutRoom } from "../layout"
import { deriveMemberDesk, deriveOfficeDesks } from "../state"
import {
  applyCameraOrbit,
  areaCameraPose,
  CAMERA_LIMITS,
  defaultCameraPose,
  deskCameraPose,
  introCameraPose,
  openingCameraPose,
  ORBIT_PITCH_STEP,
  ORBIT_YAW_STEP,
  poseRadius,
  sampleCameraGlide,
  ZOOM_STEP,
} from "./camera"
import { monitorScreenYaw, seatFacingYaw, seatWorldCoords } from "./coords"
import { cycleDeskIndex, mapOfficeKey } from "./input"
import { FLOOR_LABEL_CLEAR_Y, floorLabelAnchor, layoutNameLabels } from "./labels"
import { DESK_H, DESK_W } from "../layout"
import {
  activeMentionIds,
  approvalCardOffsetY,
  assignLoungeSlots,
  authorMap,
  beaconRotation,
  celebrateHopY,
  CONFETTI_MAX,
  lastMessageTimes,
  loungePath,
  LOUNGE_WALK_MS,
  MENTION_PULSE_MS,
  mentionRecordsFromEvents,
  nextCodeScroll,
  placeLounge,
  rectsOverlap,
  sampleArc,
  sampleConfetti,
  sampleLoungeWalk,
  waitVisual,
} from "./life"
import { deriveCharacterPose, deriveTimeOfDayLighting, type CharacterPose } from "./poses"
import { sampleRig } from "./motion"
import { SCALE_3D, toWorld } from "./coords"

const now = Date.parse("2026-10-18T12:00:00.000Z")

const members: Member[] = [
  { id: "m-director", kind: "human", handle: "director", display_name: "Director", presence: "online" },
  { id: "m-claude", kind: "agent", handle: "claude", display_name: "Claude", presence: "online" },
  { id: "m-coder", kind: "agent", handle: "coder", display_name: "Coder", presence: "online", agent: { lanes: ["codex/default"], role: "coder" } },
]

function worldAxis(yaw: number, local: [number, number, number]): Vector3 {
  const obj = new Object3D()
  obj.rotation.y = yaw
  obj.updateWorldMatrix(true, false)
  return new Vector3(local[0], local[1], local[2]).applyQuaternion(obj.quaternion)
}

describe("office camera", () => {
  it("pulls the overview back on a narrower canvas, and turns it on a phone held upright", () => {
    const wide = defaultCameraPose(1200, 800, 1.6)
    const square = defaultCameraPose(1200, 800, 1)
    expect(poseRadius(square)).toBeGreaterThan(poseRadius(wide))
    // Same pivot across the room and at desk height; how deep it sits follows the
    // centered fit, which differs with the aspect.
    expect(square.target[0]).toBe(wide.target[0])
    expect(square.target[1]).toBe(wide.target[1])
    // Upright, the camera looks along the room's long side, from its right.
    const phone = defaultCameraPose(1200, 800, 0.55)
    expect(phone.position[0] - phone.target[0]).toBeGreaterThan(0)
    expect(Math.abs(phone.position[2] - phone.target[2])).toBeLessThan(0.01)
  })
  it("pulls the intro back from the overview and skips it under reduced motion", () => {
    const settled = defaultCameraPose(1200, 800)
    const intro = introCameraPose(settled)
    expect(poseRadius(intro)).toBeGreaterThan(poseRadius(settled))
    expect(intro.target).toEqual(settled.target)
    expect(openingCameraPose(settled, true)).toEqual(settled)
    expect(sampleCameraGlide(intro, settled, 0).position).toEqual(intro.position)
    expect(sampleCameraGlide(intro, settled, 1).position[2]).toBeCloseTo(settled.position[2])
    const mid = sampleCameraGlide(intro, settled, 0.5)
    expect(mid.position[2]).toBeLessThan(intro.position[2])
    expect(mid.position[2]).toBeGreaterThan(settled.position[2])
  })

  it("frames a desk from in front of the sitter and orbits with a fixed yaw sign", () => {
    const agent = deskCameraPose({ x: 2, z: -1, facing: "down", scale: 1 })
    expect(agent.target[0]).toBeCloseTo(2)
    expect(agent.target[2]).toBeCloseTo(-1)
    expect(agent.position[2]).toBeGreaterThan(agent.target[2])

    const director = deskCameraPose({ x: 0, z: 4, facing: "up", scale: 1.2 })
    expect(director.position[2]).toBeLessThan(director.target[2])
    expect(poseRadius(director)).toBeGreaterThan(3.2)

    const turned = applyCameraOrbit(
      { position: [0, 10, 10], target: [0, 0, 0] },
      { yaw: Math.PI / 2, pitch: 0, radiusDelta: 0 },
    )
    expect(turned.position[0]).toBeCloseTo(10)
    expect(turned.position[1]).toBeCloseTo(10)
    expect(turned.position[2]).toBeCloseTo(0)
    expect(turned.target).toEqual([0, 0, 0])

    const closer = applyCameraOrbit(
      { position: [0, 10, 10], target: [0, 0, 0] },
      { yaw: 0, pitch: 0, radiusDelta: -2 },
    )
    expect(poseRadius(closer)).toBeCloseTo(Math.hypot(10, 10) - 2)
  })

  it("points the Director into the room and the monitor at the sitter", () => {
    const desks = deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now })
    const room = layoutRoom(desks)
    const directorSeat = room.seats.find((seat) => seat.desk.isDirector)
    const agentSeat = room.seats.find((seat) => seat.desk.member.id === "m-claude")
    expect(directorSeat?.facing).toBe("up")
    expect(agentSeat?.facing).toBe("down")
    if (!directorSeat || !agentSeat) return

    const directorCoords = seatWorldCoords(directorSeat, room.width, room.height)
    const agentCoords = seatWorldCoords(agentSeat, room.width, room.height)
    const directorForward = worldAxis(directorCoords.facingYaw, [0, 0, 1])
    const agentForward = worldAxis(agentCoords.facingYaw, [0, 0, 1])
    const directorChairZ = directorCoords.z + directorCoords.chairOffsetZ
    const agentChairZ = agentCoords.z + agentCoords.chairOffsetZ

    expect(directorForward.z).toBeCloseTo(-1)
    expect(directorForward.x).toBeCloseTo(0)
    expect((0 - directorChairZ) * directorForward.z).toBeGreaterThan(0)
    expect((directorCoords.z + directorCoords.deskOffsetZ - directorChairZ) * directorForward.z).toBeGreaterThan(0)

    expect(agentForward.z).toBeCloseTo(1)
    expect((agentCoords.z + agentCoords.deskOffsetZ - agentChairZ) * agentForward.z).toBeGreaterThan(0)

    const directorScreen = worldAxis(monitorScreenYaw(directorSeat.facing), [0, 0, 1])
    const agentScreen = worldAxis(monitorScreenYaw(agentSeat.facing), [0, 0, 1])
    expect(directorScreen.dot(directorForward)).toBeLessThan(0)
    expect(agentScreen.dot(agentForward)).toBeLessThan(0)
    expect(seatFacingYaw("up")).toBe(Math.PI)
    expect(seatFacingYaw("down")).toBe(0)
  })
})

describe("office area framing", () => {
  const overview = defaultCameraPose(1200, 600)

  it("looks at the area's center from the overview's direction, closer than the overview", () => {
    const pose = areaCameraPose({ x: -4, z: 1, w: 5, d: 4 }, overview)
    expect(pose.target[0]).toBe(-4)
    expect(pose.target[2]).toBe(1)
    expect(poseRadius(pose)).toBeLessThan(poseRadius(overview))
    const side = (p: typeof pose) => Math.sign(p.position[2] - p.target[2])
    expect(side(pose)).toBe(side(overview))
  })

  it("steps back for a bigger area and a narrower canvas", () => {
    const small = poseRadius(areaCameraPose({ x: 0, z: 0, w: 4, d: 3 }, overview))
    const big = poseRadius(areaCameraPose({ x: 0, z: 0, w: 8, d: 6 }, overview))
    const narrow = poseRadius(areaCameraPose({ x: 0, z: 0, w: 4, d: 3 }, overview, 0.7))
    expect(big).toBeGreaterThan(small)
    expect(narrow).toBeGreaterThan(small)
  })

  it("stays inside the camera limits for a tiny or a huge area", () => {
    const tiny = poseRadius(areaCameraPose({ x: 0, z: 0, w: 0.1, d: 0.1 }, overview))
    const huge = poseRadius(areaCameraPose({ x: 0, z: 0, w: 400, d: 400 }, overview))
    expect(tiny).toBeGreaterThanOrEqual(CAMERA_LIMITS.minDistance - 1e-6)
    expect(huge).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance + 1e-6)
  })
})

describe("office name labels", () => {
  it("keeps separated labels, shifts a label behind another, and fades one that cannot move clear", () => {
    const clear = layoutNameLabels([
      { id: "a", x: 0, y: 0, halfW: 10, halfH: 8, depth: 3 },
      { id: "b", x: 80, y: 0, halfW: 10, halfH: 8, depth: 4 },
    ])
    expect(clear).toEqual([
      { id: "a", offsetX: 0, offsetY: 0, opacity: 1 },
      { id: "b", offsetX: 0, offsetY: 0, opacity: 1 },
    ])

    const stacked = layoutNameLabels([
      { id: "far", x: 0, y: 0, halfW: 20, halfH: 10, depth: 9 },
      { id: "near", x: 4, y: 2, halfW: 20, halfH: 10, depth: 2 },
    ])
    expect(stacked.find((item) => item.id === "near")).toMatchObject({ offsetY: 0, opacity: 1 })
    const far = stacked.find((item) => item.id === "far")
    expect(far?.opacity).toBe(1)
    expect(far?.offsetY).not.toBe(0)

    const blocked = layoutNameLabels([
      { id: "near", x: 0, y: 0, halfW: 30, halfH: 40, depth: 1 },
      { id: "far", x: 0, y: 0, halfW: 30, halfH: 40, depth: 6 },
    ])
    expect(blocked.find((item) => item.id === "near")?.opacity).toBe(1)
    expect(blocked.find((item) => item.id === "far")?.opacity).toBe(0)
  })

  it("clamps labels within a phone canvas and hides zone titles that meet desk labels", () => {
    const placed = layoutNameLabels([
      { id: "left", x: 2, y: 60, halfW: 70, halfH: 14, depth: 2 },
      { id: "right", x: 388, y: 60, halfW: 70, halfH: 14, depth: 3 },
      { id: "zone", x: 2, y: 60, halfW: 45, halfH: 12, depth: 900, yield: true },
    ], { width: 390, height: 300 })
    expect(placed.find((item) => item.id === "left")?.offsetX).toBe(74)
    expect(placed.find((item) => item.id === "right")?.offsetX).toBe(-74)
    expect(placed.find((item) => item.id === "zone")?.opacity).toBe(0)
  })

  it("lifts pod and department anchors above the desks", () => {
    const zone = floorLabelAnchor({ x: 0, z: 0, w: 4, d: 3 }, "zone")
    const pod = floorLabelAnchor({ x: 0, z: 0, w: 4, d: 3 }, "pod")
    const director = floorLabelAnchor({ x: 1, z: 2, w: 3, d: 2 }, "director")
    for (const anchor of [zone, pod, director]) {
      expect(anchor.y).toBeGreaterThanOrEqual(FLOOR_LABEL_CLEAR_Y)
    }
    expect(pod.y).toBeLessThan(zone.y)
    expect(zone.z).toBeGreaterThan(-1.5)
    expect(zone.z).toBeLessThan(1.5)
    expect(zone.x).toBeGreaterThan(-2)
    expect(zone.x).toBeLessThan(2)
  })
})

describe("office keyboard map", () => {
  it("maps arrows to orbit, +/- to zoom, brackets to desk cycle, and Escape to reset", () => {
    expect(mapOfficeKey({ key: "ArrowLeft" })).toEqual({ type: "orbit", yaw: -ORBIT_YAW_STEP, pitch: 0 })
    expect(mapOfficeKey({ key: "ArrowRight" })).toEqual({ type: "orbit", yaw: ORBIT_YAW_STEP, pitch: 0 })
    expect(mapOfficeKey({ key: "ArrowUp" })).toEqual({ type: "orbit", yaw: 0, pitch: -ORBIT_PITCH_STEP })
    expect(mapOfficeKey({ key: "ArrowDown" })).toEqual({ type: "orbit", yaw: 0, pitch: ORBIT_PITCH_STEP })
    expect(mapOfficeKey({ key: "+" })).toEqual({ type: "zoom", radiusDelta: -ZOOM_STEP })
    expect(mapOfficeKey({ key: "=" })).toEqual({ type: "zoom", radiusDelta: -ZOOM_STEP })
    expect(mapOfficeKey({ key: "-" })).toEqual({ type: "zoom", radiusDelta: ZOOM_STEP })
    expect(mapOfficeKey({ key: "]" })).toEqual({ type: "cycle", delta: 1 })
    expect(mapOfficeKey({ key: "[" })).toEqual({ type: "cycle", delta: -1 })
    expect(mapOfficeKey({ key: "Tab" })).toBeNull()
    expect(mapOfficeKey({ key: "Escape" })).toEqual({ type: "reset" })
    expect(mapOfficeKey({ key: "ArrowLeft", metaKey: true })).toBeNull()
    expect(mapOfficeKey({ key: "k" })).toBeNull()

    expect(cycleDeskIndex(4, -1, 1)).toBe(0)
    expect(cycleDeskIndex(4, -1, -1)).toBe(3)
    expect(cycleDeskIndex(4, 0, -1)).toBe(3)
    expect(cycleDeskIndex(4, 3, 1)).toBe(0)
  })
})

describe("office life", () => {
  it("breathes and turns the idle head, and holds still under reduced motion", () => {
    const desk = deriveMemberDesk({ member: members[1]!, runs: [], approvals: [], lanes: [], now })
    const rig = (pose: CharacterPose, t: number) =>
      sampleRig(
        {
          mode: "seated",
          pose: pose.pose,
          wait: null,
          animated: pose.animated,
          walkPhase: 0,
          walkSpeed: 0,
          carrying: false,
          cheerAgeMs: null,
        },
        t,
        0,
      )
    const idle = deriveCharacterPose(desk, { reducedMotion: false })
    expect(rig(idle, 1).breath).not.toBe(0)
    expect(rig(idle, 0.05).blink).toBeLessThan(1)
    const still = deriveCharacterPose(desk, { reducedMotion: true })
    expect(rig(still, 3.7)).toMatchObject({ headYaw: 0, breath: 0, blink: 1 })
    expect(approvalCardOffsetY(0.4, false, 1)).not.toBe(0)
    expect(approvalCardOffsetY(0.4, true, 1)).toBe(0)
    expect(nextCodeScroll(0.2, 0.5, true)).toBe(0.2)
    expect(nextCodeScroll(0.02, 1, false)).toBeGreaterThanOrEqual(0)
    expect(nextCodeScroll(0.02, 1, false)).toBeLessThan(1)
  })

  it("pulses desks mentioned in the last minute", () => {
    const event: StreamEvent = {
      seq: 1,
      id: "ev-mention",
      version: 1,
      type: "message.posted",
      actor: "director",
      ts: new Date(now).toISOString(),
      payload: { mentions: ["m-coder"], body: "take a look @claude" },
    }
    const records = mentionRecordsFromEvents([event], members)
    expect(activeMentionIds(records, now + 1_000).sort()).toEqual(["m-claude", "m-coder"])
    expect(activeMentionIds(records, now + MENTION_PULSE_MS)).toEqual([])
    expect(activeMentionIds(records, now + MENTION_PULSE_MS - 1).length).toBe(2)
  })
})

describe("office lounge", () => {
  it("places the lounge on the floor without covering a desk", () => {
    const desks = deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now })
    const room = layoutRoom(desks)
    const deskRects = room.seats.map((seat) => {
      const world = toWorld(
        { x: seat.x, y: seat.y, w: DESK_W * seat.scale, h: DESK_H * seat.scale },
        room.width,
        room.height,
      )
      return world
    })
    const lounge = placeLounge(room.width * SCALE_3D, room.height * SCALE_3D, deskRects)
    expect(lounge.w).toBeGreaterThan(1)
    expect(lounge.d).toBeGreaterThan(0.8)
    expect(Math.abs(lounge.x) + lounge.w / 2).toBeLessThanOrEqual(room.width * SCALE_3D / 2 + 0.05)
    expect(Math.abs(lounge.z) + lounge.d / 2).toBeLessThanOrEqual(room.height * SCALE_3D / 2 + 0.05)
    for (const desk of deskRects) {
      expect(rectsOverlap(lounge, desk, 0.12)).toBe(false)
    }
    expect(lounge.slots.length).toBeGreaterThanOrEqual(2)
    expect(lounge.slots.some((slot) => slot.seated)).toBe(true)
  })

  it("walks an agent to a lounge slot in about two seconds and teleports under reduced motion", () => {
    const path = loungePath({ x: 2, z: 1 }, { x: -3, z: -2 }, [{ x: 0, z: 0, w: 1.6, d: 0.9 }])
    expect(path[0]).toEqual({ x: 2, z: 1 })
    expect(path.at(-1)).toEqual({ x: -3, z: -2 })
    for (const point of path.slice(1, -1)) {
      expect(rectsOverlap({ x: point.x, z: point.z, w: 0.2, d: 0.2 }, { x: 0, z: 0, w: 1.6, d: 0.9 })).toBe(false)
    }

    const mid = sampleLoungeWalk(path, now, now + LOUNGE_WALK_MS / 2, false)
    expect(mid.walking).toBe(true)
    expect(mid.arrived).toBe(false)
    expect(mid.progress).toBeGreaterThan(0.2)
    expect(mid.progress).toBeLessThan(0.8)

    const end = sampleLoungeWalk(path, now, now + LOUNGE_WALK_MS, false)
    expect(end.arrived).toBe(true)
    expect(end.walking).toBe(false)
    expect(end.x).toBeCloseTo(-3)
    expect(end.z).toBeCloseTo(-2)

    const reducedA = sampleLoungeWalk(path, now, now + 50, true)
    const reducedB = sampleLoungeWalk(path, now, now + 1500, true)
    expect(reducedA.arrived).toBe(true)
    expect(reducedA.walking).toBe(false)
    expect(reducedA.x).toBeCloseTo(-3)
    expect(reducedA).toEqual(reducedB)

    const slots = assignLoungeSlots(["m-coder", "m-claude"], {
      x: -3,
      z: -2,
      w: 2.4,
      d: 1.6,
      facing: 1,
      floorW: 12,
      floorD: 8,
      sofa: { x: -3, y: 0.2, z: -2, w: 1.4, h: 0.38, d: 0.5 },
      table: { x: -3, y: 0.1, z: -1.5, w: 0.7, h: 0.18, d: 0.4 },
      plant: { x: -4, y: 0.3, z: -2.4 },
      slots: [
        { id: "sit-0", x: -3.3, y: 0.34, z: -2.1, seated: true, yaw: 0 },
        { id: "sit-1", x: -2.7, y: 0.34, z: -2.1, seated: true, yaw: 0 },
        { id: "stand-0", x: -3.8, y: 0, z: -1.7, seated: false, yaw: 0.4 },
      ],
    })
    expect(slots.get("m-claude")?.id).not.toBe(slots.get("m-coder")?.id)
  })
})

describe("office wait visuals, moments, and day phase", () => {
  it("maps wait stages to hourglass, cobweb, and z, with no loops under reduced motion", () => {
    expect(waitVisual(undefined, false)).toBeNull()
    expect(waitVisual("fresh", false)).toEqual({
      tapping: false,
      hourglass: true,
      cobweb: false,
      dozing: false,
      zSprite: false,
    })
    expect(waitVisual("restless", false)).toMatchObject({ tapping: true, hourglass: true })
    expect(waitVisual("restless", true)).toMatchObject({ tapping: false, hourglass: true })
    expect(waitVisual("cobweb", false)).toMatchObject({ cobweb: true })
    expect(waitVisual("dozing", false)).toMatchObject({ dozing: true, zSprite: true })
    expect(waitVisual("dozing", true)).toMatchObject({ dozing: true, zSprite: true })
    expect(waitVisual("dozing", true)).toEqual(waitVisual("dozing", true))
  })

  it("keeps confetti under 200 particles, hops once, and holds the end state under reduced motion", () => {
    const burst = sampleConfetti([0, 1.4, 0], now, now + 400, false)
    expect(burst.length).toBeGreaterThan(8)
    expect(burst.length).toBeLessThanOrEqual(CONFETTI_MAX)
    const later = sampleConfetti([0, 1.4, 0], now, now + 800, false)
    expect(later[0]?.y).not.toBe(burst[0]?.y)

    const restA = sampleConfetti([0, 1.4, 0], now, now + 400, true)
    const restB = sampleConfetti([0, 1.4, 0], now, now + 4000, true)
    expect(restA.length).toBeLessThanOrEqual(CONFETTI_MAX)
    expect(restA).toEqual(restB)
    expect(restA.every((p) => p.y <= 0.12)).toBe(true)

    expect(celebrateHopY(200, false)).toBeGreaterThan(0)
    expect(celebrateHopY(2000, false)).toBe(0)
    expect(celebrateHopY(200, true)).toBe(0)
    expect(beaconRotation(1.2, false)).not.toBe(0)
    expect(beaconRotation(1.2, true)).toBe(0)
    expect(beaconRotation(3.4, true)).toBe(0)
  })

  it("samples a raised arc for live links and courier progress", () => {
    const mid = sampleArc([-2, 0.2, -1], [2, 0.2, 1], 0.5)
    expect(mid[0]).toBeCloseTo(0)
    expect(mid[2]).toBeCloseTo(0)
    expect(mid[1]).toBeGreaterThan(0.5)
    expect(sampleArc([-2, 0.2, -1], [2, 0.2, 1], 0)[0]).toBeCloseTo(-2)
    expect(sampleArc([-2, 0.2, -1], [2, 0.2, 1], 1)[0]).toBeCloseTo(2)
  })

  it("follows dayPhase for dawn, day, dusk, and night lighting", () => {
    const dawn = deriveTimeOfDayLighting(new Date(2026, 9, 18, 6, 0, 0).getTime(), "light")
    const day = deriveTimeOfDayLighting(new Date(2026, 9, 18, 13, 0, 0).getTime(), "light")
    const dusk = deriveTimeOfDayLighting(new Date(2026, 9, 18, 18, 0, 0).getTime(), "light")
    const night = deriveTimeOfDayLighting(new Date(2026, 9, 18, 23, 0, 0).getTime(), "dark")
    expect(dawn.period).toBe("dawn")
    expect(day.period).toBe("day")
    expect(dusk.period).toBe("dusk")
    expect(night.period).toBe("night")
    expect(dawn.keyLight).not.toBe(day.keyLight)
    expect(dusk.keyLight).not.toBe(day.keyLight)
    expect(night.keyIntensity).toBeLessThan(day.keyIntensity)
    expect(night.deskLamps).toBe(true)
    expect(night.monitorsLit).toBe(true)
    expect(day.deskLamps).toBe(false)
  })

  it("builds the author map from messages", () => {
    expect(authorMap([{ id: "msg-1", author_id: "m-director" }]).get("msg-1")).toBe("m-director")
    expect(lastMessageTimes([{ author_id: "m-coder", created_at: "2026-10-18T11:59:00.000Z" }]).get("m-coder")).toBe(
      Date.parse("2026-10-18T11:59:00.000Z"),
    )
  })
})
