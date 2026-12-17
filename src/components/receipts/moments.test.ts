import { describe, expect, it } from "vitest";
import { rebuilt } from "@/game/rebuilt";
import type { PlannedVideo } from "@/lib/video";
import {
  actionLabel,
  advance,
  CLIP_TAIL,
  clipWindow,
  isTapRef,
  nextWithVideo,
  resolveMoments,
  startMoment,
  type Moment,
  type ReportLike,
} from "./moments";

const report = (o: Partial<ReportLike> = {}): ReportLike => ({
  id: "r1",
  matchKey: "2026demo_qm14",
  team: 5237,
  station: "blue3",
  taps: [{ c: "F5" }, { c: "EF" }, { c: "ZZ" }],
  ...o,
});

const video = (o: Partial<PlannedVideo> = {}): PlannedVideo => ({
  matchKey: "2026demo_qm14",
  videoId: "aaaaaaaaaaa",
  startSeconds: 100,
  source: "manual",
  estimated: false,
  ...o,
});

const moment = (o: Partial<Moment> = {}): Moment => ({
  key: "k",
  matchKey: "2026demo_qm14",
  team: 5237,
  station: "blue3",
  t: 0,
  label: null,
  reportId: "r1",
  item: 0,
  ...o,
});

describe("resolveMoments", () => {
  const reports = new Map([["r1", report()]]);
  const stationFor = () => "red2" as const;

  it("turns taps into moments with the report's robot and the action's label", () => {
    const out = resolveMoments([{ reportId: "r1", tap: 1, t: 1120 }], reports, rebuilt, stationFor);
    expect(out).toEqual([
      { key: "r1:1:0", matchKey: "2026demo_qm14", team: 5237, station: "blue3", t: 1120, label: "Climb failed", reportId: "r1", item: 0 },
    ]);
  });

  it("leaves out taps whose report isn't here, and gives unknown codes no label", () => {
    const out = resolveMoments(
      [
        { reportId: "gone", tap: 0, t: 10 },
        { reportId: "r1", tap: 2, t: 20 },
      ],
      reports,
      rebuilt,
      stationFor,
    );
    expect(out).toHaveLength(1);
    expect(out[0].label).toBeNull();
  });

  it("keeps bare moments, filling in the station from the schedule", () => {
    const out = resolveMoments([{ matchKey: "2026demo_qm3", team: 686, t: 0, label: "Match start" }], reports, rebuilt, stationFor);
    expect(out[0]).toMatchObject({ matchKey: "2026demo_qm3", team: 686, station: "red2", label: "Match start", reportId: null });
  });

  it("gives every moment a unique key, even the same tap twice", () => {
    const ref = { reportId: "r1", tap: 0, t: 30 };
    const out = resolveMoments([ref, ref], reports, rebuilt, stationFor);
    expect(new Set(out.map((m) => m.key)).size).toBe(2);
  });
});

describe("isTapRef and actionLabel", () => {
  it("tells taps from bare moments", () => {
    expect(isTapRef({ reportId: "r", tap: 0, t: 0 })).toBe(true);
    expect(isTapRef({ matchKey: "m", team: 1, t: 0 })).toBe(false);
  });
  it("labels codes from the game config", () => {
    expect(actionLabel(rebuilt, "TP")).toBe("Tipped");
    expect(actionLabel(rebuilt, undefined)).toBeNull();
  });
});

describe("clipWindow", () => {
  it("starts lead-in seconds before the tap and ends a few seconds after", () => {
    expect(clipWindow(video(), 1120, 3)).toEqual({ from: 100 + 112 - 3, to: 100 + 112 + CLIP_TAIL });
  });
  it("never starts before the video does", () => {
    expect(clipWindow(video({ startSeconds: 0 }), 10, 3).from).toBe(0);
  });
});

describe("advance (play all)", () => {
  const plan = { "2026demo_qm14": video(), "2026demo_qm20": video({ matchKey: "2026demo_qm20", videoId: "bbbbbbbbbbb", startSeconds: 50 }) };

  it("stays put while the current clip is still running", () => {
    const ms = [moment({ t: 100 }), moment({ t: 900 })];
    expect(advance(ms, plan, 0, 100 + 10 + 1, 3)).toEqual({ index: 0, seek: false });
  });

  it("plays straight on into a clip that starts right after, without a jump", () => {
    const ms = [moment({ t: 100 }), moment({ t: 160 })];
    // Clip 0 ends at 100 + 10 + 4 = 114; clip 1 starts at 100 + 16 - 3 = 113.
    expect(advance(ms, plan, 0, 114.1, 3)).toEqual({ index: 1, seek: false });
  });

  it("jumps to a clip further along the same video", () => {
    const ms = [moment({ t: 100 }), moment({ t: 900 })];
    expect(advance(ms, plan, 0, 114.5, 3)).toEqual({ index: 1, seek: true });
  });

  it("skips clips the video already played through", () => {
    const ms = [moment({ t: 100 }), moment({ t: 105 }), moment({ t: 900 })];
    // At 116 s clip 1 (ends 114.5) is done too.
    expect(advance(ms, plan, 0, 116, 3)).toEqual({ index: 2, seek: true });
  });

  it("jumps when the next clip is in another match's video", () => {
    const ms = [moment({ t: 100 }), moment({ matchKey: "2026demo_qm20", t: 100 })];
    expect(advance(ms, plan, 0, 120, 3)).toEqual({ index: 1, seek: true });
  });

  it("skips matches with no video and ends after the last clip", () => {
    const ms = [moment({ t: 100 }), moment({ matchKey: "2026demo_qm99", t: 100 })];
    expect(advance(ms, plan, 0, 120, 3)).toBeNull();
  });

  it("moves on from a moment with no video", () => {
    const ms = [moment({ matchKey: "2026demo_qm99" }), moment({ t: 500 })];
    expect(advance(ms, plan, 0, 0, 3)).toEqual({ index: 1, seek: true });
  });
});

describe("nextWithVideo", () => {
  it("finds the first moment from an index that has a video", () => {
    const plan = { "2026demo_qm14": video() };
    const ms = [moment({ matchKey: "x" }), moment(), moment({ matchKey: "y" })];
    expect(nextWithVideo(ms, plan, 0)).toBe(1);
    expect(nextWithVideo(ms, plan, 2)).toBeNull();
  });
});

describe("startMoment", () => {
  it("opens on the moment from the asked-for item, or the next one that resolved", () => {
    const ms = [moment({ item: 0 }), moment({ item: 2 }), moment({ item: 3 })];
    expect(startMoment(ms, 0)).toBe(0);
    expect(startMoment(ms, 1)).toBe(1);
    expect(startMoment(ms, 3)).toBe(2);
    expect(startMoment(ms, 9)).toBe(2);
    expect(startMoment([], 0)).toBe(0);
  });
});
