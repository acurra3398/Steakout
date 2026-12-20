"use client";

import { ChevronDown } from "lucide-react";
import { SECTIONS } from "@/components/help/topics";
import { Screen } from "@/components/shell/AppShell";

export function HelpClient() {
  return (
    <Screen title="Help">
      <div className="space-y-8">
        {SECTIONS.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h2 className="mb-2 px-1 text-[18px] leading-6 font-bold">{section.title}</h2>
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)]">
              {section.topics.map((t, i) => (
                <details key={t.q} className={i > 0 ? "group border-t border-line" : "group"}>
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">{t.q}</span>
                    <ChevronDown
                      className="size-[18px] shrink-0 text-ink-3 transition-transform group-open:rotate-180"
                      strokeWidth={2}
                      aria-hidden
                    />
                  </summary>
                  <p className="px-4 pb-4 text-[15px] leading-6 text-ink-2">{t.a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Screen>
  );
}
