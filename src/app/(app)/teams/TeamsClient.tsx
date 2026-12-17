"use client";

import { useMemo, useState } from "react";
import { Screen } from "@/components/shell/AppShell";
import { Loading, NoEventData } from "@/components/team/states";
import { CompareBar, SortBar, TeamListPhone, TeamTable } from "@/components/team/TeamList";
import { searchRows, sortOptions, sortRows, teamRows, type SortKey } from "@/components/team/teams-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { game } from "@/game";
import { useCurrentEvent } from "@/lib/event";
import { usePref } from "@/lib/prefs";
import { useEventStats } from "@/lib/use-stats";

const OPTIONS = sortOptions(game);

export function TeamsClient() {
  const { eventKey, bundle } = useCurrentEvent();
  const stats = useEventStats();
  const [sortPref, setSort] = usePref<SortKey>("teamsSort", "rank");
  const [reverse, setReverse] = usePref("teamsSortReverse", false);
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);

  // A saved sort on a metric the game no longer has falls back to rank.
  const option = OPTIONS.find((o) => o.key === sortPref) ?? OPTIONS[0];
  const all = useMemo(() => (bundle && stats ? teamRows(bundle, stats.teams) : []), [bundle, stats]);
  const rows = useMemo(() => sortRows(searchRows(all, query), option, reverse), [all, query, option, reverse]);

  function changeSort(key: SortKey) {
    if (key === option.key) setReverse(!reverse);
    else {
      setSort(key);
      setReverse(false);
    }
  }

  function toggle(team: number) {
    setSelected((s) => (s.includes(team) ? s.filter((t) => t !== team) : s.length >= 3 ? s : [...s, team]));
  }

  const actions = (
    <Button
      variant={selecting ? "default" : "secondary"}
      aria-pressed={selecting}
      onClick={() => {
        setSelecting(!selecting);
        setSelected([]);
      }}
    >
      Compare
    </Button>
  );

  if (eventKey === undefined || bundle === undefined || stats === undefined) {
    return (
      <Screen title="Teams">
        <Loading />
      </Screen>
    );
  }
  if (!eventKey || !bundle || !stats) {
    return (
      <Screen title="Teams">
        <NoEventData eventKey={eventKey} />
      </Screen>
    );
  }

  return (
    <Screen title="Teams" actions={actions} wide>
      <div className="space-y-3">
        <Input
          type="search"
          inputMode="search"
          placeholder="Search by number or name"
          aria-label="Search teams"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 text-[16px] lg:max-w-sm"
        />
        <div className="lg:hidden">
          <SortBar options={OPTIONS} current={option.key} reverse={reverse} onChange={changeSort} />
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-[14px] text-ink-2">No team matches &ldquo;{query.trim()}&rdquo;</p>
        ) : (
          <>
            <TeamListPhone
              rows={rows}
              sort={option.key}
              sortLabel={option.label}
              selecting={selecting}
              selected={selected}
              onToggle={toggle}
            />
            <TeamTable
              game={game}
              rows={rows}
              options={OPTIONS}
              sort={option.key}
              reverse={reverse}
              onSort={changeSort}
              selecting={selecting}
              selected={selected}
              onToggle={toggle}
            />
          </>
        )}
        {selecting && <div className="h-20" />}
      </div>
      {selecting && (
        <CompareBar
          selected={selected}
          onCancel={() => {
            setSelecting(false);
            setSelected([]);
          }}
        />
      )}
    </Screen>
  );
}
