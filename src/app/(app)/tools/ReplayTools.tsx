"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FieldMap, type FieldPoint } from "@/components/field/FieldMap";
import { addCorrection } from "@/components/lead/data";
import { Clip } from "@/components/receipts/Clip";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import { useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { stationOf } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { locatedTaps, missedMetric, validWindows, type EffectiveReport, type EventStats } from "@/lib/stats";
import type { TbaMatch } from "@/lib/tba/types";
import { useEventStats } from "@/lib/use-stats";

const panel = "space-y-3 rounded-2xl border border-line bg-card p-4";
const input = "block mt-1 w-full min-w-0 rounded-xl border border-line-strong bg-card p-3 text-base";

export function ReplayTools({ validation }: { validation: boolean }) {
  const params = useSearchParams();
  const stats = useEventStats();
  const { bundle } = useCurrentEvent();
  const [selected, setSelected] = useState<number>();
  const [id, setId] = useState("");
  const reports = stats?.reports.filter((r) => !r.discarded && !r.noShow) ?? [];
  const teams = [...new Set(reports.map((r) => r.team))].sort((a, b) => a - b);
  const team = selected ?? (Number(params.get("team")) || teams[0]);
  const list = reports.filter((r) => r.team === team).sort((a, b) => b.createdAt - a.createdAt);
  const report = list.find((r) => r.id === id) ?? list[0];
  const match = bundle?.matches.find((m) => m.key === report?.matchKey);
  return (
    <Screen title={validation ? "Fuel validation" : "Autonomous paths"}>
      <div className="space-y-4">
        {validation && stats && <Summary stats={stats} />}
        <div className="grid grid-cols-[1fr_2fr] gap-3">
          <label className="min-w-0 text-sm font-semibold">
            Team
            <select
              value={team ?? ""}
              className={input}
              onChange={(e) => {
                setSelected(Number(e.target.value));
                setId("");
              }}
            >
              {team && !teams.includes(team) ? <option value={team}>{team}</option> : null}
              {teams.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="min-w-0 text-sm font-semibold">
            Report
            <select value={report?.id ?? ""} className={input} onChange={(e) => setId(e.target.value)}>
              {list.map((r) => (
                <option key={r.id} value={r.id}>
                  {matchLabel(r.matchKey)} · {r.scoutName}
                </option>
              ))}
            </select>
          </label>
        </div>
        {report && stats ? (
          <section key={report.id} className={panel}>
            <Clip t={0} matchKey={report.matchKey} items={[{ matchKey: report.matchKey, team, t: 0 }]}>
              Watch {matchLabel(report.matchKey)} · {team}
            </Clip>
            {validation ? <Validation report={report} stats={stats} match={match} /> : <Path report={report} />}
          </section>
        ) : (
          <p>{stats === undefined ? "Loading…" : "No played reports for this team yet."}</p>
        )}
      </div>
    </Screen>
  );
}

function useSaveField(report: EffectiveReport) {
  const { member } = useMember();
  const [busy, setBusy] = useState(false);
  async function save(field: string, value: unknown) {
    setBusy(true);
    try {
      await addCorrection(
        {
          eventKey: report.eventKey,
          targetId: report.id,
          kind: "field",
          value: { field, value },
          note: null,
          byId: member.id,
          byName: member.name,
        },
        report.corrections,
      );
      toast.success("Saved for team review");
      return true;
    } catch {
      toast.error("Couldn’t save. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return { save, busy };
}

function point(p: unknown): p is FieldPoint {
  return !!p && typeof p === "object" && "x" in p && "y" in p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function Path({ report }: { report: EffectiveReport }) {
  const { isLead } = useMember();
  const { save, busy } = useSaveField(report);
  const start = report.fields.startPos;
  const shots = locatedTaps(game, [report]).filter((s) => s.auto);
  const path = report.fields.autoPath;
  const saved = Array.isArray(path) ? path.filter(point) : [];
  const [draft, setDraft] = useState<FieldPoint[] | null>(null);
  const route = draft ?? saved;
  const red = report.station.startsWith("red");
  return (
    <>
      <p className="text-sm text-ink-2">
        Own wall on the left. The square marks the start. Gold dots mark shooting spots. Numbered points trace the replay.
      </p>
      <FieldMap
        alliance={red ? "red" : "blue"}
        redLeft={red}
        position={point(start) ? start : undefined}
        marks={shots}
        route={route}
        tapMode="click"
        onTap={draft && draft.length < 30 ? (p) => setDraft([...draft, p]) : undefined}
      />
      {missedMetric(report, "autoFuel") && <p>Scout missed auto. Check the replay.</p>}
      {!route.length && !draft && <p className="text-sm">No traced route yet. Recorded spots alone don’t show the path between them.</p>}
      {isLead &&
        (!draft ? (
          <Button variant="secondary" onClick={() => setDraft(saved)}>
            Trace from replay
          </Button>
        ) : (
          <>
            <p className="text-sm">Tap waypoints in order, starting at the robot’s initial position. Up to 30 points.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))}>
                Undo
              </Button>
              <Button variant="secondary" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button
                disabled={busy || draft.length === 1}
                onClick={() =>
                  void save("autoPath", draft).then((ok) => {
                    if (ok) setDraft(null);
                  })
                }
              >
                {draft.length ? "Save path" : "Clear path"}
              </Button>
            </div>
          </>
        ))}
    </>
  );
}

const phases = ["autoFuel", "teleopFuel"] as const;
function Summary({ stats }: { stats: EventStats }) {
  return (
    <section className={panel}>
      <h2 className="font-bold">Replay spot checks</h2>
      <p className="text-sm text-ink-2">
        Count each robot independently from replay before revealing estimates. Each robot counts once per match. Reference counts never
        train the estimates.
      </p>
      {phases.map((id) => {
        const errors: number[] = [];
        for (const team of stats.teams.values())
          for (const m of team.matches) {
            const metric = m.metrics[id];
            const reference = m.reports
              .flatMap((r) => r.report.corrections)
              .filter((c) => c.kind === "field" && (c.value as { field: string })?.field === id + "Reference")
              .sort((a, b) => b.updatedAt - a.updatedAt || b.id.localeCompare(a.id))
              .map((c) => (c.value as { value: unknown }).value)
              .find((n) => typeof n === "number");
            if (typeof reference === "number" && metric.estimated && typeof metric.value === "number")
              errors.push(Math.abs(metric.value - reference));
          }
        const conflicts = stats.estimates.find((e) => e.id === id)?.conflicts ?? [];
        return (
          <div key={id} className="text-sm">
            <strong>{id === "autoFuel" ? "Auto" : "Teleop"}</strong> ·{" "}
            {errors.length
              ? (errors.reduce((a, b) => a + b, 0) / errors.length).toFixed(1) +
                " fuel mean absolute error across " +
                errors.length +
                " checks"
              : "No checks yet"}
            {conflicts.length > 0 && (
              <p className="text-bad-ink">Check totals · {conflicts.map((c) => c.replace(/^.*_/, "")).join(", ")}</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Validation({ report, stats, match }: { report: EffectiveReport; stats: EventStats; match?: TbaMatch }) {
  const [phase, setPhase] = useState<(typeof phases)[number]>("teleopFuel");
  const auto = phase === "autoFuel";
  const start = auto ? 0 : 23,
    end = auto ? 20 : game.matchLength;
  const station = match && stationOf(match, report.team);
  const color = station?.startsWith("red") ? "red" : "blue";
  const hub = station && (match?.score_breakdown?.[color].hubScore as Record<string, number> | undefined);
  const official = hub ? hub[auto ? "autoCount" : "teleopCount"] : undefined;
  const metric = stats.teams.get(report.team)?.matches.find((m) => m.matchKey === report.matchKey)?.metrics[phase];
  const { save, busy } = useSaveField(report);
  const [text, setText] = useState("");
  const windows = text
    .trim()
    .split(/\n/)
    .map((line) => {
      const [to, fuel, ...extra] = line.trim().split(/[,\s]+/);
      return { end: Number(to), fuel: extra.length ? NaN : Number(fuel) };
    });
  const valid = official != null && validWindows(windows, start, end, official);
  const ref = report.fields[phase + "Reference"];
  const raw = report.fields[phase + "Windows"];
  const saved = official != null && validWindows(raw, start, end, official) ? raw : null;
  return (
    <>
      <div className="flex gap-2">
        {phases.map((p) => (
          <Button
            key={p}
            variant={phase === p ? "default" : "secondary"}
            onClick={() => {
              setPhase(p);
              setText("");
            }}
          >
            {p === "autoFuel" ? "Auto" : "Teleop"}
          </Button>
        ))}
      </div>
      <form
        key={phase + String(ref)}
        onSubmit={(e) => {
          e.preventDefault();
          const count = String(new FormData(e.currentTarget).get("count"));
          void save(phase + "Reference", count ? Number(count) : null);
        }}
      >
        <label>
          Independent fuel count for {report.team}
          <input
            type="number"
            name="count"
            min={0}
            step={1}
            max={official ?? 9999}
            defaultValue={typeof ref === "number" ? ref : ""}
            className={input}
          />
        </label>
        <Button className="mt-2" disabled={busy}>
          Save check
        </Button>
      </form>
      <details key={phase} open={typeof ref === "number"}>
        <summary className="cursor-pointer py-2 font-semibold">Show team estimate</summary>
        <p>
          {typeof metric?.value === "number"
            ? metric.value.toFixed(1) + " fuel · " + (metric.sources?.join(", ") || "direct observation")
            : "No usable observation"}
        </p>
      </details>
      {official == null ? (
        <p>Waiting for official alliance totals.</p>
      ) : (
        <details>
          <summary className="cursor-pointer py-2 font-semibold">
            Scoreboard timing · {color} · {official} fuel
          </summary>
          <p className="text-sm text-ink-2">
            Enter consecutive windows from {start}s through {end}s. Each line gives elapsed end time in seconds and fuel added since the
            previous line, e.g. “{start + 5} 2”. Adjust for scoreboard delay. Include zero intervals. Total must equal {official}.
          </p>
          <p className="my-2 text-sm">
            Applies to the whole alliance. Latest entry wins. All three robots need coverage and every increase needs overlapping shooting.
            Otherwise estimates fall back to shift or phase totals.
          </p>
          {Array.isArray(saved) && (
            <p className="text-sm font-semibold">Saved here · {saved.map((w) => w.end + "s +" + w.fuel).join(", ")}</p>
          )}
          <textarea aria-label="Scoreboard windows" className={input} value={text} onChange={(e) => setText(e.target.value)} rows={4} />
          {text && !valid && <p className="text-sm text-bad-ink">Check time order, final time and total fuel.</p>}
          <Button className="mt-2" disabled={busy || !valid} onClick={() => void save(phase + "Windows", windows)}>
            Save alliance windows
          </Button>
          {Array.isArray(saved) && (
            <Button variant="secondary" disabled={busy} onClick={() => void save(phase + "Windows", null)}>
              Clear windows
            </Button>
          )}
        </details>
      )}
    </>
  );
}
