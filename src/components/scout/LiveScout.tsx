"use client";

import { ArrowLeftRight, MessageSquarePlus, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FieldMap, type FieldMark, type FieldPoint } from "@/components/field/FieldMap";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import type { ActionDef, Station } from "@/game/types";
import { clock, matchLabel } from "@/lib/format";
import { HUE, type Hue } from "@/lib/hues";
import { liveNotes, type LiveNote } from "@/lib/live-notes";
import type { Report, Tap } from "@/lib/model";
import { stationLabel } from "@/lib/schedule";
import { locatedTaps } from "@/lib/stats/shots";
import { cn } from "@/lib/utils";

const KEYS = "1234567890qwertyuiopasdfghjkl".split("");

/** Button colors by group, in the game's order: fuel gold, tower violet, play cyan. Problems are always red. */
const GROUP_HUES: Hue[] = ["gold", "violet", "cyan", "brand", "orange", "lime"];
function groupHue(id: string, index: number): Hue {
  return /problem/i.test(id) ? "bad" : GROUP_HUES[index % GROUP_HUES.length];
}

/** Tailwind needs literal class names: the flash ring for each hue a group can have. */
const FLASH: Record<Hue, string> = {
  brand: "ring-brand/35",
  cyan: "ring-cyan/35",
  violet: "ring-violet/35",
  orange: "ring-orange/35",
  lime: "ring-lime/40",
  gold: "ring-gold-fill/60",
  red: "ring-red/35",
  blue: "ring-blue/35",
  good: "ring-good/35",
  warn: "ring-warn/50",
  bad: "ring-bad/35",
  neutral: "ring-ink/20",
};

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
  onNotes,
  onRetime,
  onDone,
}: {
  report: Report;
  teamName: string;
  redLeft: boolean;
  onFlip: () => void;
  onTaps: (taps: Tap[]) => void;
  onNotes: (notes: LiveNote[]) => void;
  /** Move the match clock by changing when the match started. Taps keep their own times. */
  onRetime: (startedAt: number) => void;
  onDone: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [position, setPosition] = useState<FieldPoint | null>(
    (report.fields.startPos as FieldPoint | undefined) ?? null,
  );
  const [flash, setFlash] = useState<string | null>(null);
  const [writing, setWriting] = useState<LiveNote | null>(null);
  const notes = useMemo(() => liveNotes(report), [report]);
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

  // Every located tap so far leaves a small mark where the dot was, so moving the dot
  // between volleys reads as several spots. Undo takes the mark away with the tap.
  const marks = useMemo<FieldMark[]>(
    () => locatedTaps(game, [{ ...report, noShow: false }]).map((s) => ({ x: s.x, y: s.y, tone: s.tone, r: 6.5 })),
    [report],
  );

  // If auto ended early or Start was tapped late, the scout can jump the clock to the end of
  // auto. Later taps then count as teleop, and clips line up better. Undo for a few seconds.
  const firstPhase = game.phases[0];
  const [retimed, setRetimed] = useState<{ prev: number; until: number } | null>(null);
  const canUndoRetime = retimed != null && now < retimed.until;
  function teleopNow() {
    setRetimed({ prev: report.startedAt, until: Date.now() + 6000 });
    onRetime(Date.now() - firstPhase.end * 1000);
  }
  function backToAuto() {
    if (!retimed) return;
    onRetime(retimed.prev);
    setRetimed(null);
  }

  const toggleOn = (code: string) => live.filter((t) => t.c === code).length % 2 === 1;

  function matchTime() {
    return Math.max(0, Math.floor((Date.now() - report.startedAt) / 100));
  }

  function beginNote() {
    setWriting({ t: matchTime(), body: "" });
  }

  function saveNote() {
    if (!writing?.body.trim()) return;
    onNotes([...notes, { ...writing, body: writing.body.trim() }]);
    setWriting(null);
  }

  function tap(a: ActionDef) {
    const t: Tap = { t: matchTime(), c: a.code };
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
      if (writing || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (!e.repeat) beginNote();
        return;
      }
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
    .map((g, i) => ({ ...g, hue: groupHue(g.id, i), actions: visible.filter((a) => a.group === g.id) }))
    .filter((g) => g.actions.length);
  const phaseProgress = Math.min(1, (seconds - phase.start) / (phase.end - phase.start));

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-50 flex flex-col bg-page">
      {/* Match, robot, clock */}
      <header className="flex items-center gap-3 px-4 pt-2 pb-2">
        <div className="min-w-0 flex-1">
          <p className="tabular flex items-center gap-2 truncate text-[15px] font-semibold">
            <span className="font-mono font-bold">{matchLabel(report.matchKey)}</span>
            <span
              className={cn(
                "inline-flex h-6 items-center rounded-full px-2 text-[13px] font-semibold text-white",
                alliance === "red" ? "bg-red-fill" : "bg-blue-fill",
              )}
            >
              {stationLabel(report.station as Station)}
            </span>
          </p>
          <p className="mt-1 truncate text-[14px] font-medium text-ink-2">
            <span className="figure text-[18px] text-ink">{report.team}</span> {teamName}
          </p>
        </div>
        <div className="text-right">
          <p className={cn("figure text-[34px] leading-none", over && "text-ink-3")}>{clock(tenths)}</p>
          <p className={cn("mt-1 text-[12px] font-semibold", over ? "text-ink-3" : alliance === "red" ? "text-red-ink" : "text-blue-ink")}>
            {over ? "Match over" : phase.label}
          </p>
          {!over && phase.id === firstPhase.id && (
            <button
              type="button"
              onClick={teleopNow}
              className="mt-1 h-11 rounded-full border border-line-strong bg-card px-3 text-[13px] font-semibold text-ink active:scale-[0.97]"
            >
              Teleop now
            </button>
          )}
          {canUndoRetime && phase.id !== firstPhase.id && (
            <button
              type="button"
              onClick={backToAuto}
              className="mt-1 h-11 rounded-full px-3 text-[13px] font-semibold text-ink-2 underline underline-offset-4"
            >
              Back to auto
            </button>
          )}
        </div>
      </header>
      <div className={cn("mx-4 h-1.5 overflow-hidden rounded-full", alliance === "red" ? "bg-red-soft" : "bg-blue-soft")}>
        <div
          className={cn("h-full origin-left rounded-full", alliance === "red" ? "bg-red" : "bg-blue")}
          style={{ transform: `scaleX(${over ? 1 : phaseProgress})` }}
        />
      </div>

      {writing && (
        <form
          className="mx-4 mt-3 rounded-[14px] border border-area-line bg-area-soft p-2"
          onSubmit={(e) => { e.preventDefault(); saveNote(); }}
        >
          <label htmlFor="live-note" className="mb-1 block px-1 text-[14px] font-semibold text-area-ink">
            Note at <span className="font-mono">{clock(writing.t)}</span>
          </label>
          <div className="flex items-center gap-1">
            <input
              id="live-note"
              autoFocus
              autoComplete="off"
              enterKeyHint="done"
              value={writing.body}
              maxLength={500}
              placeholder="What happened?"
              onChange={(e) => setWriting({ ...writing, body: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Escape") setWriting(null); }}
              className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-3 text-[16px]"
            />
            <Button type="submit" disabled={!writing.body.trim()} className="px-3">Save</Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Cancel note" onClick={() => setWriting(null)}>
              <X />
            </Button>
          </div>
        </form>
      )}
      {/* Keep the scoring controls available even with the keyboard open. */}
      <div hidden={!!writing} className="relative mx-auto mt-3 w-[calc(100%-2rem)]" style={{ maxWidth: `${26 * game.field.length / game.field.width}dvh` }}>
        <FieldMap
          alliance={alliance}
          redLeft={redLeft}
          position={position}
          marks={marks}
          onTap={setPosition}
          className="max-h-[26dvh] rounded-[12px]"
        />
        {/* Moving the dot is how shots get their spot on the team's shot map. */}
        <p className="pointer-events-none absolute top-2 left-2 rounded-full bg-card/95 px-3 py-1 text-[12px] font-semibold text-ink shadow-[var(--shadow-float)]">
          Tap where they are. Each shot marks that spot
        </p>
        <button
          type="button"
          onClick={onFlip}
          className="absolute right-2 bottom-2 flex h-11 items-center gap-1.5 rounded-full bg-card/95 px-3 text-[13px] font-semibold text-ink shadow-[var(--shadow-float)] active:scale-[0.97] lg:left-full lg:ml-3 lg:w-max"
        >
          <ArrowLeftRight className="size-4" strokeWidth={2} />
          Flip
        </button>
      </div>

      {/* Buttons */}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <section key={g.id}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className={cn("flex items-center gap-2 font-sans text-[14px] font-bold", HUE[g.hue].ink)}>
                  <span aria-hidden className={cn("size-2.5 rounded-full", HUE[g.hue].dot)} />
                  {g.label}
                </h2>
                {(() => {
                  const names = [...new Set(g.actions.filter((a) => a.kind === "count").map((a) => a.counter!))];
                  return names.length ? (
                    <p className={cn("tabular rounded-full px-2.5 py-0.5 text-[13px] font-semibold", HUE[g.hue].soft, HUE[g.hue].ink)}>
                      {names.map((n) => `${counters[n] ?? 0} ${n}`).join(" · ")}
                    </p>
                  ) : null;
                })()}
              </div>
              <div className={cn("grid gap-2", g.actions.length === 4 ? "grid-cols-4" : g.actions.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
                {g.actions.map((a) => {
                  const on = a.kind === "toggle" && toggleOn(a.code);
                  return (
                    <button
                      key={a.code}
                      type="button"
                      onClick={() => tap(a)}
                      className={cn(
                        // A key with a lip: it sinks 2px and the lip flattens when pressed.
                        "relative flex items-center justify-center rounded-[14px] border px-2 text-center font-bold transition-[background-color,border-color,box-shadow,transform] duration-100 ease-[var(--ease-out)] active:translate-y-[2px] active:scale-[0.98] active:shadow-[var(--shadow-pressed)]",
                        "min-h-16",
                        a.tone === "problem" ? "text-[14px]" : "text-[17px]",
                        g.actions.length === 4 && "px-0.5 text-[14px] min-[390px]:text-[15px] sm:text-[17px]",
                        a.tone === "score" && cn("border-transparent shadow-[var(--shadow-press)]", HUE[g.hue].fill),
                        a.tone === "miss" && "border-bad/30 bg-card text-bad-ink shadow-[inset_0_-2px_0_rgb(220_38_38/0.18),0_1px_2px_rgb(20_23_38/0.08)]",
                        a.tone === "neutral" &&
                          cn("shadow-[inset_0_-2px_0_rgb(20_23_38/0.08)]", HUE[g.hue === "bad" ? "good" : g.hue].soft, HUE[g.hue === "bad" ? "good" : g.hue].ink, HUE[g.hue === "bad" ? "good" : g.hue].line),
                        a.tone === "problem" && "border-bad/25 bg-bad-soft text-bad-ink shadow-[inset_0_-2px_0_rgb(220_38_38/0.15)]",
                        on && cn("border-transparent shadow-[var(--shadow-press)]", HUE[g.hue].fill),
                        flash === a.code && cn("ring-4", FLASH[g.hue]),
                      )}
                    >
                      {a.kind === "toggle" ? `${a.label}${on ? " · on" : ""}` : a.label}
                      <kbd className="absolute top-1.5 right-2 hidden font-mono text-[12px] font-medium sm:[@media(hover:hover)]:block">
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
      <footer className="flex items-center gap-2 border-t border-line bg-card px-4 pt-3 pb-3 shadow-[0_-4px_16px_-8px_rgb(20_23_38/0.12)]">
        <button
          type="button"
          onClick={undo}
          disabled={!live.length}
          className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-raised px-3 text-left font-medium transition-[background-color,transform] hover:bg-sunken active:scale-[0.98] disabled:opacity-50"
        >
          <Undo2 className="size-[18px] shrink-0 text-ink-2" strokeWidth={2} />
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
          onClick={beginNote}
          disabled={!!writing}
          aria-keyshortcuts="n"
          className="flex h-12 shrink-0 items-center gap-1.5 rounded-[14px] bg-area-fill px-3 text-[15px] font-bold text-white shadow-[var(--shadow-press)] active:translate-y-px disabled:opacity-50"
        >
          <MessageSquarePlus className="size-[18px]" />
          Note{notes.length > 0 && <span className="tabular">{notes.length}</span>}
        </button>
        <button
          type="button"
          onClick={() => { saveNote(); onDone(); }}
          className={cn(
            "h-12 shrink-0 rounded-[14px] px-4 text-[15px] font-bold transition-[background-color,transform] active:translate-y-px",
            over ? "bg-area-fill text-white shadow-[var(--shadow-press)]" : "border border-line-strong bg-card text-ink-2",
          )}
        >
          Done
        </button>
      </footer>
    </div>
  );
}
