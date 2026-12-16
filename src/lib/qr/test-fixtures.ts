import type { Checkin, Correction, Note, PitReport, Report, Tap } from "@/lib/model";

/** Small seeded PRNG (mulberry32) so test data and size numbers are stable. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function uuid(rand: () => number): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const v = Math.floor(rand() * 16);
    return (ch === "x" ? v : (v & 3) | 8).toString(16);
  });
}

const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));

/**
 * A report shaped like real scouting of REBUILT: fuel taps in bursts of 3-12
 * at one spot, the robot moving between most bursts, a few misses and passes,
 * the odd tower or problem tap with no spot, and about 2% undone.
 *
 * spots: "bursts" (realistic) or "every-tap" (worst case: every tap at a fresh
 * random spot, which compresses badly).
 */
export function makeReport(taps: number, seed = 1, spots: "bursts" | "every-tap" = "bursts"): Report {
  const rand = rng(seed);
  const list: Tap[] = [];
  let t = 8;
  let x = 200 + Math.floor(rand() * 600);
  let y = Math.floor(rand() * 1000);
  while (list.length < taps) {
    if (rand() < 0.7) {
      x = clamp(x + (rand() - 0.5) * 300);
      y = clamp(y + (rand() - 0.5) * 300);
    }
    const burst = 3 + Math.floor(rand() * 10);
    const main = rand() < 0.75 ? "F1" : rand() < 0.5 ? "F5" : "PS";
    for (let k = 0; k < burst && list.length < taps; k++) {
      t += 1 + Math.floor(rand() * 4);
      if (spots === "every-tap") {
        x = Math.floor(rand() * 1001);
        y = Math.floor(rand() * 1001);
      }
      const c = rand() < 0.08 ? "FM" : rand() < 0.08 ? "FT" : main;
      const tap: Tap = { t, c, x, y };
      if (rand() < 0.02) tap.u = 1;
      list.push(tap);
    }
    t += 15 + Math.floor(rand() * 60);
    if (rand() < 0.15 && list.length < taps) {
      t += 1;
      list.push({ t, c: ["DF", "BD", "RC", "EF", "E2"][Math.floor(rand() * 5)] });
    }
  }
  const now = 1_797_000_000_000 + Math.floor(rand() * 1e8);
  return {
    id: uuid(rand),
    updatedAt: now + 180_412,
    deletedAt: null,
    eventKey: "2026casj",
    matchKey: "2026casj_qm14",
    team: 254,
    station: "red2",
    scoutId: uuid(rand),
    scoutName: "Maya Rodriguez",
    deviceId: uuid(rand),
    game: "rebuilt2026",
    startedAt: now,
    taps: list,
    fields: {
      startPos: { x: 120, y: 640 },
      driving: 4,
      notes: "Fast cycles, struggled under defense in shift 3. Climbed L2.",
    },
    noShow: false,
    createdAt: now - 30_211,
    submittedAt: now + 175_003,
  };
}

export function makePit(seed = 2): PitReport {
  const rand = rng(seed);
  return {
    id: uuid(rand),
    updatedAt: 1_797_000_100_000,
    eventKey: "2026casj",
    team: 1678,
    scoutId: uuid(rand),
    scoutName: "Theo Park",
    fields: { drivetrain: "swerve", trench: true, bump: false, intake: ["floor", "depot"], notes: "Spare swerve module on the cart" },
    createdAt: 1_797_000_000_000,
  };
}

export function makeNote(seed = 3): Note {
  const rand = rng(seed);
  return {
    id: uuid(rand),
    updatedAt: 1_797_000_200_000,
    deletedAt: null,
    eventKey: "2026casj",
    kind: "mistake",
    team: 254,
    matchKey: "2026casj_qm14",
    reportId: uuid(rand),
    body: "Started the timer about 2 s late",
    authorId: uuid(rand),
    authorName: "Maya Rodriguez",
    resolvedAt: null,
    createdAt: 1_797_000_190_000,
  };
}

export function makeCorrection(seed = 4): Correction {
  const rand = rng(seed);
  return {
    id: uuid(rand),
    updatedAt: 1_797_000_300_000,
    eventKey: "2026casj",
    targetId: uuid(rand),
    kind: "shift",
    value: 20,
    note: null,
    byId: uuid(rand),
    byName: "Sam Lee",
    createdAt: 1_797_000_300_000,
  };
}

export function makeCheckin(seed = 5): Checkin {
  const rand = rng(seed);
  const scoutId = uuid(rand);
  return { id: `2026casj:${scoutId}`, updatedAt: 1_797_000_400_000, eventKey: "2026casj", scoutId, present: true };
}
