"use client";

import type { GameConfig } from "@/game/types";
import { relTime } from "@/lib/format";
import type { Photo, PitReport } from "@/lib/model";
import { usePhotoSource } from "@/lib/photos";
import { pitRows, plural } from "./metric-view";
import { Fact, Meta, Panel, PanelTitle } from "./ui";

function TeamPhoto({ photo, team }: { photo: Photo; team: number }) {
  const { url, state } = usePhotoSource(photo);
  const waiting = state === "offline" ? "Shows when online" : state === "elsewhere" ? "Not uploaded yet" : "";
  return (
    <figure className="w-36 shrink-0">
      <div className="aspect-[4/3] overflow-hidden rounded-[12px] bg-sunken">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- object URLs from the device; next/image can't optimize them
          <img src={url} alt={photo.caption ?? `Team ${team}'s robot`} className="size-full object-cover" draggable={false} />
        ) : (
          <div className="flex size-full items-center justify-center p-2 text-center text-[12px] text-ink-3">{waiting}</div>
        )}
      </div>
      {photo.caption && <figcaption className="mt-1 truncate text-[12px] text-ink-3">{photo.caption}</figcaption>}
    </figure>
  );
}

/** The pit answers that aren't claims (claims have their own card), and robot photos. */
export function PitCard({
  game,
  team,
  pit,
  photos,
  claimFields,
  now,
}: {
  game: GameConfig;
  team: number;
  pit: PitReport | null;
  photos: Photo[];
  /** Pit fields already shown as claims. */
  claimFields: Set<string>;
  now: number;
}) {
  const rows = pit ? pitRows(game, pit.fields, claimFields) : [];
  return (
    <Panel>
      <PanelTitle>Pit</PanelTitle>
      <Meta className="mt-1">
        {pit ? `${pit.scoutName} · ${relTime(pit.updatedAt, now)}` : "Not pit scouted yet"}
        {photos.length > 0 && ` · ${plural(photos.length, "photo")}`}
      </Meta>
      {photos.length > 0 && (
        <div className="-mx-5 mt-3 flex gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {photos.map((p) => (
            <TeamPhoto key={p.id} photo={p} team={team} />
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <dl className="mt-2 divide-y divide-line">
          {rows.map((r) => (
            <Fact key={r.id} label={r.label}>
              {r.value}
            </Fact>
          ))}
        </dl>
      )}
    </Panel>
  );
}
