"use client";

import { ArrowLeftRight, ChevronLeft, ChevronRight, MessageSquarePlus, Undo2, X } from "lucide-react";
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
import { heldSeconds } from "@/lib/stats/context";
import { locatedTaps } from "@/lib/stats/shots";
import { cn } from "@/lib/utils";

const liveActions = game.actions.filter((a) => !a.onField && !a.retired && !["BD", "TP", "ES", "DD"].includes(a.code));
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
/** "1 volley", "3 volleys", "2 misses", "5 fuel". */
function countLabel(n: number, counter: string, timed = false): string {
  if (timed) return `${Math.round(n)} s ${counter}`;
  if (n === 1 || counter === "fuel") return `${n} ${counter}`;
  return `${n} ${/(s|x|ch|sh)$/.test(counter) ? `${counter}es` : `${counter}s`}`;
}

export function LiveScout({
  report,
  teamName,
  redLeft,
  onFlip,
  onTaps,
  onNotes,
  onRetime,
  onCancel,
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
  /** Throw this match away. */
  onCancel: () => void;
  onDone: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [confirmCancel, setConfirmCancel] = useState(false);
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
  const [showMap, setShowMap] = useState(true);
  // Shift controls. Back: count the next taps in the previous phase (a last-second score),
  // until 10 s after the last tap. Forward: jump the clock to the next phase (late Start,
  // or auto ended early), with a few seconds to undo.
  const [hold, setHold] = useState<{ idx: number; until: number } | null>(null);
  const [jumped, setJumped] = useState<{ prev: number; until: number } | null>(null);
  const clockPhase = phaseAt(seconds);
  const holding = hold != null && now < hold.until ? hold : null;
  const phase = holding ? game.phases[holding.idx] : clockPhase;
  const phaseIdx = game.phases.indexOf(phase);
  const over = seconds >= game.matchLength;
  // The field is stopped (between auto and teleop): grey everything out so nothing lands in a
  // phase by accident. The back arrow still opens the phase before for a last-second score.
  const pause = !holding ? game.pauses?.find((p) => seconds >= p.start && seconds < p.end) : undefined;

  // A timed button (Shooting) held down right now.
  const pressRef = useRef<{ a: ActionDef; t: number; at: number; owner: string | number; limit: number } | null>(null);
  const [pressing, setPressing] = useState<{ code: string; at: number } | null>(null);
  const alliance = report.station.startsWith("red") ? "red" : "blue";

  const live = taps.filter((t) => !t.u);
  const visible = liveActions.filter((a) => !a.phases?.length || a.phases.includes(phase.id));
  // The game's "shot from here" action: tapping the field records one, like the iPad app.
  const spotAction = game.actions.find((a) => a.onField && (!a.phases?.length || a.phases.includes(phase.id)));
  // Tower keys appear at endgame without changing play or problem shortcuts.
  const keyOf = useMemo(() => new Map(liveActions.map((a, i) => [a.code, KEYS[i]])), []);

  const counters = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of live) {
      const a = game.actions.find((x) => x.code === t.c);
      if (a?.kind === "count" && a.counter) c[a.counter] = (c[a.counter] ?? 0) + (a.timed ? heldSeconds(t.d) : (a.value ?? 1));
    }
    return c;
  }, [live]);

  // Every located tap so far leaves a small mark where the dot was, so moving the dot
  // between volleys reads as several spots. Undo takes the mark away with the tap.
  const marks = useMemo<FieldMark[]>(
    () => locatedTaps(game, [{ ...report, noShow: false }]).map((s) => ({ x: s.x, y: s.y, tone: s.tone, r: 6.5 })),
    [report],
  );

  const canUndoJump = jumped != null && now < jumped.until && !holding;
  function phaseBack() {
    if (phaseIdx <= 0) return;
    setJumped(null);
    setHold({ idx: phaseIdx - 1, until: Date.now() + 10_000 });
  }
  function phaseForward() {
    if (holding) {
      setHold(null);
      return;
    }
    const next = game.phases[phaseIdx + 1];
    if (!next) return;
    setJumped({ prev: report.startedAt, until: Date.now() + 6000 });
    endHold();
    onRetime(Date.now() - next.start * 1000);
  }
  function undoJump() {
    if (!jumped) return;
    endHold();
    onRetime(jumped.prev);
    setJumped(null);
  }

  const toggleOn = (code: string) => live.filter((t) => t.c === code).length % 2 === 1;

  function matchTime() {
    const t = Math.max(0, Math.floor((Date.now() - report.startedAt) / 100));
    // Held in an earlier phase: the tap lands in its last tenth of a second.
    if (holding) return Math.min(t, game.phases[holding.idx].end * 10 - 1);
    return t;
  }

  function beginNote() {
    setWriting({ t: matchTime(), body: "" });
  }

  function saveNote() {
    if (!writing?.body.trim()) return;
    onNotes([...notes, { ...writing, body: writing.body.trim() }]);
    setWriting(null);
  }

  function tap(a: ActionDef, spot?: FieldPoint) {
    if (blocked(a)) return;
    const t: Tap = { t: matchTime(), c: a.code };
    if (spot) {
      t.x = spot.x;
      t.y = spot.y;
    }
    if (holding) setHold({ ...holding, until: Date.now() + 10_000 });
    tapsRef.current = [...tapsRef.current, t];
    onTaps(tapsRef.current);
    setFlash(a.code);
    setTimeout(() => setFlash((f) => (f === a.code ? null : f)), 160);
  }

  function blocked(a: ActionDef) {
    const elapsed = (Date.now() - report.startedAt) / 1000;
    const current = holding ? phase : phaseAt(elapsed);
    return (
      elapsed >= game.matchLength ||
      (!holding && game.pauses?.some((p) => elapsed >= p.start && elapsed < p.end)) ||
      (a.phases?.length && !a.phases.includes(current.id))
    );
  }

  function startHold(a: ActionDef, owner: string | number) {
    if (pressRef.current || blocked(a)) return;
    const t = matchTime();
    const limit = holding ? phase.end : (game.pauses?.find((p) => p.start * 10 > t)?.start ?? game.matchLength);
    pressRef.current = { a, t, at: Date.now(), owner, limit };
    setPressing({ code: a.code, at: Date.now() });
  }

  function endHold() {
    const p = pressRef.current;
    if (!p) return;
    pressRef.current = null;
    setPressing(null);
    const d = Math.min(p.limit * 10 - p.t, Math.max(1, Math.round((Date.now() - p.at) / 100)));
    if (holding) setHold({ ...holding, until: Date.now() + 10_000 });
    tapsRef.current = [...tapsRef.current, { t: p.t, c: p.a.code, d }];
    onTaps(tapsRef.current);
    setFlash(p.a.code);
    setTimeout(() => setFlash((f) => (f === p.a.code ? null : f)), 160);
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
      if (confirmCancel || writing || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        if (!over && !e.repeat) beginNote();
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
        if (pause || e.repeat) return;
        if (a.timed) startHold(a, e.code || e.key);
        else tap(a);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (pressRef.current?.owner === (e.code || e.key)) endHold();
    };
    const release = (e: PointerEvent) => {
      if (pressRef.current?.owner === e.pointerId) endHold();
    };
    const hide = () => {
      if (document.hidden) endHold();
    };
    const held = pressRef.current;
    const timeout = held && seconds >= held.limit ? window.setTimeout(endHold, 0) : undefined;
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", endHold);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", endHold);
    };
  });

  const last = [...live].reverse().slice(0, 3);
  const groups = game.groups
    .map((g, i) => ({ ...g, hue: groupHue(g.id, i), actions: visible.filter((a) => a.group === g.id) }))
    .filter((g) => g.actions.length);
  // The bar runs down through the period on the field clock, whichever phase taps count in.
  const phaseLeft = Math.max(0, clockPhase.end - seconds);
  const phaseShare = Math.min(1, phaseLeft / (clockPhase.end - clockPhase.start));

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-50 flex flex-col bg-page">
      {/* Match, robot, clock */}
      <header className="flex items-center gap-3 px-4 pt-2 pb-2">
        <button
          type="button"
          onClick={() => {
            endHold();
            setConfirmCancel(true);
          }}
          aria-label="Cancel this match"
          className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-raised active:scale-[0.95]"
        >
          <X className="size-6" strokeWidth={2} />
        </button>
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
          <p className={cn("figure text-[34px] leading-none", over && "text-ink-3")}>{clock(Math.min(tenths, game.matchLength * 10))}</p>
          <div className="mt-1 flex items-center justify-end gap-1">
            {!over && phaseIdx > 0 && !holding && (
              <button
                type="button"
                onClick={phaseBack}
                aria-label={`Count the next taps in ${game.phases[phaseIdx - 1].label}`}
                className="flex size-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink active:scale-[0.95]"
              >
                <ChevronLeft className="size-5" strokeWidth={2.25} />
              </button>
            )}
            <p
              className={cn(
                "px-1 text-[13px] font-semibold",
                holding
                  ? "rounded-full bg-gold-soft px-2.5 py-1 text-gold-ink"
                  : over
                    ? "text-ink-3"
                    : alliance === "red"
                      ? "text-red-ink"
                      : "text-blue-ink",
              )}
            >
              {over && !holding ? "Match over" : holding ? `Counting in ${phase.label}` : phase.label}
            </p>
            {!over && (holding || phaseIdx < game.phases.length - 1) && (
              <button
                type="button"
                onClick={phaseForward}
                aria-label={holding ? `Back to ${clockPhase.label}` : `Start ${game.phases[phaseIdx + 1].label} now`}
                className="flex size-11 items-center justify-center rounded-full border border-line-strong bg-card text-ink active:scale-[0.95]"
              >
                <ChevronRight className="size-5" strokeWidth={2.25} />
              </button>
            )}
          </div>
          {canUndoJump && (
            <button
              type="button"
              onClick={undoJump}
              className="mt-0.5 h-8 px-1 text-[13px] font-semibold text-ink-2 underline underline-offset-4"
            >
              Undo skip
            </button>
          )}
        </div>
      </header>
      <div className="mx-4 flex items-center gap-3" aria-label={over ? "Match over" : `${Math.ceil(phaseLeft)} seconds left in ${clockPhase.label}`}>
        <div className={cn("h-2.5 min-w-0 flex-1 overflow-hidden rounded-full", alliance === "red" ? "bg-red-soft" : "bg-blue-soft")}>
          <div
            className={cn("h-full origin-left rounded-full", phaseLeft <= 5 && !over ? "bg-warn" : alliance === "red" ? "bg-red" : "bg-blue")}
            style={{ transform: `scaleX(${over ? 0 : phaseShare})` }}
          />
        </div>
        <p className={cn("tabular shrink-0 text-[16px] font-bold", over ? "text-ink-3" : phaseLeft <= 5 ? "text-warn-ink" : "text-ink")} aria-hidden>
          {over ? "Done" : `${clock(Math.ceil(phaseLeft) * 10)} left in ${clockPhase.label}`}
        </p>
      </div>

      {writing && (
        <form
          className="mx-4 mt-3 rounded-[14px] border border-area-line bg-area-soft p-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveNote();
          }}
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
              onKeyDown={(e) => {
                if (e.key === "Escape") setWriting(null);
              }}
              className="h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-3 text-[16px]"
            />
            <Button type="submit" disabled={!writing.body.trim()} className="px-3">
              Save
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Cancel note" onClick={() => setWriting(null)}>
              <X />
            </Button>
          </div>
        </form>
      )}
      {/* Keep the scoring controls available even with the keyboard open. */}
      {!writing && !over && (
        <button
          type="button"
          aria-expanded={showMap}
          onClick={() => setShowMap(!showMap)}
          className="mx-4 mt-1 min-h-11 rounded-xl bg-raised text-sm font-semibold text-ink-2"
        >
          {showMap ? "Hide field" : "Mark shooting spot"}
          {marks.length ? " · " + marks.length : ""}
        </button>
      )}
      <div
        hidden={!!writing || !showMap || over}
        className="relative mx-auto mt-3 w-[calc(100%-2rem)]"
        style={{ maxWidth: `${(26 * game.field.length) / game.field.width}dvh` }}
      >
        <FieldMap
          alliance={alliance}
          redLeft={redLeft}
          marks={marks}
          onTap={spotAction && !pause && !over ? (p) => tap(spotAction, p) : undefined}
          className="max-h-[26dvh] rounded-[12px]"
        />
        {spotAction && (
          <p className="pointer-events-none absolute top-2 left-2 rounded-full bg-card/95 px-3 py-1 text-[12px] font-semibold text-ink shadow-[var(--shadow-float)]">
            Tap each spot they shoot from
          </p>
        )}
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
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {pause && (
          <p className="mb-3 rounded-[12px] bg-raised px-3 py-2.5 text-center text-[15px] font-semibold text-ink-2" role="status">
            Field paused. {pause.label} in <span className="tabular">{Math.max(1, Math.ceil(pause.end - seconds))}</span>
          </p>
        )}
        <div className="grid gap-2 md:grid-cols-2">
          {groups.map((g) => (
            <section key={g.id}>
              <div className="mb-1 flex items-center justify-between">
                <h2 className={cn("flex items-center gap-2 font-sans text-[14px] font-bold", HUE[g.hue].ink)}>
                  <span aria-hidden className={cn("size-2.5 rounded-full", HUE[g.hue].dot)} />
                  {g.label}
                </h2>
                {(() => {
                  const names = [...new Set(g.actions.filter((a) => a.kind === "count").map((a) => a.counter!))];
                  return names.length ? (
                    <p className={cn("tabular rounded-full px-2.5 py-0.5 text-[13px] font-semibold", HUE[g.hue].soft, HUE[g.hue].ink)}>
                      {names
                        .map((n) =>
                          countLabel(
                            counters[n] ?? 0,
                            n,
                            g.actions.some((a) => a.timed && a.counter === n),
                          ),
                        )
                        .join(" · ")}
                    </p>
                  ) : null;
                })()}
              </div>
              <div
                className={cn(
                  "grid gap-2",
                  g.id === "problem"
                    ? "grid-cols-3"
                    : g.actions.length === 4
                      ? "grid-cols-4"
                      : g.actions.length === 2
                        ? "grid-cols-2"
                        : "grid-cols-3",
                )}
              >
                {g.actions.map((a) => {
                  const on = a.kind === "toggle" && toggleOn(a.code);
                  return (
                    <button
                      key={a.code}
                      type="button"
                      disabled={!!pause || over}
                      onClick={a.timed ? undefined : () => tap(a)}
                      // Timed (Shooting): hold while it lasts. Capture the pointer so sliding a finger off still ends it.
                      onPointerDown={
                        a.timed
                          ? (e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              startHold(a, e.pointerId);
                            }
                          : undefined
                      }
                      onContextMenu={a.timed ? (e) => e.preventDefault() : undefined}
                      aria-label={a.timed ? `${a.label}: hold while the robot shoots` : undefined}
                      className={cn(
                        // A key with a lip: it sinks 2px and the lip flattens when pressed.
                        "relative flex items-center justify-center rounded-[14px] border px-2 text-center font-bold transition-[background-color,border-color,box-shadow,transform] duration-100 ease-[var(--ease-out)] active:translate-y-[2px] active:scale-[0.98] active:shadow-[var(--shadow-pressed)]",
                        // Two buttons in a group (Scored, Missed): make them extra big, they get tapped all match.
                        g.id === "score" ? "min-h-[clamp(64px,11dvh,110px)]" : "min-h-[clamp(44px,7dvh,72px)]",
                        g.id === "problem" ? "text-[14px]" : g.actions.length <= 2 ? "text-[19px]" : "text-[17px]",
                        g.actions.length === 4 && "px-0.5 text-[14px] min-[390px]:text-[15px] sm:text-[17px]",
                        a.tone === "score" && cn("border-transparent shadow-[var(--shadow-press)]", HUE[g.hue].fill),
                        a.tone === "miss" &&
                          "border-bad/30 bg-card text-bad-ink shadow-[inset_0_-2px_0_rgb(220_38_38/0.18),0_1px_2px_rgb(20_23_38/0.08)]",
                        a.tone === "neutral" &&
                          cn(
                            "shadow-[inset_0_-2px_0_rgb(20_23_38/0.08)]",
                            HUE[g.hue === "bad" ? "good" : g.hue].soft,
                            HUE[g.hue === "bad" ? "good" : g.hue].ink,
                            HUE[g.hue === "bad" ? "good" : g.hue].line,
                          ),
                        a.tone === "problem" && "border-bad/25 bg-bad-soft text-bad-ink shadow-[inset_0_-2px_0_rgb(220_38_38/0.15)]",
                        on && cn("border-transparent shadow-[var(--shadow-press)]", HUE[g.hue].fill),
                        flash === a.code && cn("ring-4", FLASH[g.hue]),
                        a.timed && "touch-none select-none [-webkit-touch-callout:none]",
                        pressing?.code === a.code &&
                          cn("translate-y-[2px] scale-[0.98] shadow-[var(--shadow-pressed)] ring-4", FLASH[g.hue]),
                        (over || pause) && "opacity-35 grayscale",
                      )}
                    >
                      {a.timed ? (
                        <span className="flex flex-col items-center leading-tight">
                          <span>{a.label}</span>
                          <span className="tabular text-[13px] font-semibold opacity-80">
                            {pressing?.code === a.code ? `${((now - pressing.at) / 1000).toFixed(1)} s` : "Hold while they shoot"}
                          </span>
                        </span>
                      ) : a.kind === "toggle" ? (
                        `${a.label}${on ? " · on" : ""}`
                      ) : (
                        a.label
                      )}
                      <kbd className="absolute top-1.5 right-2 hidden font-mono text-[12px] font-medium sm:[@media(hover:hover)]:block">
                        {keyOf.get(a.code)}
                      </kbd>
                    </button>
                  );
                })}
                {g.id === "problem" && (
                  <button
                    type="button"
                    className="rounded-xl border border-line-strong bg-card text-sm font-bold"
                    disabled={!!pause || over}
                    onClick={() => onNotes([...notes, { t: matchTime(), body: "Review this moment" }])}
                  >
                    Bookmark
                  </button>
                )}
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
                  {game.actions.find((a) => a.code === last[0].c)?.short ?? last[0].c}
                  {last[0].d !== undefined ? ` ${(last[0].d / 10).toFixed(1)} s` : ""} at{" "}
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
          disabled={!!writing || over}
          aria-keyshortcuts="n"
          className="flex h-12 shrink-0 items-center gap-1.5 rounded-[14px] bg-area-fill px-3 text-[15px] font-bold text-white shadow-[var(--shadow-press)] active:translate-y-px disabled:opacity-50"
        >
          <MessageSquarePlus className="size-[18px]" />
          Note{notes.length > 0 && <span className="tabular">{notes.length}</span>}
        </button>
        <button
          type="button"
          onClick={() => {
            endHold();
            saveNote();
            onDone();
          }}
          className={cn(
            "h-12 shrink-0 rounded-[14px] px-4 text-[15px] font-bold transition-[background-color,transform] active:translate-y-px",
            over ? "bg-area-fill text-white shadow-[var(--shadow-press)]" : "border border-line-strong bg-card text-ink-2",
          )}
        >
          Done
        </button>
      </footer>

      {confirmCancel && (
        <div className="fixed inset-0 z-[60] flex items-end bg-ink/40" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
          <div className="pb-safe w-full rounded-t-[24px] bg-card px-5 pt-5 shadow-[var(--shadow-float)]">
            <h2 id="cancel-title" className="text-[20px] leading-7 font-bold">
              Throw this match away?
            </h2>
            <p className="mt-1 text-[15px] text-ink-2">
              {live.length} {live.length === 1 ? "tap" : "taps"}
              {notes.length ? ` and ${notes.length} ${notes.length === 1 ? "note" : "notes"}` : ""} on {report.team} in{" "}
              {matchLabel(report.matchKey)} will be deleted from this phone.
            </p>
            <div className="mt-5 mb-4 grid gap-2">
              <Button size="lg" variant="destructive" onClick={onCancel}>
                Throw it away
              </Button>
              <Button size="lg" variant="secondary" onClick={() => setConfirmCancel(false)}>
                Keep scouting
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
