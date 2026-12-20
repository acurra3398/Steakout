/**
 * The shape of a game config. Everything game-specific lives in one file that
 * exports a `GameConfig` (see rebuilt.ts). To swap in a new game after kickoff,
 * write a new config file and point src/game/index.ts at it.
 *
 * Rules that keep old data readable:
 * - Action `code`s are saved inside every tap. Never rename or reuse a code;
 *   add a new one and drop the old one from `actions` instead.
 * - Field and metric `id`s are saved in reports and pit forms. Same rule.
 */

export type Station = "red1" | "red2" | "red3" | "blue1" | "blue2" | "blue3";
export const STATIONS: Station[] = ["red1", "red2", "red3", "blue1", "blue2", "blue3"];

export interface Phase {
  id: string;
  label: string;
  /** Seconds into the match, from when the scout pressed Start. */
  start: number;
  end: number;
}

export type ActionTone = "score" | "miss" | "neutral" | "problem";

export interface ActionDef {
  /** Two characters, stable forever. Saved in every tap. */
  code: string;
  label: string;
  /** Shorter label for timelines and chips. */
  short?: string;
  /**
   * count: adds `value` to `counter` (fuel +5).
   * event: something happened once (reached Level 2, climb failed).
   * toggle: on/off state; taps alternate start and stop (defending).
   */
  kind: "count" | "event" | "toggle";
  counter?: string;
  value?: number;
  /** Phases in which the button shows. Empty means all phases. */
  phases?: string[];
  /** Button group on the scouting screen. */
  group: string;
  tone: ActionTone;
  /** The tap carries a spot on the field (x, y), shown on shot maps. */
  located?: boolean;
  /** Recorded by tapping the field map instead of a button (a shooting spot). Use with `located`. */
  onField?: boolean;
  /** Kept so old reports still count, but no longer shown as a button. */
  retired?: boolean;
  /**
   * A count action the scout holds down for as long as it lasts (shooting). The tap saves
   * how long (`d`), and it counts as that many seconds, at least 1, instead of `value`.
   */
  timed?: boolean;
}

export interface ActionGroup {
  id: string;
  label: string;
}

/** A rectangle in field units, origin at our alliance wall's left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FieldElement {
  id: string;
  label: string;
  kind: "zone" | "goal" | "structure" | "obstacle" | "station";
  rect: Rect;
  /** Which side owns it from the scouted robot's point of view. */
  side: "own" | "opponent" | "neutral";
}

export interface FieldMap {
  /** Field size in the units used by every rect (inches). */
  length: number;
  width: number;
  elements: FieldElement[];
  /** Optional top-down field image in /public, drawn with red on the left. Replaces the drawn elements. */
  image?: string;
}

export type FieldInput =
  | { kind: "choice"; options: { value: string; label: string }[] }
  | { kind: "multi"; options: { value: string; label: string }[] }
  | { kind: "number"; min?: number; max?: number; step?: number; unit?: string }
  | { kind: "scale"; min: number; max: number; lowLabel: string; highLabel: string }
  | { kind: "bool" }
  | { kind: "text"; long?: boolean }
  /** A spot on the field. `area`: how far from the robot's own wall it can be, 0-1000 (default 500, its own half). */
  | { kind: "position"; area?: number };

export interface FormField {
  id: string;
  label: string;
  help?: string;
  input: FieldInput;
  /** Group heading on the form. */
  section?: string;
}

/** A reference to one tap inside one report: the unit of proof. */
export interface TapRef {
  reportId: string;
  /** Index into report.taps. */
  tap: number;
  /** Tenths of a second into the match, after corrections. */
  t: number;
}

/** What a metric produced for one report (one robot in one match). */
export type EstimateSource = "fallback" | "event" | "alliance" | "shifts" | "replay";

export interface MetricResult {
  /** A number (fuel scored, climb level) or a yes/no (climbed, broke down). Null: not applicable. */
  value: number | boolean | null;
  /** The taps that produced this value. Tapping the stat plays these. */
  evidence: TapRef[];
  /**
   * Part of the value is an estimate made from the official score (see EstimateDef), so
   * checking it against that same official total would prove nothing.
   */
  estimated?: boolean;
  sources?: EstimateSource[];
  officialZero?: boolean;
}

