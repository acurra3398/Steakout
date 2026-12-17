import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { pickId } from "@/lib/model";
import { sortRanked } from "@/lib/picks";
import { appendTeams, moveTeam, setMark, unrank, writeRanks } from "./actions";

const EVENT = "2026test";
const sam = { id: "lead-1", name: "Sam Rivera" };
const priya = { id: "scout-2", name: "Priya Shah" };

async function order() {
  return sortRanked(await db.picks.where("eventKey").equals(EVENT).toArray()).map((e) => e.team);
}

beforeEach(async () => {
  await db.picks.clear();
  await appendTeams(EVENT, [254, 1678, 118, 6328], sam, "seeded");
  // As if the seed had already reached the server.
  await db.picks.toCollection().modify({ dirty: 0 });
});

describe("pick list writes", () => {
  it("a move changes only the moved team's row and says who did it", async () => {
    const before = new Map((await db.picks.toArray()).map((r) => [r.team, r.updatedAt]));
    const place = await moveTeam(EVENT, 1678, { index: 0 }, priya);
    expect(place).toBe(1);
    expect(await order()).toEqual([1678, 254, 118, 6328]);
    const dirty = await db.picks.where("dirty").equals(1).toArray();
    expect(dirty.map((r) => r.team)).toEqual([1678]);
    expect(dirty[0]).toMatchObject({ updatedBy: priya.id, lastAction: "moved" });
    expect((await db.picks.get(pickId(EVENT, 254)))?.updatedAt).toBe(before.get(254));
  });

  it("placing after a neighbour uses the list as it is now", async () => {
    await moveTeam(EVENT, 6328, { after: 254 }, sam);
    expect(await order()).toEqual([254, 6328, 1678, 118]);
  });

  it("crossing off keeps the team's place and a change that just arrived", async () => {
    // Someone else's move lands on this phone first...
    await moveTeam(EVENT, 118, { index: 0 }, priya);
    // ...then this phone crosses 118 off. The move must survive.
    await setMark(EVENT, 118, "picked", true, sam);
    const row = await db.picks.get(pickId(EVENT, 118));
    expect(row).toMatchObject({ picked: true, lastAction: "picked", updatedBy: sam.id });
    expect(await order()).toEqual([118, 254, 1678, 6328]);
  });

  it("marks a team that isn't ranked without ranking it", async () => {
    await setMark(EVENT, 9999, "dnp", true, sam);
    expect(await db.picks.get(pickId(EVENT, 9999))).toMatchObject({ rank: "", dnp: true, picked: false });
    expect(await order()).toEqual([254, 1678, 118, 6328]);
  });

  it("do not pick takes a ranked team off the ranking, and its old key puts it back", async () => {
    const old = await setMark(EVENT, 1678, "dnp", true, sam);
    expect(await db.picks.get(pickId(EVENT, 1678))).toMatchObject({ rank: "", dnp: true, lastAction: "dnp" });
    expect(await order()).toEqual([254, 118, 6328]);
    // Undo: clear it and write the old key back.
    await setMark(EVENT, 1678, "dnp", false, sam);
    await writeRanks(EVENT, [{ team: 1678, rank: old! }], sam, "added");
    expect(await order()).toEqual([254, 1678, 118, 6328]);
  });

  it("clearing do not pick leaves the team unranked", async () => {
    await setMark(EVENT, 1678, "dnp", true, sam);
    expect(await setMark(EVENT, 1678, "dnp", false, sam)).toBeNull();
    expect(await db.picks.get(pickId(EVENT, 1678))).toMatchObject({ rank: "", dnp: false });
  });

  it("taking a team off returns its key, and writing it back undoes it", async () => {
    const old = await unrank(EVENT, 1678, sam);
    expect(await order()).toEqual([254, 118, 6328]);
    await writeRanks(EVENT, [{ team: 1678, rank: old! }], sam, "added");
    expect(await order()).toEqual([254, 1678, 118, 6328]);
  });

  it("adding the rest by EPA appends below and skips teams already on the list", async () => {
    await appendTeams(EVENT, [33, 254, 2056], sam, "seeded");
    expect(await order()).toEqual([254, 1678, 118, 6328, 33, 2056]);
  });
});
