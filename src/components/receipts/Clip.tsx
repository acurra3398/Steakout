"use client";

import type { ComponentProps } from "react";
import { timecode } from "@/lib/format";
import { useReceipts, type PlayItem } from "./ReceiptPlayer";
import { Timecode } from "./Timecode";

/**
 * A Timecode chip that opens the clip player. `items` is the whole list the
 * player steps through; `start` is where this chip begins in it.
 */
export function Clip({
  items,
  start = 0,
  matchKey,
  t,
  all,
  children,
  ...props
}: Omit<ComponentProps<typeof Timecode>, "onClick"> & {
  items: PlayItem[];
  start?: number;
  matchKey: string;
  /** Tenths of a second into the match, shown on the chip. */
  t: number;
  all?: boolean;
}) {
  const { play } = useReceipts();
  return (
    <Timecode {...props} onClick={() => play(items, start, { all })}>
      {children ?? timecode(matchKey, t)}
    </Timecode>
  );
}
