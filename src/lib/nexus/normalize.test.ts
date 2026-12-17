import { describe, expect, it } from "vitest";
import { matchesByKey, nexusMatchKey, nexusShortLabel, nexusTeamAt, normalizeStatus, parseNexusLabel } from "./normalize";
import { parseNexusKey, parseRawStatus } from "./types";

describe("Nexus labels to TBA match keys", () => {
  it("maps qualifications, playoffs and finals", () => {
    expect(nexusMatchKey("2027mnbt", "Qualification 24")).toBe("2027mnbt_qm24");
    expect(nexusMatchKey("2027mnbt", "Playoff 8")).toBe("2027mnbt_sf8m1");
    expect(nexusMatchKey("2027mnbt", "Final 1")).toBe("2027mnbt_f1m1");
    expect(nexusMatchKey("2027mnbt", "Final 3")).toBe("2027mnbt_f1m3");
  });

  it("maps a replay to the same match", () => {
    expect(nexusMatchKey("2027mnbt", "Qualification 24 Replay")).toBe("2027mnbt_qm24");
    expect(nexusMatchKey("2027mnbt", "Playoff 8 Replay 2")).toBe("2027mnbt_sf8m1");
    expect(parseNexusLabel("Qualification 24 Replay")).toEqual({ level: "qualification", n: 24, replay: true });
  });

  it("gives practice and unknown labels no match key", () => {
    expect(nexusMatchKey("2027mnbt", "Practice 4")).toBeNull();
    expect(nexusMatchKey("2027mnbt", "Einstein 1")).toBeNull();
    expect(nexusMatchKey("2027mnbt", "")).toBeNull();
  });

  it("is forgiving about case and spacing", () => {
    expect(nexusMatchKey("e", "qualification  7")).toBe("e_qm7");
    expect(nexusMatchKey("e", " Final 2 ")).toBe("e_f1m2");
  });

  it("makes short labels in the app's style", () => {
    expect(nexusShortLabel("Qualification 24")).toBe("Q24");
    expect(nexusShortLabel("Playoff 8")).toBe("SF8");
    expect(nexusShortLabel("Final 2")).toBe("F2");
    expect(nexusShortLabel("Practice 4")).toBe("P4");
    expect(nexusShortLabel("Qualification 24 Replay")).toBe("Q24 replay");
    expect(nexusShortLabel("Something else")).toBe("Something else");
  });
});

describe("normalizeStatus", () => {
  const body = {
    eventKey: "2027mnbt",
    dataAsOfTime: 1_000,
    nowQueuing: "Qualification 2",
    matches: [
      {
        label: "Qualification 1",
        status: "On field",
        redTeams: ["1800", "600", "3100"],
        blueTeams: ["200", "300", "2000"],
        times: { estimatedStartTime: 500, actualQueueTime: 100 },
      },
      { label: "Qualification 2", status: "Now queuing", redTeams: [1, 2, 3], blueTeams: null, times: {} },
      { nope: true },
      { label: "Qualification 1 Replay", status: "Queuing soon", times: { estimatedStartTime: 9_000 } },
    ],
    announcements: [{ id: "a" }],
  };

  it("keeps the matches it can read and skips the rest", () => {
    const s = normalizeStatus(body, "2027mnbt")!;
    expect(s.matches).toHaveLength(3);
    expect(s.nowQueuingKey).toBe("2027mnbt_qm2");
    expect(s.nowQueuingShort).toBe("Q2");
    expect(s.matches[1].red).toEqual(["1", "2", "3"]);
    expect(s.matches[1].blue).toEqual([]);
    expect(s.matches[0].times).toEqual({ queue: null, onDeck: null, onField: null, start: 500, queuedAt: 100 });
  });

  it("handles a status with nothing queuing (the real API leaves nowQueuing out)", () => {
    const s = normalizeStatus({ eventKey: "2027mnbt", dataAsOfTime: 5, matches: [], announcements: [] }, "2027mnbt")!;
    expect(s.nowQueuing).toBeNull();
    expect(s.nowQueuingKey).toBeNull();
    expect(s.matches).toEqual([]);
  });

  it("uses TBA's event key for match keys when Nexus's differs", () => {
    const s = normalizeStatus({ ...body, eventKey: "2027abcd" }, "2027mnbt")!;
    expect(s.eventKey).toBe("2027abcd");
    expect(s.matches[0].matchKey).toBe("2027mnbt_qm1");
  });

  it("rejects bodies that aren't a live status", () => {
    expect(normalizeStatus("2027xyz does not exist.", "e")).toBeNull();
    expect(normalizeStatus({ eventKey: "e" }, "e")).toBeNull();
    expect(parseRawStatus(null)).toBeNull();
  });

  it("prefers a replay over the original for the same match", () => {
    const s = normalizeStatus(body, "2027mnbt")!;
    const m = matchesByKey(s).get("2027mnbt_qm1")!;
    expect(m.replay).toBe(true);
    expect(m.times.start).toBe(9_000);
  });

  it("reads the team at a station", () => {
    const s = normalizeStatus(body, "2027mnbt")!;
    expect(nexusTeamAt(s.matches[0], "red2")).toBe("600");
    expect(nexusTeamAt(s.matches[0], "blue3")).toBe("2000");
    expect(nexusTeamAt(s.matches[1], "blue1")).toBeNull();
  });
});

describe("parseNexusKey", () => {
  it("accepts lowercase letters and digits only", () => {
    expect(parseNexusKey(" 2027MNBT ")).toBe("2027mnbt");
    expect(parseNexusKey("../etc")).toBeNull();
    expect(parseNexusKey("")).toBeNull();
    expect(parseNexusKey(null)).toBeNull();
  });
});
