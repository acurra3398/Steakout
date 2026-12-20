import type { FieldElement, GameConfig, MetricContext, MetricResult, TbaAllianceBreakdown } from "./types";

/**
 * REBUILT (2026). The test game until BIOCORE is revealed on January 9, 2027.
 *
 * Timing: 20 s of auto, a pause of about 3 s, then 2:20 of teleop made of a
 * 10 s transition shift, four 25 s shifts, and a 30 s end game. Phase times
 * are measured from the scout's Start tap, so they include the pause.
 *
 * Scoring: fuel in an active hub is 1 point. Level 1 on the tower in auto is
 * 15 points. In the end game, Level 1/2/3 are 10/20/30 points.
 *
 * The field map is a schematic, drawn from the manual's layout, not to exact scale.
 */

const AUTO = ["auto"];
const TELEOP = ["transition", "shift1", "shift2", "shift3", "shift4", "endgame"];

const L = 651.2; // field length, alliance wall to alliance wall (in)
const W = 317.7; // field width (in)
const HUB_X = 158.6; // our alliance wall to the hub line
const LINE = 47; // depth of the hub, bump and trench line
const HUB_W = 47;
const BUMP_W = 73;

const ownSide: FieldElement[] = [
  { id: "zone", label: "Alliance zone", kind: "zone", side: "own", rect: { x: 0, y: 0, w: HUB_X, h: W } },
  { id: "hub", label: "Hub", kind: "goal", side: "own", rect: { x: HUB_X, y: (W - HUB_W) / 2, w: LINE, h: HUB_W } },
  { id: "bumpL", label: "Bump", kind: "obstacle", side: "own", rect: { x: HUB_X, y: (W - HUB_W) / 2 - BUMP_W, w: LINE, h: BUMP_W } },
  { id: "bumpR", label: "Bump", kind: "obstacle", side: "own", rect: { x: HUB_X, y: (W + HUB_W) / 2, w: LINE, h: BUMP_W } },
  { id: "trenchL", label: "Trench", kind: "obstacle", side: "own", rect: { x: HUB_X, y: 0, w: LINE, h: (W - HUB_W) / 2 - BUMP_W } },
  { id: "trenchR", label: "Trench", kind: "obstacle", side: "own", rect: { x: HUB_X, y: (W + HUB_W) / 2 + BUMP_W, w: LINE, h: (W - HUB_W) / 2 - BUMP_W } },
  { id: "tower", label: "Tower", kind: "structure", side: "own", rect: { x: 0, y: 186, w: 45, h: 50 } },
  { id: "depot", label: "Depot", kind: "structure", side: "own", rect: { x: 0, y: 42, w: 27, h: 70 } },
  { id: "outpost", label: "Outpost", kind: "station", side: "own", rect: { x: 0, y: 287, w: 22, h: 30.7 } },
];

/** The opponent's half is our half turned 180 degrees. */
const mirror = (e: FieldElement): FieldElement => ({
  ...e,
  id: `opp-${e.id}`,
  side: "opponent",
  rect: { x: L - e.rect.x - e.rect.w, y: W - e.rect.y - e.rect.h, w: e.rect.w, h: e.rect.h },
});

const neutral: FieldElement = {
  id: "neutral",
  label: "Neutral zone",
  kind: "zone",
  side: "neutral",
  rect: { x: HUB_X + LINE, y: 0, w: L - 2 * (HUB_X + LINE), h: W },
};

/** Endgame tower level from this report's taps: the highest level reached, 0 for a failed attempt. */
function climbLevel(ctx: MetricContext): MetricResult {
  const verified = ctx.fields.verifiedTower;
  if (typeof verified === "string" && /^[0-3]$/.test(verified)) return {value:Number(verified),evidence:[]};
  const reached = ctx.find(["E1", "E2", "E3"], TELEOP);
  const failed = ctx.find(["EF"], TELEOP);
  if (reached.length) {
    const level = Math.max(...reached.map((r) => Number(ctx.taps.find((t) => t.index === r.tap)!.code[1])));
    return { value: level, evidence: reached };
  }
  if (failed.length) return { value: 0, evidence: failed };
  return { value: 0, evidence: [] };
}

/** Fuel in these phases: exact counts from old reports plus volleys turned into fuel. */
function fuel(c: MetricContext, phases: string[], estimate: string): MetricResult {
  const counted = c.count("fuel", phases);
  const est = c.estimate(estimate);
  return {
    value: (counted.value as number) + (est.value as number),
    evidence: [...counted.evidence, ...est.evidence],
    ...(est.estimated ? { estimated: true, sources: est.sources } : {}),
  };
}

