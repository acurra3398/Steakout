"use client";

import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useMemo, useState } from "react";
import { game } from "@/game";
import { useEventKey } from "@/lib/event";
import { matchLabel, pct } from "@/lib/format";
import { usePref } from "@/lib/prefs";
import { stationLabel } from "@/lib/schedule";
import { useEventRecords, useEventStats } from "@/lib/use-stats";
import { reviewItems, type ReviewItem } from "./review";
import { Card, CardTitle, TextButton } from "./ui";

/** Report ids the head scout marked "Looks right" on this phone. */
export function useLooked() {
  return usePref<string[]>("lead:looked", []);
}

/** Everything the review screens need, computed once per change. */
export function useReview() {
  const eventKey = useEventKey();
  const stats = useEventStats();
  const records = useEventRecords(eventKey);
  const items = useMemo(
    () =>
      stats && records
        ? reviewItems({ game, reports: stats.reports, teams: stats.teams, tba: stats.tba, notes: records.notes })
        : null,
    [stats, records],
  );
  return { eventKey, stats, records, items };
}

const reviewHref = (q: Record<string, string | null | undefined>) => {
  const p = new URLSearchParams({ tab: "review" });
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  return `/lead?${p.toString()}`;
};

function ItemRow({ item, scout }: { item: ReviewItem; scout: string | null }) {
  const r = item.report;
  return (
    <li>
      <Link href={reviewHref({ report: r.id, scout })} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-area-soft/50">
        <span className="min-w-0 flex-1">
          <span className="tabular block text-[15px]">
            <span className="font-mono font-semibold">{matchLabel(r.matchKey)}</span> · <span className="figure">{r.team}</span>{" "}
            <span className={cn("font-semibold", r.station.startsWith("red") ? "text-red-ink" : "text-blue-ink")}>{stationLabel(r.station)}</span>
            <span className="text-ink-3"> · {r.scoutName}</span>
          </span>
          <span className="block text-[13px] font-medium text-orange-ink">
            {item.reasons[0].text}
            {item.reasons.length > 1 && <span className="text-ink-3"> · {item.reasons.length - 1} more</span>}
          </span>
          {item.corrected && (
            <span className="block text-[13px] text-ink-3">
              {r.discarded ? "Thrown out" : r.flagged ? "Flagged" : "Corrected"} by {r.corrections[0]?.byName ?? "a head scout"}
            </span>
          )}
        </span>
        <ChevronRight className="size-5 shrink-0 text-area" strokeWidth={2} />
      </Link>
    </li>
  );
}

