"use client";

import { useState } from "react";
import { useCurrentEvent } from "@/lib/event";
import { checkinId } from "@/lib/model";
import { save } from "@/lib/sync";
import { useMember } from "@/lib/session";
import { useCheckins, useMembers, useOnline } from "./data";
import { PersonSheet } from "./PeopleSection";
import { Card, CardTitle, selectClass } from "./ui";

export function HereSection() {
  const { eventKey } = useCurrentEvent();
  const { member } = useMember();
  const members = useMembers();
  const rows = useCheckins(eventKey);
  const [editing, setEditing] = useState<string | null>(null);
  const online = useOnline();

  if (!eventKey) return <Card>Choose and download an event first.</Card>;
  if (!members || !rows) return null;
  const active = members.filter((m) => !m.removedAt);
  const person = active.find((m) => m.id === editing) ?? null;
  const leads = active.filter((m) => m.role === "lead");
  const assigned = new Set(rows.filter((r) => r.present).map((r) => r.scoutId));

  return (
    <Card className="p-0">
      <div className="px-4 py-4">
        <CardTitle aside={`${active.filter((m) => assigned.has(m.id)).length} scouting`}>Event roster</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Choose match scouts before the event. Auto-fill uses this roster until you change it.
        </p>
        <p className="mt-3 text-[14px] font-semibold">Head scouts</p>
        <p className="text-[14px] text-ink-2">{leads.map((m) => m.name).join(", ")}</p>
        <p className="mt-1 text-[13px] text-ink-3">Tap a name to change team-wide head scout access.</p>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {active.map((m) => (
          <li key={m.id} className="flex min-h-16 items-center gap-2 px-4 py-2">
            <button type="button" className="min-h-11 min-w-0 flex-1 text-left font-semibold wrap-anywhere text-brand-ink" onClick={() => setEditing(m.id)}>
              {m.name}
              {m.role === "lead" && <span className="block text-[12px] text-gold-ink">Head scout</span>}
            </button>
            <select
              aria-label={`Event duty for ${m.name}`}
              className={`${selectClass} max-w-36`}
              value={assigned.has(m.id) ? "match" : "off"}
              onChange={(e) => void save("checkins", {
                id: checkinId(eventKey, m.id), eventKey, scoutId: m.id,
                present: e.target.value === "match", deletedAt: null,
              })}
            >
              <option value="match">Match scout</option>
              <option value="off">Off duty</option>
            </select>
          </li>
        ))}
      </ul>
      <PersonSheet person={person} isMe={person?.id === member.id} online={online} onClose={() => setEditing(null)} />
    </Card>
  );
}

export function HereSummary() {
  const { eventKey } = useCurrentEvent();
  const members = useMembers();
  const rows = useCheckins(eventKey);
  if (!eventKey) return <>Choose the event first</>;
  if (!members || !rows) return null;
  const assigned = new Set(rows.filter((r) => r.present).map((r) => r.scoutId));
  const active = members.filter((m) => !m.removedAt);
  return <>{active.filter((m) => assigned.has(m.id)).length} scouting · {active.filter((m) => m.role === "lead").length} leading</>;
}
