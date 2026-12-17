"use client";

import { useState } from "react";
import { toast } from "sonner";
import { saveMany, serverError, useOnline } from "@/components/lead/data";
import { LeadSection } from "@/components/lead/LeadSection";
import { Card, CardTitle, Chip, Label, OfflineNote, TextButton, inputClass } from "@/components/lead/ui";
import { Button } from "@/components/ui/button";
import { db, getMeta, setMeta } from "@/lib/db";
import {
  beThereBy,
  copyRoles,
  dayDate,
  dayName,
  daySignature,
  dayOf,
  everyone,
  sendTargets,
  type DaySendResult,
} from "@/lib/days/plan";
import { isDemo } from "@/lib/demo";
import { useCurrentEvent } from "@/lib/event";
import { useNow } from "@/lib/hooks";
import type { DayRole, ScoutingDay } from "@/lib/model";
import { planRecords, useEventDays, useRoster } from "@/lib/roster";
import { useMember } from "@/lib/session";
import { authHeader } from "@/lib/supabase";
import { syncNow } from "@/lib/sync";
import { cn } from "@/lib/utils";

const ROLES: { role: DayRole; label: string }[] = [
  { role: "match", label: "Matches" },
  { role: "pit", label: "Pits" },
  { role: "off", label: "Off" },
];

/** The head scout tool, ready to drop into <LeadSections>. */
export function DaysLeadSection() {
  return (
    <LeadSection id="days" title="Scouting days" summary={<DaysSummary />}>
      <DaysSection />
    </LeadSection>
  );
}

/** First event day that isn't over, else the first day. */
function defaultDay(days: string[], tz: string | null | undefined, now: number): string | null {
  const today = dayOf(now, tz);
  return days.find((d) => d >= today) ?? days[0] ?? null;
}

/** "Saturday: 4 seen of 6". */
export function DaysSummary() {
  const { eventKey, bundle } = useCurrentEvent();
  const days = useEventDays();
  const now = useNow(60_000);
  const day = defaultDay(days, bundle?.event.timezone, now);
  const roster = useRoster(eventKey, day);
  if (!day) return <>Download the event first</>;
  const planned = roster?.entries.filter((e) => e.plan) ?? [];
  if (!planned.length) return <>{dayName(day)}: no plan yet</>;
  return (
    <>
      {dayName(day)}: {planned.filter((e) => e.seen).length} of {planned.length} have seen it
    </>
  );
}

function sentLine(r: DaySendResult): string {
  const parts: string[] = [];
  parts.push(r.sent ? `Told ${r.sent} ${r.sent === 1 ? "person" : "people"}` : "Nobody new to tell");
  if (r.unchanged) parts.push(`${r.unchanged} already knew`);
  if (r.appOnly) parts.push(`${r.appOnly} without alerts will see it in the app`);
  if (r.failed) parts.push(`${r.failed} didn't go through. Send again to retry`);
  return parts.join(". ");
}

/**
 * For each event day, the head scout sets who scouts matches, who scouts pits and
 * who is off, then sends everyone their own plan and sees who has seen it.
 */
