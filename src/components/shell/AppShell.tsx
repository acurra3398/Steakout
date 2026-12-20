"use client";

import {
  Binoculars,
  ChevronLeft,
  ClipboardList,
  Ellipsis,
  House,
  ListOrdered,
  QrCode,
  ScanSearch,
  Settings,
  Trophy,
  CircleHelp,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { InstallSheet } from "./InstallPrompt";
import { UpdateBanner } from "./UpdateBanner";
import { HeaderCow } from "@/components/buddy/HeaderCow";
import { ReliefAlert } from "@/components/lead/ReliefAlert";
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
import { BovineLogo, Wordmark } from "./Wordmark";

/** Each part of the app has its own color (see globals.css). Home and More are neutral in the nav. */
export type Area = "home" | "scout" | "teams" | "picks" | "pit" | "prescout" | "lead" | "more";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  area: Area;
  lead?: boolean;
  /** Shown in the phone tab bar. The rest live under More. */
  tab?: boolean;
}

const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: House, area: "home", tab: true },
  { href: "/scout", label: "Scout", icon: Binoculars, area: "scout", tab: true },
  { href: "/teams", label: "Teams", icon: Users, area: "teams", tab: true },
  { href: "/picks", label: "Pick list", icon: ListOrdered, area: "picks", tab: true },
  { href: "/pit", label: "Pit", icon: Wrench, area: "pit" },
  { href: "/prescout", label: "Pre-scout", icon: ScanSearch, area: "prescout" },
  { href: "/lead", label: "Head scout", icon: ClipboardList, area: "lead", lead: true },
  { href: "/scan", label: "Scan codes", icon: QrCode, area: "lead", lead: true },
  { href: "/scouts", label: "Scoreboard", icon: Trophy, area: "more" },
  { href: "/help", label: "Help", icon: CircleHelp, area: "more" },
];

/** Which area a path belongs to. Team pages and compare are part of Teams. */
export function areaOf(pathname: string): Area {
  if (pathname === "/team" || pathname === "/compare") return "teams";
  if (pathname === "/more" || pathname === "/tools") return "more";
  const item = NAV.find((n) => n.href !== "/" && isActive(pathname, n.href));
  return item?.area ?? "home";
}

/** Home and More are neutral in the nav until they're open, so the colored areas stand out. */
const navArea = (area: Area, active = false) => (!active && (area === "home" || area === "more") ? "neutral" : area);

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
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

/** A nav icon in its area's color: tinted tile, or filled when it's the current page. */
function NavIcon({ icon: Icon, active }: { icon: LucideIcon; active: boolean }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-[10px] transition-colors",
        active ? "bg-area-fill text-area-on shadow-[var(--shadow-press)]" : "bg-area-soft text-area",
      )}
    >
      <Icon className="size-[18px]" strokeWidth={2} />
    </span>
  );
}

function SidebarLink({ href, label, icon, area, active }: { href: string; label: string; icon: LucideIcon; area: Area; active: boolean }) {
  return (
    <Link
      href={href}
      data-area={navArea(area, active)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-3 rounded-[12px] px-2 text-[15px] font-medium text-ink-2 transition-colors hover:bg-area-soft hover:text-ink",
        active && "bg-area-soft font-semibold text-area-ink hover:text-area-ink",
      )}
    >
      <NavIcon icon={icon} active={active} />
      {label}
    </Link>
  );
}

function Sidebar({ isLead }: { isLead: boolean }) {
  const pathname = usePathname();
  const current = areaOf(pathname);
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-card px-3 py-5 lg:flex">
      <Link href="/" className="rounded-[12px] px-2">
        <Wordmark />
      </Link>
      <EventLine className="mt-3 px-2" />
      <nav className="mt-6 flex flex-col gap-1">
        {NAV.filter((n) => !n.lead || isLead).map((n) => (
          <SidebarLink
            key={n.href}
            {...n}
            active={isActive(pathname, n.href) || (n.href === "/teams" && current === "teams")}
          />
        ))}
        <SidebarLink href="/more" label="More" icon={Ellipsis} area="more" active={isActive(pathname, "/more")} />
      </nav>
      <div className="mt-auto px-1">
        <SyncStatus />
      </div>
    </aside>
  );
}

