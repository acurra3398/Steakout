"use client";

import { useMemo, useState } from "react";
import { FieldMap, MarkSwatch, type FieldMark, type FieldPoint } from "@/components/field/FieldMap";
import { useReceipts } from "@/components/receipts/ReceiptPlayer";
import type { GameConfig } from "@/game/types";
import { locatedTaps, type Shot, type TeamStats } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { Meta, Panel, PanelTitle } from "./ui";

type Phase = "auto" | "teleop" | "all";

/** Every located tap the team's counted reports have, in match order. */
export function teamShots(game: GameConfig, stats: TeamStats | undefined): Shot[] {
  if (!stats) return [];
  return locatedTaps(game, stats.matches.flatMap((m) => m.reports.map((r) => r.report)));
}

/** How much of the field to draw: up to just past the farthest mark, at least half. */
export function shownLength(shots: readonly Shot[]): number | undefined {
  if (!shots.length) return 520;
  const far = Math.max(...shots.map((s) => s.x));
  const show = Math.max(500, Math.ceil((far + 80) / 100) * 100);
  return show >= 1000 ? undefined : show;
}

const radius = (s: Shot) => (s.tone === "score" ? (s.value >= 10 ? 8.5 : s.value >= 5 ? 7 : 5) : 6.5);
export const toMark = (s: Shot): FieldMark => ({ x: s.x, y: s.y, tone: s.tone, r: radius(s) });

/** Field inches between two own-relative points. */
function inches(game: GameConfig, a: FieldPoint, b: FieldPoint) {
  const dx = ((a.x - b.x) / 1000) * game.field.length;
  const dy = ((a.y - b.y) / 1000) * game.field.width;
  return Math.hypot(dx, dy);
}

/** Where the team shoots from: made shots, misses and passes, by phase. Tap a mark to watch it. */
export function ShotMapCard({ game, shots }: { game: GameConfig; shots: Shot[] }) {
  const { play } = useReceipts();
  const [phase, setPhase] = useState<Phase>("all");
  const show = useMemo(() => shownLength(shots), [shots]);
  const shown = useMemo(
    () => shots.filter((s) => phase === "all" || (phase === "auto") === s.auto),
    [shots, phase],
  );
  const passLabel = useMemo(() => {
    const code = shots.find((s) => s.tone === "neutral")?.code;
    const a = game.actions.find((x) => x.code === code);
    return a?.short ?? a?.label ?? "Other";
  }, [game, shots]);

  if (!shots.length) return null;

  const groups = (
    [
      { tone: "score", label: "Made" },
      { tone: "miss", label: "Missed" },
      { tone: "neutral", label: passLabel },
    ] as const
  ).map((g) => ({ ...g, items: shown.filter((s) => s.tone === g.tone) }));

  function pick(p: FieldPoint) {
    let best = -1;
    let bestDist = 30; // inches: about a fingertip on a phone-sized map
    shown.forEach((s, i) => {
      const d = inches(game, p, s);
      if (d < bestDist) {
        best = i;
        bestDist = d;
      }
    });
    if (best !== -1) play(shown, best);
  }

  const phaseName = phase === "auto" ? "auto" : "teleop";
  return (
    <Panel>
      <PanelTitle>Shot map</PanelTitle>
      <div role="group" aria-label="Phase" className="mt-3 grid grid-cols-3 gap-1 rounded-[14px] bg-area-soft p-1 sm:max-w-72">
        {(["auto", "teleop", "all"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={phase === p}
            onClick={() => setPhase(p)}
            className={cn(
              "flex h-11 items-center justify-center rounded-[10px] text-[15px] font-semibold text-area-ink transition-colors duration-150 ease-[var(--ease-out)] hover:bg-card/60",
              phase === p && "bg-area-fill text-area-on shadow-[var(--shadow-press)] hover:bg-area-fill",
            )}
          >
            {p === "auto" ? "Auto" : p === "teleop" ? "Teleop" : "All"}
          </button>
        ))}
      </div>

      <div className="relative mt-3 overflow-hidden rounded-[12px]">
        <FieldMap
          alliance="red"
          redLeft
          plain
          labels="goals"
          show={show}
          marks={shown.map(toMark)}
          onTap={pick}
          tapMode="click"
          label={`Shot map: ${groups.map((g) => `${g.items.length} ${g.label.toLowerCase()}`).join(", ")}`}
        />
        {!shown.length && (
          <p className="absolute inset-0 flex items-center justify-center text-[14px] font-semibold text-ink-2">
            <span className="rounded-full bg-card/95 px-3 py-1 shadow-[var(--shadow-soft)]">No shots in {phaseName}</span>
          </p>
        )}
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-1 gap-y-0">
        {groups
          .filter((g) => g.tone !== "neutral" || shots.some((s) => s.tone === "neutral"))
          .map((g) => (
            <li key={g.tone}>
              <button
                type="button"
                disabled={!g.items.length}
                onClick={() => play(g.items, 0, { all: true })}
                aria-label={`${g.label}: ${g.items.length}. Play them`}
                className="-ml-1 flex min-h-11 items-center gap-2 rounded-[10px] px-2 text-[14px] transition-colors hover:bg-raised disabled:opacity-50"
              >
                <MarkSwatch tone={g.tone} />
                <span className="text-ink-2">{g.label}</span>
                <span className="figure text-[15px]">{g.items.length}</span>
              </button>
            </li>
          ))}
      </ul>
      <Meta>Their alliance wall is on the left. Bigger dots are bigger volleys. Tap a mark to watch it</Meta>
    </Panel>
  );
}

/** A small map for side-by-side views: no taps, just where the marks are. */
export function ShotMapMini({ shots, show }: { shots: Shot[]; show: number | undefined }) {
  const made = shots.filter((s) => s.tone === "score").length;
  const missed = shots.filter((s) => s.tone === "miss").length;
  return (
    <div className="min-w-0">
      <div className="overflow-hidden rounded-[10px]">
        <FieldMap alliance="red" redLeft plain labels={false} show={show} marks={shots.map(toMark)} label={`${made} made, ${missed} missed`} />
      </div>
      <p className="tabular mt-1 flex flex-wrap gap-x-1.5 text-[12px] leading-4 text-ink-2">
        {shots.length ? (
          <>
            <span className="whitespace-nowrap">{made} made</span>
            <span className="whitespace-nowrap">{missed} missed</span>
          </>
        ) : (
          "No shots"
        )}
      </p>
    </div>
  );
}
