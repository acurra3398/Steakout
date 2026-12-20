"use client";

import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { STATIONS, type Station } from "@/game/types";
import { useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { useEventStats } from "@/lib/use-stats";
import type { Assignment, Member } from "@/lib/model";
import { played, sortMatches, stationLabel, teamAt, teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import type { TbaMatch } from "@/lib/tba/types";
import { cn } from "@/lib/utils";
import { useNotes } from "@/components/prescout/data";
import { setNoteResolved, applySeats, OUR_TEAM, shortNames, useAssignments, useCheckins, useMembers } from "./data";
import { CountChip, GridCell, MatchGrid } from "./MatchGrid";
import { autoFill, conflicts, diffSeats, setCell, type PlanMatch } from "./rotation";
import { HandOff } from "./HandOff";
import { SkipTeamsCard, useSkipTeams } from "./SkipTeams";
import { Card, Chip, Label, Problem, Sheet, Stepper, TextButton, selectClass } from "./ui";

const toPlan = (m: TbaMatch): PlanMatch => ({
  key: m.key,
  teams: Object.fromEntries(STATIONS.map((s) => [s, teamAt(m, s)])) as Record<Station, number | null>,
});

const hasUs = (m: TbaMatch) => STATIONS.some((s) => teamAt(m, s) === OUR_TEAM);

/** The matches from `from` to `to`, in play order, either way round. */
function between(order: TbaMatch[], from: string, to: string): TbaMatch[] {
  const a = order.findIndex((m) => m.key === from);
  const b = order.findIndex((m) => m.key === to);
  if (a < 0 || b < 0) return [];
  return order.slice(Math.min(a, b), Math.max(a, b) + 1);
}

function RangePicker({
  matches,
  from,
  to,
  onFrom,
  onTo,
}: {
  matches: TbaMatch[];
  from: string;
  to: string;
  onFrom: (k: string) => void;
  onTo: (k: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          ["From", from, onFrom],
          ["To", to, onTo],
        ] as const
      ).map(([label, value, set]) => (
        <div key={label} className="space-y-1">
          <Label htmlFor={`range-${label}`}>{label}</Label>
          <select id={`range-${label}`} value={value} onChange={(e) => set(e.target.value)} className={selectClass}>
            {matches.map((m) => (
              <option key={m.key} value={m.key}>
                {matchLabel(m.key)}
                {hasUs(m) ? " · 686" : ""}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

/** Upcoming matches × six stations: who scouts what. */
export function AssignSection() {
  const { member } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const members = useMembers();
  const checkins = useCheckins(eventKey);
  const assignments = useAssignments(eventKey);
  const relief = useNotes(eventKey, "relief");
  const [cell, setCellOpen] = useState<{ matchKey: string; station: Station } | null>(null);
  const [sheet, setSheet] = useState<"fill" | "clear" | null>(null);

  const upcoming = useMemo(() => (bundle ? sortMatches(bundle.matches).filter((m) => !played(m)) : []), [bundle]);
  const active = useMemo(() => (members ?? []).filter((m) => !m.removedAt), [members]);
  const names = useMemo(() => shortNames(members ?? []), [members]);
  const here = useMemo(() => new Set((checkins ?? []).filter((c) => c.present).map((c) => c.scoutId)), [checkins]);
  const upcomingKeys = useMemo(() => new Set(upcoming.map((m) => m.key)), [upcoming]);
  const rows = useMemo(() => (assignments ?? []).filter((a) => upcomingKeys.has(a.matchKey)), [assignments, upcomingKeys]);
  const at = useMemo(() => {
    const map = new Map<string, Assignment[]>();
    for (const a of rows) map.set(`${a.matchKey}|${a.station}`, [...(map.get(`${a.matchKey}|${a.station}`) ?? []), a]);
    return map;
  }, [rows]);

  if (!eventKey || !bundle) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">Choose and download the event first. Assignments follow its schedule.</p>
      </Card>
    );
  }
  if (!upcoming.length) {
    return (
      <Card>
        <p className="text-[15px] text-ink-2">
          {bundle.matches.length ? "Every match on the schedule has been played." : "No schedule yet. It shows up here once TBA has one."}
        </p>
      </Card>
    );
  }

  const load = new Map<string, number>();
  for (const a of rows) load.set(a.scoutId, (load.get(a.scoutId) ?? 0) + 1);
  const open = upcoming.reduce((n, m) => n + STATIONS.filter((s) => !at.get(`${m.key}|${s}`)?.length).length, 0);
  const clashes = conflicts(rows);
  const clashKeys = new Set(clashes.flatMap((c) => c.stations.map((s) => `${c.matchKey}|${s}|${c.scoutId}`)));
  const loadList = active
    .filter((m) => load.has(m.id) || here.has(m.id))
    .sort((a, b) => (load.get(b.id) ?? 0) - (load.get(a.id) ?? 0) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-4">
      <Card>
        <p className="tabular text-[15px]">
          {upcoming.length} matches to go · {open ? `${open} open ${open === 1 ? "seat" : "seats"}` : "every robot has a scout"}
        </p>
        <p className="mt-1 text-[14px] text-ink-2">
          Scouts see their next match on Home as soon as their phone syncs. Tap a cell to change it.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => setSheet("fill")}>
            Auto-fill
          </Button>
          <Button size="lg" variant="secondary" onClick={() => setSheet("clear")} disabled={!rows.length}>
            Clear matches
          </Button>
        </div>
        {loadList.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Matches per scout">
            {loadList.map((m) => (
              <CountChip key={m.id} name={names.get(m.id) ?? m.name} n={load.get(m.id) ?? 0} dim={!here.has(m.id)} />
            ))}
          </div>
        )}
      </Card>

      {relief
        ?.filter((n) => !n.resolvedAt)
        .map((n) => (
          <Card key={n.id}>
            <div id="relief" className="scroll-mt-24">
              <p className="text-[16px] font-semibold">
                {n.authorName} needs relief for {matchLabel(n.matchKey ?? "")} · {n.body}
              </p>
              {(() => {
                const seat = (assignments ?? []).find((a) => a.matchKey === n.matchKey && a.scoutId === n.authorId);
                return seat ? (
                  <>
                    <p className="mt-1 mb-2 text-[14px] text-ink-2">Give the seat to someone free. Then tell {n.authorName} they can go.</p>
                    <HandOff seat={seat} by={member.id} note={n} />
                  </>
                ) : (
                  <p className="mt-1 mb-2 text-[14px] text-ink-2">Their seat has already moved.</p>
                );
              })()}
              <Button variant="ghost" className="mt-2 px-0 underline underline-offset-4" onClick={() => void setNoteResolved(n, true)}>
                Mark covered
              </Button>
            </div>
          </Card>
        ))}
      <SkipTeamsCard />

      {clashes.length > 0 && (
        <Problem>
          {clashes
            .slice(0, 3)
            .map(
              (c) =>
                `${names.get(c.scoutId) ?? "Someone"} is on ${c.stations.map(stationLabel).join(" and ")} in ${matchLabel(c.matchKey)}`,
            )
            .join(". ")}
          {clashes.length > 3 ? ` and ${clashes.length - 3} more` : ""}. Tap the cell to fix it.
        </Problem>
      )}

      <MatchGrid
        rows={upcoming.map((m) => ({ matchKey: m.key, ours: hasUs(m) }))}
        cell={(matchKey, station) => {
          const match = upcoming.find((m) => m.key === matchKey)!;
          const team = teamAt(match, station);
          const list = at.get(`${matchKey}|${station}`) ?? [];
          const clash = list.some((a) => clashKeys.has(`${matchKey}|${station}|${a.scoutId}`));
          const first = list[0] ? (names.get(list[0].scoutId) ?? "Someone") : null;
          return (
            <GridCell
              station={station}
              team={team}
              ours={team === OUR_TEAM}
              tone={clash ? "warn" : list.length ? "filled" : "open"}
              line={first ?? "Open"}
              badge={list.length > 1 ? `+${list.length - 1}` : undefined}
              label={`${matchLabel(matchKey)} ${stationLabel(station)}: ${list.length ? list.map((a) => names.get(a.scoutId) ?? "someone").join(" and ") : "nobody"}`}
              onClick={() => setCellOpen({ matchKey, station })}
            />
          );
        }}
      />

      <CellSheet
        cell={cell}
        onClose={() => setCellOpen(null)}
        match={cell ? (upcoming.find((m) => m.key === cell.matchKey) ?? null) : null}
        teamLabel={(t) => teamName(bundle, t)}
        rows={rows}
        members={active}
        here={here}
        load={load}
        onChange={(change) => applySeats(eventKey, member.id, change)}
      />

      <Sheet
        open={sheet === "fill"}
        onOpenChange={(o) => !o && setSheet(null)}
        title="Auto-fill"
        description="Rotates scouts through shifts so everyone gets breaks."
      >
        {sheet === "fill" && (
          <AutoFillBody
            upcoming={upcoming}
            schedule={sortMatches(bundle.matches)}
            members={active}
            here={here}
            rows={assignments ?? rows}
            onDone={async (change, n) => {
              await applySeats(eventKey, member.id, change);
              toast.success(`Filled ${n} ${n === 1 ? "match" : "matches"}`);
              setSheet(null);
            }}
          />
        )}
      </Sheet>

      <Sheet
        open={sheet === "clear"}
        onOpenChange={(o) => !o && setSheet(null)}
        title="Clear matches"
        description="Takes every scout off these matches."
      >
        {sheet === "clear" && (
          <ClearBody
            upcoming={upcoming}
            rows={assignments ?? rows}
            onDone={async (change, n) => {
              await applySeats(eventKey, member.id, change);
              toast.success(`Cleared ${n} ${n === 1 ? "match" : "matches"}`);
              setSheet(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function CellSheet({
  cell,
  match,
  teamLabel,
  rows,
  members,
  here,
  load,
  onChange,
  onClose,
}: {
  cell: { matchKey: string; station: Station } | null;
  match: TbaMatch | null;
  teamLabel: (team: number) => string;
  rows: Assignment[];
  members: Member[];
  here: Set<string>;
  load: Map<string, number>;
  onChange: (change: ReturnType<typeof setCell>) => Promise<void>;
  onClose: () => void;
}) {
  const team = match && cell ? teamAt(match, cell.station) : null;
  const inMatch = cell ? rows.filter((r) => r.matchKey === cell.matchKey) : [];
  const onCell = inMatch.filter((r) => r.station === cell?.station).map((r) => r.scoutId);
  const elsewhere = new Map(inMatch.filter((r) => r.station !== cell?.station).map((r) => [r.scoutId, r.station]));
  // Stable order (no jumping when a row is tapped): roster first, busy elsewhere last.
  const sorted = [...members].sort(
    (a, b) =>
      Number(here.has(b.id)) - Number(here.has(a.id)) ||
      Number(elsewhere.has(a.id)) - Number(elsewhere.has(b.id)) ||
      a.name.localeCompare(b.name),
  );

  function toggle(id: string) {
    if (!cell) return;
    const next = onCell.includes(id) ? onCell.filter((x) => x !== id) : [...onCell, id];
    void onChange(setCell(inMatch, cell.matchKey, cell.station, next));
  }

  return (
    <Sheet
      open={cell != null}
      onOpenChange={(o) => !o && onClose()}
      title={cell ? `${matchLabel(cell.matchKey)} · ${stationLabel(cell.station)}${team != null ? ` · ${team}` : ""}` : ""}
      description={
        team != null
          ? `${teamLabel(team)}. Tap to add a scout, tap again to take them off. Two scouts on one robot is fine.`
          : "Tap to add a scout, tap again to take them off."
      }
      footer={
        <div className="flex gap-2">
          <Button
            size="lg"
            variant="secondary"
            disabled={!onCell.length}
            onClick={() => cell && void onChange(setCell(inMatch, cell.matchKey, cell.station, []))}
          >
            Clear
          </Button>
          <Button size="lg" className="flex-1" onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <ul className="-mx-5 divide-y divide-line border-y border-line">
        {sorted.map((m) => {
          const on = onCell.includes(m.id);
          const other = elsewhere.get(m.id);
          return (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(m.id)}
                className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left transition-colors hover:bg-raised"
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-line-strong",
                  )}
                >
                  {on && <Check className="size-3.5" strokeWidth={2} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px]">{m.name}</span>
                  <span className="tabular block text-[13px] text-ink-3">
                    {other
                      ? `On ${stationLabel(other)} this match. Tap to move here`
                      : `${here.has(m.id) ? "On roster" : "Off duty"} · ${load.get(m.id) ?? 0} ${load.get(m.id) === 1 ? "match" : "matches"}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {members.length === 0 && <p className="py-4 text-[14px] text-ink-3">Nobody on the team yet.</p>}
    </Sheet>
  );
}

function AutoFillBody({
  upcoming,
  schedule,
  members,
  here,
  rows,
  onDone,
}: {
  upcoming: TbaMatch[];
  schedule: TbaMatch[];
  members: Member[];
  here: Set<string>;
  rows: Assignment[];
  onDone: (change: ReturnType<typeof diffSeats>, matches: number) => Promise<void>;
}) {
  const stats = useEventStats();
  const skip = useSkipTeams();
  const [from, setFrom] = useState(upcoming[0].key);
  const [to, setTo] = useState(upcoming[Math.min(upcoming.length, 24) - 1].key);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(members.filter((m) => here.has(m.id)).map((m) => m.id)));
  const [perShift, setPerShift] = useState(6);
  const [focusOnly, setFocusOnly] = useState(false);
  const [watchUs, setWatchUs] = useState(false);
  const [windows, setWindows] = useState<Record<string, [string, string]>>({});
  const [crewWanted, setCrew] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const scouts = members.filter((m) => picked.has(m.id)).map((m) => m.id);
  const crew = Math.min(scouts.length, crewWanted ?? Math.min(6, Math.max(1, Math.floor((scouts.length * 2) / 3))));
  const range = between(upcoming, from, to);
  const keys = new Set(range.map((m) => m.key));
  const before = rows.filter((r) => keys.has(r.matchKey));
  const coverage = new Map(Array.from(stats?.teams ?? [], ([team, s]) => [team, s.played]));
  const available = new Map(Object.entries(windows).map(([id, [a, b]]) => [id, new Set(between(upcoming, a, b).map((m) => m.key))]));
  const plan = autoFill({
    available,
    previous: rows,
    focusOnly,
    watchUs,
    coverage,
    skip,
    matches: range.map(toPlan),
    schedule: schedule.map(toPlan),
    scouts,
    perShift,
    crewSize: crew,
    ourTeam: OUR_TEAM,
  });
  const change = diffSeats(before, plan);
  const combined = [...rows.filter((r) => !keys.has(r.matchKey)), ...plan];
  const preview = members
    .filter((m) => picked.has(m.id))
    .map((m) => {
      const working = new Set(combined.filter((a) => a.scoutId === m.id).map((a) => a.matchKey));
      let longest = 0,
        run = 0;
      for (const match of schedule) {
        run = working.has(match.key) ? run + 1 : 0;
        longest = Math.max(run, longest);
      }
      return { m, longest, count: range.filter((x) => working.has(x.key)).length };
    });
  const shifts = Math.ceil(range.length / perShift);
  const resting = scouts.length - crew;

  function toggle(id: string) {
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  let explain: string;
  if (!scouts.length) explain = "Pick who's scouting.";
  else if (focusOnly) explain = "Only the last two appearances of each partner or opponent before we meet them. Other seats stay open.";
  else if (crew < 6)
    explain = `Covers up to ${crew} of 6 robots each match. 686's next partners and opponents come first, then teams with the least data${skip.size ? `. Skips ${skip.size} ${skip.size === 1 ? "team" : "teams"} we already know` : ""}.`;
  else if (crew === 6) explain = "One scout on every robot.";
  else explain = `Six watch one robot each. The other ${crew - 6} add a second scout on 686's next partners and opponents.`;

  return (
    <div className="space-y-5 pt-1">
      <RangePicker matches={upcoming} from={from} to={to} onFrom={setFrom} onTo={setTo} />

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label>Who&rsquo;s scouting</Label>
          <span className="flex gap-1">
            <TextButton
              className="h-9 px-2 text-[13px]"
              onClick={() => setPicked(new Set(members.filter((m) => here.has(m.id)).map((m) => m.id)))}
            >
              Roster
            </TextButton>
            <TextButton className="h-9 px-2 text-[13px]" onClick={() => setPicked(new Set(members.map((m) => m.id)))}>
              Everyone
            </TextButton>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <Chip key={m.id} on={picked.has(m.id)} onClick={() => toggle(m.id)}>
              {m.name}
            </Chip>
          ))}
        </div>
        {here.size === 0 && <p className="text-[13px] text-ink-3">Choose scouts here or set the event roster first.</p>}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label>Matches per shift</Label>
          <Stepper label="Matches per shift" value={perShift} onChange={setPerShift} min={1} max={30} />
        </div>
        <div className="space-y-1">
          <Label>Scouts per shift</Label>
          <Stepper label="Scouts per shift" value={crew} onChange={setCrew} min={scouts.length ? 1 : 0} max={scouts.length} />
        </div>
      </div>

      <div className="space-y-1 text-[14px] text-ink-2">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={focusOnly} onChange={(e) => setFocusOnly(e.target.checked)} />
          Focus on upcoming partners and opponents only
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={watchUs} onChange={(e) => setWatchUs(e.target.checked)} />
          Reserve a scout for 686 when we play
        </label>
        <p>{explain}</p>
        <details>
          <summary className="cursor-pointer py-3 font-bold">Availability and breaks · {plan.length} assignments</summary>
          <p>Only whole shifts inside each window are assigned. Longest run includes nearby scheduled shifts.</p>
          {preview.map(({ m, longest, count }) => (
            <div className="my-3" key={m.id}>
              <p>
                {m.name} · {count} on · {range.length - count} off · {longest} straight
              </p>
              <div className="flex gap-2">
                {([0, 1] as const).map((i) => {
                  const bounds = windows[m.id] ?? [upcoming[0].key, upcoming.at(-1)!.key];
                  return (
                    <select
                      key={i}
                      aria-label={m.name + (i ? " through" : " from")}
                      className={selectClass}
                      value={bounds[i]}
                      onChange={(e) => setWindows({ ...windows, [m.id]: i ? [bounds[0], e.target.value] : [e.target.value, bounds[1]] })}
                    >
                      {upcoming.map((match) => (
                        <option key={match.key} value={match.key}>
                          {i ? "To" : "From"} {matchLabel(match.key)}
                        </option>
                      ))}
                    </select>
                  );
                })}
              </div>
            </div>
          ))}
        </details>
        <p>
          {plan.length} seats · longest run {Math.max(0, ...preview.map((p) => p.longest))} matches
        </p>
        {scouts.length > 0 && (
          <p className="tabular">
            {range.length} {range.length === 1 ? "match" : "matches"} in {shifts} {shifts === 1 ? "shift" : "shifts"}
            {resting > 0 ? ` · ${resting} on break each shift` : " · no breaks"}
          </p>
        )}
        {before.length > 0 && (
          <p className="tabular">
            Replaces what&rsquo;s set in {matchLabel(range[0].key)}–{matchLabel(range.at(-1)!.key)}: {change.remove.length} off,{" "}
            {change.add.length} on.
          </p>
        )}
      </div>

      <Button
        size="xl"
        className="w-full"
        disabled={busy || !stats || !scouts.length || !range.length || !plan.length}
        onClick={async () => {
          setBusy(true);
          try {
            await onDone(change, range.length);
          } finally {
            setBusy(false);
          }
        }}
      >
        Fill {range.length} {range.length === 1 ? "match" : "matches"}
      </Button>
    </div>
  );
}

function ClearBody({
  upcoming,
  rows,
  onDone,
}: {
  upcoming: TbaMatch[];
  rows: Assignment[];
  onDone: (change: ReturnType<typeof diffSeats>, matches: number) => Promise<void>;
}) {
  const firstSet = upcoming.find((m) => rows.some((r) => r.matchKey === m.key)) ?? upcoming[0];
  const [from, setFrom] = useState(firstSet.key);
  const [to, setTo] = useState(upcoming.at(-1)!.key);
  const [busy, setBusy] = useState(false);
  const range = between(upcoming, from, to);
  const keys = new Set(range.map((m) => m.key));
  const change = diffSeats(
    rows.filter((r) => keys.has(r.matchKey)),
    [],
  );
  return (
    <div className="space-y-5 pt-1">
      <RangePicker matches={upcoming} from={from} to={to} onFrom={setFrom} onTo={setTo} />
      <p className="tabular text-[14px] text-ink-2">
        {change.remove.length
          ? `Takes ${change.remove.length} ${change.remove.length === 1 ? "seat" : "seats"} off ${range.length} ${range.length === 1 ? "match" : "matches"}.`
          : "Nobody is assigned in these matches."}
      </p>
      <Button
        size="xl"
        variant="destructive"
        className="w-full"
        disabled={busy || !change.remove.length}
        onClick={async () => {
          setBusy(true);
          try {
            await onDone(change, range.length);
          } finally {
            setBusy(false);
          }
        }}
      >
        Clear {range.length} {range.length === 1 ? "match" : "matches"}
      </Button>
    </div>
  );
}

/** One line for the tool list. */
export function AssignSummary() {
  const { eventKey, bundle } = useCurrentEvent();
  const assignments = useAssignments(eventKey);
  const relief = useNotes(eventKey, "relief");
  if (!bundle || !assignments) return eventKey ? null : <>Choose the event first</>;
  const upcoming = sortMatches(bundle.matches).filter((m) => !played(m));
  if (!upcoming.length) return <>No matches left</>;
  const filled = new Set(assignments.map((a) => `${a.matchKey}|${a.station}`));
  const open = upcoming.reduce((n, m) => n + STATIONS.filter((s) => !filled.has(`${m.key}|${s}`)).length, 0);
  return (
    <>
      {relief?.some((n) => !n.resolvedAt) && "Relief requested · "}
      {upcoming.length} matches to go · {open ? `${open} open ${open === 1 ? "seat" : "seats"}` : "all filled"}
    </>
  );
}
