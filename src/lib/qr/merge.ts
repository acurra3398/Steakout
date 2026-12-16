import { db, mergeRemote } from "@/lib/db";
import type { QrItem, QrTable } from "./codec";

export type ImportOutcome = "added" | "updated" | "unchanged";

export interface ImportResult {
  added: number;
  updated: number;
  unchanged: number;
  /** One per record, in the order given. */
  outcomes: { table: QrTable; id: string; outcome: ImportOutcome }[];
}

/**
 * Save records scanned from QR codes on this device (the head scout's).
 *
 * Each record goes through mergeRemote, so the newer updatedAt wins and the
 * same record twice changes nothing. Saved records are marked dirty, so this
 * device pushes them to Supabase when it is back online. The whole import is
 * one transaction: it all lands or none of it does.
 */
export async function importRecords(records: readonly QrItem[]): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, unchanged: 0, outcomes: [] };
  if (records.length === 0) return result;

  const tables = [...new Set(records.map((r) => r.table))].map((t) => db.table_(t));
  await db.transaction("rw", tables, async () => {
    for (const { table, record } of records) {
      const existed = (await db.table_(table).get(record.id)) !== undefined;
      const changed = await mergeRemote(table, record, { dirty: 1 });
      const outcome: ImportOutcome = !changed ? "unchanged" : existed ? "updated" : "added";
      result[outcome] += 1;
      result.outcomes.push({ table, id: record.id, outcome });
    }
  });
  return result;
}
