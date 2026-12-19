/**
 * What the cow says. Pure: no React, so the lines are easy to test. `seed` picks a line so it
 * stays the same on every render of one screen (a report id, a match key).
 */

export type Mood = "cheer" | "party" | "chill";

export interface BuddyLine {
  text: string;
  mood: Mood;
}

/** Event totals that get a bigger cheer. */
export const MILESTONES = [1, 5, 10, 25, 50, 100] as const;

const MILESTONE_LINES: Record<(typeof MILESTONES)[number], string> = {
  1: "First match in the books. Welcome to the herd.",
  5: "5 matches! You're officially a scout.",
  10: "10 matches. The pick list owes you one.",
  25: "25 matches. That's a whole lot of proof.",
  50: "50 matches! You've seen more robots than most refs.",
  100: "100 matches. Absolute legend. Take a snack break.",
};

function pick<T>(list: readonly T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

/** Right after a report is saved. `total` and `today` include this one. */
export function afterMatchLine(o: { total: number; today: number; team: number; match: string; seed: string }): BuddyLine {
  const milestone = MILESTONES.find((m) => m === o.total);
  if (milestone) return { text: MILESTONE_LINES[milestone], mood: "party" };
  const lines = [
    `Moo-velous. ${o.match} is saved, that's ${o.today} today.`,
    `Nice watching. ${o.team} couldn't hide from you.`,
    `Every tap is proof. ${o.today} matches today.`,
    `Udderly solid. On to the next one.`,
    `That's ${o.today} today. The drive team thanks you.`,
    `${o.match} done. You're on a roll.`,
  ];
  return { text: pick(lines, o.seed), mood: "cheer" };
}

/** On Home, between matches. */
export function homeLine(o: { today: number; total: number; next: string | null; seed: string }): BuddyLine {
  if (o.next) {
    const lines = [
      `${o.next} is yours. I'll be cheering.`,
      `Up next: ${o.next}. Water bottle check.`,
      o.today ? `${o.today} down today. ${o.next} is next.` : `First one today is ${o.next}. Let's go.`,
    ];
    return { text: pick(lines, o.seed), mood: "cheer" };
  }
  if (o.today > 0) return { text: `${o.today} ${o.today === 1 ? "match" : "matches"} today. Break time, you earned it.`, mood: "chill" };
  if (o.total > 0) return { text: "Nothing on your list right now. Go stretch.", mood: "chill" };
  return { text: "Hi, I'm Bessie. I'll cheer you on every match.", mood: "chill" };
}

/** Reports submitted today, by local date. */
export function countToday(submittedAt: (number | null | undefined)[], now = Date.now()): number {
  const day = new Date(now).toDateString();
  return submittedAt.filter((t) => t != null && new Date(t).toDateString() === day).length;
}
