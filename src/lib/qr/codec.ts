import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import type { z } from "zod";
import { SYNCED, type Report, type SyncedTable, type Tap } from "@/lib/model";
import { BASE45_ALPHABET, decodeBase45, encodeBase45 } from "./base45";
import { DICTIONARY_V1 } from "./dictionary";

/*
 * Offline transfer by QR code: scouts' phones to the head scout, one way.
 *
 * Pipeline: records -> compact JSON -> deflate (level 9, preset dictionary)
 * -> split into parts -> Base45 each part -> header + part = one QR code.
 * Base45 only uses QR's alphanumeric set, so codes are about 30% smaller than
 * the same bytes in byte mode.
 *
 * Every code starts with an 11-character header, all Base45-safe:
 *
 *   SK 1 IIII PP NN <Base45 body>
 *   |  | |    |  |
 *   |  | |    |  +-- part count, 2 decimal digits, 01-99
 *   |  | |    +----- part number, 2 decimal digits, 01 to the count
 *   |  | +---------- message id: 4 Base45 characters
 *   |  +------------ format version. A higher digit or letter means a newer app
 *   +--------------- "SK" for Steakout
 *
 * The message id is a 32-bit FNV-1a hash of the whole deflated message,
 * mod 45^4. So it doubles as a checksum: after joining the parts the reader
 * hashes them again, which catches parts from two different messages and any
 * damage QR's own error correction let through. It also makes encoding
 * deterministic: showing the same records again gives the same codes, so
 * parts scanned from an earlier showing still count.
 *
 * Each part's bytes are Base45-encoded on their own, so every code can be
 * checked the moment it is scanned.
 *
 * Duplicates are harmless at every level. A repeated part is ignored, a
 * repeated message is reported as "repeat", and every record has a stable id
 * that mergeRemote keys on, keeping the newer updatedAt.
 */

export const QR_TABLES = ["reports", "pit", "notes", "corrections", "checkins"] as const;
export type QrTable = (typeof QR_TABLES)[number];

type RecordOf<T extends SyncedTable> = z.infer<(typeof SYNCED)[T]["schema"]>;
/** One record that came in or goes out by QR code. */
export type QrItem = { [T in QrTable]: { table: T; record: RecordOf<T> } }[QrTable];

/**
 * Default most characters per code, header included.
 *
 * 1100 Base45 characters fit QR version 22 at error correction M (1134
 * alphanumeric max): 105 modules across, 113 with the quiet zone. Full width
 * on a small iPhone (375 pt) that is about 3 pt per module, so a phone camera
 * 20-30 cm away sees each module as 4 or more pixels in a 1080p frame, more
 * than zxing needs, with margin left for blur, glare and a dim gym. Bigger
 * versions shrink the modules and fail more often on cheap cameras. Smaller
 * ones mean more codes per report and a longer wait while they cycle. A
 * realistic 200-tap report fits in one code at this size.
 */
export const DEFAULT_MAX_CHARS = 1100;

const PREFIX = "SK";
const VERSION = "1";
const HEADER_LENGTH = 11;
const MAX_PARTS = 99;
const ID_SPACE = 45 ** 4;
const HEADER = /^SK([0-9A-Z])([0-9A-Z $%*+\-./:]{4})(\d\d)(\d\d)/;

/** Short keys for tables inside a message. Order here is order in the JSON. */
const TABLE_CODE: Record<QrTable, string> = { reports: "r", pit: "p", notes: "n", corrections: "c", checkins: "k" };
const CODE_TABLE = new Map(QR_TABLES.map((t) => [TABLE_CODE[t], t] as const));

const isQrTable = (table: string): table is QrTable => (QR_TABLES as readonly string[]).includes(table);

// ---------------------------------------------------------------- encoding

export interface EncodeOptions {
  /** Most characters in one code, header included. Default DEFAULT_MAX_CHARS. */
  maxChars?: number;
}

/**
 * Turn records into QR code texts, one string per code. Throws on tables that
 * never go by QR (photos, members, settings and the head scout's own tables)
 * and on records that fail their schema. Returns [] for no records.
 */