/** Read-only view of one report that metrics compute from. */
export interface MetricContext {
  reportId: string;
  /** Taps that were not undone, with corrected times, in time order. */
  taps: { index: number; t: number; code: string; x?: number; y?: number; d?: number }[];
  fields: Record<string, unknown>;
  noShow: boolean;
  phaseOf(t: number): string;
  /** Sum of `value` (seconds held, for timed actions) for count actions on `counter`, optionally within phases. */
  count(counter: string, phases?: string[]): MetricResult;
  /** All taps with one of these codes, optionally within phases. */
  find(codes: string[], phases?: string[]): TapRef[];
  /** An EstimateDef's amount for this report: its taps times the rate worked out for its match. */
  estimate(id: string): MetricResult;
}

export interface MetricDef {
  id: string;
  label: string;
  /** How the team page summarizes it across matches. */
  summary: "average" | "rate" | "best";
  unit?: string;
  /** Higher is better, unless false (breakdowns). */
  higherIsBetter?: boolean;
  /** Team list column and compare view. */
  headline?: boolean;
  compute(ctx: MetricContext): MetricResult;
}

/** A pit claim we can check against what scouts saw. */
export interface ClaimDef {
  id: string;
  /** Pit form field that holds the claim. */
  pitField: string;
  /** "3-fuel auto", built from the pit answer. Null: no claim made. */
  describe(answer: unknown): string | null;
  /** Metric to check per match. */
  metric: string;
  /** Did this match back the claim up? */
  held(answer: unknown, result: MetricResult): boolean;
}

/** Score breakdown for one alliance, as TBA returns it for this game. */
export type TbaAllianceBreakdown = Record<string, unknown>;

/** Compare one scouted metric against TBA's official per-robot data. */
export interface TbaRobotCheck {
  metric: string;
  label: string;
  /** robot is 1, 2 or 3: the robot's position in TBA's team_keys list. */
  official(breakdown: TbaAllianceBreakdown, robot: 1 | 2 | 3): number | boolean | null;
}

/** Compare the sum of three robots' scouted metric against TBA's alliance total. */
export interface TbaAllianceCheck {
  metric: string;
  label: string;
  official(breakdown: TbaAllianceBreakdown): number | null;
  /** How far off still counts as agreeing, as a fraction of the official total. */
  tolerance: number;
}

export interface GameConfig {
  key: string;
  year: number;
  name: string;
  /** Total match length in seconds. */
  matchLength: number;
  phases: Phase[];
  field: FieldMap;
  groups: ActionGroup[];
  actions: ActionDef[];
  /** Codes that count as a breakdown. */
  breakdownCodes: string[];
  preMatch: FormField[];
  postMatch: FormField[];
  pit: FormField[];
  metrics: MetricDef[];
  claims: ClaimDef[];
  tbaRobotChecks: TbaRobotCheck[];
  tbaAllianceChecks: TbaAllianceCheck[];
  /** Seconds of video to show before a tapped moment. */
  leadIn: number;
  /**
   * Gaps where the field is stopped (the pause between auto and teleop), in seconds since Start.
   * Scouting buttons are greyed out so nothing lands in a phase by accident.
   */
  pauses?: { start: number; end: number; label: string }[];
  /** Taps or held seconds (shooting), turned into amounts (fuel) from official scores. */
  estimates?: EstimateDef[];
}

/**
 * Scouts tap once per burst instead of counting every piece. The amount per tap comes from the
 * official alliance count: when all three robots were scouted, each robot gets the official total
 * times its share of the taps. Otherwise it uses the event's rate from those fully scouted
 * alliances (or `fallbackRate` before there are any), capped at the alliance's official total.
 */
export interface EstimateDef {
  id: string;
  /** Count actions on this counter are the taps. */
  counter: string;
  phases?: string[];
  /** The alliance's official amount for these phases. */
  official(breakdown: TbaAllianceBreakdown): number | null;
  /** Amount per unit of the counter (per tap, or per second for timed actions) before any official score. */
  fallbackRate: number;
  /** Words for one unit of the counter, for explanations: "second of shooting". */
  unit?: string;
}
