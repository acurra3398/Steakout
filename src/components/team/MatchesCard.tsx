"use client";

import { Clip } from "@/components/receipts/Clip";
import { NoteClips } from "@/components/receipts/NoteClips";
import type { GameConfig } from "@/game/types";
import { matchLabel } from "@/lib/format";
import { noteMoments } from "@/lib/live-notes";
import { stationLabel } from "@/lib/schedule";
import type { EffectiveReport, TeamMatch, TeamStats } from "@/lib/stats";
import { matchSummary, plural, reportPlayItems } from "./metric-view";
import { Meta, Panel, PanelTitle, StationText, Tag } from "./ui";

/** The free-text answers a scout gave after the match ("Fast cycles from the depot"). */
function scoutNotes(game: GameConfig, r: EffectiveReport): string[] {
  return game.postMatch.flatMap((f) => {
    const v = r.fields[f.id];
    return f.input.kind === "text" && typeof v === "string" && v.trim() ? [v.trim()] : [];
  });
}

function MatchRow({ game, tm }: { game: GameConfig; tm: TeamMatch }) {
  const first = tm.reports[0].report;
  const parts = matchSummary(game, tm);
  const disagreed = game.metrics.filter((d) => tm.metrics[d.id]?.agree === false).map((d) => d.label.toLowerCase());
  const notes = tm.reports.flatMap((r) => scoutNotes(game, r.report));
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <Clip items={reportPlayItems(first)} matchKey={tm.matchKey} t={0} className="h-11" aria-label={`Watch ${matchLabel(tm.matchKey)}`}>
          {matchLabel(tm.matchKey)}
        </Clip>
        <p className="min-w-0 truncate text-[14px] text-ink-2">
          <StationText station={first.station}>{stationLabel(first.station)}</StationText> ·{" "}
          {tm.reports.map((r) => r.scoutName).join(", ")}
        </p>
      </div>
      <p className="mt-2 text-[14px]">
        {parts.map((p, i) => (
          <span key={p.text}>
            {i > 0 && <span className="text-ink-3"> · </span>}
            <span className={p.bad ? "text-bad-ink" : undefined}>{p.text}</span>
          </span>
        ))}
      </p>
      <NoteClips notes={noteMoments(tm.reports.map((r) => r.report))} />
      {notes.map((n, i) => (
        <p key={i} className="mt-1 text-[14px] text-ink-2">
          &ldquo;{n}&rdquo;
        </p>
      ))}
      {(tm.flagged || disagreed.length > 0 || first.teamChangedFrom !== null) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {tm.reports
            .filter((r) => r.flagged)
            .map((r) => (
              <Tag key={r.reportId} tone="warn">
                Flagged by {r.flagged!.byName}
                {r.flagged!.note ? `: ${r.flagged!.note}` : ""}
              </Tag>
            ))}
          {disagreed.length > 0 && <Tag tone="warn">Scouts disagreed on {disagreed.join(", ")}</Tag>}
          {first.teamChangedFrom !== null && <Tag>Moved here from {first.teamChangedFrom}</Tag>}
        </div>
      )}
    </li>
  );
}

function DiscardedRow({ r }: { r: EffectiveReport }) {
  const why = r.corrections.find((c) => c.kind === "discard");
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex items-center gap-3">
        <Clip items={reportPlayItems(r)} matchKey={r.matchKey} t={0} muted className="h-11" aria-label={`Watch ${matchLabel(r.matchKey)}`}>
          {matchLabel(r.matchKey)}
        </Clip>
        <p className="min-w-0 truncate text-[14px] text-ink-3">
          {stationLabel(r.station)} · {r.scoutName}
        </p>
      </div>
      <p className="mt-2 text-[14px] text-ink-2">
        Thrown out{why ? ` by ${why.byName}` : ""}
        {why?.note ? `: ${why.note}` : ""}
      </p>
    </li>
  );
}

/** Every scouted match, with who scouted it and what the head scout did about it. */
export function MatchesCard({ game, stats }: { game: GameConfig; stats: TeamStats | undefined }) {
  const matches = stats?.matches ?? [];
  const discarded = stats?.discarded ?? [];
  return (
    <Panel>
      <PanelTitle>Scouted matches</PanelTitle>
      <Meta className="mt-1">
        {matches.length
          ? `${plural(matches.length, "match", "matches")}${stats?.doubleScouted ? `, ${stats.doubleScouted} double-scouted` : ""}`
          : "Nobody has scouted them yet"}
      </Meta>
      {matches.length > 0 && (
        <ul className="mt-2">
          {matches.map((tm) => (
            <MatchRow key={tm.matchKey} game={game} tm={tm} />
          ))}
        </ul>
      )}
      {discarded.length > 0 && (
        <>
          <p className="mt-4 text-[13px] text-ink-2">Not counted</p>
          <ul className="mt-1">
            {discarded.map((r) => (
              <DiscardedRow key={r.id} r={r} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
