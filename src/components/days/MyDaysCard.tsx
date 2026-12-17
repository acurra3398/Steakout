"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Card, CardTitle } from "@/components/lead/ui";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL } from "@/lib/days/plan";
import { isDemo } from "@/lib/demo";
import { useEventKey } from "@/lib/event";
import { acknowledgeDays, useMyDays, type MyDay } from "@/lib/roster";
import { useMember } from "@/lib/session";
import { cn } from "@/lib/utils";

function dayLine(d: MyDay): string {
  const role = ROLE_LABEL[d.role].toLowerCase();
  if (!d.by || d.role === "off") return role;
  return `${role} · ${d.role === "match" ? "in the stands" : "at the pits"} by ${d.by}`;
}

/**
 * Home: "Saturday: scouting matches", "Sunday: off", with "Got it" so the head
 * scout knows you saw it. From Dexie, so it shows with no signal.
 */
export function MyDaysCard() {
  const { member } = useMember();
  const eventKey = useEventKey();
  const days = useMyDays();
  const [saving, setSaving] = useState(false);

  // The demo event is in the past; show its plan anyway.
  const shown = (days ?? []).filter((d) => !d.past || isDemo());
  if (!eventKey || !shown.length) return null;
  const unseen = shown.filter((d) => !d.seen);
  // Once everything is seen, keep just the next day as a reminder.
  const list = unseen.length ? shown : shown.slice(0, 1);

  async function gotIt() {
    if (!eventKey) return;
    setSaving(true);
    try {
      await acknowledgeDays(
        eventKey,
        member.id,
        unseen.map((d) => ({ day: d.day, role: d.role })),
      );
    } catch {
      toast.error("Couldn't save that. Try again");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardTitle aside={unseen.length ? undefined : "Seen"}>Your scouting days</CardTitle>
      <ul className="mt-2 divide-y divide-line">
        {list.map((d) => (
          <li key={d.day} className="py-2.5">
            <p className="text-[15px]">
              <span className="font-medium">{d.name}:</span>{" "}
              <span className={cn(d.role === "off" && "text-ink-2")}>{dayLine(d)}</span>
            </p>
            {d.note && <p className="mt-0.5 text-[13px] text-ink-2">{d.note}</p>}
          </li>
        ))}
      </ul>
      {unseen.length > 0 && (
        <Button size="lg" className="mt-3" disabled={saving} onClick={() => void gotIt()}>
          Got it
        </Button>
      )}
    </Card>
  );
}