function TabBar() {
  const pathname = usePathname();
  const current = areaOf(pathname);
  const tabs: { href: string; label: string; icon: LucideIcon; area: Area }[] = [
    ...NAV.filter((n) => n.tab),
    { href: "/more", label: "More", icon: Ellipsis, area: "more" },
  ];
  const tabAreas = new Set(tabs.map((t) => t.area));
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card lg:hidden">
      <div className="grid h-16 grid-cols-5 px-1">
        {tabs.map((t) => {
          // Pages that aren't tabs (pit, pre-scout, head scout) live under More.
          const active = t.href === "/more" ? !tabAreas.has(current) || current === "more" : t.area === current;
          return (
            <Link
              key={t.href}
              href={t.href}
              // Pit, pre-scout and head scout live under More, so More takes their color.
              data-area={t.href === "/more" && active && current !== "more" ? current : navArea(t.area, active)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-1 text-[11px] leading-none font-medium text-ink-3 transition-colors",
                active && "font-bold text-area-ink",
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-150",
                  active ? "bg-area-fill text-area-on" : "text-area",
                )}
              >
                <t.icon className="size-[22px]" strokeWidth={active ? 2.25 : 2} />
              </span>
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
  const area = areaOf(usePathname());

  // Sheets and popovers render outside the page, so the area also goes on <html>.
  useEffect(() => {
    document.documentElement.dataset.area = area;
    return () => {
      delete document.documentElement.dataset.area;
    };
  }, [area]);

  useEffect(() => {
    if (me.status === "signed-out" || me.status === "not-joined" || me.status === "unconfigured") {
      // Remember where they were going (a shared team link, say) so sign-in returns them there.
      const here = window.location.pathname + window.location.search;
      router.replace(here === "/" ? "/welcome" : `/welcome?next=${encodeURIComponent(here)}`);
    }
  }, [me.status, router]);

  if (me.status !== "member") {
    return <div className="flex min-h-dvh items-center justify-center text-[13px] text-ink-3">Loading</div>;
  }

  return (
    <ReceiptsProvider>
      <div className="flex min-h-dvh">
        <Sidebar isLead={me.isLead} />
        <div className="min-w-0 flex-1 pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
          {area !== "scout" && area !== "home" && area !== "more" && <NexusBanner />}
        </div>
        <TabBar />
      </div>
      <InstallSheet />
      <UpdateBanner />
      <ReliefAlert />
    </ReceiptsProvider>
  );
}

const AREA_ICON: Record<Area, LucideIcon> = {
  home: House,
  scout: Binoculars,
  teams: Users,
  picks: ListOrdered,
  pit: Wrench,
  prescout: ScanSearch,
  lead: ClipboardList,
  more: Settings,
};

/** A page: a tinted header in the area's color, title row with optional actions, the event line on phones, then content. */
const MORE_PAGES = ["/tools", "/pit", "/prescout", "/scouts", "/lead", "/scan", "/help"];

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
  const pathname = usePathname();
  const area = areaOf(pathname);
  const Icon = NAV.find((n) => n.href !== "/" && isActive(pathname, n.href))?.icon ?? AREA_ICON[area];
  // Pages reached from More get a way back to it on phones (the sidebar covers computers).
  const toMore = !back && MORE_PAGES.includes(pathname);
  return (
    <div data-area={area} className="relative isolate">
      {/* A wash of the area's color behind the header, fading into the page. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[linear-gradient(to_bottom,var(--area-soft),color-mix(in_oklab,var(--area-soft),var(--color-page)_60%)_55%,var(--color-page))]"
      />
      <main className={cn("pt-safe mx-auto w-full px-4 pb-8 sm:px-6 lg:px-8", wide ? "max-w-[1440px]" : "max-w-3xl")}>
        <header className="flex min-h-16 items-center gap-3 pt-3 lg:pt-6">
          {back || toMore ? (
            <Link
              href={back ?? "/more"}
              className={cn(
                "-ml-1 inline-flex h-11 shrink-0 items-center gap-0.5 rounded-full bg-card/80 pr-3.5 pl-2 text-[14px] font-semibold text-area-ink shadow-[var(--shadow-soft)] transition-colors hover:bg-card",
                !back && "lg:hidden",
              )}
            >
              <ChevronLeft className="size-[18px]" strokeWidth={2.25} />
              Back
            </Link>
          ) : null}
          {back ? null : area === "home" ? (
            <BovineLogo />
          ) : (
            <span
              aria-hidden
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-area-fill text-area-on shadow-[var(--shadow-press)]",
                toMore && "hidden lg:flex",
              )}
            >
              <Icon className="size-[22px]" strokeWidth={2} />
            </span>
          )}
          <h1 className="line-clamp-2 min-w-0 flex-1 font-display text-[26px] leading-[30px] font-extrabold tracking-[-0.02em] break-words lg:text-[30px] lg:leading-9">
            {title}
          </h1>
          <div className="flex items-center gap-2">
            {actions}
            <SyncStatus compact className="lg:hidden" />
            <HeaderCow />
          </div>
        </header>
        <EventLine className="mt-0.5 mb-5 lg:hidden" />
        <div className="lg:mt-5">{children}</div>
      </main>
    </div>
  );
}
