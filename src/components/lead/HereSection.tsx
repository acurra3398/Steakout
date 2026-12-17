"use client";

import { useState } from "react";
import { useEventKey } from "@/lib/event";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { checkinId, type Checkin } from "@/lib/model";
import { save } from "@/lib/sync";
import { hereToday, sameDay, saveMany, useCheckins, useMembers } from "./data";
import { Card, CardTitle, OnOff, TextButton } from "./ui";

/** Save one check-in. Works offline; it syncs when there's internet. */
export async function checkIn(eventKey: string, scoutId: string, present: boolean) {
  await save("checkins", { id: checkinId(eventKey, scoutId), eventKey, scoutId, present, deletedAt: null } satisfies Omit<Checkin, "updatedAt">);
}

/** Who's here today. Scouts check in from Home; a head scout can check anyone in or out. */
export function HereSection() {
  const eventKey = useEventKey();
  const members = useMembers();
  const checkins = useCheckins(eventKey);
  const now = useNow();
  const [busy, setBusy] = useState(false);

  if (!eventKey) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">Choose the event first. Check-ins belong to an event.</p>
      </Card>
    );
  }

  const active = (members ?? []).filter((m) => !m.removedAt);
  const byScout = new Map((checkins ?? []).map((c) => [c.scoutId, c]));
  const isHere = (id: string) => hereToday(byScout.get(id), now);
  const here = active.filter((m) => isHere(m.id));
  const sorted = [...active].sort((a, b) => Number(isHere(b.id)) - Number(isHere(a.id)) || a.name.localeCompare(b.name));

  async function everyone(present: boolean) {
    if (!eventKey) return;
    setBusy(true);
    try {
      await saveMany(
        "checkins",
        active
          .filter((m) => isHere(m.id) !== present)
          .map((m) => ({ id: checkinId(eventKey, m.id), eventKey, scoutId: m.id, present, deletedAt: null })),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-0">
        <div className="px-5 pt-5 pb-3">
          <CardTitle aside={`${here.length} of ${active.length} here`}>Here today</CardTitle>
          <p className="mt-1 text-[14px] text-ink-2">
            Scouts tap &ldquo;I&rsquo;m here today&rdquo; on Home. Auto-fill uses whoever is checked in. Check-ins reset each day.
          </p>
        </div>
        <ul className="divide-y divide-line border-t border-line">
          {sorted.map((m) => {
            const c = byScout.get(m.id);
            const on = isHere(m.id);
            return (
              <li key={m.id} className="flex min-h-16 items-center gap-3 px-5 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{m.name}</span>
                  <span className="tabular block text-[13px] text-ink-3">
                    {on ? `Checked in ${relTime(c!.updatedAt, now)}` : c && !c.present && sameDay(c.updatedAt, now) ? `Left ${relTime(c.updatedAt, now)}` : "Not checked in"}
                  </span>
                </span>
                <OnOff on={on} label={`${m.name}: ${on ? "here" : "not here"}`} onClick={() => void checkIn(eventKey, m.id, !on)}>
                  {on ? "Here" : "Not here"}
                </OnOff>
              </li>
            );
          })}
        </ul>
      </Card>
      <div className="flex flex-wrap gap-2">
        <TextButton disabled={busy || here.length === active.length} onClick={() => void everyone(true)}>
          Check everyone in
        </TextButton>
        <TextButton disabled={busy || here.length === 0} onClick={() => void everyone(false)}>
          Check everyone out
        </TextButton>
      </div>
    </div>
  );
}

/** One line for the tool list. */
export function HereSummary() {
  const eventKey = useEventKey();
  const members = useMembers();
  const checkins = useCheckins(eventKey);
  const now = useNow();
  if (!members || !checkins) return null;
  if (!eventKey) return <>Choose the event first</>;
  const active = members.filter((m) => !m.removedAt);
  const n = active.filter((m) => hereToday(checkins.find((c) => c.scoutId === m.id), now)).length;
  return <>{n ? `${n} of ${active.length} checked in` : "Nobody checked in yet"}</>;
}
