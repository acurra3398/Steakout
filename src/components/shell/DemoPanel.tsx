"use client";

import { Button } from "@/components/ui/button";
import { DEMO_MEMBERS, isDemo, resetDemo, setDemoUser } from "@/lib/demo";

/** Only in demo mode: switch between the head scout and a scout, or start over. */
export function DemoPanel({ currentId }: { currentId: string }) {
  if (!isDemo()) return null;
  return (
    <section className="rounded-[var(--radius-card)] border border-dashed border-line-strong bg-card p-5">
      <h2 className="text-[18px] leading-6 font-bold">Demo data</h2>
      <p className="mt-1 text-[14px] text-ink-2">
        Battle o&rsquo; Baltimore 2026, partway through quals. The teams, schedule, scores, climbs and match videos are
        real, from The Blue Alliance. The scouts, their reports, pit answers and notes are made up. Nothing here leaves
        this device.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {DEMO_MEMBERS.slice(0, 3).map((m) => (
          <Button
            key={m.id}
            size="sm"
            variant={m.id === currentId ? "default" : "secondary"}
            onClick={() => setDemoUser(m.id)}
          >
            {m.name} · {m.role === "lead" ? "head scout" : "scout"}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => void resetDemo()}>
          Reset demo
        </Button>
      </div>
    </section>
  );
}
