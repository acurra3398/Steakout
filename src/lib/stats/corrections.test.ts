import { describe, expect, it } from "vitest";
import { applyCorrections, counted } from "./corrections";
import { correction, report } from "./test-helpers";

const base = () =>
  report({
    team: 686,
    match: "qm1",
    taps: [
      [30, "F5"],
      [120, "F1"],
      [1400, "E2"],
    ],
    fields: { driving: 3, notes: "fine" },
  });

describe("applyCorrections", () => {
  it("leaves out deleted and unsubmitted reports entirely", () => {
    const keep = base();
    const deleted = { ...base(), deletedAt: 99 };
    const draft = { ...base(), submittedAt: null };
    const out = applyCorrections([keep, deleted, draft], []);
    expect(out.map((r) => r.id)).toEqual([keep.id]);
  });

  it("returns new objects with no annotations when there are no corrections", () => {
    const r = base();
    const [eff] = applyCorrections([r], []);
    expect(eff).not.toBe(r);
    expect(eff.taps).not.toBe(r.taps);
    expect(eff.fields).not.toBe(r.fields);
    expect(eff).toMatchObject({ discarded: false, flagged: null, shift: 0, teamChangedFrom: null, fieldsChanged: [], corrections: [] });
    expect(eff.original).toBe(r);
    expect(eff.taps).toEqual(r.taps);
  });

  describe("discard", () => {
    it("marks the report discarded but still returns it", () => {
      const r = base();
      const out = applyCorrections([r], [correction({ targetId: r.id, kind: "discard" })]);
      expect(out).toHaveLength(1);
      expect(out[0].discarded).toBe(true);
      expect(counted(out)).toHaveLength(0);
    });
    it("is undone by deleting the correction", () => {
      const r = base();
      const out = applyCorrections([r], [correction({ targetId: r.id, kind: "discard", deletedAt: 7000 })]);
      expect(out[0].discarded).toBe(false);
      expect(out[0].corrections).toEqual([]);
    });
    it("only touches its target", () => {
      const a = base();
      const b = base();
      const out = applyCorrections([a, b], [correction({ targetId: b.id, kind: "discard" })]);
      expect(out.map((r) => r.discarded)).toEqual([false, true]);
    });
  });

  describe("shift", () => {
    it("adds tenths to every tap and leaves the original taps alone", () => {
      const r = base();
      const before = structuredClone(r.taps);
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "shift", value: 25 })]);
      expect(eff.taps.map((t) => t.t)).toEqual([55, 145, 1425]);
      expect(eff.shift).toBe(25);
      expect(r.taps).toEqual(before);
      expect(eff.taps[0]).not.toBe(r.taps[0]);
    });
    it("clamps at 0", () => {
      const r = base();
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "shift", value: -50 })]);
      expect(eff.taps.map((t) => t.t)).toEqual([0, 70, 1350]);
    });
    it("keeps undone marks", () => {
      const r = report({ team: 1, match: "qm1", taps: [[10, "F1", "undo"]] });
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "shift", value: 10 })]);
      expect(eff.taps[0]).toEqual({ t: 20, c: "F1", u: 1 });
    });
    it("uses the newest shift, and falls back to the older one when the newest is undone", () => {
      const r = base();
      const older = correction({ targetId: r.id, kind: "shift", value: 10, updatedAt: 100 });
      const newer = correction({ targetId: r.id, kind: "shift", value: 40, updatedAt: 200 });
      expect(applyCorrections([r], [newer, older])[0].shift).toBe(40);
      expect(applyCorrections([r], [older, { ...newer, deletedAt: 300 }])[0].shift).toBe(10);
      expect(applyCorrections([r], [{ ...older, deletedAt: 1 }, { ...newer, deletedAt: 1 }])[0].shift).toBe(0);
    });
    it("ignores a value that isn't a number", () => {
      const r = base();
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "shift", value: "lots" })]);
      expect(eff.taps).toEqual(r.taps);
      expect(eff.corrections).toEqual([]);
    });
  });

  describe("team", () => {
    it("moves the report to another team", () => {
      const r = base();
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "team", value: 1114 })]);
      expect(eff.team).toBe(1114);
      expect(eff.teamChangedFrom).toBe(686);
      expect(r.team).toBe(686);
    });
    it("accepts a numeric string and ignores junk", () => {
      const r = base();
      expect(applyCorrections([r], [correction({ targetId: r.id, kind: "team", value: "254" })])[0].team).toBe(254);
      expect(applyCorrections([r], [correction({ targetId: r.id, kind: "team", value: "abc" })])[0].team).toBe(686);
    });
  });

  describe("field", () => {
    it("replaces one answer, newest per field wins, other fields stack", () => {
      const r = base();
      const out = applyCorrections(
        [r],
        [
          correction({ targetId: r.id, kind: "field", value: { field: "driving", value: 1 }, updatedAt: 100 }),
          correction({ targetId: r.id, kind: "field", value: { field: "driving", value: 5 }, updatedAt: 200 }),
          correction({ targetId: r.id, kind: "field", value: { field: "notes", value: "tipped twice" }, updatedAt: 150 }),
        ],
      );
      expect(out[0].fields).toEqual({ driving: 5, notes: "tipped twice" });
      expect(out[0].fieldsChanged.sort()).toEqual(["driving", "notes"]);
      expect(r.fields).toEqual({ driving: 3, notes: "fine" });
    });
    it("ignores a field correction without a field id", () => {
      const r = base();
      const [eff] = applyCorrections([r], [correction({ targetId: r.id, kind: "field", value: { value: 1 } })]);
      expect(eff.fields).toEqual(r.fields);
    });
  });

  describe("flag", () => {
    it("keeps counting but carries the note and who flagged it", () => {
      const r = base();
      const out = applyCorrections([r], [correction({ targetId: r.id, kind: "flag", note: "Watched the wrong bumper", byName: "Sam" })]);
      expect(out[0].flagged).toEqual({ note: "Watched the wrong bumper", byName: "Sam" });
      expect(counted(out)).toHaveLength(1);
    });
    it("is gone once deleted", () => {
      const r = base();
      const out = applyCorrections([r], [correction({ targetId: r.id, kind: "flag", note: "x", deletedAt: 1 })]);
      expect(out[0].flagged).toBeNull();
    });
  });

  it("applies several kinds at once and lists them newest first", () => {
    const r = base();
    const cs = [
      correction({ targetId: r.id, kind: "shift", value: 5, updatedAt: 10 }),
      correction({ targetId: r.id, kind: "flag", note: "late start", updatedAt: 30 }),
      correction({ targetId: r.id, kind: "team", value: 254, updatedAt: 20 }),
    ];
    const [eff] = applyCorrections([r], cs);
    expect(eff.corrections.map((c) => c.kind)).toEqual(["flag", "team", "shift"]);
    expect(eff.team).toBe(254);
    expect(eff.taps[0].t).toBe(35);
    expect(eff.flagged?.note).toBe("late start");
  });

  it("breaks updatedAt ties by createdAt, then id", () => {
    const r = base();
    const a = correction({ targetId: r.id, kind: "shift", value: 1, updatedAt: 50, createdAt: 1, id: "a" });
    const b = correction({ targetId: r.id, kind: "shift", value: 2, updatedAt: 50, createdAt: 2, id: "b" });
    const c = correction({ targetId: r.id, kind: "shift", value: 3, updatedAt: 50, createdAt: 2, id: "c" });
    expect(applyCorrections([r], [c, b, a])[0].shift).toBe(3);
    expect(applyCorrections([r], [a, b])[0].shift).toBe(2);
  });
});
