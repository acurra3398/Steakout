"use client";

import { ArrowLeftRight, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FieldMap, type FieldPoint } from "@/components/field/FieldMap";
import { game } from "@/game";
import type { ActionDef, Station } from "@/game/types";
import { clock, matchLabel } from "@/lib/format";
import type { Report, Tap } from "@/lib/model";
import { stationLabel } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const KEYS = "1234567890qwertyuiopasdfghjkl".split("");

function phaseAt(seconds: number) {
  return game.phases.find((p) => seconds >= p.start && seconds < p.end) ?? game.phases.at(-1)!;
}

/** Live scouting: one robot, big buttons, every tap saved with its time into the match. */
export function LiveScout({
  report,
  teamName,
  redLeft,
  onFlip,
  onTaps,
  onDone,
}: {
  report: Report;
  teamName: string;
  redLeft: boolean;
  onFlip: () => void;
  onTaps: (taps: Tap[]) => void;
  onDone: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [position, setPosition] = useState<FieldPoint | null>(
    (report.fields.startPos as FieldPoint | undefined) ?? null,
  );
  const [flash, setFlash] = useState<string | null>(null);
  const taps = report.taps;
  // Rapid taps can land before React re-renders, so the latest list lives in a ref.
  const tapsRef = useRef(taps);
  useEffect(() => {
    tapsRef.current = taps;
  }, [taps]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  const tenths = Math.max(0, Math.floor((now - report.startedAt) / 100));
  const seconds = tenths / 10;
  const phase = phaseAt(seconds);
  const over = seconds >= game.matchLength;
  const alliance = report.station.startsWith("red") ? "red" : "blue";

  const live = taps.filter((t) => !t.u);
  const visible = game.actions.filter((a) => !a.phases?.length || a.phases.includes(phase.id));
  const keyOf = useMemo(() => new Map(visible.map((a, i) => [a.code, KEYS[i]])), [visible]);

  const counters = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of live) {
      const a = game.actions.find((x) => x.code === t.c);
      if (a?.kind === "count" && a.counter) c[a.counter] = (c[a.counter] ?? 0) + (a.value ?? 1);
    }
    return c;
  }, [live]);

  const toggleOn = (code: string) => live.filter((t) => t.c === code).length % 2 === 1;

  function tap(a: ActionDef) {
    const t: Tap = { t: Math.max(0, Math.floor((Date.now() - report.startedAt) / 100)), c: a.code };
    if (a.located && position) {
      t.x = position.x;
      t.y = position.y;
    }
    tapsRef.current = [...tapsRef.current, t];
    onTaps(tapsRef.current);
    setFlash(a.code);
    setTimeout(() => setFlash((f) => (f === a.code ? null : f)), 160);
  }

  function undo() {
    const list = [...tapsRef.current];
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].u) {
        list[i] = { ...list[i], u: 1 };
        tapsRef.current = list;
        onTaps(list);
        return;
      }
    }
  }

  // Laptop keyboard: each visible button gets a key; Backspace undoes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "Backspace" || e.key === "u") {
        e.preventDefault();
        undo();
        return;
      }
      const a = visible.find((x) => keyOf.get(x.code) === e.key.toLowerCase());
      if (a) {
        e.preventDefault();
        tap(a);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const last = [...live].reverse().slice(0, 3);
  const groups = game.groups
    .map((g) => ({ ...g, actions: visible.filter((a) => a.group === g.id) }))
    .filter((g) => g.actions.length);
  const phaseProgress = Math.min(1, (seconds - phase.start) / (phase.end - phase.start));

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-50 flex flex-col bg-page">
      {/* Match, robot, clock */}
      <header className="flex items-center gap-3 px-4 pt-2 pb-2">
        <div className="min-w-0 flex-1">
          <p className="tabular truncate text-[15px] font-medium">
            <span className="font-mono">{matchLabel(report.matchKey)}</span>
            <span className={cn("ml-2", alliance === "red" ? "text-red-ink" : "text-blue-ink")}>
              {stationLabel(report.station as Station)}
            </span>
          </p>
          <p className="truncate text-[13px] text-ink-2">
            <span className="tabular font-medium text-ink">{report.team}</span> {teamName}
          </p>
        </div>
        <div className="text-right">
          <p className={cn("tabular font-mono text-[28px] leading-none", over && "text-ink-3")}>{clock(tenths)}</p>
          <p className="mt-1 text-[12px] text-ink-3">{over ? "Match over" : phase.label}</p>
        </div>
      </header>
      <div className="mx-4 h-1 overflow-hidden rounded-full bg-sunken">
        <div
          className={cn("h-full origin-left rounded-full", alliance === "red" ? "bg-red" : "bg-blue")}
          style={{ transform: `scaleX(${over ? 1 : phaseProgress})` }}
        />
      </div>

      {/* Field: tap where the robot is; shots keep that spot */}
      <div className="relative mx-4 mt-3">
        <FieldMap
          alliance={alliance}
          redLeft={redLeft}
          position={position}
          onTap={setPosition}
          className="max-h-[26dvh] rounded-[12px]"
        />
        <button
          type="button"
          onClick={onFlip}
          className="absolute right-2 bottom-2 flex h-8 items-center gap-1.5 rounded-md bg-card/90 px-2 text-[12px] text-ink-2 shadow-[var(--shadow-soft)]"
        >
          <ArrowLeftRight className="size-4" strokeWidth={1.5} />
          Flip
        </button>
      </div>

      {/* Buttons */}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <div className="space-y-4">
          {groups.map((g) => (
            <section key={g.id}>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[13px] text-ink-3">{g.label}</h2>
                {(() => {
                  const names = [...new Set(g.actions.filter((a) => a.kind === "count").map((a) => a.counter!))];
                  return names.length ? (
                    <p className="tabular text-[13px] text-ink-2">
                      {names.map((n) => `${counters[n] ?? 0} ${n}`).join(" · ")}
                    </p>
                  ) : null;
                })()}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {g.actions.map((a) => {
                  const on = a.kind === "toggle" && toggleOn(a.code);
                  return (
                    <button
                      key={a.code}
                      type="button"
                      onClick={() => tap(a)}
                      className={cn(
                        "relative flex items-center justify-center rounded-[12px] border px-2 text-center font-medium transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]",
                        a.tone === "problem" ? "h-12 text-[14px]" : "h-16 text-[17px]",
                        a.tone === "score" && "border-line bg-card text-ink",
                        a.tone === "miss" && "border-line bg-card text-bad-ink",
                        a.tone === "neutral" && "border-line bg-raised text-ink",
                        a.tone === "problem" && "border-bad/20 bg-bad-soft text-bad-ink",
                        on && "border-ink bg-ink text-white",
                        flash === a.code && !on && "border-tally bg-tally-soft",
                      )}
                    >
                      {a.kind === "toggle" ? `${a.label}${on ? " · on" : ""}` : a.label}
                      <kbd className="absolute top-1.5 right-2 hidden font-mono text-[11px] font-normal text-ink-3 [@media(hover:hover)]:block">
                        {keyOf.get(a.code)}
                      </kbd>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* Undo and done */}
      <footer className="flex items-center gap-2 border-t border-line bg-card px-4 pt-3 pb-3">
        <button
          type="button"
          onClick={undo}
          disabled={!live.length}
          className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[12px] border border-line bg-card px-3 text-left transition-colors hover:bg-raised disabled:opacity-50"
        >
          <Undo2 className="size-[18px] shrink-0 text-ink-2" strokeWidth={1.5} />
          <span className="min-w-0 truncate text-[14px]">
            {last.length ? (
              <>
                Undo{" "}
                <span className="text-ink-2">
                  {game.actions.find((a) => a.code === last[0].c)?.short ?? last[0].c} at{" "}
                  <span className="tabular font-mono">{clock(last[0].t)}</span>
                </span>
              </>
            ) : (
              <span className="text-ink-3">Nothing to undo</span>
            )}
          </span>
        </button>
        <button
          type="button"
          onClick={onDone}
          className={cn(
            "h-12 shrink-0 rounded-[12px] px-5 text-[15px] font-medium transition-colors",
            over ? "bg-ink text-white" : "border border-line bg-card text-ink-2",
          )}
        >
          Done
        </button>
      </footer>
    </div>
  );
}
