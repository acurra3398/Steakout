"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { addMistakeNote } from "@/components/lead/data";
import { Clip } from "@/components/receipts/Clip";
import { NoteClips } from "@/components/receipts/NoteClips";
import { LiveScout } from "@/components/scout/LiveScout";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import { useEventKey } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { noteMoments } from "@/lib/live-notes";
import type { Report } from "@/lib/model";
import { useMember } from "@/lib/session";
import { applyCorrections } from "@/lib/stats";
import { useEventRecords } from "@/lib/use-stats";
import { ReplayTools } from "./ReplayTools";

export function ToolsClient() {
  const view = useSearchParams().get("view");
  const { isLead } = useMember();
  if (view === "training") return <Training />;
  if (view === "paths" || (view === "validation" && isLead)) return <ReplayTools key={view} validation={view === "validation"} />;
  return <Reports />;
}

function Reports() {
  const { member } = useMember();
  const event = useEventKey();
  const records = useEventRecords(event);
  const [busy, setBusy] = useState(false);
  const assigned = new Set(
    records &&
      applyCorrections(records.reports, records.corrections)
        .filter((r) => !r.discarded && r.fields.replayOwner === member.id)
        .map((r) => r.id),
  );
  const reports = records?.reports
    .filter((r) => (r.scoutId === member.id || assigned.has(r.id)) && r.submittedAt && !r.deletedAt)
    .sort((a, b) => Number(assigned.has(b.id)) - Number(assigned.has(a.id)) || b.submittedAt! - a.submittedAt!);
  return (
    <Screen title="My reports">
      <p className="mb-4 text-sm text-ink-2">
        Requests go to Head scout › Review. Other team members can see them. Use More for offline QR handoff.
      </p>
      {!reports?.length && <p>{records === undefined ? "Loading…" : "No submitted reports for this event yet."}</p>}
      <div className="space-y-3">
        {reports?.map((r) => {
          const requests = records!.notes.filter((n) => n.reportId === r.id && n.kind === "mistake");
          const changes = records!.corrections.filter((c) => c.targetId === r.id && !c.deletedAt);
          return (
            <article key={r.id} className="space-y-2 rounded-2xl border border-line bg-card p-4">
              {assigned.has(r.id) && (
                <p className="font-semibold text-area-ink">Replay assigned · watch and send findings using Request correction.</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">
                  {matchLabel(r.matchKey)} · {r.team}
                </h2>
                <Clip matchKey={r.matchKey} t={0} items={[{ matchKey: r.matchKey, team: r.team, t: 0 }]}>
                  Replay
                </Clip>
              </div>
              <p className="text-sm text-ink-2">
                {r.dirty ? "Saved here · waiting to send" : "Synced to team"} ·{" "}
                {r.noShow ? "No-show" : r.taps.filter((t) => !t.u).length + " actions"}
              </p>
              {Array.isArray(r.fields.missed) && r.fields.missed.length > 0 && <p>Missed view · {r.fields.missed.join(", ")}</p>}
              {typeof r.fields.topRobot === "number" && <p className="text-sm">Alliance choice · {r.fields.topRobot || "Not sure"}</p>}
              {typeof r.fields.notes === "string" && <p className="wrap-anywhere">{r.fields.notes}</p>}
              <NoteClips notes={noteMoments([r])} />
              {changes.map((c) => (
                <p key={c.id} className="text-sm">
                  Lead update · {c.kind === "field" ? String((c.value as { field?: string })?.field) : c.kind} {c.note}
                </p>
              ))}
              {requests.map((n) => (
                <p key={n.id} className="rounded-lg bg-raised p-2 text-sm wrap-anywhere">
                  <strong>{n.resolvedAt ? "Resolved" : "Requested"}</strong> · {n.body}
                </p>
              ))}
              <details>
                <summary className="cursor-pointer py-2 font-semibold text-area-ink">Request correction</summary>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const body = String(new FormData(form).get("body") ?? "").trim();
                    if (!body || busy) return;
                    setBusy(true);
                    try {
                      await addMistakeNote({
                        eventKey: r.eventKey,
                        team: r.team,
                        matchKey: r.matchKey,
                        reportId: r.id,
                        body,
                        authorId: member.id,
                        authorName: member.name,
                      });
                      form.reset();
                      form.closest("details")?.removeAttribute("open");
                      toast.success("Correction request saved");
                    } catch {
                      toast.error("Couldn’t save. Please retry.");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <textarea
                    required
                    name="body"
                    maxLength={500}
                    placeholder="What needs changing? Include a match time if you know it."
                    aria-label="Correction details"
                    className="mb-2 min-h-24 w-full rounded-xl border border-line p-3"
                  />
                  <Button disabled={busy}>Save request</Button>
                </form>
              </details>
            </article>
          );
        })}
      </div>
    </Screen>
  );
}

function Training() {
  const [practice, setPractice] = useState<Report | null>(null);
  const [done, setDone] = useState(false);
  const [left, setLeft] = useState(true);
  const patch = (changes: Partial<Report>) => setPractice((r) => r && { ...r, ...changes });
  if (practice && !done)
    return (
      <LiveScout
        report={practice}
        teamName="Practice only"
        redLeft={left}
        onFlip={() => setLeft(!left)}
        onTaps={(taps) => patch({ taps })}
        onNotes={(liveNotes) => patch({ fields: { liveNotes } })}
        onRetime={(startedAt) => patch({ startedAt })}
        onCancel={() => setPractice(null)}
        onDone={() => setDone(true)}
      />
    );
  const drill = [
    ["SV", "Hold Shooting while the robot fires in auto. Release when it stops."],
    ["PS", "Use the clock arrows to reach Shift 1. Tap Passed fuel once."],
    ["ST", "Tap Stopped, then Undo and Stopped again."],
    ["RC", "Tap Moving again when the robot recovers."],
    ["E2", "Advance to End game, choose Level 2, then Done."],
  ];
  return (
    <Screen title="Scout training">
      <section className="space-y-4 rounded-2xl border border-line bg-card p-5">
        <h2 className="text-xl font-bold">One robot, one practice match</h2>
        <p className="text-sm text-ink-2">Practice stays in memory. Nothing is submitted, synced or added to team stats.</p>
        <ol className="space-y-3">
          {drill.map(([code, text], i) => {
            const seen = practice?.taps.filter((t) => !t.u && t.c === code && (code !== "SV" || t.t < 200));
            const ok = seen?.length === 1 && (code !== "ST" || practice?.taps.some((t) => t.c === code && t.u));
            return (
              <li key={code} className="flex gap-3">
                <strong className="text-area-ink">{done && practice ? (ok ? "✓" : "Retry") : i + 1}</strong>
                {text}
              </li>
            );
          })}
        </ol>
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            const now = Date.now();
            setDone(false);
            setPractice({
              id: "practice",
              eventKey: "practice",
              matchKey: "practice_qm1",
              team: 686,
              station: "red1",
              scoutId: "practice",
              scoutName: "Practice",
              deviceId: "practice",
              game: game.key,
              startedAt: now,
              createdAt: now,
              updatedAt: now,
              submittedAt: null,
              noShow: false,
              fields: {},
              taps: [],
            });
          }}
        >
          {practice ? "Practice again" : "Start practice"}
        </Button>
      </section>
      <p className="mt-4 text-sm text-ink-2">
        In a real match, mark any phase you missed after Done. A no-show means the robot never appeared. A robot that stopped on the field
        still gets a report.
      </p>
    </Screen>
  );
}
