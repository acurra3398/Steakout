"use client";

import {
  Binoculars,
  ClipboardList,
  Ellipsis,
  House,
  ListOrdered,
  QrCode,
  ScanSearch,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { NexusBanner } from "@/components/nexus/NexusBanner";
import { ReceiptsProvider } from "@/components/receipts/ReceiptPlayer";
import { useBundle, useEventKey } from "@/lib/event";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { SyncStatus } from "./SyncStatus";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  lead?: boolean;
  /** Shown in the phone tab bar. The rest live under More. */
  tab?: boolean;
}

const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: House, tab: true },
  { href: "/scout", label: "Scout", icon: Binoculars, tab: true },
  { href: "/teams", label: "Teams", icon: Users, tab: true },
  { href: "/picks", label: "Pick list", icon: ListOrdered, tab: true },
  { href: "/pit", label: "Pit", icon: Wrench },
  { href: "/prescout", label: "Pre-scout", icon: ScanSearch },
  { href: "/lead", label: "Head scout", icon: ClipboardList, lead: true },
  { href: "/scan", label: "Scan codes", icon: QrCode, lead: true },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function Wordmark() {
  return (
    <span className="flex items-baseline gap-2">
      <span className="text-[17px] leading-none font-semibold tracking-[-0.01em]">Steakout</span>
      <span className="font-mono text-[12px] leading-none text-ink-3">686</span>
    </span>
  );
}

/** Event name and how fresh the stats are. Always visible, per the spec. */
export function EventLine({ className }: { className?: string }) {
  const eventKey = useEventKey();
  const bundle = useBundle(eventKey);
  const now = useNow();
  if (!eventKey) return <p className={cn("text-[13px] text-ink-3", className)}>No event picked yet</p>;
  if (!bundle) return <p className={cn("text-[13px] text-ink-3", className)}>{eventKey} · not downloaded</p>;
  const name = bundle.event.short_name || bundle.event.name;
  return (
    <p className={cn("tabular truncate text-[13px] text-ink-3", className)}>
      {name} · stats {relTime(bundle.fetched.tba, now)}
    </p>
  );
}

function Sidebar({ isLead }: { isLead: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-card px-3 py-5 lg:flex">
      <Link href="/" className="px-3">
        <Wordmark />
      </Link>
      <EventLine className="mt-2 px-3" />
      <nav className="mt-6 flex flex-col gap-0.5">
        {NAV.filter((n) => !n.lead || isLead).map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg px-3 text-[14px] text-ink-2 transition-colors hover:bg-raised hover:text-ink",
              isActive(pathname, n.href) && "bg-raised text-ink",
            )}
          >
            <n.icon className="size-[18px] text-ink-3" strokeWidth={1.5} />
            {n.label}
          </Link>
        ))}
        <Link
          href="/more"
          className={cn(
            "flex h-9 items-center gap-2.5 rounded-lg px-3 text-[14px] text-ink-2 transition-colors hover:bg-raised hover:text-ink",
            isActive(pathname, "/more") && "bg-raised text-ink",
          )}
        >
          <Ellipsis className="size-[18px] text-ink-3" strokeWidth={1.5} />
          Settings
        </Link>
      </nav>
      <div className="mt-auto px-1">
        <SyncStatus />
      </div>
    </aside>
  );
}

function TabBar() {
  const pathname = usePathname();
  const tabs = [...NAV.filter((n) => n.tab), { href: "/more", label: "More", icon: Ellipsis }];
  const moreActive = !tabs.slice(0, -1).some((t) => isActive(pathname, t.href));
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur lg:hidden">
      <div className="grid h-14 grid-cols-5">
        {tabs.map((t) => {
          const active = t.href === "/more" ? moreActive : isActive(pathname, t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 text-[11px] leading-none text-ink-3 transition-colors",
                active && "text-ink",
              )}
            >
              <t.icon className="size-5" strokeWidth={1.5} />
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Wraps every signed-in page: sends visitors to /welcome, then draws the nav. */
export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();

  useEffect(() => {
    if (me.status === "signed-out" || me.status === "not-joined" || me.status === "unconfigured") {
      router.replace("/welcome");
    }
  }, [me.status, router]);

  if (me.status !== "member") {
    return <div className="flex min-h-dvh items-center justify-center text-[13px] text-ink-3">Loading</div>;
  }

  return (
    <ReceiptsProvider>
      <div className="flex min-h-dvh">
        <Sidebar isLead={me.isLead} />
        <div className="min-w-0 flex-1 pb-[calc(56px+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
          <NexusBanner />
        </div>
        <TabBar />
      </div>
    </ReceiptsProvider>
  );
}

/** A page: title row with optional actions, the event line on phones, then content. */
export function Screen({
  title,
  actions,
  back,
  children,
  wide,
}: {
  title: ReactNode;
  actions?: ReactNode;
  back?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className={cn("pt-safe mx-auto w-full px-4 pb-8 sm:px-6 lg:px-8", wide ? "max-w-[1440px]" : "max-w-3xl")}>
      <header className="flex min-h-14 items-center gap-3 pt-3 lg:pt-6">
        {back && (
          <Link href={back} className="-ml-2 rounded-md px-2 py-1 text-[14px] text-ink-2 hover:bg-raised">
            Back
          </Link>
        )}
        <h1 className="min-w-0 flex-1 truncate text-[22px] leading-7 font-medium tracking-[-0.01em]">{title}</h1>
        <div className="flex items-center gap-2">
          {actions}
          <SyncStatus compact className="lg:hidden" />
        </div>
      </header>
      <EventLine className="-mt-1 mb-4 lg:hidden" />
      <div className="lg:mt-4">{children}</div>
    </main>
  );
}
