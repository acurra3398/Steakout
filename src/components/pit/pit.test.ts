import { describe, expect, it } from "vitest";
import { game } from "@/game";
import type { FormField } from "@/game/types";
import { answeredCount, cleanFields, matchesSearch, pitReportId, sectionsOf } from "./pit";

const f = (id: string, section?: string): FormField => ({ id, label: id, section, input: { kind: "bool" } });

describe("sectionsOf", () => {
  it("groups fields by section in first-seen order", () => {
    const s = sectionsOf([f("a", "Robot"), f("b", "Claims"), f("c", "Robot"), f("d")]);
    expect(s.map((x) => [x.title, x.fields.map((y) => y.id)])).toEqual([
      ["Robot", ["a", "c"]],
      ["Claims", ["b"]],
      ["More", ["d"]],
    ]);
  });

  it("puts every pit field of the current game in a section", () => {
    const total = sectionsOf(game.pit).reduce((n, s) => n + s.fields.length, 0);
    expect(total).toBe(game.pit.length);
  });
});

describe("answers", () => {
  it("counts only real answers", () => {
    const fields = [f("a"), f("b"), f("c"), f("d"), f("e")];
    expect(answeredCount(fields, { a: false, b: "", c: [], d: 0, e: null })).toBe(2);
    expect(answeredCount(fields, null)).toBe(0);
  });

  it("drops empty answers before saving", () => {
    expect(cleanFields({ a: false, b: " ", c: [], d: 0, e: null, g: ["x"] })).toEqual({ a: false, d: 0, g: ["x"] });
  });
});

describe("pitReportId", () => {
  it("is one row per scout per team", () => {
    expect(pitReportId("2026demo", 254, "s1")).toBe("2026demo:254:s1");
  });
});

describe("matchesSearch", () => {
  const t = { team_number: 2540, nickname: "Gear Goats" };
  it("matches numbers by prefix", () => {
    expect(matchesSearch(t, "25")).toBe(true);
    expect(matchesSearch(t, "54")).toBe(false);
  });
  it("matches names anywhere", () => {
    expect(matchesSearch(t, "goat")).toBe(true);
    expect(matchesSearch(t, "  ")).toBe(true);
  });
});
