"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FormFieldInput } from "@/components/forms/FormFieldInput";
import { NoteClips } from "@/components/receipts/NoteClips";
import { useReceipts } from "@/components/receipts/ReceiptPlayer";
import { Timecode } from "@/components/receipts/Timecode";
import { Button } from "@/components/ui/button";
import { game, STATIONS } from "@/game";
import type { FormField, TapRef } from "@/game/types";
import { db } from "@/lib/db";
import { useBundle } from "@/lib/event";
import { matchLabel, relTime, timecode } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { noteMoments } from "@/lib/live-notes";
import type { Correction, CorrectionKind, Note } from "@/lib/model";
import { stationLabel, stationOf, teamAt, teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { phaseOf, type EffectiveReport } from "@/lib/stats";
import type { TbaMatch } from "@/lib/tba/types";
import { cn } from "@/lib/utils";
import { addCorrection, setNoteResolved, undoCorrection, useMembers } from "./data";
import { fmtValue, reviewKey, reviewReasons, type Reason } from "./review";
import { useLooked, useReview } from "./ReviewSection";
import { Card, CardTitle, Chip, Label, Problem, Stepper, TextButton, inputClass, selectClass } from "./ui";

const EDITABLE: FormField[] = [...game.preMatch, ...game.postMatch].filter((f) => f.input.kind !== "position");
EDITABLE.push({
  id: "missed",
  label: "Missed view",
  input: { kind: "multi", options: ["auto", "teleop", "endgame"].map((value) => ({ value, label: value })) },
});

EDITABLE.push(
  { id: "verifiedAutoClimb", label: "Auto climb from replay", input: { kind: "bool" } },
  {
    id: "verifiedTower",
    label: "Endgame level from replay",
    input: {
      kind: "choice",
      options: ["0", "1", "2", "3"].map((value) => ({ value, label: value === "0" ? "No climb" : "Level " + value })),
    },
  },
);

/** A form answer in words. */
function answer(field: FormField, v: unknown): string {
  if (v === undefined || v === null || v === "") return "–";
  const i = field.input;
  switch (i.kind) {
    case "choice":
      return i.options.find((o) => o.value === v)?.label ?? String(v);
    case "multi":
      return Array.isArray(v) ? v.map((x) => i.options.find((o) => o.value === x)?.label ?? String(x)).join(", ") || "–" : String(v);
    case "number":
      return `${v}${i.unit ? ` ${i.unit}` : ""}`;
    case "scale":
      return `${v} of ${i.max}`;
    case "bool":
      return v ? "Yes" : "No";
    case "position":
      return "Marked on the map";
    default:
      return String(v);
  }
}

const shiftText = (tenths: number) => `${tenths > 0 ? "+" : tenths < 0 ? "−" : ""}${(Math.abs(tenths) / 10).toFixed(1)} s`;

function describe(c: Correction): string {
  switch (c.kind) {
    case "discard":
      return "Thrown out";
    case "flag":
      return "Flagged";
    case "shift":
      return `Times moved ${shiftText(Number(c.value) || 0)}`;
    case "team":
      return `Team changed to ${String(c.value)}`;
    case "field": {
      const v = c.value as { field: string; value: unknown };
      if (v.field === "replayOwner") return v.value ? "Replay assigned" : "Replay closed";
      if (v.field === "autoPath") return "Replay path updated";
      if (v.field.endsWith("Windows")) return "Alliance scoreboard timing updated";
      const f = [...game.preMatch, ...EDITABLE].find((x) => x.id === v.field);
      return `${f?.label ?? v.field} changed to ${f ? answer(f, v.value) : String(v.value)}`;
    }
  }
}

/** One report: why it's here, its taps, and the head scout's fixes. */
export function ReportReview({ reportId }: { reportId: string }) {
  const { member } = useMember();
  const members = useMembers();
  const { eventKey, stats, records } = useReview();
  const bundle = useBundle(eventKey);
  const receipts = useReceipts();
  const now = useNow();
  const [looked, setLooked] = useLooked();
  const own = useLiveQuery(
    async () => (await db.corrections.where("targetId").equals(reportId).toArray()).filter((c) => !c.deletedAt),
    [reportId],
  );

  const report = stats?.reports.find((r) => r.id === reportId) ?? null;
  const reasons: Reason[] = useMemo(() => {
    if (!stats || !records) return [];
    return reviewReasons({ game, teams: stats.teams, tba: stats.tba, notes: records.notes }).get(reportId) ?? [];
  }, [stats, records, reportId]);

  if (stats === undefined || records === undefined || own === undefined) return null;
  if (!stats || !report || !eventKey) {
    return (
      <Card>
        <p className="text-[15px]">This report isn&rsquo;t on this phone.</p>
        <p className="mt-1 text-[14px] text-ink-2">It may not have synced yet, or it was never submitted.</p>
      </Card>
    );
  }

  const match = bundle?.matches.find((m) => m.key === report.matchKey) ?? null;
  const notes = (records?.notes ?? []).filter((n) => n.kind === "mistake" && n.reportId === report.id);
  const checks = (stats.tba.robot ?? []).flatMap((c) => c.reports.filter((x) => x.reportId === report.id).map((x) => ({ c, x })));
  const twin = stats.teams.get(report.team)?.matches.find((m) => m.matchKey === report.matchKey);
  const others = twin?.reports.filter((r) => r.reportId !== report.id) ?? [];
  const off = twin && others.length ? game.metrics.filter((d) => twin.metrics[d.id]?.agree === false) : [];
  const key = reviewKey(report, reasons);
  const looksRight = looked.includes(key);

  async function correct(kind: CorrectionKind, value: unknown, note: string | null, done: string) {
    if (!eventKey || !report) return;
    await addCorrection({ eventKey, targetId: report.id, kind, value, note, byId: member.id, byName: member.name }, own ?? []);
    toast.success(done);
  }

  async function undo(c: Correction) {
    await undoCorrection(c);
    toast.success("Undone");
  }

  // Taps that count are playable; undone ones are shown struck through.
  const refs: TapRef[] = [];
  const timeline = report.taps.map((tap, i) => {
    const playable = tap.u !== 1;
    if (playable) refs.push({ reportId: report.id, tap: i, t: tap.t });
    return { tap, i, ref: playable ? refs.length - 1 : -1 };
  });
  const ordered = [...timeline].sort((a, b) => a.tap.t - b.tap.t || a.i - b.i);
  const phaseLabel = new Map(game.phases.map((p) => [p.id, p.label]));
  const actionLabel = new Map(game.actions.map((a) => [a.code, a.label]));
  const submitted = report.submittedAt ?? report.createdAt;

  return (
    <div className="space-y-4">
      <Card>
        <p className="tabular text-[22px] leading-7 font-medium">
          <span className="font-mono">{matchLabel(report.matchKey)}</span> · {report.team}
        </p>
        <p className="mt-1 text-[14px] text-ink-2">
          {teamName(bundle, report.team)} ·{" "}
          <span className={report.station.startsWith("red") ? "text-red-ink" : "text-blue-ink"}>{stationLabel(report.station)}</span>
        </p>
        <p className="tabular mt-1 text-[13px] text-ink-3">
          {report.scoutName} · sent {relTime(submitted, now)}
          {report.teamChangedFrom != null && ` · scout entered ${report.teamChangedFrom}`}
          {report.shift !== 0 && ` · times moved ${shiftText(report.shift)}`}
        </p>
        {(report.discarded || report.flagged || report.noShow) && (
          <p className="mt-3 text-[14px]">
            {report.discarded && <span className="text-bad-ink">Thrown out. It doesn&rsquo;t count toward stats. </span>}
            {report.flagged && (
              <span className="text-warn-ink">
                Flagged by {report.flagged.byName}
                {report.flagged.note ? `: ${report.flagged.note}` : ""}.{" "}
              </span>
            )}
            {report.noShow && <span className="text-ink-2">Marked as a no-show.</span>}
          </p>
        )}
      </Card>

      {(reasons.length > 0 || checks.length > 0 || off.length > 0) && (
        <Card>
          <CardTitle>Why it&rsquo;s here</CardTitle>
          {reasons.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {reasons.map((r) => (
                <li key={r.kind + r.text} className="text-[15px]">
                  {r.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[14px] text-ink-2">Nothing wrong found.</p>
          )}
          {checks.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="text-[13px] text-ink-3">Against TBA</p>
              <ul className="mt-1 space-y-1">
                {checks.map(({ c, x }) => (
                  <li key={c.metric} className="tabular text-[14px]">
                    {c.label}: TBA {fmtValue(c.official)}, scout {fmtValue(x.scouted)}{" "}
                    <span className={x.agree ? "text-good-ink" : "text-bad-ink"}>{x.agree ? "· matches" : "· off"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {off.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="text-[13px] text-ink-3">Scouts on this robot</p>
              <table className="tabular mt-1 w-full text-left text-[14px]">
                <thead>
                  <tr className="text-ink-3">
                    <th className="py-1 font-normal" />
                    {twin!.reports.map((r) => (
                      <th key={r.reportId} className={cn("py-1 font-normal", r.reportId === report.id && "text-ink")}>
                        {r.scoutName.split(" ")[0]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {off.map((d) => (
                    <tr key={d.id} className="border-t border-line">
                      <td className="py-1.5 text-ink-2">{d.label}</td>
                      {twin!.metrics[d.id].byReport.map((v) => (
                        <td key={v.reportId} className="py-1.5 font-mono">
                          {fmtValue(v.value)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[13px] text-ink-3">
                Other report{others.length === 1 ? "" : "s"}:{" "}
                {others.map((o, i) => (
                  <span key={o.reportId}>
                    {i > 0 && ", "}
                    <Link href={`/lead?tab=review&report=${encodeURIComponent(o.reportId)}`} className="underline underline-offset-4">
                      {o.scoutName}
                    </Link>
                  </span>
                ))}
              </p>
            </div>
          )}
        </Card>
      )}

      <Card>
        <CardTitle aside={`${refs.length} ${refs.length === 1 ? "tap" : "taps"}`}>Taps</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">Tap a time to watch that moment.</p>
        {ordered.length ? (
          <ol className="mt-3 space-y-1.5">
            {ordered.map(({ tap, i, ref }) => (
              <li key={i} className={cn("flex items-center gap-3", ref < 0 && "text-ink-3")}>
                {ref >= 0 ? (
                  <Timecode onClick={() => receipts.play(refs, ref)}>{timecode(report.matchKey, tap.t)}</Timecode>
                ) : (
                  <span className="tabular inline-flex h-8 w-[92px] shrink-0 items-center font-mono text-[12px] line-through">
                    {timecode(report.matchKey, tap.t)}
                  </span>
                )}
                <span className={cn("min-w-0 flex-1 truncate text-[15px]", ref < 0 && "line-through")}>
                  {actionLabel.get(tap.c) ?? tap.c}
                </span>
                <span className="shrink-0 text-[13px] text-ink-3">{ref < 0 ? "undone" : phaseLabel.get(phaseOf(game, tap.t))}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-[14px] text-ink-3">No taps.</p>
        )}
      </Card>

      <Card>
        <CardTitle>Answers</CardTitle>
        <NoteClips notes={noteMoments([report])} />
        <dl className="mt-2 space-y-2">
          {[...game.preMatch, ...EDITABLE].map((f) => (
            <div key={f.id}>
              <dt className="text-[13px] text-ink-3">
                {f.label}
                {report.fieldsChanged.includes(f.id) && " · changed by a head scout"}
              </dt>
              <dd className="text-[15px] break-words whitespace-pre-wrap">{answer(f, report.fields[f.id])}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <Label htmlFor="replay-owner">Replay follow-up</Label>
        <select
          id="replay-owner"
          className={selectClass}
          value={String(report.fields.replayOwner ?? "")}
          onChange={(e) => void correct("field", { field: "replayOwner", value: e.target.value || null }, null, "Replay assignment saved")}
        >
          <option value="">Unassigned or complete</option>
          {members
            ?.filter((m) => !m.removedAt)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </select>
        <p className="mt-2 text-sm text-ink-2">Appears in My reports. Clear the assignment after reviewing the scout’s request.</p>
      </Card>
      <Fixes report={report} own={own} match={match} onCorrect={correct} onUndo={undo} />

      {notes.length > 0 && <MistakeNotes notes={notes} />}

      <div className="flex flex-wrap gap-2">
        <TextButton
          disabled={!!report.fields.replayOwner || notes.some((n) => !n.resolvedAt)}
          onClick={() => setLooked(looksRight ? looked.filter((x) => x !== key) : [...looked, key].slice(-500))}
        >
          {looksRight ? "Put it back on the list" : "Looks right, take it off the list"}
        </TextButton>
      </div>
      <p className="text-[13px] text-ink-3">&ldquo;Looks right&rdquo; is remembered on this phone only.</p>
    </div>
  );
}

type Fix = "discard" | "flag" | "shift" | "team" | "field" | null;

function Fixes({
  report,
  own,
  match,
  onCorrect,
  onUndo,
}: {
  report: EffectiveReport;
  own: Correction[];
  match: TbaMatch | null;
  onCorrect: (kind: CorrectionKind, value: unknown, note: string | null, done: string) => Promise<void>;
  onUndo: (c: Correction) => Promise<void>;
}) {
  const [fix, setFix] = useState<Fix>(null);
  const [note, setNote] = useState("");
  const [shift, setShift] = useState(report.shift);
  const [team, setTeam] = useState("");
  const [fieldId, setFieldId] = useState(EDITABLE[0]?.id ?? "");
  const [fieldValue, setFieldValue] = useState<unknown>(undefined);
  const [busy, setBusy] = useState(false);
  const field = EDITABLE.find((f) => f.id === fieldId);

  function open(f: Fix) {
    setFix(fix === f ? null : f);
    setNote("");
    setShift(report.shift);
    setTeam("");
    setFieldValue(field ? report.fields[field.id] : undefined);
  }

  async function run(kind: CorrectionKind, value: unknown, n: string | null, done: string) {
    setBusy(true);
    try {
      await onCorrect(kind, value, n, done);
      setFix(null);
    } finally {
      setBusy(false);
    }
  }

  const teamNum = Number(team);
  const live = [...own].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <Card>
      <CardTitle>Fix it</CardTitle>
      <p className="mt-1 text-[14px] text-ink-2">The scout&rsquo;s report never changes. Fixes sit on top and can be undone.</p>

      {live.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-[12px] border border-line">
          {live.map((c) => (
            <li key={c.id} className="flex min-h-12 items-center gap-3 px-3 py-1.5">
              <span className="min-w-0 flex-1 text-[14px]">
                {describe(c)}
                <span className="block text-[13px] text-ink-3">
                  {c.byName}
                  {c.note ? ` · ${c.note}` : ""}
                </span>
              </span>
              <TextButton onClick={() => void onUndo(c)}>Undo</TextButton>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {report.discarded ? null : (
          <Chip on={fix === "discard"} onClick={() => open("discard")}>
            Throw out
          </Chip>
        )}
        <Chip on={fix === "flag"} onClick={() => open("flag")}>
          {report.flagged ? "Change flag" : "Flag"}
        </Chip>
        <Chip on={fix === "shift"} onClick={() => open("shift")}>
          Shift times
        </Chip>
        <Chip on={fix === "team"} onClick={() => open("team")}>
          Change team
        </Chip>
        {EDITABLE.length > 0 && (
          <Chip on={fix === "field"} onClick={() => open("field")}>
            Change an answer
          </Chip>
        )}
      </div>

      {fix === "discard" && (
        <div className="mt-4 space-y-3">
          <p className="text-[14px] text-ink-2">It stops counting toward stats. You can undo it.</p>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why, like 'scouted the wrong robot'"
            aria-label="Why"
            className={inputClass}
          />
          <Button
            size="lg"
            variant="destructive"
            className="w-full"
            disabled={busy}
            onClick={() => void run("discard", null, note.trim() || null, "Thrown out")}
          >
            Throw out this report
          </Button>
        </div>
      )}

      {fix === "flag" && (
        <div className="mt-4 space-y-3">
          <p className="text-[14px] text-ink-2">It still counts, but its numbers show some doubt.</p>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Say why" aria-label="Why" className={inputClass} />
          <Button
            size="lg"
            className="w-full"
            disabled={busy || !note.trim()}
            onClick={() => void run("flag", null, note.trim(), "Flagged")}
          >
            Flag it
          </Button>
        </div>
      )}

      {fix === "shift" && (
        <div className="mt-4 space-y-3">
          <p className="text-[14px] text-ink-2">
            Moves every tap. Use it when the scout started the timer late (move later) or early (move earlier), so clips line up.
          </p>
          <Stepper label="Shift" value={shift} onChange={setShift} min={-300} max={300} step={5} format={shiftText} />
          <div className="flex flex-wrap gap-2">
            {[-50, -10, 10, 50].map((d) => (
              <Chip key={d} on={false} onClick={() => setShift((s) => Math.max(-300, Math.min(300, s + d)))}>
                {shiftText(d)}
              </Chip>
            ))}
          </div>
          <Button
            size="lg"
            className="w-full"
            disabled={busy || shift === report.shift}
            onClick={() => void run("shift", shift, null, shift ? `Times moved ${shiftText(shift)}` : "Times back to the scout's")}
          >
            Save shift
          </Button>
        </div>
      )}

      {fix === "team" && (
        <div className="mt-4 space-y-3">
          <p className="text-[14px] text-ink-2">The scout watched a different robot. Pick the one they really watched.</p>
          {match && (
            <div className="grid grid-cols-3 gap-2">
              {STATIONS.map((s) => {
                const t = teamAt(match, s);
                if (t == null) return null;
                return (
                  <Chip key={s} on={team === String(t)} onClick={() => setTeam(String(t))} className="px-2">
                    <span className="tabular font-mono">{t}</span>
                  </Chip>
                );
              })}
            </div>
          )}
          <input
            inputMode="numeric"
            value={team}
            onChange={(e) => setTeam(e.target.value.replace(/\D/g, ""))}
            placeholder="Team number"
            aria-label="Team number"
            className={cn(inputClass, "font-mono")}
          />
          {match && team && stationOf(match, teamNum) == null && (
            <Problem>
              {team} isn&rsquo;t in {matchLabel(report.matchKey)} on TBA&rsquo;s schedule. Double-check the number.
            </Problem>
          )}
          <Button
            size="lg"
            className="w-full"
            disabled={busy || !teamNum || teamNum === report.team}
            onClick={() => void run("team", teamNum, null, `Moved to ${teamNum}`)}
          >
            {teamNum && teamNum !== report.team ? `Count it for ${teamNum}` : "Change team"}
          </Button>
        </div>
      )}

      {fix === "field" && field && (
        <div className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label htmlFor="fix-field">Answer</Label>
            <select
              id="fix-field"
              value={fieldId}
              onChange={(e) => {
                setFieldId(e.target.value);
                setFieldValue(report.fields[e.target.value]);
              }}
              className={cn(selectClass, "font-sans")}
            >
              {EDITABLE.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <FormFieldInput field={field} value={fieldValue} onChange={setFieldValue} />
          <Button
            size="lg"
            className="w-full"
            disabled={busy || fieldValue === undefined}
            onClick={() => void run("field", { field: field.id, value: fieldValue ?? null }, null, `${field.label} changed`)}
          >
            Save answer
          </Button>
        </div>
      )}
    </Card>
  );
}

function MistakeNotes({ notes }: { notes: Note[] }) {
  const now = useNow();
  const sorted = [...notes].sort((a, b) => Number(Boolean(a.resolvedAt)) - Number(Boolean(b.resolvedAt)) || b.createdAt - a.createdAt);

  const resolve = (n: Note, done: boolean) => setNoteResolved(n, done);

  return (
    <Card>
      <CardTitle>Correction requests</CardTitle>
      <p className="mt-1 text-sm text-ink-2">Review the replay, apply any fixes above, then mark the request resolved.</p>
      {sorted.length > 0 && (
        <ul className="mt-3 space-y-3">
          {sorted.map((n) => (
            <li key={n.id} className={cn("rounded-[12px] border border-line p-3", n.resolvedAt && "bg-raised")}>
              <p className="text-[15px] break-words whitespace-pre-wrap">{n.body}</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="tabular text-[13px] text-ink-3">
                  {n.authorName} · {relTime(n.createdAt, now)}
                  {n.resolvedAt ? ` · dealt with ${relTime(n.resolvedAt, now)}` : ""}
                </span>
                <TextButton className="shrink-0" onClick={() => void resolve(n, !n.resolvedAt)}>
                  {n.resolvedAt ? "Reopen" : "Dealt with"}
                </TextButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
