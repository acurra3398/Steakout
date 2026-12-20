"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { sectionsFor } from "@/components/help/topics";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { pageTip } from "@/lib/buddy";
import { Cow } from "./CowBuddy";
import { useHeaderSay } from "./say-store";

const FIRST = 4_000;
const EVERY = 50_000;
const SHOW = 7_000;

/**
 * Bessie in the corner of every screen. Every so often she says something in a
 * bubble that doesn't block taps. Tapping her opens help for the page.
 * She stays quiet when the page already has a talking cow of its own.
 */
export function HeaderCow() {
  const pathname = usePathname();
  const custom = useHeaderSay();
  const [turn, setTurn] = useState(0);
  const [talking, setTalking] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let hide: ReturnType<typeof setTimeout> | undefined;
    const speak = () => {
      if (document.hidden || document.querySelector("[data-inline-buddy]")) return;
      setTurn((t) => t + 1);
      setTalking(true);
      clearTimeout(hide);
      hide = setTimeout(() => setTalking(false), SHOW);
    };
    const first = setTimeout(speak, FIRST);
    const every = setInterval(speak, EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(every);
      clearTimeout(hide);
      setTalking(false);
    };
  }, [pathname]);

  const line = custom ? custom(turn) : pageTip(pathname, pathname, turn);
  const sections = sectionsFor(pathname);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setTalking(false);
          setOpen(true);
        }}
        aria-label="Bessie. Help for this page"
        className="flex size-11 items-center justify-center rounded-full transition-transform active:scale-[0.94]"
      >
        <Cow mood={talking ? line.mood : "chill"} className="size-10" />
      </button>
      {talking && (
        <span
          key={line.text}
          role="status"
          className="buddy-in pointer-events-none absolute top-full right-0 z-30 mt-1 w-max max-w-[min(17rem,calc(100vw-2rem))] rounded-[16px] rounded-tr-[4px] border border-line bg-card px-3.5 py-2.5 text-[15px] leading-5 font-semibold text-ink shadow-[var(--shadow-float)]"
        >
          {line.text}
        </span>
      )}
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader className="flex-row items-center gap-3 text-left">
            <Cow mood="cheer" className="size-14" />
            <div className="min-w-0">
              <DrawerTitle className="text-[18px]">Need a hand?</DrawerTitle>
              <DrawerDescription className="text-[14px] text-ink-2">Here&rsquo;s what people ask about on this page.</DrawerDescription>
            </div>
          </DrawerHeader>
          <div className="max-h-[60dvh] overflow-y-auto px-4 pb-2">
            {sections.map((s) => (
              <section key={s.title} aria-label={s.title} className="mb-4">
                <h3 className="mb-1.5 px-1 text-[15px] font-bold text-ink-2">{s.title}</h3>
                <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
                  {s.topics.map((t, i) => (
                    <details key={t.q} className={i > 0 ? "group border-t border-line" : "group"}>
                      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 flex-1">{t.q}</span>
                        <ChevronDown className="size-[18px] shrink-0 text-ink-3 transition-transform group-open:rotate-180" strokeWidth={2} aria-hidden />
                      </summary>
                      <p className="px-4 pb-3 text-[15px] leading-6 text-ink-2">{t.a}</p>
                    </details>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div className="pb-safe px-4 pt-1 pb-4">
            <Link
              href="/help"
              onClick={() => setOpen(false)}
              className="flex min-h-12 items-center justify-center rounded-[14px] bg-raised text-[15px] font-semibold text-ink"
            >
              All help
            </Link>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
