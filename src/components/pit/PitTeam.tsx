"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FormFieldInput } from "@/components/forms/FormFieldInput";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import { db } from "@/lib/db";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { Member } from "@/lib/model";
import { latestPit } from "@/lib/stats";
import { save } from "@/lib/sync";
import type { EventBundle } from "@/lib/tba/types";
import { usePits } from "@/lib/nexus/use-pits";
import { Card, CardTitle, PitAddress } from "./parts";
import { answeredCount, cleanFields, OUR_TEAM, pitReportId, sectionsOf } from "./pit";
import { PitPhotos } from "./PitPhotos";

interface Pending {
  eventKey: string;
  team: number;
  scoutId: string;
  scoutName: string;
  fields: Record<string, unknown>;
}

/** Saves the answers as this scout's own pit report for the team. The newest report counts. */
async function savePit(p: Pending) {
  const id = pitReportId(p.eventKey, p.team, p.scoutId);
  const mine = await db.pit.get(id);
  await save("pit", {
    id,
    eventKey: p.eventKey,
    team: p.team,
    scoutId: p.scoutId,
    scoutName: p.scoutName,
    fields: cleanFields(p.fields),
    createdAt: mine?.createdAt ?? Date.now(),
    deletedAt: null,
  });
}

const SAVE_DELAY = 600;
const sections = sectionsOf(game.pit);

/** The pit form for one team. Answers save as you go; anyone can edit later, and the newest save counts. */
export function PitTeam({
  eventKey,
  bundle,
  team,
  member,
  isLead,
}: {
  eventKey: string;
  bundle: EventBundle;
  team: number;
  member: Member;
  isLead: boolean;
}) {
  const now = useNow();
  const pitAddress = usePits(eventKey, { refresh: true }).get(team);
  const reports = useLiveQuery(() => db.pit.where("eventKey").equals(eventKey).toArray(), [eventKey]);
  const latestByTeam = useMemo(() => (reports ? latestPit(reports) : null), [reports]);
  const latest = latestByTeam ? (latestByTeam.get(team) ?? null) : undefined;

  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    try {
      await savePit(p);
    } catch {
      toast.error("Couldn't save on this phone. Check storage space and try again");
    } finally {
      if (!pending.current) setSaving(false);
    }
  }, []);

  // Leaving the page saves whatever is still waiting.
  useEffect(() => () => void flush(), [flush]);

  function change(id: string, v: unknown) {
    const next = { ...(draft ?? latest?.fields ?? {}), [id]: v };
    setDraft(next);
    setSaving(true);
    pending.current = { eventKey, team, scoutId: member.id, scoutName: member.name, fields: next };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY);
  }

  const order = useMemo(
    () => bundle.teams.map((t) => t.team_number).filter((n) => n !== OUR_TEAM).sort((a, b) => a - b),
    [bundle.teams],
  );

  if (latest === undefined || !latestByTeam) return null;

  const values = draft ?? latest?.fields ?? {};
  const answered = answeredCount(game.pit, values);
  // The next team after this one that nobody has done yet, wrapping around.
  const at = order.indexOf(team);
  const nextTeam = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))].find(
    (n) => n !== team && !latestByTeam.has(n),
  );
  const nextName = nextTeam ? bundle.teams.find((t) => t.team_number === nextTeam)?.nickname : null;

  let status: string;
  if (saving) status = "Saving on this phone";
  else if (latest) {
    const who = latest.scoutId === member.id ? "you" : latest.scoutName;
    status = `Saved by ${who} ${relTime(latest.updatedAt, now)} · ${answered} of ${game.pit.length} answered`;
  } else status = "Nobody has done this team yet. Answers save as you go";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {pitAddress && <PitAddress pit={pitAddress} className="h-7 px-3 text-[13px]" />}
          <p className="tabular text-[13px] text-ink-3" aria-live="polite">
            {status}
          </p>
        </div>
        <Link href={`/team?n=${team}`} className="inline-flex h-11 items-center text-[14px] text-ink-2 underline-offset-4 hover:underline">
          Team page
        </Link>
      </div>
      {!bundle.teams.some((t) => t.team_number === team) && (
        <p className="rounded-[12px] bg-warn-soft px-3 py-2 text-[14px] text-warn-ink">
          {team} isn&rsquo;t on this event&rsquo;s team list. Check the number.
        </p>
      )}

      <PitPhotos eventKey={eventKey} team={team} member={member} isLead={isLead} />

      {sections.map((s) => (
        <Card key={s.title}>
          <CardTitle>{s.title}</CardTitle>
          <div className="mt-4 space-y-6">
            {s.fields.map((f) => (
              <FormFieldInput key={f.id} field={f} value={values[f.id] ?? null} onChange={(v) => change(f.id, v)} />
            ))}
          </div>
        </Card>
      ))}

      <div className="grid gap-2 pt-2 sm:grid-cols-2">
        {nextTeam != null && (
          <Button asChild size="xl" className="sm:order-2">
            <Link href={`/pit?n=${nextTeam}`} onClick={() => void flush()}>
              <span className="truncate">
                Next: <span className="tabular font-mono">{nextTeam}</span>
                {nextName && <span className="font-normal text-white/70"> {nextName}</span>}
              </span>
            </Link>
          </Button>
        )}
        <Button asChild size="xl" variant="secondary">
          <Link href="/pit" onClick={() => void flush()}>
            All teams
          </Link>
        </Button>
      </div>
    </div>
  );
}