export function encodeRecords(
  items: ReadonlyArray<{ table: SyncedTable; record: object }>,
  opts: EncodeOptions = {},
): string[] {
  const maxChars = opts.maxChars ?? DEFAULT_MAX_CHARS;
  if (!Number.isInteger(maxChars) || maxChars < HEADER_LENGTH + 3) {
    throw new RangeError(`maxChars must be a whole number of at least ${HEADER_LENGTH + 3}`);
  }
  if (items.length === 0) return [];

  const groups = new Map<QrTable, unknown[]>();
  for (const { table, record } of items) {
    if (!isQrTable(table)) {
      throw new Error(
        table === "photos"
          ? "Photos never go in QR codes. They upload when there is internet"
          : `${table} records don't go in QR codes`,
      );
    }
    const parsed = SYNCED[table].schema.safeParse(record);
    if (!parsed.success) {
      const id = (record as { id?: unknown }).id;
      throw new Error(`Can't put ${table} record ${String(id)} in a QR code: ${firstIssue(parsed.error)}`);
    }
    const out = table === "reports" ? packReport(parsed.data as Report) : parsed.data;
    const list = groups.get(table) ?? [];
    list.push(out);
    groups.set(table, list);
  }

  const message: Record<string, unknown[]> = {};
  for (const table of QR_TABLES) {
    const list = groups.get(table);
    if (list) message[TABLE_CODE[table]] = list;
  }
  const bytes = deflateSync(strToU8(JSON.stringify(message)), { level: 9, dictionary: DICTIONARY_V1 });
  return split(bytes, maxChars);
}

function split(bytes: Uint8Array, maxChars: number): string[] {
  const id = messageId(bytes);
  // Bytes per part: 3 characters carry 2 bytes, so keep it even.
  const cap = Math.floor((maxChars - HEADER_LENGTH) / 3) * 2;
  let count = Math.max(1, Math.ceil(bytes.length / cap));
  // Even out the parts so every code is the same QR version and scans alike.
  let size = Math.ceil(bytes.length / count);
  if (size % 2) size += 1;
  count = Math.max(1, Math.ceil(bytes.length / size));
  if (count > MAX_PARTS) {
    throw new Error(`Too much for QR codes (${count} codes). Send fewer records at a time`);
  }
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const body = encodeBase45(bytes.subarray(i * size, (i + 1) * size));
    parts.push(PREFIX + VERSION + id + pad2(i + 1) + pad2(count) + body);
  }
  return parts;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** FNV-1a (32-bit) of the bytes, as 4 Base45 characters. */
export function messageId(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  let v = (h >>> 0) % ID_SPACE;
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += BASE45_ALPHABET[v % 45];
    v = Math.floor(v / 45);
  }
  return out;
}

// ------------------------------------------------------------ compact taps

/**
 * Taps are most of a report, so they go column by column instead of as
 * objects. Fuel taps come in bursts at one spot, so a position is only written
 * when it changes.
 *
 *   t: time deltas, tenths of a second since the tap before (first from 0)
 *   c: all two-character codes, joined
 *   p: [index delta, x, y] each time a located tap's spot changes
 *   n: index deltas of taps with no spot
 *   u: index deltas of undone taps
 *   d: [index delta, tenths] for taps held down (how long the robot shot)
 *
 * Taps with x but no y (or y but no x) don't fit this, so a report with any of
 * those keeps its plain tap array. The reader accepts either form.
 */
interface PackedTaps {
  t: number[];
  c: string;
  p?: number[];
  n?: number[];
  u?: number[];
  d?: number[];
}

