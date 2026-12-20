import { describe, expect, it } from "vitest";
import { breakPlan } from "./breaks";
import type { TbaMatch } from "@/lib/tba/types";

const m = (n: number) => ({ key: `e_qm${n}` }) as TbaMatch;
const list = (to: number) => Array.from({ length: to }, (_, i) => m(i + 1));
const keys = (...n: number[]) => new Set(n.map((x) => `e_qm${x}`));

describe("breakPlan", () => {
  it("is on break now when the next seat isn't the next match", () => {
    const p = breakPlan(list(10), keys(4, 5, 6));
    expect(p.now).toEqual({ from: "e_qm1", to: "e_qm3", matches: 3, back: "e_qm4" });
    expect(p.next).toEqual({ from: "e_qm7", to: "e_qm10", matches: 4, back: null, after: "e_qm6" });
  });
  it("finds the next gap between shifts", () => {
    const p = breakPlan(list(12), keys(1, 2, 3, 8, 9));
    expect(p.now).toBeNull();
    expect(p.next).toEqual({ from: "e_qm4", to: "e_qm7", matches: 4, back: "e_qm8", after: "e_qm3" });
  });
  it("has no break when every match is yours to the end", () => {
    expect(breakPlan(list(3), keys(1, 2, 3))).toEqual({ now: null, next: null });
  });
  it("has nothing without seats", () => {
    expect(breakPlan(list(3), keys())).toEqual({ now: null, next: null });
  });
});