function Group({
  title,
  items,
  scout,
  start = 30,
  collapsed,
  note,
}: {
  title: string;
  items: ReviewItem[];
  scout: string | null;
  start?: number;
  collapsed?: boolean;
  note?: string;
}) {
  const [open, setOpen] = useState(!collapsed);
  const [limit, setLimit] = useState(start);
  if (!items.length) return null;
  return (
    <Card className="p-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-3 text-left"
      >
        <span>
          <span className="block text-[17px] font-medium">{title}</span>
          {note && <span className="block text-[13px] text-ink-3">{note}</span>}
        </span>
        <span className="tabular shrink-0 text-[13px] text-ink-3">
          {items.length} · {open ? "hide" : "show"}
        </span>
      </button>
      {open && (
        <>
          <ul className="divide-y divide-line border-t border-line">
            {items.slice(0, limit).map((i) => (
              <ItemRow key={i.report.id} item={i} scout={scout} />
            ))}
          </ul>
          {items.length > limit && (
            <div className="border-t border-line px-2">
              <TextButton onClick={() => setLimit((l) => l + 30)}>Show {Math.min(30, items.length - limit)} more</TextButton>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/** Reports worth a look, and how each scout lines up with TBA. */
export function ReviewSection({ scout }: { scout: string | null }) {
  const { eventKey, stats, items } = useReview();
  const [looked] = useLooked();

  if (!eventKey) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">Choose the event first.</p>
      </Card>
    );
  }
  if (stats === null) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">Download the event first. Checks need its schedule and results.</p>
      </Card>
    );
  }
  if (!stats || !items) return null;

  const seen = new Set(looked);
  const mine = scout ? items.filter((i) => i.report.scoutId === scout) : items;
  const dealt = mine.filter((i) => i.corrected || seen.has(i.report.id));
  const rest = mine.filter((i) => !i.corrected && !seen.has(i.report.id));
  const worth = rest.filter((i) => i.severity >= 2);
  const allianceOnly = rest.filter((i) => i.severity < 2);
  const scoutName = scout ? (stats.reports.find((r) => r.scoutId === scout)?.scoutName ?? "This scout") : null;

  const open = new Map<string, number>();
  for (const i of items) if (!i.corrected && !seen.has(i.report.id) && i.severity >= 2) open.set(i.report.scoutId, (open.get(i.report.scoutId) ?? 0) + 1);
  const reportsBy = new Map<string, number>();
  for (const r of stats.reports) if (!r.discarded) reportsBy.set(r.scoutId, (reportsBy.get(r.scoutId) ?? 0) + 1);
  const accuracy = [...stats.scoutAccuracy].sort((a, b) => (a.rate ?? 2) - (b.rate ?? 2) || a.scoutName.localeCompare(b.scoutName));

  return (
    <div className="space-y-4">
      {scout && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px]">
            Only <span className="font-medium">{scoutName}</span>&rsquo;s reports
          </p>
          <Link href={reviewHref({})} className="flex h-11 items-center px-2 text-[14px] text-ink-2 underline underline-offset-4">
            Show everyone
          </Link>
        </div>
      )}

      {worth.length === 0 && (
        <Card>
          <p className="text-[15px]">Nothing needs a look right now.</p>
          <p className="mt-1 text-[14px] text-ink-2">
            Reports land here when TBA disagrees with a scout, two scouts disagree, the team isn&rsquo;t in the match, or a scout
            reports their own mistake.
          </p>
        </Card>
      )}
      <Group title="Worth a look" items={worth} scout={scout} />
      <Group
        title="Alliance totals off"
        note="The three robots' scouted total is far from TBA's. Any of the three could be off."
        items={allianceOnly}
        scout={scout}
        collapsed
      />
      <Group title="Dealt with" note="Corrected, thrown out, or marked as looking right on this phone." items={dealt} scout={scout} collapsed />

      {!scout && (
        <Card className="p-0">
          <div className="px-5 pt-5 pb-3">
            <CardTitle>Scouts against TBA</CardTitle>
            <p className="mt-1 text-[14px] text-ink-2">Per-robot checks TBA can confirm, like climbs. Tap a scout to see their reports.</p>
          </div>
          {accuracy.length ? (
            <ul className="divide-y divide-line border-t border-line">
              {accuracy.map((a) => (
                <li key={a.scoutId}>
                  <Link href={reviewHref({ scout: a.scoutId })} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-area-soft/50">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px]">{a.scoutName}</span>
                      <span className="tabular block text-[13px] text-ink-2">
                        Matches TBA {a.agreed} of {a.checks} · {reportsBy.get(a.scoutId) ?? 0} reports
                        {open.get(a.scoutId) ? ` · ${open.get(a.scoutId)} to look at` : ""}
                      </span>
                      <span className="tabular block text-[13px] text-ink-3">
                        {a.allianceChecks > 0 ? `Alliance total off ${a.allianceOff} of ${a.allianceChecks}` : "No alliance totals yet"}
                      </span>
                    </span>
                    <span className="tabular shrink-0 font-mono text-[17px]">{pct(a.rate)}</span>
                    <ChevronRight className="size-5 shrink-0 text-area" strokeWidth={2} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-line px-5 py-4 text-[14px] text-ink-3">No checks yet. They start once TBA posts score breakdowns.</p>
          )}
        </Card>
      )}
    </div>
  );
}

/** One line for the tool list. */
export function ReviewSummary() {
  const { items } = useReview();
  const [looked] = useLooked();
  if (!items) return null;
  const seen = new Set(looked);
  const n = items.filter((i) => !i.corrected && !seen.has(i.report.id) && i.severity >= 2).length;
  return <>{n ? `${n} ${n === 1 ? "report" : "reports"} worth a look` : "Nothing to look at"}</>;
}
