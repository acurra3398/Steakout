import { describe, expect, it } from "vitest";
import { comparePits, demoPits, parsePits } from "./pits";

describe("pit addresses", () => {
  it("keeps team numbers with short addresses", () => {
    expect(parsePits({ "254": "A12", frc686: "B3", "1678": 7, bad: "C1", "118": "", "971": "x".repeat(40) })).toEqual({
      "254": "A12",
      "686": "B3",
      "1678": "7",
    });
    expect(parsePits(null)).toEqual({});
    expect(parsePits(["A1"])).toEqual({});
  });

  it("sorts like a pit map reads", () => {
    const list = ["B1", "A12", null, "A2", "a3"];
    expect([...list].sort(comparePits)).toEqual(["A2", "a3", "A12", "B1", null]);
  });

  it("gives every demo team its own pit", () => {
    const pits = demoPits([686, 254, 1678, 118, 971]);
    expect(Object.keys(pits)).toHaveLength(5);
    expect(new Set(Object.values(pits)).size).toBe(5);
    expect(demoPits([686, 254])).toEqual(demoPits([254, 686]));
  });
});
