import { describe, expect, it } from "vitest"
import type { Department, Member } from "../../types"
import { COMPACT_ROOM_W, DESK_H, DESK_W, LOUNGE_SLOT_W, layoutRoom, loungeSlots, roomAreas, zonesOf } from "./layout"
import { deriveOfficeDesks } from "./state"

const now = Date.parse("2026-10-18T12:00:00.000Z")

function agent(handle: string, lane: string): Member {
  return {
    id: `m-${handle}`,
    kind: "agent",
    handle,
    display_name: handle,
    presence: "online",
    agent: { lanes: [lane], mode: "write" },
  }
}

function desksFor(handles: string[], humans = 1) {
  const members: Member[] = []
  for (let i = 0; i < humans; i += 1) {
    members.push({ id: `h-${i}`, kind: "human", handle: `person${i}`, display_name: `Person ${i}`, presence: "online" })
  }
  for (const handle of handles) members.push(agent(handle, `${handle === "coder" || handle === "reviewer" ? "codex" : handle}/default`))
  return deriveOfficeDesks({ members, runs: [], approvals: [], lanes: [], now })
}

const personas = ["coder", "reviewer", "architect", "writer"]
const clis = ["claude", "codex", "agy", "kimi", "opencode", "grok"]

describe("layoutRoom", () => {
  it("splits personas from raw CLIs and leaves the Director out of the zones", () => {
    const zones = zonesOf(desksFor([...personas, ...clis]))
    expect(zones.map((zone) => [zone.id, zone.desks.length])).toEqual([
      ["personas", 4],
      ["agents", 6],
    ])
    expect(zonesOf(desksFor(clis)).map((zone) => zone.id)).toEqual(["agents"])
  })

  it("groups desks by department when departments are present and keeps unassigned members in fallback zones", () => {
    const departments: Department[] = [
      {
        handle: "engineering",
        display_name: "Engineering",
        lead: "architect",
        members: ["coder", "reviewer"],
      },
      {
        handle: "docs",
        display_name: "Documentation",
        lead: "writer",
        members: [],
      },
    ]
    const desks = desksFor([...personas, ...clis])
    const zones = zonesOf(desks, departments)
    expect(zones.map((zone) => [zone.id, zone.label, zone.desks.map((d) => d.member.handle)])).toEqual([
      ["dept-engineering", "Engineering", ["architect", "coder", "reviewer"]],
      ["dept-docs", "Documentation", ["writer"]],
      ["agents", "Agents", clis],
    ])
  })

  it("seats every member once, in reading order, with the Director last and facing the room", () => {
    const desks = desksFor([...personas, ...clis])
    const room = layoutRoom(desks)
    expect(room.seats).toHaveLength(11)
    expect(new Set(room.seats.map((seat) => seat.desk.member.id)).size).toBe(11)
    expect(room.seats.slice(0, 4).map((seat) => seat.desk.member.handle)).toEqual(personas)
    expect(room.seats.at(-1)?.desk.isDirector).toBe(true)
    expect(room.seats.at(-1)?.scale).toBeGreaterThan(1)
    expect(room.seats.at(-1)?.facing).toBe("up")
  })

  it("groups desks in pods of four and keeps every desk inside the room without overlap", () => {
    const room = layoutRoom(desksFor([...personas, ...clis]))
    expect(room.zones.map((zone) => zone.pods.length)).toEqual([1, 2])
    for (const seat of room.seats) {
      const w = DESK_W * seat.scale
      const h = DESK_H * seat.scale
      expect(seat.x).toBeGreaterThanOrEqual(0)
      expect(seat.y).toBeGreaterThanOrEqual(0)
      expect(seat.x + w).toBeLessThanOrEqual(room.width)
      expect(seat.y + h).toBeLessThanOrEqual(room.height)
    }
    for (const [i, a] of room.seats.entries()) {
      for (const b of room.seats.slice(i + 1)) {
        const apart =
          a.x + DESK_W * a.scale <= b.x || b.x + DESK_W * b.scale <= a.x || a.y + DESK_H * a.scale <= b.y || b.y + DESK_H * b.scale <= a.y
        expect(apart).toBe(true)
      }
    }
  })

  it("reflows pods vertically on a compact phone width without horizontal overflow", () => {
    const room = layoutRoom(desksFor([...personas, ...clis]), { compact: true })
    expect(room.width).toBe(COMPACT_ROOM_W)
    expect(room.height).toBeGreaterThan(room.width)
    for (const zone of room.zones) {
      expect(zone.x).toBeGreaterThanOrEqual(0)
      expect(zone.x + zone.w).toBeLessThanOrEqual(room.width)
    }
  })

  it("fits 11 desks in a landscape room that suits a 1440x900 viewport", () => {
    const room = layoutRoom(desksFor([...personas, ...clis]))
    expect(room.width / room.height).toBeGreaterThan(1.5)
  })

  it("lays rooms out in a grid that follows the container aspect, one column on phones", () => {
    const desks = desksFor([...personas, ...clis])
    const columns = (room: ReturnType<typeof layoutRoom>) => new Set(room.zones.map((zone) => Math.round(zone.x))).size
    const wide = layoutRoom(desks, { aspect: 2.6 })
    const square = layoutRoom(desks, { aspect: 1 })
    const phone = layoutRoom(desks, { compact: true, aspect: 0.5 })
    expect(wide.width).toBeGreaterThan(square.width)
    expect(wide.width / wide.height).toBeGreaterThan(square.width / square.height)
    expect(columns(wide)).toBeGreaterThan(1)
    expect(phone.width).toBe(COMPACT_ROOM_W)
    expect(columns(phone)).toBe(1)
    for (const room of [wide, square]) {
      for (const zone of room.zones) expect(zone.x + zone.w).toBeLessThanOrEqual(room.width)
      expect(room.seats).toHaveLength(11)
    }
  })

  it("packs small departments beside a large agent area on a narrower 2D floor", () => {
    const departments: Department[] = [
      { handle: "engineering", display_name: "Engineering", lead: "coder", members: ["reviewer"] },
      { handle: "product", display_name: "Product", lead: "architect", members: ["writer"] },
    ]
    const room = layoutRoom(desksFor([...personas, ...clis]), { aspect: 1.8, departments, lounge: true })
    const [engineering, product, agents] = room.zones
    expect(engineering).toBeDefined()
    expect(product).toBeDefined()
    expect(agents).toBeDefined()
    if (!engineering || !product || !agents) return
    expect(product.x).toBe(engineering.x)
    expect(product.y).toBeGreaterThan(engineering.y + engineering.h)
    expect(agents.x).toBeGreaterThan(engineering.x + engineering.w)
    expect(agents.y).toBe(engineering.y)
    expect(room.seats).toHaveLength(11)
  })

  it("wraps extra pods and handles a room with no agents", () => {
    const many = layoutRoom(desksFor(Array.from({ length: 20 }, (_, i) => `claude-${i}`)))
    expect(many.seats).toHaveLength(21)
    expect(many.zones[0]?.pods).toHaveLength(5)
    const empty = layoutRoom([])
    expect(empty.seats).toHaveLength(0)
    expect(empty.rug).toBeNull()
  })
})