function packReport(report: Report): Omit<Report, "taps"> & { taps: PackedTaps | Tap[] } {
  const taps = report.taps;
  if (taps.some((tap) => (tap.x === undefined) !== (tap.y === undefined))) return report;
  const t: number[] = [];
  const p: number[] = [];
  const n: number[] = [];
  const u: number[] = [];
  const d: number[] = [];
  let lastD = 0;
  let codes = "";
  let lastT = 0;
  let lastP = 0;
  let lastN = 0;
  let lastU = 0;
  let cx: number | undefined;
  let cy: number | undefined;
  taps.forEach((tap, i) => {
    t.push(tap.t - lastT);
    lastT = tap.t;
    codes += tap.c;
    if (tap.x === undefined || tap.y === undefined) {
      n.push(i - lastN);
      lastN = i;
    } else if (tap.x !== cx || tap.y !== cy) {
      p.push(i - lastP, tap.x, tap.y);
      lastP = i;
      cx = tap.x;
      cy = tap.y;
    }
    if (tap.u) {
      u.push(i - lastU);
      lastU = i;
    }
    if (tap.d !== undefined) {
      d.push(i - lastD, tap.d);
      lastD = i;
    }
  });
  const packed: PackedTaps = { t, c: codes };
  if (p.length) packed.p = p;
  if (n.length) packed.n = n;
  if (u.length) packed.u = u;
  if (d.length) packed.d = d;
  return { ...report, taps: packed };
}

function unpackReport(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const taps = (raw as { taps?: unknown }).taps;
  if (Array.isArray(taps) || !taps || typeof taps !== "object") return raw;
  return { ...raw, taps: unpackTaps(taps as Record<string, unknown>) };
}

const isIntArray = (v: unknown): v is number[] => Array.isArray(v) && v.every((n) => Number.isInteger(n));

function unpackTaps(packed: Record<string, unknown>): Tap[] {
  const { t, c } = packed;
  const p = packed.p ?? [];
  const n = packed.n ?? [];
  const u = packed.u ?? [];
  const dur = packed.d ?? [];
  if (!isIntArray(dur) || dur.length % 2) throw new Error("Tap durations are malformed");
  const held = new Map<number, number>();
  for (let k = 0, at = 0; k < dur.length; k += 2) held.set((at += dur[k]), dur[k + 1]);
  if (!isIntArray(t) || typeof c !== "string" || c.length !== t.length * 2) throw new Error("Tap columns don't line up");
  if (!isIntArray(p) || p.length % 3 || !isIntArray(n) || !isIntArray(u)) throw new Error("Tap columns are malformed");

  const indexes = (deltas: number[]) => {
    const out = new Set<number>();
    let at = 0;
    for (const d of deltas) out.add((at += d));
    return out;
  };
  const noSpot = indexes(n);
  const undone = indexes(u);

  const taps: Tap[] = [];
  let time = 0;
  let pi = 0;
  let nextSpot = p.length ? p[0] : -1;
  let cx: number | undefined;
  let cy: number | undefined;
  for (let i = 0; i < t.length; i++) {
    time += t[i];
    const tap: Tap = { t: time, c: c.slice(i * 2, i * 2 + 2) };
    if (!noSpot.has(i)) {
      if (pi < p.length && i === nextSpot) {
        cx = p[pi + 1];
        cy = p[pi + 2];
        pi += 3;
        if (pi < p.length) nextSpot = i + p[pi];
      }
      if (cx === undefined || cy === undefined) throw new Error("Located tap has no spot");
      tap.x = cx;
      tap.y = cy;
    }
    if (undone.has(i)) tap.u = 1;
    if (held.has(i)) tap.d = held.get(i)!;
    taps.push(tap);
  }
  if (pi !== p.length) throw new Error("Tap spots left over");
  return taps;
}

// ---------------------------------------------------------------- decoding

export type QrErrorKind = "foreign" | "newer" | "damaged";

export interface RejectedRecord {
  /** Table name, or the raw short key if this version doesn't know it. */
  table: string;
  id: string | null;
  reason: string;
}

export type AddResult =
  /** One part stored (or seen before, if duplicate). */
  | { status: "part"; id: string; part: number; got: number; total: number; duplicate: boolean }
  /** All parts are in. records passed their schemas; rejected ones did not. */
  | { status: "complete"; id: string; total: number; records: QrItem[]; rejected: RejectedRecord[] }
  /** A code from a message that already completed. Nothing to do. */
  | { status: "repeat"; id: string; total: number }
  | { status: "error"; error: QrErrorKind; message: string };

