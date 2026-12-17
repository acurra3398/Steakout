import { describe, expect, it } from "vitest";
import { liveNotes, noteMoments, notesAt } from "./live-notes";
import { applyCorrections } from "./stats/corrections";
import { correction, report, tbaMatch } from "./stats/test-helpers";
import { matchVideoPlan, seekTarget } from "./video";

const make = (t: number, scout = "ana") =>
  report({ team: 686, match: "qm2", scout, fields: { liveNotes: [{ t, body: "Recovered" }] } });

describe("live scouting notes", () => {
  it("reads old reports, skips malformed rows and keeps a note at zero", () => {
    expect(liveNotes({ fields: { notes: "post-match" } })).toEqual([]);
    expect(liveNotes({ fields: { liveNotes: [null, { t: -1, body: "x" }, { t: 1, body: " " }, { t: 0, body: " OK " }] } }))
      .toEqual([{ t: 0, body: "OK" }]);
  });

  it("applies head scout clock and team corrections without changing the original notes", () => {
    const r = make(14);
    const [moment] = noteMoments(applyCorrections([r], [
      correction({ targetId: r.id, kind: "shift", value: -20 }),
      correction({ targetId: r.id, kind: "team", value: 123 }),
    ]));
    expect(moment).toMatchObject({ team: 123, matchKey: r.matchKey, t: 0, by: "Ana" });
    expect(liveNotes(r)[0].t).toBe(14);
  });

  it("shows simultaneous notes on the TBA stream clock, including after a backward seek", () => {
    const match = tbaMatch("qm2", [686], []);
    match.videos.push({ type: "youtube", key: "dayOneStrm1?t=13276" });
    const plan = matchVideoPlan({ matches: [match] }, [])[match.key];
    const moments = noteMoments(applyCorrections([make(120), make(105, "sam")], []));
    expect(seekTarget(plan, moments[0].t, 3)).toBe(13283.5);
    const active = (seconds: number) => notesAt(moments, plan.startSeconds, seconds).map((n) => n.by);
    expect(active(13286.4)).toEqual([]);
    expect(active(13286.5)).toEqual(["Sam"]);
    expect(active(13288)).toEqual(["Sam", "Ana"]);
    expect(active(13292.5)).toEqual(["Ana"]);
    expect(active(13294)).toEqual([]);
    expect(active(13288)).toEqual(["Sam", "Ana"]);
  });
});