describe("lounge layout", () => {
  it("is opt-in, so the 3D room keeps its own height", () => {
    const desks = desksFor([...personas, ...clis])
    expect(layoutRoom(desks).lounge).toBeNull()
    expect(layoutRoom(desks, { lounge: true }).lounge).not.toBeNull()
  })

  it("sits beside the Director rug (or under it when narrow), clear of it and inside the room, and needs an agent to exist", () => {
    for (const options of [{ lounge: true }, { lounge: true, aspect: 2.6 }, { lounge: true, compact: true }]) {
      const room = layoutRoom(desksFor([...personas, ...clis]), options)
      const { lounge, rug } = room
      expect(lounge).not.toBeNull()
      expect(rug).not.toBeNull()
      if (!lounge || !rug) continue
      const clear = lounge.y >= rug.y + rug.h || lounge.x >= rug.x + rug.w || lounge.x + lounge.w <= rug.x
      expect(clear).toBe(true)
      expect(lounge.x).toBeGreaterThanOrEqual(0)
      expect(lounge.x + lounge.w).toBeLessThanOrEqual(room.width)
      expect(lounge.y + lounge.h).toBeLessThanOrEqual(room.height)
    }
    // Only a Director and no agents: nobody to wait in a lounge.
    expect(layoutRoom(desksFor([]), { lounge: true }).lounge).toBeNull()
  })

  it("puts the lounge in the Director row on a wide room, so the room does not grow", () => {
    const desks = desksFor([...personas, ...clis])
    const room = layoutRoom(desks, { lounge: true })
    const { lounge, rug } = room
    expect(lounge && rug).toBeTruthy()
    if (!lounge || !rug) return
    expect(lounge.x).toBeGreaterThanOrEqual(rug.x + rug.w)
    expect(lounge.y + lounge.h).toBe(rug.y + rug.h)
    const seat = room.seats.find((s) => s.desk.isDirector)
    expect(seat && seat.x).toBeGreaterThanOrEqual(rug.x)
    expect(seat && seat.x).toBeLessThan(rug.x + rug.w)
  })

  it("adds the lounge to the jump list after the zones and the rug", () => {
    const room = layoutRoom(desksFor(clis), { lounge: true })
    expect(roomAreas(room).map((area) => area.id)).toEqual(["agents", "director", "lounge"])
  })

  it("puts lounging agents in a row and turns the last slot into +N when it overflows", () => {
    const lounge = { x: 10, y: 400, w: 300, h: 76 }
    const few = loungeSlots(lounge, ["a", "b"])
    expect(few.hidden).toBe(0)
    expect(few.slots.map((slot) => slot.id)).toEqual(["a", "b"])
    expect((few.slots[1]?.x ?? 0) - (few.slots[0]?.x ?? 0)).toBe(LOUNGE_SLOT_W)
    for (const slot of few.slots) {
      expect(slot.x).toBeGreaterThan(lounge.x)
      expect(slot.x).toBeLessThan(lounge.x + lounge.w)
      expect(slot.y).toBeGreaterThan(lounge.y)
      expect(slot.y).toBeLessThan(lounge.y + lounge.h)
    }
    const many = loungeSlots(lounge, ["a", "b", "c", "d", "e", "f", "g"])
    expect(many.slots.length + many.hidden).toBe(7)
    expect(many.hidden).toBeGreaterThan(0)
    expect(loungeSlots(lounge, []).slots).toEqual([])
  })

  it("keeps someone's lounge seat when another agent starts working", () => {
    const lounge = { x: 10, y: 400, w: 300, h: 76 }
    const before = loungeSlots(lounge, ["a", "b", "c"])
    const after = loungeSlots(lounge, ["b", "c"], before.slots)
    expect(after.slots).toEqual(before.slots.slice(1))
    expect(loungeSlots(lounge, ["b", "c", "d"], after.slots).slots.map((slot) => slot.id)).toEqual(["d", "b", "c"])
  })
})
