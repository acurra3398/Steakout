import { describe, expect, it } from "vitest";
import { clock, compareMatchKeys, matchLabel, parseMatchKey, pct, relTime, timecode } from "./format";

describe("matchLabel", () => {
  it.each([
    ["2026mdbob_qm14", "Q14"],
    ["2026mdbob_qm1", "Q1"],
    ["2026mdbob_sf3m1", "SF3"],
    ["2026mdbob_sf13m1", "SF13"],
    ["2026mdbob_f1m2", "F2"],
    ["2026mdbob_f1m1", "F1"],
    ["2026mdbob_qf2m1", "QF2-1"],
    ["2026mdbob_qf4m3", "QF4-3"],
    ["2026mdbob_ef1m2", "EF1-2"],
    // Old best-of-3 semifinal keeps the match number.
    ["2019chcmp_sf1m2", "SF1-2"],
    // The part after "_" alone.
    ["qm7", "Q7"],
    ["sf2m1", "SF2"],
  ])("%s → %s", (key, label) => {
    expect(matchLabel(key)).toBe(label);
  });

  it("falls back to the upper-cased tail for keys it doesn't know", () => {
    expect(matchLabel("2026mdbob_pm3")).toBe("PM3");
    expect(matchLabel("2026mdbob_qm1m2")).toBe("QM1M2");
  });
});

describe("parseMatchKey", () => {
  it("reads TBA's comp level, set and match", () => {
    expect(parseMatchKey("2026mdbob_qm14")).toEqual({ eventKey: "2026mdbob", compLevel: "qm", set: 1, match: 14 });
    expect(parseMatchKey("2026mdbob_sf3m1")).toEqual({ eventKey: "2026mdbob", compLevel: "sf", set: 3, match: 1 });
    expect(parseMatchKey("2026mdbob_f1m2")).toEqual({ eventKey: "2026mdbob", compLevel: "f", set: 1, match: 2 });
  });
  it("rejects keys that aren't matches", () => {
    expect(parseMatchKey("2026mdbob")).toBeNull();
    expect(parseMatchKey("2026mdbob_sf3")).toBeNull();
  });
});

describe("compareMatchKeys", () => {
  it("sorts by comp level, set, then match number, not as text", () => {
    const keys = ["e_f1m1", "e_qm10", "e_sf10m1", "e_qm2", "e_sf2m1", "e_qf1m2", "e_qf1m1", "junk", "e_f1m2"];
    expect([...keys].sort(compareMatchKeys)).toEqual([
      "e_qm2",
      "e_qm10",
      "e_qf1m1",
      "e_qf1m2",
      "e_sf2m1",
      "e_sf10m1",
      "e_f1m1",
      "e_f1m2",
      "junk",
    ]);
  });
});

describe("clock", () => {
  it.each([
    [0, "0:00"],
    [95, "0:09"],
    [600, "1:00"],
    [1120, "1:52"],
    [1129, "1:52"],
    [1630, "2:43"],
    [36000, "60:00"],
  ])("%i tenths → %s", (t, out) => {
    expect(clock(t)).toBe(out);
  });
  it("treats negatives and NaN as the start", () => {
    expect(clock(-5)).toBe("0:00");
    expect(clock(NaN)).toBe("0:00");
  });
});

describe("timecode", () => {
  it("is the match label and clock joined by a middle dot", () => {
    expect(timecode("2026mdbob_qm14", 1120)).toBe("Q14 · 1:52");
    expect(timecode("2026mdbob_sf3m1", 5)).toBe("SF3 · 0:00");
  });
});

describe("pct", () => {
  it("rounds a fraction to a whole percent", () => {
    expect(pct(0.43)).toBe("43%");
    expect(pct(2 / 3)).toBe("67%");
    expect(pct(0)).toBe("0%");
    expect(pct(1)).toBe("100%");
  });
  it("shows a dash for missing values", () => {
    expect(pct(null)).toBe("–");
    expect(pct(undefined)).toBe("–");
    expect(pct(NaN)).toBe("–");
  });
});

describe("relTime", () => {
  // Local times, so the tests pass in any time zone.
  const at = (d: number, h: number, m = 0) => new Date(2026, 2, d, h, m).getTime();
  const MIN = 60_000;

  it("says just now under a minute, and for clocks running ahead", () => {
    const now = at(14, 15);
    expect(relTime(now - 10_000, now)).toBe("just now");
    expect(relTime(now + 5 * MIN, now)).toBe("just now");
  });
  it("counts minutes under an hour", () => {
    const now = at(14, 15);
    expect(relTime(now - 3 * MIN, now)).toBe("3 min ago");
    expect(relTime(now - 59 * MIN, now)).toBe("59 min ago");
  });
  it("counts hours on the same day, or within 6 hours across midnight", () => {
    expect(relTime(at(14, 13), at(14, 15))).toBe("2 hr ago");
    expect(relTime(at(13, 23), at(14, 0, 30))).toBe("1 hr ago");
  });
  it("says yesterday for the day before", () => {
    expect(relTime(at(13, 10), at(14, 15))).toBe("yesterday");
    expect(relTime(at(13, 22), at(14, 9))).toBe("yesterday");
  });
  it("counts days within a week, then shows a date", () => {
    expect(relTime(at(11, 12), at(14, 15))).toBe("3 days ago");
    expect(relTime(at(4, 12), at(14, 15))).toBe("Mar 4");
    expect(relTime(new Date(2025, 11, 20).getTime(), at(14, 15))).toBe("Dec 20, 2025");
  });
});
