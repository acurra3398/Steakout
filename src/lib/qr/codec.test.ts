import { deflateSync, strToU8 } from "fflate";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import type { Local } from "@/lib/db";
import type { Report, SyncedTable } from "@/lib/model";
import { encodeBase45 } from "./base45";
import { createAssembler, DEFAULT_MAX_CHARS, encodeRecords, messageId, type AddResult, type QrItem } from "./codec";
import { DICTIONARY_V1 } from "./dictionary";
import { makeCheckin, makeCorrection, makeNote, makePit, makeReport, rng } from "./test-fixtures";

const qrVersion = (text: string) => QRCode.create(text, { errorCorrectionLevel: "M" }).version;

/** Build codes from any JSON by hand, following the header spec in codec.ts. */
function rawCodes(message: unknown, size = 10_000): string[] {
  const bytes = deflateSync(strToU8(JSON.stringify(message)), { level: 9, dictionary: DICTIONARY_V1 });
  const id = messageId(bytes);
  const count = Math.ceil(bytes.length / size);
  return Array.from({ length: count }, (_, i) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `SK1${id}${pad(i + 1)}${pad(count)}${encodeBase45(bytes.subarray(i * size, (i + 1) * size))}`;
  });
}

function scanAll(codes: string[]) {
  const asm = createAssembler();
  const results = codes.map((c) => asm.add(c));
  return { asm, results, last: results[results.length - 1] };
}

function complete(result: AddResult) {
  if (result.status !== "complete") throw new Error(`Expected complete, got ${JSON.stringify(result)}`);
  return result;
}

