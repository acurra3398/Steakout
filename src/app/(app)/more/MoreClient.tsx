"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ClipboardList, QrCode, ScanSearch, Wrench, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { QrShow } from "@/components/qr/QrShow";
import { Screen } from "@/components/shell/AppShell";
import { useSync } from "@/components/shell/SyncStatus";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { SyncedTable } from "@/lib/model";
import { usePref } from "@/lib/prefs";
import { encodeRecords } from "@/lib/qr/codec";
import { useMember } from "@/lib/session";
import { signOut } from "@/lib/supabase";
import { DemoPanel } from "@/components/shell/DemoPanel";
import { syncNow } from "@/lib/sync";

function Row({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: string }) {
  return (
    <Link href={href} className="flex h-12 items-center gap-3 px-4 text-[15px] transition-colors hover:bg-raised">
      <Icon className="size-[18px] text-ink-3" strokeWidth={1.5} />
      {label}
    </Link>
  );
}

export function MoreClient() {
  const { member, isLead } = useMember();
  const sync = useSync();
  const now = useNow();
  const [redLeft, setRedLeft] = usePref("redLeft", true);
  const [codes, setCodes] = useState<string[] | null>(null);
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
        const { dirty: _d, ...record } = r;
        items.push({ table, record });
      }
    }
    return items;
  }, []);

  return (
    <Screen title="More">
      <div className="space-y-6">
        <nav className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card lg:hidden">
          <Row href="/pit" icon={Wrench} label="Pit scouting" />
          <div className="border-t border-line" />
          <Row href="/prescout" icon={ScanSearch} label="Pre-scouting" />
          {isLead && (
            <>
              <div className="border-t border-line" />
              <Row href="/lead" icon={ClipboardList} label="Head scout" />
              <div className="border-t border-line" />
              <Row href="/scan" icon={QrCode} label="Scan codes" />
            </>
          )}
        </nav>

        <section id="codes" className="rounded-[var(--radius-card)] border border-line bg-card p-5">
          <h2 className="text-[17px] font-medium">Waiting to send</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {unsent?.length
              ? `${unsent.length} ${unsent.length === 1 ? "thing" : "things"} from this device haven't reached the team.`
              : "Everything from this device has reached the team."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void syncNow()}>
              Sync now
            </Button>
            {!!unsent?.length && (
              <Button variant="secondary" onClick={() => setCodes(encodeRecords(unsent as never))}>
                Show as QR code
              </Button>
            )}
          </div>
          {codes && (
            <div className="mt-5">
              <QrShow parts={codes} />
            </div>
          )}
          <p className="tabular mt-4 text-[13px] text-ink-3">
            {sync.lastSyncedAt ? `Last synced ${relTime(sync.lastSyncedAt, now)}` : "Not synced yet"}
            {sync.error ? ` · ${sync.error}` : ""}
          </p>
        </section>

        <section className="rounded-[var(--radius-card)] border border-line bg-card p-5">
          <h2 className="text-[17px] font-medium">Field view</h2>
          <p className="mt-1 text-[14px] text-ink-2">Which end red is on from where you sit.</p>
          <div className="mt-3 flex gap-2">
            {[true, false].map((v) => (
              <Button key={String(v)} variant={redLeft === v ? "default" : "secondary"} onClick={() => setRedLeft(v)}>
                Red on the {v ? "left" : "right"}
              </Button>
            ))}
          </div>
        </section>

        <DemoPanel currentId={member.id} />

        <section className="rounded-[var(--radius-card)] border border-line bg-card p-5">
          <h2 className="text-[17px] font-medium">{member.name}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {member.role === "lead" ? "Head scout" : "Scout"} · signed in with {member.via === "slack" ? "Slack" : "the team code"}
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
      </div>
    </Screen>
  );
}