export interface Assembler {
  add(text: string): AddResult;
  reset(): void;
}

const ERRORS: Record<QrErrorKind, string> = {
  foreign: "Not a Steakout code",
  newer: "This code is from a newer version of Steakout. Update this device to read it",
  damaged: "Code is damaged. Scan it again",
};

const fail = (error: QrErrorKind, message = ERRORS[error]): AddResult => ({ status: "error", error, message });

/** Collects parts by message id, in any order, and decodes a message once all its parts are in. */
export function createAssembler(): Assembler {
  const pending = new Map<string, { total: number; got: number; parts: (Uint8Array | undefined)[] }>();
  const done = new Map<string, number>();

  return {
    add(text) {
      const s = text.trim();
      if (!s.startsWith(PREFIX)) return fail("foreign");
      const m = HEADER.exec(s);
      if (!m) return s[2] === VERSION ? fail("damaged") : fail("foreign");
      const [, version, id, partText, totalText] = m;
      if (version !== VERSION) return version > VERSION ? fail("newer") : fail("foreign");

      const part = Number(partText);
      const total = Number(totalText);
      if (total < 1 || part < 1 || part > total) return fail("damaged");
      const finished = done.get(id);
      if (finished !== undefined) return { status: "repeat", id, total: finished };

      let body: Uint8Array;
      try {
        body = decodeBase45(s.slice(HEADER_LENGTH));
      } catch {
        return fail("damaged");
      }
      if (body.length === 0) return fail("damaged");

      let entry = pending.get(id);
      if (!entry) {
        entry = { total, got: 0, parts: new Array(total) };
        pending.set(id, entry);
      } else if (entry.total !== total) {
        return fail("damaged", "These codes don't belong together. Scan them again");
      }
      if (entry.parts[part - 1]) {
        return { status: "part", id, part, got: entry.got, total, duplicate: true };
      }
      entry.parts[part - 1] = body;
      entry.got += 1;
      if (entry.got < total) return { status: "part", id, part, got: entry.got, total, duplicate: false };

      pending.delete(id);
      const bytes = concat(entry.parts as Uint8Array[]);
      if (messageId(bytes) !== id) return fail("damaged");
      let decoded: { records: QrItem[]; rejected: RejectedRecord[] };
      try {
        decoded = decodeMessage(bytes);
      } catch {
        return fail("damaged");
      }
      done.set(id, total);
      return { status: "complete", id, total, ...decoded };
    },
    reset() {
      pending.clear();
      done.clear();
    },
  };
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Inflate, parse and validate one whole message. Throws if the message itself is unreadable. */
function decodeMessage(bytes: Uint8Array): { records: QrItem[]; rejected: RejectedRecord[] } {
  const json: unknown = JSON.parse(strFromU8(inflateSync(bytes, { dictionary: DICTIONARY_V1 })));
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Message is not an object");

  const records: QrItem[] = [];
  const rejected: RejectedRecord[] = [];
  for (const [code, list] of Object.entries(json)) {
    if (!Array.isArray(list)) throw new Error("Message group is not a list");
    const table = CODE_TABLE.get(code);
    for (const raw of list) {
      const rawId = raw && typeof raw === "object" ? (raw as { id?: unknown }).id : undefined;
      const id = typeof rawId === "string" ? rawId : null;
      if (!table) {
        rejected.push({ table: code, id, reason: "This version of Steakout doesn't know this kind of record" });
        continue;
      }
      try {
        const parsed = SYNCED[table].schema.safeParse(table === "reports" ? unpackReport(raw) : raw);
        if (parsed.success) records.push({ table, record: parsed.data } as QrItem);
        else rejected.push({ table, id, reason: firstIssue(parsed.error) });
      } catch (err) {
        rejected.push({ table, id, reason: err instanceof Error ? err.message : "Unreadable record" });
      }
    }
  }
  return { records, rejected };
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid record";
  return issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message;
}
