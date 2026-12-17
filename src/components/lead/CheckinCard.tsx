"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { useNow } from "@/lib/hooks";
import { checkinId } from "@/lib/model";
import { useMember } from "@/lib/session";
import { hereToday } from "./data";
import { checkIn } from "./HereSection";
import { Card, TextButton } from "./ui";

/**
 * "I'm here today" on Home, so the head scout knows who can scout. Works
 * offline: the check-in syncs when there's internet.
 *
 * Put `place="top"` above the next-match card and `place="bottom"` at the end:
 * the top one asks until you check in, the bottom one shows once you have.
 */
export function CheckinCard({ eventKey, place }: { eventKey: string; place: "top" | "bottom" }) {
  const { member } = useMember();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const checkin = useLiveQuery(async () => (await db.checkins.get(checkinId(eventKey, member.id))) ?? null, [eventKey, member.id]);
  const here = hereToday(checkin ?? undefined, now);

  async function set(present: boolean) {
    setBusy(true);
    try {
      await checkIn(eventKey, member.id, present);
    } finally {
      setBusy(false);
    }
  }

  if (checkin === undefined) return null; // still loading
  if (place === "top") {
    if (here) return null;
    return (
      <Card>
        <h2 className="text-[17px] font-medium">Scouting today?</h2>
        <p className="mt-1 text-[14px] text-ink-2">Check in so the head scout knows you can take matches.</p>
        <Button size="xl" className="mt-4 w-full" disabled={busy} onClick={() => void set(true)}>
          I&rsquo;m here today
        </Button>
      </Card>
    );
  }

  if (!here) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <p className="text-[14px] text-ink-2">You&rsquo;re checked in for today.</p>
      <TextButton disabled={busy} onClick={() => void set(false)}>
        Leaving
      </TextButton>
    </div>
  );
}
