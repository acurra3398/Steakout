import type { GameConfig } from "@/game/types";
import type { TeamTbaChecks } from "./tba-checks";
import type { TeamStats } from "./team";

export type TrustLevel = "green" | "yellow" | "red";

export interface TrustPart {
  kind: "sample" | "scouts" | "tba" | "alliance" | "estimate" | "flags";
  level: TrustLevel;
  reason: string;
}

export interface Trust {
  /** The worst of the parts. */
  level: TrustLevel;
  /** Why it isn't green, worst first. When it is green, every part's reason. */
  reasons: string[];
  parts: TrustPart[];
}

const RANK: Record<TrustLevel, number> = { green: 0, yellow: 1, red: 2 };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Below 60% red, below 85% yellow. Integer math, so 85% exactly is green. */
function rateLevel(good: number, total: number): TrustLevel {
  if (good * 100 < 60 * total) return "red";
  if (good * 100 < 85 * total) return "yellow";
  return "green";
}

export function samplePart(n: number): TrustPart {
  if (n === 0) return { kind: "sample", level: "red", reason: "No matches yet" };
  if (n < 3) return { kind: "sample", level: "red", reason: `Only ${plural(n, "match", "matches")}` };
  if (n < 6) return { kind: "sample", level: "yellow", reason: `Only ${n} matches` };
  return { kind: "sample", level: "green", reason: `${n} matches` };
}

/** Combines parts: the level is the worst; missing parts are simply not there. */
export function combineTrust(parts: TrustPart[]): Trust {
  const level = parts.reduce<TrustLevel>((worst, p) => (RANK[p.level] > RANK[worst] ? p.level : worst), "green");
  const notGreen = parts.filter((p) => p.level !== "green").sort((a, b) => RANK[b.level] - RANK[a.level]);
  return { level, reasons: (notGreen.length ? notGreen : parts).map((p) => p.reason), parts };
}

/**
 * A green/yellow/red level per metric for one team, with plain-word reasons.
 *
 * - Sample size: under 3 matches red, 3–5 yellow, 6+ green.
 * - Scout agreement (only when double-scouted): under 60% red, under 85% yellow.
 * - TBA per-robot agreement (only metrics with a robot check, once checked).
 * - TBA alliance totals (only metrics with an alliance check, once checked),
 *   same thresholds on the share of matches where the total was right.
 * - Head-scout flags on any of the team's reports: a yellow part, so the level is at best yellow.
 */
export function metricTrust(stats: TeamStats, game: GameConfig, tba?: TeamTbaChecks): Record<string, Trust> {
  const flaggedMatches = new Set(stats.flags.map((f) => f.matchKey)).size;
  const out: Record<string, Trust> = {};

  for (const def of game.metrics) {
    const s = stats.metrics[def.id];
    const parts: TrustPart[] = [samplePart(s?.n ?? 0)];

    if (s?.matches?.some(m => m.sources?.includes("fallback"))) {
      parts.push({ kind: "estimate", level: "yellow", reason: "Includes uncalibrated shooting estimates" });
    }
    const ag = s?.agreement;
    if (ag && ag.compared > 0) {
      parts.push({ kind: "scouts", level: rateLevel(ag.agreed, ag.compared), reason: `Scouts agreed ${ag.agreed} of ${ag.compared} times` });
    }

    const robot = tba?.robot.filter((c) => c.metric === def.id) ?? [];
    if (robot.length) {
      const agreed = robot.filter((c) => c.agree).length;
      parts.push({ kind: "tba", level: rateLevel(agreed, robot.length), reason: `Matches TBA ${agreed} of ${robot.length}` });
    }

    const alliance = tba?.alliance.filter((c) => c.metric === def.id) ?? [];
    if (alliance.length) {
      const off = alliance.filter((c) => !c.ok).length;
      const what = `Alliance ${alliance[0].label.toLowerCase()} totals`;
      parts.push({
        kind: "alliance",
        level: rateLevel(alliance.length - off, alliance.length),
        reason: off
          ? `${what} off in ${off} of ${plural(alliance.length, "match", "matches")}`
          : `${what} match TBA in ${alliance.length} of ${plural(alliance.length, "match", "matches")}`,
      });
    }

    if (flaggedMatches > 0) {
      parts.push({ kind: "flags", level: "yellow", reason: `Head scout flagged ${plural(flaggedMatches, "match", "matches")}` });
    }

    out[def.id] = combineTrust(parts);
  }
  return out;
}