function shuffle<T>(list: T[], seed: number): T[] {
  const rand = rng(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

describe("encodeRecords + assembler", () => {
  it("keeps live note timestamps separate from taps and post-match text", () => {
    const report = makeReport(15);
    report.fields.liveNotes = [{ t: 215, body: "Got stuck under the trench" }];
    const records = [{ table: "reports" as const, record: report }];
    expect(complete(scanAll(encodeRecords(records)).last).records).toEqual(records);
  });

  it("round-trips a large report in one code", () => {
    const report = makeReport(200, 11);
    const codes = encodeRecords([{ table: "reports", record: report }]);
    expect(codes).toHaveLength(1);
    const done = complete(scanAll(codes).last);
    expect(done.records).toEqual([{ table: "reports", record: report }]);
    expect(done.rejected).toEqual([]);
  });

  it("round-trips every table it carries, together", () => {
    const items: QrItem[] = [
      { table: "reports", record: makeReport(60, 3) },
      { table: "pit", record: makePit() },
      { table: "notes", record: makeNote() },
      { table: "corrections", record: makeCorrection() },
      { table: "checkins", record: makeCheckin() },
    ];
    const done = complete(scanAll(encodeRecords(items)).last);
    const byId = (a: QrItem, b: QrItem) => a.record.id.localeCompare(b.record.id);
    expect([...done.records].sort(byId)).toEqual([...items].sort(byId));
  });

  it("keeps taps exact: undone taps, no-spot taps, repeated spots, time going backwards", () => {
    const report: Report = {
      ...makeReport(0, 4),
      taps: [
        { t: 0, c: "AC" },
        { t: 12, c: "F1", x: 0, y: 1000 },
        { t: 14, c: "F1", x: 0, y: 1000, u: 1 },
        { t: 13, c: "F5", x: 0, y: 1000 },
        { t: 30, c: "DF" },
        { t: 31, c: "F1", x: 0, y: 1000 },
        { t: 40, c: "FM", x: 999, y: 0 },
        { t: 41, c: "BD", u: 1 },
      ],
    };
    const done = complete(scanAll(encodeRecords([{ table: "reports", record: report }])).last);
    expect(done.records[0].record).toEqual(report);
  });

  it("keeps how long each held tap lasted", () => {
    const report: Report = {
      ...makeReport(0, 5),
      taps: [
        { t: 10, c: "SP", x: 100, y: 200 },
        { t: 11, c: "SV", d: 42 },
        { t: 60, c: "FM" },
        { t: 70, c: "SV", d: 1, u: 1 },
        { t: 90, c: "SV", d: 300 },
      ],
    };
    const done = complete(scanAll(encodeRecords([{ table: "reports", record: report }])).last);
    expect(done.records[0].record).toEqual(report);
  });

  it("falls back to plain taps when a tap has x without y", () => {
    const report: Report = { ...makeReport(5, 5), taps: [{ t: 1, c: "F1", x: 10 }, { t: 2, c: "F1", y: 20 }, { t: 3, c: "F1", x: 1, y: 2 }] };
    const done = complete(scanAll(encodeRecords([{ table: "reports", record: report }])).last);
    expect(done.records[0].record).toEqual(report);
  });

  it("drops the local dirty flag and is deterministic", () => {
    const report = makeReport(40, 6);
    const local: Local<Report> = { ...report, dirty: 1 };
    const codes = encodeRecords([{ table: "reports", record: local }]);
    expect(encodeRecords([{ table: "reports", record: report }])).toEqual(codes);
    const done = complete(scanAll(codes).last);
    expect(done.records[0].record).not.toHaveProperty("dirty");
  });

  it("refuses tables that never go by QR", () => {
    const rec = { id: "x", updatedAt: 1 };
    expect(() => encodeRecords([{ table: "photos", record: rec }])).toThrow(/Photos never go in QR codes/);
    for (const table of ["members", "settings", "assignments", "prescout", "videos", "picks"] as SyncedTable[]) {
      expect(() => encodeRecords([{ table, record: rec }])).toThrow(/don't go in QR codes/);
    }
  });

  it("refuses records that fail their schema", () => {
    const bad = { ...makeReport(3, 7), team: "254" };
    expect(() => encodeRecords([{ table: "reports", record: bad }])).toThrow(/team/);
  });

  it("returns no codes for no records and checks maxChars", () => {
    expect(encodeRecords([])).toEqual([]);
    expect(() => encodeRecords([{ table: "checkins", record: makeCheckin() }], { maxChars: 10 })).toThrow(RangeError);
  });
});

describe("multi-part messages", () => {
  const items: QrItem[] = [1, 2, 3, 4, 5, 6].map((i) => ({ table: "reports", record: makeReport(60, 100 + i) }));

  it("splits into even parts that each fit maxChars, with a valid header", () => {
    const codes = encodeRecords(items, { maxChars: 600 });
    expect(codes.length).toBeGreaterThan(2);
    const lengths = codes.map((c) => c.length);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(600);
    // Balanced: every part but the last is the same length, and the last isn't tiny.
    expect(new Set(lengths.slice(0, -1)).size).toBe(1);
    expect(lengths[lengths.length - 1]).toBeGreaterThan(lengths[0] / 2);
    const id = codes[0].slice(3, 7);
    codes.forEach((code, i) => {
      expect(code.slice(0, 3)).toBe("SK1");
      expect(code.slice(3, 7)).toBe(id);
      expect(code.slice(7, 9)).toBe(String(i + 1).padStart(2, "0"));
      expect(code.slice(9, 11)).toBe(String(codes.length).padStart(2, "0"));
      expect(code).toMatch(/^[0-9A-Z $%*+\-./:]+$/);
    });
  });

  it("assembles parts in any order, ignores duplicates, and completes once", () => {
    const codes = encodeRecords(items, { maxChars: 500 });
    const total = codes.length;
    const order = shuffle([...codes, codes[0], codes[2], codes[total - 1]], 9);
    const asm = createAssembler();
    const results = order.map((c) => asm.add(c));

    const completes = results.filter((r) => r.status === "complete");
    expect(completes).toHaveLength(1);
    expect(complete(completes[0]).records).toEqual(items);

    // Progress counts up by one for each new part and holds still on duplicates.
    let got = 0;
    for (const r of results) {
      if (r.status === "part") {
        if (r.duplicate) expect(r.got).toBe(got);
        else expect(r.got).toBe(++got);
        expect(r.total).toBe(total);
      } else if (r.status === "complete") {
        got = total;
      } else {
        expect(r.status).toBe("repeat");
        expect(got).toBe(total);
      }
    }
    // Scanning any part again after it completed changes nothing.
    expect(asm.add(codes[1])).toEqual({ status: "repeat", id: codes[0].slice(3, 7), total });
  });

  it("keeps two scouts' messages apart when their parts are interleaved", () => {
    const a = encodeRecords(items.slice(0, 3), { maxChars: 400 });
    const b = encodeRecords(items.slice(3), { maxChars: 400 });
    const asm = createAssembler();
    const mixed = shuffle([...a, ...b], 3);
    const done = mixed.map((c) => asm.add(c)).filter((r) => r.status === "complete").map(complete);
    expect(done).toHaveLength(2);
    expect(done.flatMap((d) => d.records)).toHaveLength(6);
  });

  it("forgets everything on reset", () => {
    const codes = encodeRecords(items.slice(0, 1));
    const asm = createAssembler();
    expect(asm.add(codes[0]).status).toBe("complete");
    expect(asm.add(codes[0]).status).toBe("repeat");
    asm.reset();
    expect(asm.add(codes[0]).status).toBe("complete");
  });
});

describe("bad input", () => {
  const [code] = encodeRecords([{ table: "reports", record: makeReport(30, 8) }]);

  it("says when a code isn't a Steakout code", () => {
    const asm = createAssembler();
    for (const text of ["", "HELLO", "https://example.com/SK1", "XK1ABCD0101BB8", "SKATE PARK", "SK0ABCD0101BB8"]) {
      expect(asm.add(text)).toMatchObject({ status: "error", error: "foreign" });
    }
  });

  it("says when a code is from a newer version", () => {
    const asm = createAssembler();
    expect(asm.add("SK2" + code.slice(3))).toMatchObject({ status: "error", error: "newer" });
    expect(asm.add("SKB" + code.slice(3))).toMatchObject({ status: "error", error: "newer" });
  });

  it("says when a code is damaged", () => {
    const asm = createAssembler();
    const swap = (i: number) => code.slice(0, i) + (code[i] === "A" ? "B" : "A") + code.slice(i + 1);
    const bad = [
      "SK1",
      "SK1AB", // header too short
      code.slice(0, 7) + "0201" + code.slice(11), // part 2 of 1
      code.slice(0, 7) + "0000" + code.slice(11),
      code.slice(0, 11), // no body
      code.slice(0, -1), // truncated body
      code.slice(0, 20) + "a" + code.slice(21), // not Base45
      swap(40), // one wrong character: checksum catches it
      swap(code.length - 3),
      code.slice(0, 3) + "ZZZZ" + code.slice(7), // header id doesn't match the body
    ];
    for (const text of bad) expect(asm.add(text)).toMatchObject({ status: "error", error: "damaged" });
    // A damaged scan doesn't block the good one.
    expect(asm.add(code).status).toBe("complete");
  });

  it("rejects parts whose count disagrees with earlier parts of the same id", () => {
    const codes = encodeRecords([1, 2, 3].map((i) => ({ table: "reports" as const, record: makeReport(60, i) })), { maxChars: 400 });
    const asm = createAssembler();
    expect(asm.add(codes[0]).status).toBe("part");
    const lying = codes[1].slice(0, 9) + "09" + codes[1].slice(11);
    expect(asm.add(lying)).toMatchObject({ status: "error", error: "damaged" });
  });

  it("tolerates whitespace around pasted text", () => {
    expect(createAssembler().add(`  ${code}\n`).status).toBe("complete");
  });

  it("rejects schema-invalid records and keeps the valid ones", () => {
    const good = makeReport(10, 21);
    const codes = rawCodes({
      r: [good, { ...makeReport(10, 22), team: "254" }, { ...makeReport(10, 23), station: "red4" }],
      n: [{ ...makeNote(), body: 42 }],
      z: [{ id: "from-the-future" }],
    });
    const done = complete(scanAll(codes).last);
    expect(done.records).toEqual([{ table: "reports", record: good }]);
    expect(done.rejected).toHaveLength(4);
    expect(done.rejected.map((r) => r.table).sort()).toEqual(["notes", "reports", "reports", "z"]);
    expect(done.rejected.find((r) => r.table === "z")?.id).toBe("from-the-future");
    expect(done.rejected.find((r) => r.reason.startsWith("team"))).toBeTruthy();
  });

  it("rejects a report whose packed taps don't line up", () => {
    const codes = rawCodes({ r: [{ ...makeReport(0, 24), taps: { t: [1, 2], c: "F1" } }] });
    const done = complete(scanAll(codes).last);
    expect(done.records).toEqual([]);
    expect(done.rejected[0].reason).toMatch(/line up/);
  });

  it("calls a well-formed code with an unreadable message damaged", () => {
    const asm = createAssembler();
    expect(asm.add(rawCodes([1, 2, 3])[0])).toMatchObject({ status: "error", error: "damaged" });
    expect(asm.add(rawCodes({ r: "nope" })[0])).toMatchObject({ status: "error", error: "damaged" });
  });
});

describe("format stability", () => {
  it("never changes the v1 dictionary", () => {
    // If this fails, someone edited dictionary.ts. Put it back and add a v2 instead.
    expect(DICTIONARY_V1.length).toBe(1370);
    expect(messageId(DICTIONARY_V1)).toBe("1.YQ");
  });

  it("still reads a code made by the first version", () => {
    // Scouts' phones and the head scout's device can run different builds at
    // an event. If this fails, v1 codes in the wild stopped decoding.
    const golden =
      "SK1$%6-0101L+HVJOIUOVO1E3G6/3:J44IEOVGMK8CN0V5WX$9G710W1/QMWEI*6F4.L5+MRL3DQ3AW48VS8VC95V84NNU0J$G3V5+JKIBI.4IS5SQ5ILXIBU6FICX81+MIJD67$E$U4VAM* J3BOERPCHM2 MJFQHCTW0WHQ9WH9CWDFF4:34CU019CT$R .4ZGG8$SNHR1*N:8TK%9-AN17RHE7 7B+WHWKI%92PFDVB4L/4S45X/HY I 5INWN.QO$O1IVCCPEB Q27LZEM4%MAUNR11NGHNN3QVA6HTRWECL4PGA4/44%R4D7E$5J1WMPOVX8Q4HQ:82WUEGCV3MN T7BJIUH2MDG3M.LRVSN-:D/TR0/PX0QT6P8YRBMUH.C6 A15P.WNG.T4ZET34-TDCNML1UUCO*2P9NE+/OZGS+ZR:RIR+LK2V.W0-254K5%6DSQH$N5C8NP5I:I9+59YR6X3GJ5VBVP%:6SQ755O10";
    const report: Report = {
      ...makeReport(0, 77),
      taps: [
        { t: 3, c: "AC" },
        { t: 25, c: "F1", x: 410, y: 220 },
        { t: 27, c: "F1", x: 410, y: 220, u: 1 },
        { t: 90, c: "F5", x: 600, y: 75 },
      ],
    };
    const done = complete(createAssembler().add(golden));
    expect(done.records).toEqual([
      { table: "reports", record: report },
      { table: "checkins", record: makeCheckin() },
    ]);
  });
});

describe("sizes", () => {
  it("fits a realistic 200-tap report in one code", () => {
    const cases: [string, QrItem[]][] = [
      ["check-in", [{ table: "checkins", record: makeCheckin() }]],
      ["note", [{ table: "notes", record: makeNote() }]],
      ["pit report", [{ table: "pit", record: makePit() }]],
      ["report, 0 taps", [{ table: "reports", record: makeReport(0, 30) }]],
      ["report, 60 taps", [{ table: "reports", record: makeReport(60, 31) }]],
      ["report, 200 taps", [{ table: "reports", record: makeReport(200, 32) }]],
      ["report, 300 taps", [{ table: "reports", record: makeReport(300, 33) }]],
      ["report, 60 taps, new spot every tap", [{ table: "reports", record: makeReport(60, 34, "every-tap") }]],
      ["report, 200 taps, new spot every tap", [{ table: "reports", record: makeReport(200, 35, "every-tap") }]],
      ["6 reports x 60 taps", [1, 2, 3, 4, 5, 6].map((i) => ({ table: "reports" as const, record: makeReport(60, 40 + i) }))],
    ];
    const rows = cases.map(([label, items]) => {
      const codes = encodeRecords(items);
      for (const c of codes) expect(c.length).toBeLessThanOrEqual(DEFAULT_MAX_CHARS);
      expect(complete(scanAll(codes).last).records).toHaveLength(items.length);
      return { label, codes: codes.length, chars: codes.map((c) => c.length).join("+"), version: codes.map(qrVersion).join("+") };
    });
    console.table(rows);

    const big = rows.find((r) => r.label === "report, 200 taps")!;
    expect(big.codes).toBe(1);
    expect(Number(big.version)).toBeLessThanOrEqual(22);
    expect(rows.find((r) => r.label === "report, 60 taps")!.codes).toBe(1);
  });

  it("fits 200 taps in one code across many random matches", () => {
    let worst = 0;
    for (let seed = 1000; seed < 1050; seed++) {
      const codes = encodeRecords([{ table: "reports", record: makeReport(200, seed) }]);
      expect(codes).toHaveLength(1);
      worst = Math.max(worst, codes[0].length);
    }
    console.log(`200-tap reports over 50 seeds: largest code ${worst} characters`);
  });
});
