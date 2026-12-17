import { describe, expect, it } from "vitest";
import { accuracyText, scoreboard } from "./scoreboard";

const rep = (scoutId: string, opts: { deleted?: boolean; draft?: boolean } = {}) => ({
  scoutId,
  scoutName: `Old ${scoutId}`,
  submittedAt: opts.draft ? null : 1,
  deletedAt: opts.deleted ? 1 : null,
});
const pit = (scoutId: string, team: number) => ({ scoutId, scoutName: scoutId, team });
const note = (authorId: string, kind = "team") => ({ authorId, authorName: authorId, kind });

describe("scoreboard", () => {
  const members = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Ben" },
    { id: "c", name: "Cy" },
    { id: "d", name: "Dee" },
  ];

  it("counts submitted reports, pit teams and notes, and ranks by them", () => {
    const rows = scoreboard({
      members,
      reports: [rep("a"), rep("a"), rep("b"), rep("b"), rep("b"), rep("c", { draft: true }), rep("c", { deleted: true })],
      pit: [pit("a", 1), pit("a", 1), pit("a", 2), pit("c", 3)],
      notes: [note("c"), note("c", "mistake"), note("a", "pick")],
      accuracy: [],
    });
    expect(rows.map((r) => [r.name, r.matches, r.pit, r.notes, r.place])).toEqual([
      ["Ben", 3, 0, 0, 1],
      ["Ana", 2, 2, 1, 2],
      ["Cy", 0, 1, 1, 3],
    ]);
  });

  it("leaves out people who haven't done anything yet", () => {
    const rows = scoreboard({ members, reports: [rep("a")], pit: [], notes: [], accuracy: [] });
    expect(rows.map((r) => r.scoutId)).toEqual(["a"]);
  });

  it("gives tied people the same place", () => {
    const rows = scoreboard({ members, reports: [rep("a"), rep("b"), rep("c"), rep("c")], pit: [], notes: [], accuracy: [] });
    expect(rows.map((r) => [r.name, r.place])).toEqual([
      ["Cy", 1],
      ["Ana", 2],
      ["Ben", 2],
    ]);
  });

  it("uses the member's current name, and the report's name for someone not on the team list", () => {
    const rows = scoreboard({ members, reports: [rep("a"), rep("z")], pit: [], notes: [], accuracy: [] });
    expect(rows.map((r) => r.name).sort()).toEqual(["Ana", "Old z"]);
  });

  it("shows accuracy only from 5 checks", () => {
    const rows = scoreboard({
      members,
      reports: [rep("a"), rep("b")],
      pit: [],
      notes: [],
      accuracy: [
        { scoutId: "a", checks: 4, agreed: 4 },
        { scoutId: "b", checks: 5, agreed: 4 },
      ],
    });
    const a = rows.find((r) => r.scoutId === "a")!;
    const b = rows.find((r) => r.scoutId === "b")!;
    expect(a.accuracy).toBeNull();
    expect(accuracyText(a)).toBe("Accuracy shows after 5 TBA checks (4 so far)");
    expect(b.accuracy).toEqual({ agreed: 4, checks: 5 });
    expect(accuracyText(b)).toBe("Matches TBA 4 of 5 checks");
  });
});
