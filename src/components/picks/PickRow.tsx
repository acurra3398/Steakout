"use client";

import { Ellipsis, MessageSquare } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import type { Note, PickEntry } from "@/lib/model";
import { cn } from "@/lib/utils";
import { AddButton, Badge, PickedBox, RankHandle, StatColumns, StatLine, type StatCell } from "./parts";

export interface PickRowData {
  team: number;
  name: string | null;
  /** 1-based place on the list; null when not ranked. */
  position: number | null;
  entry: PickEntry | null;
  cells: StatCell[];
  scouted: boolean;
  /** Pick notes on this team, newest first. */
  notes: Note[];
  /** Scouts' notes from the team's most recent scouted match, if they wrote any. */
  lastGame: { matchKey: string; notes: string[] } | null;
  /** "Priya moved this 2 min ago", or null. */
  changed: string | null;
  /** The last change was bulk (ranked by EPA): say it in the sheet, not on the row. */
  quiet: boolean;
  /** The highest team still available, once alliance selection is under way. */
  best: boolean;
}

/**
 * One team on the pick list. Phones: handle, team and stats, picked box, menu.
 * Wide screens add the stats as columns. Crossed-off teams go grey and keep their place.
 */
export function PickRow({
  row,
  rowRef,
  handle,
  draggable,
  dragging,
  flash,
  canOrder,
  onAdd,
  onPicked,
  onOpen,
}: {
  row: PickRowData;
  rowRef: (el: HTMLElement | null) => void;
  /** Drag and arrow-key props for the handle. Null when this row can't move. */
  handle: ComponentProps<"button"> | null;
  draggable: boolean;
  dragging: boolean;
  /** Someone else just changed this row. */
  flash: boolean;
  canOrder: boolean;
  onAdd: () => void;
  onPicked: () => void;
  onOpen: (focus: "actions" | "notes") => void;
}) {
  const { team, name, position, entry, notes } = row;
  const picked = !!entry?.picked;
  const dnp = !!entry?.dnp;
  const latest = notes[0];

  return (
    <li
      ref={rowRef}
      data-team={team}
      className={cn(
        "relative flex items-stretch gap-1 px-1 transition-colors duration-150 ease-[var(--ease-out)] first:rounded-t-[13px] last:rounded-b-[13px]",
        picked ? "bg-page" : "bg-card",
        flash && "bg-brand-soft",
        dragging && "z-10 rounded-[12px] bg-card shadow-[var(--shadow-soft)] ring-1 ring-line-strong",
      )}
    >
      {position !== null ? (
        <RankHandle
          position={position}
          movable={draggable}
          aria-label={
            draggable
              ? `${team} is number ${position}. Drag to move it, or use the arrow keys.`
              : `${team} is number ${position}`
          }
          {...handle}
        />
      ) : dnp ? (
        // On the do not pick list: no way to rank it from here.
        <span className="flex w-11 shrink-0 items-center justify-center" aria-hidden>
          <span className="flex size-8 items-center justify-center rounded-full bg-bad-soft text-[11px] font-bold text-bad-ink">DNP</span>
        </span>
      ) : (
        <AddButton aria-label={`Add ${team} to the bottom or drag to rank`} disabled={!canOrder} onClick={onAdd} {...handle} />
      )}

      <div className="min-w-0 flex-1 pb-2">
        <div className="flex items-center gap-1">
          <Link href={`/team?n=${team}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md">
            <span
              className={cn("figure text-[20px] leading-6", picked && "text-ink-3 line-through")}
            >
              {team}
            </span>
            <span className={cn("min-w-0 truncate text-[14px] text-ink-2", picked && "text-ink-3 line-through")}>
              {name ?? ""}
            </span>
            {picked && <Badge tone="muted">Picked</Badge>}
            {row.best && <Badge tone="brand">Best left</Badge>}
          </Link>
          <span className={cn(picked && "opacity-60")}>
            <StatColumns cells={row.cells} />
          </span>
          <PickedBox
            on={picked}
            onClick={onPicked}
            aria-label={
              picked ? `${team} is crossed off. Tap to put it back` : `Cross off ${team}: another alliance picked it`
            }
          />
          <button
            type="button"
            onClick={() => onOpen("notes")}
            aria-label={notes.length ? `${notes.length} notes on ${team}. Add a note` : `Add a note to ${team}`}
            className="relative flex size-11 shrink-0 items-center justify-center rounded-[12px] text-ink-2 transition-colors hover:bg-raised"
          >
            <MessageSquare className="size-[18px]" strokeWidth={1.75} aria-hidden />
            {notes.length > 0 && (
              <span className="tabular absolute top-1 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-violet-fill px-1 text-[11px] leading-none font-bold text-white">
                {notes.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpen("actions")}
            aria-label={`Move, mark or add a note to ${team}`}
            className="flex size-11 shrink-0 items-center justify-center rounded-[12px] text-ink-2 transition-colors hover:bg-raised"
          >
            <Ellipsis className="size-[18px]" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        {/* Phones: the stats get the row's full width, under the buttons. Same link as the team number. */}
        <Link
          href={`/team?n=${team}`}
          tabIndex={-1}
          aria-hidden
          className={cn("-mt-1 block pr-1 xl:hidden", picked && "opacity-60")}
        >
          <StatLine cells={row.cells} scouted={row.scouted} />
        </Link>
        {latest && (
          <button
            type="button"
            onClick={() => onOpen("notes")}
            className="mt-1 flex min-h-6 w-full min-w-0 items-center gap-1.5 rounded-md pr-1 text-left text-[13px] text-ink-2 transition-colors hover:text-ink"
          >
            <MessageSquare className="size-3.5 shrink-0 text-ink-3" strokeWidth={1.5} aria-hidden />
            <span className="min-w-0 truncate">{latest.body}</span>
            {notes.length > 1 && <span className="tabular shrink-0 text-ink-3">· {notes.length} notes</span>}
          </button>
        )}
        {row.lastGame && row.lastGame.notes.length > 0 && (
          <div className={cn("mt-1 pr-1 text-[13px] leading-5 text-ink-2", picked && "opacity-60")}>
            {row.lastGame.notes.map((n, i) => (
              <p key={i} className="wrap-anywhere">{n}</p>
            ))}
          </div>
        )}
        {row.changed && !row.quiet && (
          <p className="tabular mt-0.5 truncate pr-1 text-[12px] leading-4 text-ink-3">{row.changed}</p>
        )}
      </div>
    </li>
  );
}
