"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Route, GraduationCap, ListChecks, ChartNoAxesCombined, CircleHelp, ClipboardList, QrCode, ScanSearch, Trophy, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { QrShow } from "@/components/qr/QrShow";
import { Screen } from "@/components/shell/AppShell";
import { useSync } from "@/components/shell/SyncStatus";
import { Button } from "@/components/ui/button";
import { db, withoutDirty } from "@/lib/db";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { SyncedTable } from "@/lib/model";
import { usePref } from "@/lib/prefs";
import { encodeRecords } from "@/lib/qr/codec";
import { useMember } from "@/lib/session";
import { signOut } from "@/lib/supabase";
import { DemoPanel } from "@/components/shell/DemoPanel";
import { BUILD_ID, BUILD_TIME } from "@/components/shell/UpdateBanner";
import { syncNow } from "@/lib/sync";

/** A link to another area, its icon on a tile in that area's color. */
function Row({ href, icon: Icon, label, area }: { href: string; icon: LucideIcon; label: string; area: string }) {
  return (
    <Link href={href} data-area={area} className="flex h-14 items-center gap-3 px-4 text-[16px] font-semibold transition-colors hover:bg-area-soft">
      <span className="flex size-9 items-center justify-center rounded-[10px] bg-area-fill text-area-on shadow-[var(--shadow-press)]">
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      {label}
    </Link>
  );
}

export function MoreClient() {
  const { member, isLead } = useMember();
  const sync = useSync();
  const now = useNow();
  const [redLeft, setRedLeft] = usePref("redLeft", true);
  const [showCodes, setShowCodes] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  // Everything this device made that hasn't reached the team: reports, pit forms, notes.
  const unsent = useLiveQuery(async () => {
    const tables: SyncedTable[] = ["reports", "pit", "notes"];
    const items: { table: SyncedTable; record: Record<string, unknown> }[] = [];
    for (const table of tables) {
      for (const r of await db.table_(table).where("dirty").equals(1).toArray()) {
        if (table === "reports" && r.submittedAt == null) continue;
        items.push({ table, record: withoutDirty(r) });
      }
    }
    return items;
  }, []);

  return (
    <Screen title="More">
      <div className="space-y-6">
        <nav className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] lg:hidden">
          <Row href="/pit" icon={Wrench} label="Pit scouting" area="pit" />
          <div className="border-t border-line" />
          <Row href="/prescout" icon={ScanSearch} label="Pre-scouting" area="prescout" />
          <div className="border-t border-line" />
          <Row href="/scouts" icon={Trophy} label="Scoreboard" area="more" />
          {isLead && (
            <>
              <div className="border-t border-line" />
              <Row href="/lead" icon={ClipboardList} label="Head scout" area="lead" />
              <div className="border-t border-line" />
              <Row href="/scan" icon={QrCode} label="Scan codes" area="lead" />
            </>
          )}
          <div className="border-t border-line" />
          <Row href="/help" icon={CircleHelp} label="Help" area="more" />
        </nav>

        <nav aria-label="Scouting tools" className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
          <Row href="/tools?view=reports" icon={ListChecks} label="My reports" area="scout" />
          <Row href="/tools?view=training" icon={GraduationCap} label="Scout training" area="scout" />
          <Row href="/tools?view=paths" icon={Route} label="Autonomous paths" area="prescout" />
          {isLead && <Row href="/tools?view=validation" icon={ChartNoAxesCombined} label="Fuel validation" area="lead" />}
        </nav>

        <section id="codes" className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5">
          <h2 className="text-[18px] leading-6 font-bold">Waiting to send</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {!unsent ? "Checking this device…" : unsent.length
              ? `${unsent.length} ${unsent.length === 1 ? "thing" : "things"} from this device haven't reached the team.`
              : "No reports, pit forms or notes waiting on this device."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void syncNow()}>
              Sync now
            </Button>
            {!!unsent?.length && (
              <Button variant="secondary" onClick={() => setShowCodes(!showCodes)}>
                Show as QR code
              </Button>
            )}
          </div>
          {showCodes && !!unsent?.length && (
            <div className="mt-5">
              <QrShow key={unsent.map(i => i.record.id + "-" + i.record.updatedAt).join("|")} parts={encodeRecords(unsent)} />
            </div>
          )}
          <p className="tabular mt-4 text-[13px] text-ink-3">
            {sync.lastSyncedAt ? `Last synced ${relTime(sync.lastSyncedAt, now)}` : "Not synced yet"}
            {sync.error ? ` · ${sync.error}` : ""}
          </p>
        </section>

        <section className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5">
          <h2 className="text-[18px] leading-6 font-bold">Field view</h2>
          <p className="mt-1 text-[14px] text-ink-2">Which end red is on from where you sit.</p>
          <div className="mt-3 grid gap-2 min-[380px]:flex">
            {[true, false].map((v) => (
              <Button key={String(v)} variant={redLeft === v ? "default" : "secondary"} onClick={() => setRedLeft(v)}>
                Red on the {v ? "left" : "right"}
              </Button>
            ))}
          </div>
        </section>

        <DemoPanel currentId={member.id} />

        <section className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5">
          <h2 className="text-[18px] leading-6 font-bold">{member.name}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {member.role === "lead" ? "Head scout" : "Scout"} · joined with {member.via === "slack" ? "Slack" : "the team code"}
          </p>
          {persisted === false && (
            <p className="mt-3 text-[13px] text-ink-3">
              This browser may clear Steakout&rsquo;s data when space runs low. Adding it to your home screen keeps it safe.
            </p>
          )}
          <Button variant="secondary" className="mt-4" onClick={() => void signOut()}>
            Sign out
          </Button>
        </section>
        <p className="tabular px-1 text-center text-[12px] text-ink-3">
          Steakout build <span className="font-mono">{BUILD_ID}</span>
          {BUILD_TIME ? ` · ${new Date(BUILD_TIME).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}
        </p>
      </div>
    </Screen>
  );
}
