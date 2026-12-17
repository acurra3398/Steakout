/**
 * The palette as Tailwind class names, for components that pick a color at runtime
 * (stat tiles, metric cards, tags). Tailwind only sees literal class names, so they're
 * spelled out here. See globals.css for what each hue means.
 */
export type Hue = "brand" | "cyan" | "violet" | "orange" | "lime" | "gold" | "red" | "blue" | "good" | "warn" | "bad" | "neutral";

export interface HueClasses {
  /** Tinted surface. */
  soft: string;
  /** Text on white or on the soft tint. */
  ink: string;
  /** Vivid: icons, dots, bars. */
  vivid: string;
  /** Solid fill with its text color. */
  fill: string;
  /** Tinted border. */
  line: string;
  /** Background in the vivid color, for dots and bars. */
  dot: string;
  /** An icon on the soft tint (the ink step for the light hues, so it keeps 3:1). */
  icon: string;
}

export const HUE: Record<Hue, HueClasses> = {
  brand: { soft: "bg-brand-soft", ink: "text-brand-ink", vivid: "text-brand", fill: "bg-brand-fill text-white", line: "border-brand-line", dot: "bg-brand", icon: "text-brand" },
  cyan: { soft: "bg-cyan-soft", ink: "text-cyan-ink", vivid: "text-cyan", fill: "bg-cyan-fill text-white", line: "border-cyan-line", dot: "bg-cyan", icon: "text-cyan" },
  violet: { soft: "bg-violet-soft", ink: "text-violet-ink", vivid: "text-violet", fill: "bg-violet-fill text-white", line: "border-violet-line", dot: "bg-violet", icon: "text-violet" },
  orange: { soft: "bg-orange-soft", ink: "text-orange-ink", vivid: "text-orange", fill: "bg-orange-fill text-white", line: "border-orange-line", dot: "bg-orange", icon: "text-orange" },
  lime: { soft: "bg-lime-soft", ink: "text-lime-ink", vivid: "text-lime", fill: "bg-lime-fill text-ink", line: "border-lime-line", dot: "bg-lime", icon: "text-lime-ink" },
  gold: { soft: "bg-gold-soft", ink: "text-gold-ink", vivid: "text-gold", fill: "bg-gold-fill text-ink", line: "border-gold-line", dot: "bg-gold", icon: "text-gold-ink" },
  red: { soft: "bg-red-soft", ink: "text-red-ink", vivid: "text-red", fill: "bg-red-fill text-white", line: "border-red/30", dot: "bg-red", icon: "text-red" },
  blue: { soft: "bg-blue-soft", ink: "text-blue-ink", vivid: "text-blue", fill: "bg-blue-fill text-white", line: "border-blue/30", dot: "bg-blue", icon: "text-blue" },
  good: { soft: "bg-good-soft", ink: "text-good-ink", vivid: "text-good", fill: "bg-good-ink text-white", line: "border-good/30", dot: "bg-good", icon: "text-good" },
  warn: { soft: "bg-warn-soft", ink: "text-warn-ink", vivid: "text-warn", fill: "bg-warn text-ink", line: "border-warn/40", dot: "bg-warn", icon: "text-warn-ink" },
  bad: { soft: "bg-bad-soft", ink: "text-bad-ink", vivid: "text-bad", fill: "bg-bad text-white", line: "border-bad/30", dot: "bg-bad", icon: "text-bad" },
  neutral: { soft: "bg-raised", ink: "text-ink-2", vivid: "text-ink-3", fill: "bg-ink text-white", line: "border-line-strong", dot: "bg-ink-3", icon: "text-ink-2" },
};

/**
 * A metric's color, from what it measures: auto cyan, end game violet, points gold,
 * things you want fewer of orange, everything else (teleop scoring) brand pink.
 * Works from the id and label so a new game config gets sensible colors for free.
 */
export function metricHue(def: { id: string; label: string; higherIsBetter?: boolean }): Hue {
  const s = `${def.id} ${def.label}`.toLowerCase();
  if (def.higherIsBetter === false || /break|miss|fail|foul/.test(s)) return "orange";
  if (/auto/.test(s)) return "cyan";
  if (/end|climb|tower|park/.test(s)) return "violet";
  if (/point|score|total/.test(s)) return "gold";
  return "brand";
}
