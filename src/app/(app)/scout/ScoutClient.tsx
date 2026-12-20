"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { QrShow } from "@/components/qr/QrShow";
import { NoteClips } from "@/components/receipts/NoteClips";
import { FormFieldInput } from "@/components/forms/FormFieldInput";
import { matchTime } from "@/components/prescout/matches";
import { breakPlan } from "@/lib/breaks";
import { CowBuddy } from "@/components/buddy/CowBuddy";
import { LiveScout } from "@/components/scout/LiveScout";
import { allianceTeams, PartnerCompare } from "@/components/scout/PartnerCompare";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { game, STATIONS } from "@/game";
import type { Station } from "@/game/types";
import { db, deviceId, withoutDirty } from "@/lib/db";
import { useCurrentEvent } from "@/lib/event";
import { clock, matchLabel } from "@/lib/format";
import { liveNotes, noteMoments, type LiveNote } from "@/lib/live-notes";
import { newId, type Report } from "@/lib/model";
import { useNextUp } from "@/lib/nexus/use-next-up";
import { usePref } from "@/lib/prefs";
import { encodeRecords } from "@/lib/qr/codec";
import { afterMatchLine, countToday, thanksLine } from "@/lib/buddy";
import { compatibleReport, outstanding, played, sortMatches, stationLabel, teamAt, teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { save } from "@/lib/sync";
import { cn } from "@/lib/utils";

type Stage = "setup" | "live" | "post" | "done";

/** Draft reports live only on this device until submitted. */
async function putDraft(r: Report, create = false) {
  await db.transaction("rw", db.reports, async () => {
    const previous = await db.reports.get(r.id);
    if ((!previous && !create) || previous?.submittedAt || previous?.deletedAt) return;
    await db.reports.put({ ...r, updatedAt: Date.now(), dirty: 0 });
  });
}

export function ScoutClient() {
  const params = useSearchParams();
  const { member } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const [redLeft, setRedLeft] = usePref("redLeft", true);

  const [stage, setStage] = useState<Stage>("setup");
  const [report, setReport] = useState<Report | null>(null);
  const nextUp = useNextUp(member.id);
  const latest = useRef<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualTeam, setManualTeam] = useState("");
  const [number, setNumber] = useState("");
  const [position, setPosition] = useState<{ key: string; value: unknown }>();
  const [repeat, setRepeat] = useState("");

  const matches = useMemo(() => (bundle ? sortMatches(bundle.matches) : []), [bundle]);
  const assignments = useLiveQuery(
    async () =>
      eventKey
        ? (await db.assignments.where("eventKey").equals(eventKey).toArray()).filter((a) => a.scoutId === member.id && !a.deletedAt)
        : [],
    [eventKey, member.id],
  );
  const draft = useLiveQuery(
    async () =>
      eventKey
        ? ((await db.reports.where("scoutId").equals(member.id).toArray())
            .filter((r) => r.eventKey === eventKey && r.game === game.key && !r.submittedAt && !r.deletedAt)
            .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null)
        : null,
    [member.id, eventKey],
  );

  // This scout's submitted reports at the event, for the buddy's counts.
  const mine = useLiveQuery(
    async () =>
      eventKey
        ? (await db.reports.where("eventKey").equals(eventKey).toArray()).filter(
            (r) => r.scoutId === member.id && r.submittedAt && !r.deletedAt && compatibleReport(r, eventKey, game),
          )
        : [],
    [eventKey, member.id],
  );
  const pending = outstanding(assignments ?? [], mine ?? []);
  const upcoming = matches.filter((m) => !played(m));
  const next = upcoming.find((m) => pending.some((a) => a.matchKey === m.key));
  const complete = !!assignments?.length && !next;
  const match = matches.find((m) => m.key === params.get("match")) ?? next ?? (complete ? null : upcoming[0]);
  const matchKey = matches.length ? match?.key : Number(number) > 0 ? eventKey + "_qm" + Number(number) : null;
  const assigned = pending.find((a) => a.matchKey === matchKey);
  const station =
    (params.get("match") === matchKey || !matches.length ? STATIONS.find((s) => s === params.get("station")) : null) ?? assigned?.station;
  const team = match && station ? teamAt(match, station) : matches.length ? null : Number(manualTeam);
  const alliance = station?.startsWith("red") ? "red" : "blue";
  const selection = [eventKey, matchKey, station, team].join("|");
  const startPos = position?.key === selection ? position.value : null;
  const duplicate = mine?.some((r) => r.matchKey === matchKey && (r.station === station || r.team === team));
  const ready = !busy && mine && assignments && matchKey && station && team && team > 0 && (!duplicate || repeat === selection);
  function select(key?: string, seat?: Station) {
    setPosition(undefined);
    setRepeat("");
    const query = new URLSearchParams();
    if (key) query.set("match", key);
    if (seat) query.set("station", seat);
    window.history.replaceState(null, "", query.size ? "/scout?" + query : "/scout");
  }

  async function start(noShow = false) {
    if (!ready || !eventKey || !team || !matchKey || !station) return;
    setBusy(true);
    try {
      // Runs on the Start tap, not during render.
      // eslint-disable-next-line react-hooks/purity
      const now = Date.now();
      const r: Report = {
        id: newId(),
        eventKey,
        matchKey,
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
      if (!compatibleReport(r, eventKey, game)) {
        toast.error("Check the event, team and match number.");
        return;
      }
      await putDraft(r, true);
      latest.current = r;
      setReport(r);
      setStage(noShow ? "post" : "live");
    } catch {
      toast.error("Could not start. Check device storage and try again.");
    } finally {
      setBusy(false);
    }
  }

  function updateDraft(changes: Partial<Pick<Report, "taps" | "fields" | "startedAt">>) {
    if (!latest.current) return;
    const next = { ...latest.current, ...changes };
    if (changes.taps || (changes.fields && changes.fields.missed !== report?.fields.missed)) {
      next.fields = { ...next.fields, _zero: false };
    }
    latest.current = next;
    setReport(next);
    void putDraft(next).catch(() => toast.error("Draft save failed. Stay here and try saving again."));
  }

  function field(key: string, value: unknown) {
    updateDraft({ fields: { ...latest.current?.fields, [key]: value } });
  }

  function changeStage(stage: "live" | "post") {
    field("_post", stage === "post");
    setStage(stage);
  }

  function setNotes(notes: LiveNote[]) {
    field("liveNotes", notes);
  }

  async function submit() {
    if (!report || busy) return;
    setBusy(true);
    try {
      const fields = { ...report.fields };
      delete fields._post;
      delete fields._zero;
      await save("reports", { ...report, fields, submittedAt: Date.now() });
      const stored = await db.reports.get(report.id);
      if (!stored) throw new Error();
      latest.current = null;
      setReport(withoutDirty(stored));
      setStage("done");
    } catch {
      toast.error("Could not confirm the save. Stay here and retry.");
    } finally {
      setBusy(false);
    }
  }

  function resume() {
    if (!draft) return;
    const r = withoutDirty(draft);
    latest.current = r;
    setReport(r);
    setStage(r.noShow || r.fields._post ? "post" : "live");
  }

  function reset() {
    latest.current = null;
    setReport(null);
    setManualTeam("");
    setNumber("");
    select();
    setStage("setup");
  }

  async function discardDraft(id: string) {
    await db.transaction("rw", db.reports, async () => {
      const row = await db.reports.get(id);
      if (row && !row.submittedAt) await db.reports.delete(id);
    });
    reset();
  }

  if (
    report &&
    stage !== "done" &&
    (report.eventKey !== eventKey || report.scoutId !== member.id || !compatibleReport(report, report.eventKey, game))
  ) {
    return (
      <Screen title="Draft paused">
        <p>Check the event, match and scout before continuing. This draft stays on this device.</p>
        <Button onClick={reset}>Return to setup</Button>
      </Screen>
    );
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
        onCancel={() => discardDraft(report.id)}
        onDone={() => changeStage("post")}
      />
    );
  }

  if (stage === "post" && report) {
    const trio = !report.noShow && bundle ? allianceTeams(bundle, report.matchKey, report.team) : [];
    const choice = report.fields.topRobot;
    const top = typeof choice === "number" && (choice === 0 || trio.includes(choice)) ? choice : undefined;
    const needsVote = trio.length === 3;
    const notes = liveNotes(report);
    const missed = Array.isArray(report.fields.missed) ? (report.fields.missed as string[]) : [];
    const zero = report.fields._zero === true;
    const blank = !report.noShow && !report.taps.some((t) => !t.u) && missed.length < 3;
    return (
      <Screen title={`${matchLabel(report.matchKey)} · ${report.team}`}>
        <div className="space-y-4">
          {needsVote && bundle && (
            <PartnerCompare team={report.team} bundle={bundle} trio={trio} top={top} onPick={(v) => field("topRobot", v)} />
          )}
          {report.noShow && <p className="rounded-[var(--radius-card)] bg-raised p-4 text-[15px]">Marked as a no-show.</p>}
          {notes.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[18px] font-bold">Live notes</h2>
              {notes.map((note, i) => (
                <div key={note.t + "-" + i + "-" + notes.length} className="flex items-center gap-2 rounded-xl bg-card px-3 py-2">
                  <span className="font-mono text-[14px] font-semibold text-area-ink">{clock(note.t)}</span>
                  <input
                    aria-label={"Note at " + clock(note.t)}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-line p-2"
                    maxLength={500}
                    defaultValue={note.body}
                    onChange={(e) =>
                      setNotes(notes.map((n, j) => (i === j ? { ...n, body: e.target.value.trim() || "Review this moment" } : n)))
                    }
                  />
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
          {report.taps.map(
            (tap, index) =>
              !tap.u &&
              ["ST", "BD", "DD", "ES", "TP"].includes(tap.c) && (
                <label key={index} className="block text-sm font-semibold">
                  Stopped at {clock(tap.t)} · cause if known
                  <select
                    className="mt-1 block min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base"
                    value={tap.c}
                    onChange={(e) => updateDraft({ taps: report.taps.map((t, i) => (i === index ? { ...t, c: e.target.value } : t)) })}
                  >
                    {game.actions
                      .filter((a) => a.tone === "problem")
                      .map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code === "ST" ? "Unknown" : a.label}
                        </option>
                      ))}
                  </select>
                </label>
              ),
          )}
          {!report.noShow && (
            <label className="block">
              <span className="text-sm font-semibold">Notes</span>
              <textarea
                rows={1}
                className="mt-1 block min-h-11 w-full rounded-xl border border-line-strong bg-card px-3 py-2 text-base"
                placeholder="Anything the buttons missed"
                value={String(report.fields.notes ?? "")}
                onChange={(e) => field("notes", e.target.value)}
              />
            </label>
          )}
          {!report.noShow && (
            <details open={missed.length > 0 || undefined}>
              <summary className="cursor-pointer text-sm font-semibold">
                Missed a phase? {missed.length ? missed.join(", ") : "Mark it here"}
              </summary>
              <p className="text-sm text-ink-2">Select what you couldn’t see so it won’t count as zero.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {["auto", "teleop", "endgame"].map((id) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={missed.includes(id)}
                    className="min-h-11 rounded-xl border border-line px-3 capitalize aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    onClick={() => field("missed", missed.includes(id) ? missed.filter((v) => v !== id) : [...missed, id])}
                  >
                    {id}
                  </button>
                ))}
              </div>
            </details>
          )}
          {blank && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={zero} onChange={(e) => field("_zero", e.target.checked)} />I watched and saw no actions in the
              remaining phases.
            </label>
          )}
          <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] flex gap-2 bg-page py-2 lg:bottom-0">
            {!report.noShow && (
              <Button variant="secondary" size="lg" disabled={busy} onClick={() => changeStage("live")}>
                Back to match
              </Button>
            )}
            {report.noShow && (
              <Button variant="secondary" disabled={busy} onClick={() => discardDraft(report.id)}>
                Cancel
              </Button>
            )}
            <Button size="lg" disabled={busy || (needsVote && top === undefined) || (blank && !zero)} className="flex-1" onClick={submit}>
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
    const stored = mine?.find((r) => r.id === report.id && r.updatedAt >= report.updatedAt);
    // Only matches after this one: its score usually isn't in yet, so it still looks unplayed.
    const here = matches.findIndex((m) => m.key === report.matchKey);
    const ahead = upcoming.filter((m) => matches.indexOf(m) > here);
    const breaks = breakPlan(ahead, new Set(pending.map((a) => a.matchKey)));
    const nextSeat = ahead.find((m) => pending.some((a) => a.matchKey === m.key));
    const backMatch = breaks.now?.back ? matches.find((m) => m.key === breaks.now!.back) : undefined;
    const backAt = backMatch ? matchTime(backMatch, bundle?.event.timezone) : null;
    return (
      <Screen title="Saved">
        <div className="space-y-5">
          {mine !== undefined && <CowBuddy key={top ? "thanks" : "cheer"} say={cheer} />}
          <p role="status">
            {matchLabel(report.matchKey)} · {report.team} · {stored && !stored.dirty ? "Synced to team" : "Saved here · waiting to send"}
          </p>
          {assignments && assignments.length > 0 && (
            <div className={cn("rounded-[var(--radius-card)] px-4 py-3", breaks.now || !nextSeat ? "bg-good-soft text-good-ink" : "bg-raised")}>
              <p className="text-[17px] font-bold">
                {!nextSeat
                  ? "That was your last one for now"
                  : breaks.now
                    ? `Break time until ${matchLabel(nextSeat.key)}`
                    : `${matchLabel(nextSeat.key)} is next, right away`}
              </p>
              {nextSeat && breaks.now && (
                <p className="mt-0.5 text-[14px] text-ink">
                  {breaks.now.matches} {breaks.now.matches === 1 ? "match" : "matches"} off{backAt ? `. Be back by about ${backAt}` : ""}.
                </p>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button size="lg" className="flex-1" disabled={busy || !stored} onClick={reset}>
              {complete ? "Shift complete" : "Next match"}
            </Button>
            <Button asChild variant="secondary" size="lg">
              <Link href="/">Home</Link>
            </Button>
          </div>
          <Link href="/tools?view=reports" className="block underline">
            My reports and corrections
          </Link>
          {stored?.dirty === 1 && !busy && (
            <details
              onToggle={(e) => {
                if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: "center" });
              }}
            >
              <summary className="cursor-pointer py-2 font-semibold">Show QR to head scout</summary>
              <QrShow key={stored.updatedAt} parts={encodeRecords([{ table: "reports", record: withoutDirty(stored) }])} />
            </details>
          )}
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

  if (bundle.key !== eventKey || bundle.event.year !== game.year)
    return (
      <Screen title="Scout">
        <p>
          Choose a {game.year} event for {game.name}.
        </p>
      </Screen>
    );
  return (
    <Screen title="Scout a match">
      <div className="space-y-4">
        {draft && (
          <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-area-line bg-area-soft p-4">
            <p className="text-[15px]">
              Unfinished: <span className="font-mono">{matchLabel(draft.matchKey)}</span> · {draft.team}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => discardDraft(draft.id)}>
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
              onChange={(e) => select(e.target.value, pending.find((a) => a.matchKey === e.target.value)?.station)}
              className="tabular h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 font-mono text-[16px]"
            >
              {!match && (
                <option value="" disabled>
                  {complete ? "Shift complete · choose another match" : "Choose match"}
                </option>
              )}
              {matches.map((m) => (
                <option key={m.key} value={m.key}>
                  {matchLabel(m.key)}
                  {played(m) ? " · played" : ""}
                  {assignments?.some((a) => a.matchKey === m.key) ? " · yours" : ""}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="match"
              inputMode="numeric"
              className="h-11 w-full rounded-xl border border-line px-3"
              placeholder="Qualification number"
              value={number}
              maxLength={4}
              onChange={(e) => {
                setNumber(e.target.value.replace(/\D/g, ""));
                select();
              }}
            />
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
                  disabled={!matchKey}
                  onClick={() => select(matchKey ?? undefined, s)}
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
          {!matches.length && (
            <input
              inputMode="numeric"
              placeholder="Team number"
              maxLength={5}
              value={manualTeam}
              onChange={(e) => setManualTeam(e.target.value.replace(/\D/g, ""))}
              className="tabular mt-2 h-11 w-full rounded-[12px] border border-line-strong bg-card px-3 font-mono text-[16px]"
            />
          )}
          {team != null && team > 0 && (
            <p className="pt-1 text-[15px]">
              <span className="tabular font-medium">{team}</span> <span className="text-ink-2">{teamName(bundle, team)}</span>
            </p>
          )}
        </div>

        {nextUp && nextUp.assignment.matchKey === matchKey && (
          <p className="text-sm font-medium">
            Nexus · {matchLabel(nextUp.assignment.matchKey)}{" "}
            {nextUp.queued
              ? "is queuing"
              : nextUp.startAt
                ? "starts around " + new Date(nextUp.startAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
                : "is coming up"}
          </p>
        )}
        {duplicate && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={repeat === selection} onChange={(e) => setRepeat(e.target.checked ? selection : "")} />
            Already submitted. Start a replacement observation?
          </label>
        )}
        <div className="space-y-3 pt-2">
          <Button size="xl" className="w-full" disabled={!ready} onClick={() => start()}>
            Start when the match starts
          </Button>
          <button
            type="button"
            disabled={!ready}
            onClick={() => start(true)}
            className="w-full text-center text-[14px] text-ink-3 underline underline-offset-4"
          >
            Robot didn&rsquo;t show up
          </button>
        </div>
        {game.preMatch.map((f) => (
          <div key={f.id}>
            <FormFieldInput
              field={f}
              value={startPos}
              onChange={(value) => setPosition({ key: selection, value })}
              alliance={alliance}
              redLeft={redLeft}
            />
            <button type="button" onClick={() => setRedLeft(!redLeft)} className="mt-2 text-[13px] text-ink-3 underline underline-offset-4">
              Red is on the {redLeft ? "left" : "right"} from where you sit. Flip
            </button>
          </div>
        ))}
      </div>
    </Screen>
  );
}
