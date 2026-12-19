"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Station } from "@/game/types";
import { useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { outstanding, played, sortMatches, stationLabel, teamName } from "@/lib/schedule";
import { game } from "@/game";
import { applyCorrections } from "@/lib/stats";
import { useEventRecords } from "@/lib/use-stats";
import { OUR_TEAM, shortNames, useAssignments, useMembers } from "./data";
import { coverage, type CoverageCell } from "./coverage";
import { GridCell, MatchGrid, type CellTone } from "./MatchGrid";
import { Card, Chip, Sheet } from "./ui";

const TONE: Record<CoverageCell["state"], CellTone> = { reported: "filled", doubled: "good", "no-show": "muted", missing: "bad" };

function useCoverage() {
  const { eventKey, bundle } = useCurrentEvent();
  const records = useEventRecords(eventKey);
  const assignments = useAssignments(eventKey);
  return useMemo(() => {
    if (!bundle || !records || !assignments) return null;
    const playedMatches = sortMatches(bundle.matches).filter(played);
    const effective = applyCorrections(
      records.reports.filter((r) => r.game === game.key),
      records.corrections,
    );
    const waiting = new Set(outstanding(assignments, effective));
    const delivery = sortMatches(bundle.matches).flatMap((m) =>
      assignments
        .filter((a) => a.matchKey === m.key)
        .map((a) => ({
          ...a,
          status: !waiting.has(a) ? "Received" : played(m) || effective.some((r) => r.matchKey === m.key) ? "Check" : "Upcoming",
        })),
    );
    const latest = new Map<string, number>();
    for (const r of effective) latest.set(r.scoutId, Math.max(latest.get(r.scoutId) ?? 0, r.submittedAt ?? 0));
    return { ...coverage(playedMatches, effective, assignments), playedMatches, delivery, latest };
  }, [bundle, records, assignments]);
}

/** Played matches × stations: reported, missing, doubled, no-show. */
export function CoverageSection() {
  const { eventKey, bundle } = useCurrentEvent();
  const members = useMembers();
  const cov = useCoverage();
  const [gapsOnly, setGapsOnly] = useState(false);
  const [open, setOpen] = useState<CoverageCell | null>(null);
  const names = useMemo(() => shortNames(members ?? []), [members]);
  const fullName = (id: string) => members?.find((m) => m.id === id)?.name ?? "Someone";

  if (!eventKey || !bundle) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">Choose and download the event first.</p>
      </Card>
    );
  }
  if (!cov) return null;
  const received = cov.delivery.filter((a) => a.status === "Received").length;
  const check = cov.delivery.filter((a) => a.status === "Check").length;
  const panel = (
    <Card>
      <h2 className="font-bold">Report delivery</h2>
      <p className="mt-1 text-sm">
        {received} received · {check} to check · {cov.delivery.length - received - check} upcoming
      </p>
      <p className="my-2 text-sm text-ink-2">
        Received means on this device. A missing report may still be offline. Ask for a QR handoff before assigning a replay.
      </p>
      <details>
        <summary className="cursor-pointer py-2 font-semibold">Last submission by scout</summary>
        <p className="text-sm text-ink-2">Times come from submitted reports. Live device status is unknown.</p>
        {[...new Set(cov.delivery.map((a) => a.scoutId))].map((id) => (
          <p key={id} className="py-1 text-sm">
            {fullName(id)} · {cov.latest.has(id) ? new Date(cov.latest.get(id)!).toLocaleString() : "Unknown"}
          </p>
        ))}
      </details>
      <details>
        <summary className="cursor-pointer py-2 font-semibold">All assignments</summary>
        <ul className="max-h-80 divide-y divide-line overflow-y-auto">
          {cov.delivery.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span>
                {matchLabel(a.matchKey)} · {stationLabel(a.station)} · {fullName(a.scoutId)}
              </span>
              <strong className={a.status === "Check" ? "text-warn-ink" : ""}>{a.status}</strong>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
  if (!cov.rows.length) return panel;

  const { totals, missed } = cov;
  const rows = [...cov.rows].reverse().filter((r) => !gapsOnly || r.cells.some((c) => c.state === "missing"));
  const ours = new Set(
    cov.playedMatches.filter((m) => cov.rows.find((r) => r.matchKey === m.key)?.cells.some((c) => c.team === OUR_TEAM)).map((m) => m.key),
  );
  const missedList = [...missed.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <div className="space-y-4">
      {panel}
      <Card>
        <p className="tabular text-[22px] leading-7 font-medium">
          {totals.covered} of {totals.robots} robots
        </p>
        <p className="tabular mt-1 text-[14px] text-ink-2">
          {totals.missing} missing · {totals.doubled} doubled · {totals.noShow} no-{totals.noShow === 1 ? "show" : "shows"} · newest first
        </p>
        {missedList.length > 0 && (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-[13px] text-ink-3">Assigned reports missing from this device</p>
            <ul className="mt-2 space-y-1">
              {missedList.map(([id, keys]) => (
                <li key={id} className="tabular text-[14px]">
                  <span className="font-medium">{fullName(id)}</span>{" "}
                  <span className="text-ink-2">
                    {keys.length} · {keys.slice(-5).map(matchLabel).join(", ")}
                    {keys.length > 5 ? " and earlier" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-4">
          <Chip on={gapsOnly} onClick={() => setGapsOnly((v) => !v)}>
            Only matches with gaps
          </Chip>
        </div>
      </Card>

      {rows.length ? (
        <MatchGrid
          rows={rows.map((r) => ({ matchKey: r.matchKey, ours: ours.has(r.matchKey) }))}
          cell={(matchKey, station: Station) => {
            const c = cov.rows.find((r) => r.matchKey === matchKey)!.cells.find((x) => x.station === station)!;
            const line =
              c.state === "missing"
                ? "Missing"
                : c.state === "no-show"
                  ? "No-show"
                  : (names.get(c.reports[0].scoutId) ?? c.reports[0].scoutName.split(" ")[0]);
            return (
              <GridCell
                station={station}
                team={c.team}
                ours={c.team === OUR_TEAM}
                tone={TONE[c.state]}
                line={line}
                badge={c.reports.length > 1 ? c.reports.length : undefined}
                label={`${matchLabel(matchKey)} ${stationLabel(station)}: ${c.state}`}
                onClick={() => setOpen(c)}
              />
            );
          }}
        />
      ) : (
        <p className="text-[15px] text-ink-2">No gaps. Every played robot has a report.</p>
      )}

      <Sheet
        open={open != null}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open ? `${matchLabel(open.matchKey)} · ${stationLabel(open.station)}${open.team != null ? ` · ${open.team}` : ""}` : ""}
        description={open?.team != null ? teamName(bundle, open.team) || undefined : undefined}
      >
        {open && <CellDetail cell={open} name={fullName} />}
      </Sheet>
    </div>
  );
}

function CellDetail({ cell, name }: { cell: CoverageCell; name: (id: string) => string }) {
  const reports = [...cell.reports, ...cell.discarded];
  return (
    <div className="space-y-5 pt-1">
      <div>
        <p className="text-[13px] text-ink-3">Reports</p>
        {reports.length ? (
          <ul className="-mx-5 mt-1 divide-y divide-line border-y border-line">
            {reports.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/lead?tab=review&report=${encodeURIComponent(r.id)}`}
                  className="flex min-h-14 items-center gap-3 px-5 py-2 transition-colors hover:bg-raised"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px]">{r.scoutName}</span>
                    <span className="block text-[13px] text-ink-3">
                      {r.discarded ? "Thrown out" : r.noShow ? "Marked no-show" : "Counted"}
                    </span>
                  </span>
                  <ChevronRight className="size-[18px] text-ink-3" strokeWidth={1.5} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[15px]">Nobody turned one in.</p>
        )}
      </div>
      <div>
        <p className="text-[13px] text-ink-3">Assigned</p>
        {cell.assigned.length ? (
          <ul className="mt-1 space-y-1">
            {cell.assigned.map((id) => (
              <li key={id} className="text-[15px]">
                {name(id)}
                {cell.missedBy.includes(id) && <span className="text-bad-ink"> · turned in nothing this match</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[15px]">Nobody was assigned.</p>
        )}
      </div>
    </div>
  );
}

/** One line for the tool list. */
export function CoverageSummary() {
  const cov = useCoverage();
  if (!cov) return null;
  if (!cov.rows.length) return <>No matches played yet</>;
  return (
    <>
      {cov.totals.covered} of {cov.totals.robots} robots · {cov.totals.missing} missing
    </>
  );
}