export function DaysSection() {
  const { member } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const days = useEventDays();
  const online = useOnline();
  const now = useNow(60_000);
  const [picked, setPicked] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const day = picked && days.includes(picked) ? picked : defaultDay(days, bundle?.event.timezone, now);
  const prevDay = day ? days[days.indexOf(day) - 1] : undefined;
  const roster = useRoster(eventKey, day);
  const prev = useRoster(eventKey, prevDay);

  if (!eventKey || !bundle || !day) {
    return (
      <Card>
        <CardTitle>Scouting days</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">Pick and download the event first. Its days show up here.</p>
      </Card>
    );
  }

  const entries = roster?.entries ?? [];
  const existing = new Map(entries.filter((e) => e.plan).map((e) => [e.member.id, e.plan as ScoutingDay]));
  const dayNote = entries.find((e) => e.plan?.note)?.plan?.note ?? "";
  const by = beThereBy(bundle).get(day) ?? null;
  const planned = entries.filter((e) => e.plan);
  const notSeen = planned.filter((e) => !e.seen);

  const apply = (roles: Map<string, DayRole>, note?: string | null) =>
    saveMany("days", planRecords(eventKey, day, roles, existing, member.id, note));

  async function send(force: boolean) {
    if (!eventKey || !day) return;
    setSending(true);
    try {
      let result: DaySendResult;
      if (isDemo()) {
        result = await demoSend(eventKey, day, by, force);
      } else {
        await syncNow();
        const waiting = await db.days
          .where("dirty")
          .equals(1)
          .filter((r) => r.eventKey === eventKey && r.day === day)
          .count();
        if (waiting) throw new Error("Your changes haven't reached the server yet. Check your connection and try again");
        const res = await fetch("/api/days/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await authHeader()) },
          body: JSON.stringify({ eventKey, day, by, force }),
        });
        const body = (await res.json().catch(() => ({}))) as DaySendResult & { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Sending didn't work. Try again");
        result = body;
      }
      toast(sentLine(result));
    } catch (e) {
      toast.error(serverError(e, "Demo mode has no server"));
    } finally {
      setSending(false);
    }
  }

  const count = (role: DayRole) => entries.filter((e) => e.plan?.role === role).length;
  const counts = [`${count("match")} matches`, `${count("pit")} pits`, `${count("off")} off`].map((c) => c.replace(/^1 (match)es|^1 (pit)s/, "1 $1$2"));

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>Event days</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Tell everyone before the event whether they scout matches, scout pits or have the day off.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Event days">
          {days.map((d) => (
            <Chip key={d} on={d === day} onClick={() => setPicked(d)}>
              {dayName(d).slice(0, 3)} <span className="tabular">{dayDate(d)}</span>
            </Chip>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle aside={counts.join(" · ")}>{dayName(day)}</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          {by ? `Match scouts are told to be in the stands by ${by}.` : "No schedule for this day yet, so no start time."}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void apply(everyone(entries.map((e) => e.member.id), "match"))}>
            Everyone scouts matches
          </Button>
          {prevDay && (prev?.entries.some((e) => e.plan) ?? false) && (
            <Button
              variant="secondary"
              onClick={() => void apply(copyRoles(prev!.entries.flatMap((e) => (e.plan ? [e.plan] : []))))}
            >
              Copy from {dayName(prevDay)}
            </Button>
          )}
        </div>

        <ul className="mt-4 divide-y divide-line">
          {entries.map((e) => (
            <li key={e.member.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px]">{e.member.name}</p>
                <p className={cn("text-[13px]", e.plan ? (e.seen ? "text-good-ink" : "text-ink-3") : "text-ink-3")}>
                  {!e.plan ? "No plan yet" : e.seen ? "Seen" : "Not seen yet"}
                </p>
              </div>
              <div className="flex gap-1.5" role="group" aria-label={`${e.member.name} on ${dayName(day)}`}>
                {ROLES.map(({ role, label }) => (
                  <Chip
                    key={role}
                    on={e.plan?.role === role}
                    onClick={() => void apply(new Map([[e.member.id, role]]))}
                    className="px-3"
                  >
                    {label}
                  </Chip>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4">
          <Label htmlFor="day-note">Note for everyone that day (optional)</Label>
          <div className="mt-2 flex gap-2">
            <input
              id="day-note"
              className={inputClass}
              value={noteDraft ?? dayNote}
              maxLength={140}
              placeholder="Bring a poncho"
              onChange={(ev) => setNoteDraft(ev.target.value)}
            />
            <Button
              variant="secondary"
              disabled={noteDraft == null || noteDraft.trim() === dayNote || !planned.length}
              onClick={() => {
                void apply(new Map(planned.map((p) => [p.member.id, p.plan!.role])), noteDraft ?? "");
                setNoteDraft(null);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle aside={planned.length ? `${planned.length - notSeen.length} of ${planned.length} seen` : undefined}>
          Send {dayName(day)}&rsquo;s plan
        </CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Each person gets their own plan by push{` `}
          (and Slack, if it&rsquo;s set up). Sending again only tells people whose plan changed.
        </p>
        {notSeen.length > 0 && (
          <p className="mt-3 text-[14px]">
            <span className="text-ink-3">Not seen yet: </span>
            {notSeen.map((e) => e.member.name).join(", ")}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button size="lg" disabled={sending || !planned.length || (!online && !isDemo())} onClick={() => void send(false)}>
            {sending ? "Sending" : "Send to everyone"}
          </Button>
          <TextButton disabled={sending || !planned.length || (!online && !isDemo())} onClick={() => void send(true)}>
            Send again to everyone
          </TextButton>
        </div>
        {!online && !isDemo() && (
          <div className="mt-3">
            <OfflineNote>Sending needs internet. Your plan is saved and syncs when you&rsquo;re back.</OfflineNote>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Demo mode has no server: remember what was "sent" on this device, with the same dedupe rule. */
async function demoSend(eventKey: string, day: string, by: string | null, force: boolean): Promise<DaySendResult> {
  const key = `demo:dayNotices:${eventKey}:${day}`;
  const last = new Map(Object.entries((await getMeta<Record<string, string>>(key)) ?? {}));
  const rows = (await db.days.where("eventKey").equals(eventKey).filter((d) => d.day === day && !d.deletedAt).toArray()).map(
    (r) => ({ memberId: r.memberId, signature: daySignature({ role: r.role, by, note: r.note }) }),
  );
  const targets = sendTargets(rows, last, force);
  for (const t of targets) last.set(t.memberId, t.signature);
  await setMeta(key, Object.fromEntries(last));
  return { sent: 0, appOnly: targets.length, unchanged: rows.length - targets.length, failed: 0 };
}
