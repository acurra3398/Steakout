"use client";

import { useState } from "react";
import { QrScanner, type ScanResult } from "@/components/qr/QrScanner";
import { Screen } from "@/components/shell/AppShell";
import { matchLabel } from "@/lib/format";
import { importRecords } from "@/lib/qr/merge";
import { useMember } from "@/lib/session";
import { compatibleReport } from "@/lib/schedule";
import { game } from "@/game";
import { useCurrentEvent } from "@/lib/event";
import { requestSync } from "@/lib/sync";

interface Line {
  key: string;
  text: string;
  outcome: string;
}

function describe(item: ScanResult["records"][number]): string {
  const r = item.record as Record<string, unknown>;
  switch (item.table) {
    case "reports":
      return `${matchLabel(String(r.matchKey))} · ${r.team} · from ${r.scoutName}`;
    case "pit":
      return `Pit · ${r.team} · from ${r.scoutName}`;
    case "notes":
      return `Note${r.team ? ` on ${r.team}` : ""} · from ${r.authorName}`;
    default:
      return item.table;
  }
}

export function ScanClient() {
  const { isLead } = useMember();
  const { eventKey } = useCurrentEvent();
  const [lines, setLines] = useState<Line[]>([]);

  async function onRecords({ records, rejected }: ScanResult) {
    if (!eventKey) throw new Error("Select an event before scanning");
    const incompatible = records.filter(
      ({ table, record }) =>
        record.eventKey !== eventKey || (table === "reports" && (record.submittedAt == null || !compatibleReport(record, eventKey, game))),
    );
    records = records.filter((item) => !incompatible.includes(item));
    const result = await importRecords(records);
    const added: Line[] = records.map((item, i) => ({
      key: `${item.record.id}-${Date.now()}`,
      text: describe(item),
      outcome: { added: "added", updated: "updated", unchanged: "already had it" }[result.outcomes[i].outcome],
    }));
    const bad: Line[] = rejected.map((r, i) => ({
      key: `bad-${Date.now()}-${i}`,
      text: `${r.table} couldn't be read`,
      outcome: r.reason,
    }));
    for (const item of incompatible)
      bad.push({ key: item.record.id + Date.now(), text: describe(item), outcome: "Wrong event, game or match" });
    setLines((l) => [...added, ...bad, ...l].slice(0, 50));
    requestSync(0);
    return bad.length;
  }

  if (!isLead) {
    return (
      <Screen title="Scan codes">
        <p className="text-[15px] text-ink-2">Only head scouts scan codes. Show yours from More instead.</p>
      </Screen>
    );
  }

  return (
    <Screen title="Scan codes">
      <p className="mb-4 text-[14px] text-ink-2">
        For scouts with no signal. Scanned reports save here and go to the team once this device is online.
      </p>
      {eventKey ? <QrScanner key={eventKey} onRecords={onRecords} /> : <p>Select an event first.</p>}
      {lines.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
              <span className="tabular min-w-0 truncate">{l.text}</span>
              <span className="shrink-0 text-ink-3">{l.outcome}</span>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
