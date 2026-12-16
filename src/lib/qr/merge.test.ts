import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAssembler, encodeRecords, type QrItem } from "./codec";
import { importRecords } from "./merge";
import { makeCheckin, makeNote, makePit, makeReport } from "./test-fixtures";

beforeEach(async () => {
  await Promise.all([db.reports.clear(), db.pit.clear(), db.notes.clear(), db.checkins.clear(), db.corrections.clear()]);
});

describe("importRecords", () => {
  it("adds new records and marks them dirty so they get pushed", async () => {
    const report = makeReport(20, 1);
    const pit = makePit();
    const result = await importRecords([
      { table: "reports", record: report },
      { table: "pit", record: pit },
    ]);
    expect(result).toMatchObject({ added: 2, updated: 0, unchanged: 0 });
    expect(result.outcomes).toEqual([
      { table: "reports", id: report.id, outcome: "added" },
      { table: "pit", id: pit.id, outcome: "added" },
    ]);
    expect(await db.reports.get(report.id)).toEqual({ ...report, dirty: 1 });
    expect(await db.pit.get(pit.id)).toEqual({ ...pit, dirty: 1 });
  });

  it("never duplicates: the same records twice leave one copy each", async () => {
    const items: QrItem[] = [
      { table: "reports", record: makeReport(30, 2) },
      { table: "checkins", record: makeCheckin() },
    ];
    await importRecords(items);
    const again = await importRecords(items);
    expect(again).toMatchObject({ added: 0, updated: 0, unchanged: 2 });
    expect(await db.reports.count()).toBe(1);
    expect(await db.checkins.count()).toBe(1);
  });

  it("keeps whichever copy has the newer updatedAt", async () => {
    const note = makeNote();
    await importRecords([{ table: "notes", record: note }]);

    const newer = { ...note, body: "Actually 3 s late", updatedAt: note.updatedAt + 1000 };
    expect(await importRecords([{ table: "notes", record: newer }])).toMatchObject({ added: 0, updated: 1, unchanged: 0 });
    expect((await db.notes.get(note.id))?.body).toBe("Actually 3 s late");

    const older = { ...note, body: "Stale", updatedAt: note.updatedAt - 1000 };
    expect(await importRecords([{ table: "notes", record: older }])).toMatchObject({ unchanged: 1 });
    expect((await db.notes.get(note.id))?.body).toBe("Actually 3 s late");
  });

  it("leaves a newer local edit alone", async () => {
    const report = makeReport(5, 3);
    await db.reports.put({ ...report, updatedAt: report.updatedAt + 5, dirty: 0 });
    expect(await importRecords([{ table: "reports", record: report }])).toMatchObject({ unchanged: 1 });
    expect((await db.reports.get(report.id))?.dirty).toBe(0);
  });

  it("imports what a scan produced, end to end", async () => {
    const items: QrItem[] = [1, 2, 3].map((i) => ({ table: "reports", record: makeReport(60, 10 + i) }));
    const asm = createAssembler();
    const results = encodeRecords(items, { maxChars: 400 }).map((c) => asm.add(c));
    const done = results.find((r) => r.status === "complete");
    if (done?.status !== "complete") throw new Error("Scan did not complete");
    expect(await importRecords(done.records)).toMatchObject({ added: 3 });
    expect(await db.reports.where("dirty").equals(1).count()).toBe(3);
  });

  it("does nothing for no records", async () => {
    expect(await importRecords([])).toEqual({ added: 0, updated: 0, unchanged: 0, outcomes: [] });
  });
});
