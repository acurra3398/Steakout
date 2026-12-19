/**
 * What the cow says. Pure: no React, so the lines are easy to test. `seed` picks a line so it
 * stays put on one render; `turn` moves to another line (the cow switches every so often, and
 * on a tap).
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

function pick<T>(list: readonly T[], seed: string, turn = 0): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return list[(Math.abs(h) + turn) % list.length];
}

/** Right after a report is saved. `total` and `today` include this one. */
export function afterMatchLine(o: { total: number; today: number; team: number; match: string; seed: string }, turn = 0): BuddyLine {
  const milestone = MILESTONES.find((m) => m === o.total);
  if (milestone && turn === 0) return { text: MILESTONE_LINES[milestone], mood: "party" };
  const lines = [
    `Moo-velous. ${o.match} is saved, that's ${o.today} today.`,
    `Nice watching. ${o.team} couldn't hide from you.`,
    `Every tap is proof. ${o.today} ${o.today === 1 ? "match" : "matches"} today.`,
    "Udderly solid. On to the next one.",
    `That's ${o.today} today. The drive team thanks you.`,
    `${o.match} done. You're on a roll.`,
    "Strategy just got a little smarter because of you.",
    "Clean report. I'd give it five hay bales.",
    `${o.team} has no secrets from you now.`,
    "Shake out those thumbs. You earned it.",
    "If scouting were a sport, you'd be on Einstein.",
    "That's the kind of data that wins eliminations.",
  ];
  return { text: pick(lines, o.seed, turn), mood: "cheer" };
}

/** After the scout says which robot did the most on its alliance. */
export function thanksLine(o: { top: number; seed: string }, turn = 0): BuddyLine {
  const lines = [
    `Thanks! Noted: ${o.top} did the heavy lifting.`,
    `Got it, ${o.top} carried. Thank you!`,
    `${o.top} it is. Thanks for the scouting eye.`,
    `Thank you! I'll tell strategy ${o.top} was the star.`,
    `Saved. ${o.top} gets a gold star from both of us.`,
  ];
  return { text: pick(lines, o.seed, turn), mood: "cheer" };
}

/** On Home, between matches. */
export function homeLine(o: { today: number; total: number; next: string | null; seed: string }, turn = 0): BuddyLine {
  if (o.next) {
    const lines = [
      `${o.next} is yours. I'll be cheering.`,
      `Up next: ${o.next}. Water bottle check.`,
      o.today ? `${o.today} down today. ${o.next} is next.` : `First one today is ${o.next}. Let's go.`,
      `${o.next} coming up. Phone charged?`,
      `Warm up those thumbs for ${o.next}.`,
      `You've got ${o.next}. Hold Shooting while they shoot.`,
      `${o.next} next. Remember: tap where they shoot from.`,
      `Get a good seat for ${o.next}. Can't scout what you can't see.`,
    ];
    return { text: pick(lines, o.seed, turn), mood: "cheer" };
  }
  if (o.today > 0) {
    const lines = [
      `${o.today} ${o.today === 1 ? "match" : "matches"} today. Break time, you earned it.`,
      "Nothing on your list. Go grab a snack.",
      "Free time! Maybe say hi to the pit crew.",
      `${o.today} today already. Moo-tiful work.`,
    ];
    return { text: pick(lines, o.seed, turn), mood: "chill" };
  }
  if (o.total > 0) return { text: pick(["Nothing on your list right now. Go stretch.", "All quiet. I'll be here when you're up."], o.seed, turn), mood: "chill" };
  return { text: "Hi, I'm Bessie. I'll cheer you on every match.", mood: "chill" };
}

/** Reports submitted today, by local date. */
export function countToday(submittedAt: (number | null | undefined)[], now = Date.now()): number {
  const day = new Date(now).toDateString();
  return submittedAt.filter((t) => t != null && new Date(t).toDateString() === day).length;
}
