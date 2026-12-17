"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { game } from "@/game";
import { db } from "@/lib/db";
import { NexusLink } from "@/components/nexus/parts";
import { useSettings } from "@/lib/event";
import { comparePits } from "@/lib/nexus/pits";
import { nexusKeyFor } from "@/lib/nexus/pits-client";
import { usePits } from "@/lib/nexus/use-pits";
import type { EventBundle } from "@/lib/tba/types";
import { latestPit } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { answeredCount, matchesSearch, OUR_TEAM } from "./pit";
import { Chips, PitAddress, plural, Progress, SearchBox } from "./parts";

type Filter = "all" | "todo" | "done";
type Sort = "number" | "pit";

/** Every team at the event with its pit status: done or not, by whom, how much, how many photos. */
export function PitList({ eventKey, bundle }: { eventKey: string; bundle: EventBundle }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("number");
  const pits = usePits(eventKey, { refresh: true });
  const settings = useSettings();

  const pit = useLiveQuery(async () => latestPit(await db.pit.where("eventKey").equals(eventKey).toArray()), [eventKey]);
  const photoCounts = useLiveQuery(async () => {
    const counts = new Map<number, number>();
    for (const p of await db.photos.where("eventKey").equals(eventKey).toArray()) {
      if (!p.deletedAt) counts.set(p.team, (counts.get(p.team) ?? 0) + 1);
    }
    return counts;
  }, [eventKey]);

  const teams = useMemo(
    () => bundle.teams.filter((t) => t.team_number !== OUR_TEAM).sort((a, b) => a.team_number - b.team_number),
    [bundle.teams],
  );

  if (!pit || !photoCounts) return null;

  const done = teams.filter((t) => pit.has(t.team_number)).length;
  const hasPits = pits.size > 0;
  const bySort = sort === "pit" && hasPits;
  // "A12" or "a1" finds a pit; anything else searches number and name.
  const pitQuery = query.trim().toLowerCase();
  const shown = teams
    .filter(
      (t) =>
        (matchesSearch(t, query) || (!!pitQuery && pits.get(t.team_number)?.toLowerCase().startsWith(pitQuery))) &&
        (filter === "all" || (filter === "done") === pit.has(t.team_number)),
    )
    .sort((a, b) => (bySort ? comparePits(pits.get(a.team_number), pits.get(b.team_number)) : 0) || a.team_number - b.team_number);

  return (
    <div className="space-y-4">
      <div>
        <p className="tabular text-[15px]">
          {done} of {teams.length} teams done
        </p>
        <Progress value={done} max={teams.length} className="mt-2" />
      </div>

      <SearchBox value={query} onChange={setQuery} placeholder={hasPits ? "Team, name or pit" : "Team number or name"} label="Find a team" />
      <Chips
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: `All ${teams.length}` },
          { value: "todo", label: `To do ${teams.length - done}` },
          { value: "done", label: `Done ${done}` },
        ]}
      />
      {hasPits && (
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-ink-3">
            Pits from <NexusLink eventKey={nexusKeyFor(eventKey, settings)} />
          </p>
          <div className="w-52 shrink-0">
            <Chips
              value={sort}
              onChange={setSort}
              options={[
                { value: "number", label: "By number" },
                { value: "pit", label: "By pit" },
              ]}
            />
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-ink-2">
          {query ? "No team matches that." : filter === "todo" ? "Every team is done." : "Nothing here yet."}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
          {shown.map((t) => {
            const report = pit.get(t.team_number);
            const photos = photoCounts.get(t.team_number) ?? 0;
            const meta = report
              ? [report.scoutName, `${answeredCount(game.pit, report.fields)} of ${game.pit.length}`, photos ? plural(photos, "photo") : null]
              : ["Not yet", photos ? plural(photos, "photo") : null];
            return (
              <li key={t.team_number}>
                <Link
                  href={`/pit?n=${t.team_number}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-area-soft/50 active:bg-area-soft"
                >
                  <span className="figure w-16 shrink-0 text-[20px]">{t.team_number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 truncate text-[15px] font-medium">{t.nickname}</span>
                      {pits.get(t.team_number) && <PitAddress pit={pits.get(t.team_number)!} />}
                    </span>
                    <span className={cn("tabular block truncate text-[13px]", report ? "text-ink-2" : "text-ink-3")}>
                      {meta.filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {report ? (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-good-soft text-good-ink">
                      <Check className="size-4" strokeWidth={2.5} aria-label="Done" />
                    </span>
                  ) : (
                    <ChevronRight className="size-5 shrink-0 text-area" strokeWidth={2} aria-hidden />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
