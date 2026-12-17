"use client";

import Link from "next/link";
import { relTime } from "@/lib/format";
import type { PitReport } from "@/lib/model";
import type { ClaimView } from "./metric-view";
import { ChipRow, ChipsLabel, Meta, Panel, PanelTitle } from "./ui";

/** What they said in the pits, against what scouts saw, with the clips both ways. */
export function ClaimsCard({ claims, pit, now }: { claims: ClaimView[]; pit: PitReport | null; now: number }) {
  return (
    <Panel>
      <PanelTitle>Claims vs reality</PanelTitle>
      {!pit ? (
        <p className="mt-1 text-[14px] text-ink-2">
          Not pit scouted yet.{" "}
          <Link href="/pit" className="underline underline-offset-4">
            Pit scout them
          </Link>
        </p>
      ) : (
        <>
          <Meta className="mt-1">
            From the pit, {pit.scoutName} · {relTime(pit.updatedAt, now)}
          </Meta>
          {claims.length === 0 && <p className="mt-3 text-[14px] text-ink-2">They didn&rsquo;t claim anything we can check.</p>}
          <ul className="mt-1">
            {claims.map((c) => (
              <li key={c.check.claimId} className="border-t border-line pt-4 pb-1 first:border-t-0 first:pt-3">
                <p className="text-[15px]">{c.check.sentence}</p>
                {c.missed.length > 0 && (
                  <>
                    <ChipsLabel>Fell short</ChipsLabel>
                    <ChipRow chips={c.missed} items={c.items} />
                  </>
                )}
                {c.held.length > 0 && (
                  <>
                    <ChipsLabel>Worked</ChipsLabel>
                    <ChipRow chips={c.held} items={c.items} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
