"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCurrentEvent, useSettings } from "@/lib/event";
import { useEventStats } from "@/lib/use-stats";
import { useMember } from "@/lib/session";
import { save } from "@/lib/sync";
import { teamName } from "@/lib/schedule";
import { OUR_TEAM } from "./data";
import { Card, CardTitle, selectClass } from "./ui";

/** Scouted at least this many times before the app suggests skipping a team. */
const SUGGEST_AFTER = 3;

/** The skipped teams for the current event, empty for any other. */
export function useSkipTeams(): Set<number> {
  const settings = useSettings();
  const { eventKey } = useCurrentEvent();
  const s = settings?.skipTeams;
  return new Set(s && s.eventKey === eventKey ? s.teams : []);
}

/**
 * "We already know them": teams auto-fill leaves for last unless they play with or against 686
 * soon. Suggests the strongest teams by EPA once we've scouted them a few times.
 */
export function SkipTeamsCard() {
  const { member } = useMember();
  const settings = useSettings();
  const { eventKey, bundle } = useCurrentEvent();
  const stats = useEventStats();
  const skipped = useSkipTeams();
  const [adding, setAdding] = useState("");
  if (!settings || !eventKey || !bundle) return null;

  const write = (teams: number[]) =>
    void save("settings", {
      ...settings,
      skipTeams: { eventKey, teams: [...new Set(teams)].sort((a, b) => a - b) },
      updatedBy: member.id,
    });
  const epa = (t: number) => bundle.epa[t]?.total ?? null;
  const suggestions = bundle.teams
    .map((t) => t.team_number)
    .filter((t) => t !== OUR_TEAM && !skipped.has(t) && (stats?.teams.get(t)?.played ?? 0) >= SUGGEST_AFTER && epa(t) !== null)
    .sort((a, b) => epa(b)! - epa(a)!)
    .slice(0, 3);
  const others = bundle.teams
    .map((t) => t.team_number)
    .filter((t) => t !== OUR_TEAM && !skipped.has(t))
    .sort((a, b) => a - b);

  return (
    <Card>
      <CardTitle aside={skipped.size ? `${skipped.size} skipped` : undefined}>Teams we already know</CardTitle>
      <p className="mt-1 text-[14px] text-ink-2">
        Auto-fill skips these unless they play with or against 686 in our next two matches. Good for the event&rsquo;s best
        teams: our strategy won&rsquo;t change from watching them again.
      </p>

      {skipped.size > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Skipped teams">
          {[...skipped].map((t) => (
            <li key={t}>
              <button
                type="button"
                onClick={() => write([...skipped].filter((x) => x !== t))}
                className="flex h-11 items-center gap-1.5 rounded-full border border-line bg-raised pr-2 pl-3.5 text-[15px] font-semibold transition-colors hover:bg-sunken"
                aria-label={`Scout ${t} again`}
              >
                {t}
                <X className="size-4 text-ink-3" strokeWidth={2} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {suggestions.length > 0 && (
        <div className="mt-4">
          <p className="text-[13px] font-semibold text-ink-2">Suggested: highest EPA, scouted {SUGGEST_AFTER}+ times</p>
          <ul className="mt-2 space-y-2">
            {suggestions.map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-[15px]">
                  <span className="font-semibold">{t}</span> <span className="text-ink-2">{teamName(bundle, t)}</span>
                  <span className="tabular text-ink-3"> · EPA {epa(t)!.toFixed(1)}</span>
                </span>
                <Button variant="secondary" onClick={() => write([...skipped, t])}>
                  Skip
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <select
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          className={selectClass}
          aria-label="Another team to skip"
        >
          <option value="">Another team…</option>
          {others.map((t) => (
            <option key={t} value={t}>
              {t} {teamName(bundle, t)}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          disabled={!adding}
          onClick={() => {
            write([...skipped, Number(adding)]);
            setAdding("");
          }}
        >
          Skip
        </Button>
      </div>
    </Card>
  );
}
