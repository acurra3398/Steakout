"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { QrShow } from "@/components/qr/QrShow";
import { NoteClips } from "@/components/receipts/NoteClips";
import { FormFieldInput } from "@/components/forms/FormFieldInput";
import { CowBuddy } from "@/components/buddy/CowBuddy";
import { LiveScout } from "@/components/scout/LiveScout";
import { PartnerCompare } from "@/components/scout/PartnerCompare";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { game, STATIONS } from "@/game";
import type { Station } from "@/game/types";
import { db, deviceId, withoutDirty } from "@/lib/db";
import { useCurrentEvent } from "@/lib/event";
import { clock, matchLabel } from "@/lib/format";
import { liveNotes, noteMoments, type LiveNote } from "@/lib/live-notes";
import { newId, type Report, type Tap } from "@/lib/model";
import { usePref } from "@/lib/prefs";
import { encodeRecords } from "@/lib/qr/codec";
import { afterMatchLine, countToday, thanksLine } from "@/lib/buddy";
import { played, sortMatches, stationLabel, teamAt, teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { save } from "@/lib/sync";
import { cn } from "@/lib/utils";

type Stage = "setup" | "live" | "post" | "done";

/** Draft reports live only on this device until submitted. */
async function putDraft(r: Report) {
  await db.reports.put({ ...r, updatedAt: Date.now(), dirty: 0 });
}

function ClaimCheck({
  text,
  value,
  onChange,
}: {
  text: string;
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  const opts = [
    { v: "yes", l: "Yes" },
    { v: "no", l: "No" },
    { v: "unseen", l: "Didn't see" },
  ];
  return (
    <div className="space-y-2">
      <p className="text-[15px]">
        <span className="text-ink-2">They said</span> <span className="font-medium">{text}</span>
        <span className="text-ink-2">. Did they do it?</span>
      </p>
      <div className="flex gap-2">
        {opts.map((o) => (
          <button
            key={o.v}
            type="button"
            onClick={() => onChange(o.v)}
            className={cn(
              "h-11 rounded-[12px] border px-4 text-[15px] transition-colors",
              value === o.v ? "border-primary bg-primary text-primary-foreground" : "border-line bg-card hover:bg-raised",
            )}
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScoutClient() {
  const params = useSearchParams();
  const router = useRouter();
  const { member } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const [redLeft, setRedLeft] = usePref("redLeft", true);

  const [stage, setStage] = useState<Stage>("setup");
  const [report, setReport] = useState<Report | null>(null);
  const [pickedMatch, setMatchKey] = useState<string | null>(params.get("match"));
  const [pickedStation, setStation] = useState<Station | null>((params.get("station") as Station) || null);
  const [manualTeam, setManualTeam] = useState("");
  const [startPos, setStartPos] = useState<unknown>(null);
  const [fields, setFields] = useState<Record<string, unknown>>({});
  const [qr, setQr] = useState<string[] | null>(null);

  const matches = useMemo(() => (bundle ? sortMatches(bundle.matches) : []), [bundle]);
  const assignments = useLiveQuery(
    async () =>
      eventKey
        ? (await db.assignments.where("eventKey").equals(eventKey).toArray()).filter(
            (a) => a.scoutId === member.id && !a.deletedAt,
          )
        : [],
    [eventKey, member.id],
  );
  const draft = useLiveQuery(
    async () =>
      (await db.reports.where("scoutId").equals(member.id).toArray())
        .filter((r) => r.submittedAt == null && !r.deletedAt && Date.now() - r.startedAt < 30 * 60_000)
        .sort((a, b) => b.startedAt - a.startedAt)[0] ?? null,
    [member.id],
  );

  // Default to my next assignment, else the next match on the schedule. Picks the
  // user makes override these; they're derived, not copied into state.
  const defaults = useMemo(() => {
    if (!matches.length || !assignments) return null;
    const order = new Map(matches.map((m, i) => [m.key, i]));
    const mine = assignments
      .filter((a) => {
        const m = matches.find((x) => x.key === a.matchKey);
        return m && !played(m);
      })
      .sort((a, b) => (order.get(a.matchKey) ?? 0) - (order.get(b.matchKey) ?? 0))[0];
    return mine
      ? { matchKey: mine.matchKey, station: mine.station }
      : { matchKey: (matches.find((m) => !played(m)) ?? matches[0]).key, station: null };
  }, [matches, assignments]);
  const matchKey = pickedMatch ?? defaults?.matchKey ?? null;
  // My assigned station in the chosen match, unless I picked one.
  const assignedStation = assignments?.find((x) => x.matchKey === matchKey)?.station ?? null;
  const station: Station = pickedStation ?? assignedStation ?? defaults?.station ?? "red1";

  const match = matches.find((m) => m.key === matchKey) ?? null;
  const team = match ? teamAt(match, station) : manualTeam ? Number(manualTeam) : null;
  const alliance = station.startsWith("red") ? "red" : "blue";

  // This scout's submitted reports at the event, for the buddy's counts.
  const mine = useLiveQuery(
    async () =>
      eventKey
        ? (await db.reports.where("eventKey").equals(eventKey).toArray()).filter((r) => r.scoutId === member.id && r.submittedAt && !r.deletedAt)
        : [],
    [eventKey, member.id],
  );
  const pit = useLiveQuery(
    async () =>
      eventKey && report
        ? ((await db.pit.where("[eventKey+team]").equals([eventKey, report.team]).toArray())
            .filter((p) => !p.deletedAt)
            .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null)
        : null,
    [eventKey, report?.team],
  );
  const claims = useMemo(
    () =>
      pit
        ? game.claims
            .map((c) => ({ id: c.id, text: c.describe(pit.fields[c.pitField]) }))
            .filter((c): c is { id: string; text: string } => Boolean(c.text))
        : [],
    [pit],
  );

  async function start(noShow = false) {
    if (!eventKey || team == null || Number.isNaN(team)) return;
    // Runs on the Start tap, not during render.
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    const r: Report = {
      id: newId(),
      eventKey,
      matchKey: match?.key ?? `${eventKey}_qm${matchKey?.split("qm")[1] ?? "0"}`,
      team,
      station,
      scoutId: member.id,
      scoutName: member.name,
      deviceId: await deviceId(),
      game: game.key,
      startedAt: now,
      taps: [],
      fields: startPos ? { startPos } : {},
      noShow,
      createdAt: now,
      submittedAt: null,
      updatedAt: now,
    };
    setReport(r);
    if (noShow) {
      setStage("post");
    } else {
      await putDraft(r);
      setStage("live");
    }
  }

  function updateDraft(changes: { taps: Tap[] } | { fields: Report["fields"] } | { startedAt: number }) {
    if (!report) return;
    const next = { ...report, ...changes };
    setReport(next);
    void putDraft(next);
  }

  function setNotes(notes: LiveNote[]) {
    if (report) updateDraft({ fields: { ...report.fields, liveNotes: notes } });
  }

  async function submit() {
    if (!report) return;
    const final: Report = { ...report, fields: { ...report.fields, ...fields }, submittedAt: Date.now() };
    await save("reports", final);
    setReport(final);
    setStage("done");
    if (!navigator.onLine) {
      setQr(encodeRecords([{ table: "reports", record: final }]));
    } else {
      toast.success(`${matchLabel(final.matchKey)} · ${final.team} saved`);
    }
  }

  function resume() {
    if (!draft) return;
    const r = withoutDirty(draft);
    setReport(r);
    setMatchKey(r.matchKey);
    setStation(r.station);
    setStage("live");
  }

  /** Cancel during the match: the draft goes, and it's back to picking a match. */
  async function cancelMatch() {
    if (report) await db.reports.delete(report.id);
    setReport(null);
    setStage("setup");
  }

  async function discardDraft() {
    if (draft) await db.reports.delete(draft.id);
  }

  if (stage === "live" && report) {
    return (
      <LiveScout
        report={report}
        teamName={teamName(bundle, report.team)}
        redLeft={redLeft}
        onFlip={() => setRedLeft(!redLeft)}
        onTaps={(taps) => updateDraft({ taps })}
        onNotes={setNotes}
        onRetime={(startedAt) => updateDraft({ startedAt })}
        onCancel={cancelMatch}
        onDone={() => setStage("post")}
      />
    );
  }

  if (stage === "post" && report) {
    const notes = liveNotes(report);
    return (
      <Screen title={`${matchLabel(report.matchKey)} · ${report.team}`}>
        <div className="space-y-6">
          {report.noShow && (
            <p className="rounded-[var(--radius-card)] bg-raised p-4 text-[15px]">Marked as a no-show.</p>
          )}
          {notes.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[18px] font-bold">Live notes</h2>
              {notes.map((note, i) => (
                <div key={i} className="flex items-center gap-2 rounded-xl bg-card px-3 py-2">
                  <span className="font-mono text-[14px] font-semibold text-area-ink">{clock(note.t)}</span>
                  <p className="min-w-0 flex-1 wrap-anywhere">{note.body}</p>
                  <Button
                    variant="ghost"
                    className="px-2"
                    aria-label={`Remove note at ${clock(note.t)}`}
                    onClick={() => setNotes(notes.filter((_, j) => j !== i))}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </section>
          )}
          {!report.noShow &&
            game.postMatch.map((f) => (
              <FormFieldInput
                key={f.id}
                field={f}
                value={fields[f.id]}
                onChange={(v) => setFields((x) => ({ ...x, [f.id]: v }))}
              />
            ))}
          {!report.noShow && claims.length > 0 && (
            <section className="space-y-4 border-t border-line pt-6">
              <h2 className="text-[13px] text-ink-3">Check their pit claims</h2>
              {claims.map((c) => (
                <ClaimCheck
                  key={c.id}
                  text={c.text}
                  value={fields[`claim:${c.id}`] as string | undefined}
                  onChange={(v) => setFields((x) => ({ ...x, [`claim:${c.id}`]: v }))}
                />
              ))}
            </section>
          )}
          <div className="flex gap-2 pt-2">
            {!report.noShow && (
              <Button variant="secondary" size="lg" onClick={() => setStage("live")}>
                Back to match
              </Button>
            )}
            <Button size="lg" className="flex-1" onClick={submit}>
              Submit
            </Button>
          </div>
        </div>
      </Screen>
    );
  }

  if (stage === "done" && report) {
    const notes = noteMoments([report]);
    const top = typeof report.fields.topRobot === "number" ? report.fields.topRobot : undefined;
    const cheer = (turn: number) =>
      top
        ? thanksLine({ top, seed: report.id }, turn)
        : afterMatchLine(
            {
              total: Math.max(1, mine?.length ?? 1),
              today: Math.max(1, countToday((mine ?? []).map((r) => r.submittedAt))),
              team: report.team,
              match: matchLabel(report.matchKey),
              seed: report.id,
            },
            turn,
          );
    // Saves the scout's "which robot did the most" answer onto the report they just sent.
    const pickTop = async (team: number) => {
      const saved = (await db.reports.get(report.id)) ?? report;
      const next = { ...withoutDirty(saved), fields: { ...saved.fields, topRobot: team } } as Report;
      await save("reports", next);
      setReport(next);
    };
    return (
      <Screen title="Saved">
        <div className="space-y-5">
          {mine !== undefined && <CowBuddy key={top ? "thanks" : "cheer"} say={cheer} />}
          {qr ? (
            <>
              <p className="text-[15px] text-ink-2">
                No internet. Show this to the head scout, or it sends on its own when you&rsquo;re back online.
              </p>
              <QrShow parts={qr} />
            </>
          ) : (
            <p className="text-[15px] text-ink-2">
              {matchLabel(report.matchKey)} · {report.team} is on its way to the team.
            </p>
          )}
          {bundle && (
            <PartnerCompare matchKey={report.matchKey} team={report.team} bundle={bundle} top={top} onPick={(t) => void pickTop(t)} />
          )}
          <div className="flex gap-2">
            <Button
              size="lg"
              className="flex-1"
              onClick={() => {
                setReport(null);
                setFields({});
                setStartPos(null);
                setQr(null);
                setMatchKey(null);
                setStation(null);
                setStage("setup");
                router.replace("/scout");
              }}
            >
              Next match
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link href="/">Home</Link>
            </Button>
          </div>
          {notes.length > 0 && (
            <section className="rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-soft)]">
              <h2 className="text-[18px] font-bold">Live notes</h2>
              <p className="mt-1 text-[14px] text-ink-2">Tap a time to replay it once the video is available.</p>
              <NoteClips notes={notes} />
            </section>
          )}
        </div>
      </Screen>
    );
  }

  // Setup
  if (!eventKey || !bundle) {
    return (
      <Screen title="Scout">
        <p className="text-[15px] text-ink-2">Download the event first, from Home.</p>
      </Screen>
    );
  }

  return (
    <Screen title="Scout a match">
      <div className="space-y-6">
        {draft && (
          <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-area-line bg-area-soft p-4">
            <p className="text-[15px]">
              Unfinished: <span className="font-mono">{matchLabel(draft.matchKey)}</span> · {draft.team}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={discardDraft}>
                Discard
              </Button>
              <Button size="sm" onClick={resume}>
                Resume
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="match" className="block text-[15px] font-medium">
            Match
          </label>
          {matches.length ? (
            <select
              id="match"
              value={matchKey ?? ""}
              onChange={(e) => setMatchKey(e.target.value)}
              className="tabular h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 font-mono text-[16px]"
            >
              {matches.map((m) => (
                <option key={m.key} value={m.key}>
                  {matchLabel(m.key)}
                  {played(m) ? " · played" : ""}
                  {assignments?.some((a) => a.matchKey === m.key) ? " · yours" : ""}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-[14px] text-ink-2">No schedule yet. Enter the team by hand below.</p>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-[15px] font-medium">Robot</p>
          <div className="grid grid-cols-3 gap-2">
            {STATIONS.map((s) => {
              const t = match ? teamAt(match, s) : null;
              const red = s.startsWith("red");
              const on = station === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStation(s)}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center rounded-[12px] border transition-colors",
                    on
                      ? red
                        ? "border-red-fill bg-red-fill text-white"
                        : "border-blue-fill bg-blue-fill text-white"
                      : red
                        ? "border-red/20 bg-red-soft text-red-ink"
                        : "border-blue/20 bg-blue-soft text-blue-ink",
                  )}
                >
                  <span className="text-[12px]">{stationLabel(s)}</span>
                  <span className="tabular font-mono text-[17px]">{t ?? "–"}</span>
                </button>
              );
            })}
          </div>
          {!match && (
            <input
              inputMode="numeric"
              placeholder="Team number"
              value={manualTeam}
              onChange={(e) => setManualTeam(e.target.value.replace(/\D/g, ""))}
              className="tabular mt-2 h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 font-mono text-[16px]"
            />
          )}
          {team != null && !Number.isNaN(team) && (
            <p className="pt-1 text-[15px]">
              <span className="tabular font-medium">{team}</span>{" "}
              <span className="text-ink-2">{teamName(bundle, team)}</span>
            </p>
          )}
        </div>

        {game.preMatch.map((f) => (
          <div key={f.id}>
            <FormFieldInput field={f} value={startPos} onChange={setStartPos} alliance={alliance} redLeft={redLeft} />
            <button
              type="button"
              onClick={() => setRedLeft(!redLeft)}
              className="mt-2 text-[13px] text-ink-3 underline underline-offset-4"
            >
              Red is on the {redLeft ? "left" : "right"} from where you sit. Flip
            </button>
          </div>
        ))}

        <div className="space-y-3 pt-2">
          <Button size="xl" className="w-full" disabled={team == null || Number.isNaN(team)} onClick={() => start()}>
            Start when the match starts
          </Button>
          <button
            type="button"
            disabled={team == null}
            onClick={() => start(true)}
            className="w-full text-center text-[14px] text-ink-3 underline underline-offset-4"
          >
            Robot didn&rsquo;t show up
          </button>
        </div>
      </div>
    </Screen>
  );
}