const levelOf = (v: unknown): number => (v === "Level1" ? 1 : v === "Level2" ? 2 : v === "Level3" ? 3 : 0);
const robotKey = (prefix: string, robot: 1 | 2 | 3) => `${prefix}${robot}`;
const hub = (b: TbaAllianceBreakdown) => (b.hubScore ?? {}) as Record<string, number | undefined>;

export const rebuilt: GameConfig = {
  key: "rebuilt2026",
  year: 2026,
  name: "REBUILT",
  matchLength: 163,
  phases: [
    { id: "auto", label: "Auto", start: 0, end: 20 },
    { id: "transition", label: "Transition", start: 20, end: 33 },
    { id: "shift1", label: "Shift 1", start: 33, end: 58 },
    { id: "shift2", label: "Shift 2", start: 58, end: 83 },
    { id: "shift3", label: "Shift 3", start: 83, end: 108 },
    { id: "shift4", label: "Shift 4", start: 108, end: 133 },
    { id: "endgame", label: "End game", start: 133, end: 163 },
  ],
  field: { length: L, width: W, image: "/fields/rebuilt.jpg",
    elements: [...ownSide, neutral, ...ownSide.map(mirror)] },
  groups: [
    { id: "score", label: "Fuel" },
    { id: "tower", label: "Tower" },
    { id: "play", label: "Play" },
    { id: "problem", label: "Problems" },
  ],
  actions: [
    // Held down while the robot shoots, not tapped per ball. The fuel comes from the official count (estimates below).
    { code: "SV", label: "Shooting", short: "Shot", kind: "count", counter: "shooting", timed: true, group: "score", tone: "score" },
    // Exact counting, from before volleys. Hidden, but old reports still count.
    { code: "F1", label: "Fuel +1", short: "+1", kind: "count", counter: "fuel", value: 1, group: "score", tone: "score", retired: true },
    { code: "F5", label: "Fuel +5", short: "+5", kind: "count", counter: "fuel", value: 5, group: "score", tone: "score", retired: true },
    { code: "FT", label: "Fuel +10", short: "+10", kind: "count", counter: "fuel", value: 10, group: "score", tone: "score", retired: true },
    { code: "FM", label: "Missed volley", short: "Miss", kind: "count", counter: "miss", value: 1, group: "score", tone: "miss" },
    { code: "SP", label: "Shooting spot", short: "Spot", kind: "event", group: "score", tone: "score", located: true, onField: true },
    { code: "PS", label: "Passed fuel", short: "Pass", kind: "count", counter: "pass", value: 1, phases: TELEOP, group: "play", tone: "neutral" },
    { code: "AC", label: "Level 1 in auto", short: "Auto L1", kind: "event", phases: AUTO, group: "tower", tone: "score" },
    { code: "E1", label: "Level 1", short: "L1", kind: "event", phases: ["endgame"], group: "tower", tone: "score" },
    { code: "E2", label: "Level 2", short: "L2", kind: "event", phases: ["endgame"], group: "tower", tone: "score" },
    { code: "E3", label: "Level 3", short: "L3", kind: "event", phases: ["endgame"], group: "tower", tone: "score" },
    { code: "EF", label: "Climb failed", short: "No climb", phases: ["auto", "endgame"], kind: "event", group: "tower", tone: "miss" },
    { code: "DF", label: "Defending", short: "Defense", kind: "toggle", phases: TELEOP, group: "play", tone: "neutral" },
    { code: "ST", label: "Stopped", kind: "event", group: "problem", tone: "problem" },
    { code: "BD", label: "Disabled", kind: "event", group: "problem", tone: "problem" },
    { code: "TP", label: "Tipped", kind: "event", group: "problem", tone: "problem" },
    { code: "ES", label: "E-stopped", kind: "event", group: "problem", tone: "problem" },
    { code: "DD", label: "Dead on field", short: "Dead", kind: "event", group: "problem", tone: "problem" },
    { code: "RC", label: "Moving again", short: "Recovered", kind: "event", group: "problem", tone: "neutral" },
  ],
  breakdownCodes: ["ST", "BD", "TP", "ES", "DD"],
  preMatch: [{ id: "startPos", label: "Starting spot", help: "Tap where the robot starts on its side", input: { kind: "position" } }],
  postMatch: [
    { id: "notes", label: "Notes", help: "Anything the buttons missed", input: { kind: "text", long: true } },
  ],
  pit: [
    {
      id: "drivetrain",
      label: "Drivetrain",
      section: "Robot",
      input: {
        kind: "choice",
        options: [
          { value: "swerve", label: "Swerve" },
          { value: "tank", label: "Tank" },
          { value: "mecanum", label: "Mecanum" },
          { value: "other", label: "Other" },
        ],
      },
    },
    { id: "trench", label: "Fits under the trench", section: "Robot", input: { kind: "bool" } },
    { id: "bump", label: "Drives over the bump", section: "Robot", input: { kind: "bool" } },
    {
      id: "intake",
      label: "Picks up fuel from",
      section: "Robot",
      input: {
        kind: "multi",
        options: [
          { value: "floor", label: "Floor" },
          { value: "outpost", label: "Outpost" },
          { value: "depot", label: "Depot" },
        ],
      },
    },
    {
      id: "shooter",
      label: "Shooter",
      section: "Robot",
      input: {
        kind: "choice",
        options: [
          { value: "turret", label: "Turret" },
          { value: "fixed", label: "Fixed" },
          { value: "none", label: "None" },
        ],
      },
    },
    { id: "autoFuelClaim", label: "Fuel in auto", help: "What they say they score", section: "What they claim", input: { kind: "number", min: 0, max: 60 } },
    { id: "autoClimbClaim", label: "Level 1 in auto", section: "What they claim", input: { kind: "bool" } },
    { id: "teleopFuelClaim", label: "Fuel in teleop", help: "Per match", section: "What they claim", input: { kind: "number", min: 0, max: 300 } },
    {
      id: "climbClaim",
      label: "End game climb",
      section: "What they claim",
      input: {
        kind: "choice",
        options: [
          { value: "0", label: "None" },
          { value: "1", label: "Level 1" },
          { value: "2", label: "Level 2" },
          { value: "3", label: "Level 3" },
        ],
      },
    },
    { id: "passClaim", label: "Passes fuel from midfield", section: "What they claim", input: { kind: "bool" } },
    { id: "issues", label: "Known issues", section: "Health", input: { kind: "text", long: true } },
    { id: "notes", label: "Notes", section: "Health", input: { kind: "text", long: true } },
  ],
  metrics: [
    { id: "autoFuel", label: "Auto fuel", summary: "average", headline: true, compute: (c) => fuel(c, AUTO, "autoFuel") },
    { id: "teleopFuel", label: "Teleop fuel", summary: "average", headline: true, compute: (c) => fuel(c, TELEOP, "teleopFuel") },
    { id: "shooting", label: "Shooting time", unit: "s", summary: "average", compute: (c) => c.count("shooting") },
    { id: "passes", label: "Passes", summary: "average", compute: (c) => c.count("pass", TELEOP) },
    { id: "misses", label: "Missed volleys", summary: "average", higherIsBetter: false, compute: (c) => c.count("miss") },
    {
      id: "autoScored",
      label: "Confirmed auto score",
      summary: "rate",
      headline: true,
      compute: (c) => {
        const confirmed = c.find(c.fields.verifiedAutoClimb === false ? ["F1","F5","FT"] : ["F1", "F5", "FT", "AC"], AUTO);
        if (c.fields.verifiedAutoClimb === true) return {value:true,evidence:confirmed};
        if (confirmed.length) return { value: true, evidence: confirmed };
        const attempt = c.estimate("autoFuel");
        return { value: attempt.estimated && !attempt.officialZero ? null : false, evidence: attempt.evidence };
      },
    },
    {
      id: "autoClimb",
      label: "Level 1 in auto",
      summary: "rate",
      compute: (c) => {
        if (typeof c.fields.verifiedAutoClimb === "boolean") return {value:c.fields.verifiedAutoClimb,evidence:[]};
        const ev = c.find(["AC"], AUTO);
        return { value: ev.length > 0, evidence: ev };
      },
    },
    { id: "climbLevel", label: "Climb level", summary: "best", compute: climbLevel },
    {
      id: "endgame",
      label: "End game",
      summary: "rate",
      headline: true,
      compute: (c) => {
        const r = climbLevel(c);
        return { value: (r.value as number) > 0, evidence: r.evidence };
      },
    },
    {
      id: "breakdown",
      label: "Breakdowns",
      summary: "rate",
      higherIsBetter: false,
      headline: true,
      compute: (c) => {
        const ev = c.find(["ST", "BD", "TP", "ES", "DD"]);
        return { value: ev.length > 0, evidence: ev };
      },
    },
    {
      id: "defense",
      label: "Played defense",
      summary: "rate",
      compute: (c) => {
        const ev = c.find(["DF"], TELEOP);
        return { value: ev.length > 0, evidence: ev };
      },
    },
    {
      id: "points",
      label: "Points",
      summary: "average",
      headline: true,
      compute: (c) => {
        const auto = fuel(c, AUTO, "autoFuel");
        const tele = fuel(c, TELEOP, "teleopFuel");
        const autoClimb = c.fields.verifiedAutoClimb === false ? [] : c.find(["AC"], AUTO);
        const climb = climbLevel(c);
        const value =
          (auto.value as number) + (tele.value as number) + (autoClimb.length || c.fields.verifiedAutoClimb === true ? 15 : 0) + 10 * (climb.value as number);
        return {
          value,
          evidence: [...auto.evidence, ...autoClimb, ...tele.evidence, ...climb.evidence],
          ...(auto.estimated || tele.estimated ? { estimated: true, sources: [...new Set([...(auto.sources ?? []), ...(tele.sources ?? [])])] } : {}),
        };
      },
    },
  ],
  claims: [
    {
      id: "autoFuel",
      pitField: "autoFuelClaim",
      describe: (a) => (typeof a === "number" && a > 0 ? `${a}-fuel auto` : null),
      metric: "autoFuel",
      held: (a, r) => (r.value as number) >= (a as number),
    },
    {
      id: "autoClimb",
      pitField: "autoClimbClaim",
      describe: (a) => (a === true ? "Level 1 in auto" : null),
      metric: "autoClimb",
      held: (_a, r) => r.value === true,
    },
    {
      id: "teleopFuel",
      pitField: "teleopFuelClaim",
      describe: (a) => (typeof a === "number" && a > 0 ? `${a} fuel in teleop` : null),
      metric: "teleopFuel",
      held: (a, r) => (r.value as number) >= (a as number),
    },
    {
      id: "climb",
      pitField: "climbClaim",
      describe: (a) => (a === "1" || a === "2" || a === "3" ? `Level ${a} climb` : null),
      metric: "climbLevel",
      held: (a, r) => (r.value as number) >= Number(a),
    },
    {
      id: "pass",
      pitField: "passClaim",
      describe: (a) => (a === true ? "Passes from midfield" : null),
      metric: "passes",
      held: (_a, r) => (r.value as number) > 0,
    },
  ],
  tbaRobotChecks: [
    {
      metric: "autoClimb",
      label: "Level 1 in auto",
      official: (b, robot) => {
        const v = b[robotKey("autoTowerRobot", robot)];
        return v === undefined ? null : levelOf(v) > 0;
      },
    },
    {
      metric: "climbLevel",
      label: "End game climb",
      official: (b, robot) => {
        const v = b[robotKey("endGameTowerRobot", robot)];
        return v === undefined ? null : levelOf(v);
      },
    },
  ],
  tbaAllianceChecks: [
    { metric: "autoFuel", label: "Auto fuel", official: (b) => hub(b).autoCount ?? null, tolerance: 0.25 },
    { metric: "teleopFuel", label: "Teleop fuel", official: (b) => hub(b).teleopCount ?? null, tolerance: 0.25 },
    {
      // The alliance's score without penalty points: what the robots themselves earned.
      metric: "points",
      label: "Points without fouls",
      official: (b) => {
        const total = b.totalPoints;
        if (typeof total !== "number") return null;
        const fouls = typeof b.foulPoints === "number" ? b.foulPoints : 0;
        const adjust = typeof b.adjustPoints === "number" ? b.adjustPoints : 0;
        return total - fouls - adjust;
      },
      tolerance: 0.25,
    },
  ],
  leadIn: 3,
  estimates: [
    // Fuel per second of shooting. 3 is the guess until official scores come in.
    { id: "autoFuel", counter: "shooting", phases: AUTO, official: (b) => hub(b).autoCount ?? null, fallbackRate: 3, unit: "second of shooting" },
    { id: "teleopFuel", counter: "shooting", phases: TELEOP, official: (b) => hub(b).teleopCount ?? null, fallbackRate: 3, unit: "second of shooting" },
  ],
  // Robots are disabled for a few seconds between auto and teleop.
  pauses: [{ start: 20, end: 23, label: "Teleop starts" }],
};
