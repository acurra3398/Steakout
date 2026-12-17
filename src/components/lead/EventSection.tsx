"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { game } from "@/game";
import { downloadEvent, useBundle, useSettings, type DownloadStep } from "@/lib/event";
import { relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useMember } from "@/lib/session";
import { authHeader } from "@/lib/supabase";
import { save } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { serverError, useMembers, useOnline } from "./data";
import { Card, CardTitle, Chip, OfflineNote, Problem, Sheet, inputClass } from "./ui";

/** What /api/tba/events answers, per event. */
interface EventListItem {
  key: string;
  name: string;
  start_date: string;
  end_date: string;
  city: string | null;
  state_prov: string | null;
  event_type: number;
}

const DEMO_TBA = "Demo mode has no Blue Alliance key, so it can't reach TBA. The demo event stays as it is.";

function dates(e: Pick<EventListItem, "start_date" | "end_date">): string {
  const f = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${d}T12:00:00`).toLocaleDateString("en-US", opts);
  if (!e.start_date) return "";
  const sameMonth = e.start_date.slice(0, 7) === e.end_date.slice(0, 7);
  return `${f(e.start_date, { month: "short", day: "numeric" })}–${f(e.end_date, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
}

const place = (e: { city?: string | null; state_prov?: string | null }) => [e.city, e.state_prov].filter(Boolean).join(", ");

function StepLine({ step, at, label }: { step: DownloadStep | null; at: DownloadStep; label: string }) {
  const order: DownloadStep[] = ["event", "seasons", "done"];
  const done = step != null && order.indexOf(step) > order.indexOf(at);
  const now = step === at;
  return (
    <li className={cn("flex items-center gap-2 text-[14px]", done ? "text-ink" : now ? "text-ink" : "text-ink-3")}>
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border",
          done ? "border-good bg-good text-white" : now ? "border-brand bg-brand-soft" : "border-line-strong",
        )}
      >
        {done && <Check className="size-3" strokeWidth={2} />}
      </span>
      {label}
    </li>
  );
}

function Progress({ step }: { step: DownloadStep | null }) {
  return (
    <ol className="mt-4 space-y-2" aria-live="polite">
      <StepLine step={step} at="event" label="Teams, schedule and results" />
      <StepLine step={step} at="seasons" label="Every team's season so far, for pre-scouting" />
    </ol>
  );
}

/** Choose the event for everyone, and keep its stats fresh. */
export function EventSection() {
  const { member } = useMember();
  const settings = useSettings();
  const eventKey = settings?.eventKey ?? null;
  const bundle = useBundle(eventKey);
  const members = useMembers();
  const online = useOnline();
  const now = useNow(15_000);

  const [step, setStep] = useState<DownloadStep | null>(null);
  const [busy, setBusy] = useState<"refresh" | "switch" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  async function refresh() {
    if (!eventKey) return;
    setBusy("refresh");
    setProblem(null);
    setStep("event");
    try {
      await downloadEvent(eventKey, { onStep: setStep });
    } catch (e) {
      setProblem(`Couldn't refresh. ${serverError(e, DEMO_TBA)} The copy on this phone stays.`);
    } finally {
      setBusy(null);
      setStep(null);
    }
  }

  async function switchTo(e: EventListItem) {
    setPicking(false);
    setBusy("switch");
    setProblem(null);
    setStep("event");
    // Once the event itself is on this phone, point everyone at it; the
    // pre-scouting seasons keep downloading after that.
    const job: { saved: Promise<void> | null } = { saved: null };
    const point = () =>
      (job.saved ??= save("settings", { id: "team", eventKey: e.key, eventName: e.name, updatedBy: member.id, deletedAt: null }));
    try {
      await downloadEvent(e.key, {
        onStep: (s) => {
          setStep(s);
          if (s === "seasons") void point();
        },
      });
      await point();
    } catch (err) {
      const switched = job.saved != null;
      if (job.saved) await job.saved;
      setProblem(
        switched
          ? `Everyone is on ${e.name} now, but the pre-scouting data didn't download. ${serverError(err, DEMO_TBA)} Try Refresh now.`
          : `Couldn't download ${e.name}, so nothing changed. ${serverError(err, DEMO_TBA)}`,
      );
    } finally {
      setBusy(null);
      setStep(null);
    }
  }

  const setBy = settings?.updatedBy ? members?.find((m) => m.id === settings.updatedBy)?.name : null;
  const name = bundle?.event.name ?? settings?.eventName ?? eventKey;

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>{eventKey ? "Everyone is scouting" : "No event yet"}</CardTitle>
        {eventKey ? (
          <>
            <p className="mt-2 text-[22px] leading-7 font-medium">{name}</p>
            <p className="tabular mt-1 text-[13px] text-ink-3">
              <span className="font-mono">{eventKey}</span>
              {bundle && ` · ${dates(bundle.event)}`}
              {bundle && place(bundle.event) && ` · ${place(bundle.event)}`}
              {setBy && ` · set by ${setBy}`}
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
              <div>
                <dt className="text-[13px] text-ink-3">Stats from TBA</dt>
                <dd className="tabular mt-0.5 text-[15px]">{bundle ? relTime(bundle.fetched.tba, now) : "Not on this phone"}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-ink-3">EPA</dt>
                <dd className="mt-0.5 text-[15px]">
                  {!bundle ? "–" : bundle.fetched.statbotics ? `Statbotics, ${relTime(bundle.fetched.statbotics, now)}` : "Our own estimate"}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[13px] text-ink-3">Phones refresh on their own every few minutes when they&rsquo;re online.</p>
          </>
        ) : (
          <p className="mt-1 text-[14px] text-ink-2">Choose one and every phone on the team follows.</p>
        )}

        {busy && <Progress step={step} />}
        <Problem className="mt-4">{problem}</Problem>

        <div className="mt-5 flex flex-wrap gap-2">
          {eventKey && (
            <Button size="lg" variant="secondary" onClick={refresh} disabled={!online || busy != null}>
              {busy === "refresh" ? "Refreshing" : "Refresh now"}
            </Button>
          )}
          <Button size="lg" variant={eventKey ? "secondary" : "default"} onClick={() => setPicking(true)} disabled={!online || busy != null}>
            {eventKey ? "Change event" : "Choose the event"}
          </Button>
        </div>
        {!online && (
          <div className="mt-3">
            <OfflineNote>You&rsquo;re offline. Refreshing and changing the event need internet.</OfflineNote>
          </div>
        )}
      </Card>

      {picking && <EventPicker current={eventKey} onPick={switchTo} onClose={() => setPicking(false)} />}
    </div>
  );
}

function EventPicker({
  current,
  onPick,
  onClose,
}: {
  current: string | null;
  onPick: (e: EventListItem) => void;
  onClose: () => void;
}) {
  const years = useMemo(() => [...new Set([game.year, game.year + 1])], []);
  const [year, setYear] = useState(game.year);
  const [query, setQuery] = useState("");
  const [lists, setLists] = useState<Record<number, EventListItem[] | { error: string }>>({});
  const [confirm, setConfirm] = useState<EventListItem | null>(null);
  const list = lists[year];
  const loading = list === undefined;

  // Fetch a year's events the first time it's shown (and again after "Try again").
  useEffect(() => {
    if (lists[year] !== undefined) return;
    let cancelled = false;
    void (async () => {
      let result: EventListItem[] | { error: string };
      try {
        const res = await fetch(`/api/tba/events?year=${year}`, { headers: await authHeader() });
        const body = (await res.json().catch(() => ({}))) as unknown;
        if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
        result = body as EventListItem[];
      } catch (e) {
        result = { error: serverError(e, DEMO_TBA) };
      }
      if (!cancelled) setLists((l) => ({ ...l, [year]: result }));
    })();
    return () => {
      cancelled = true;
    };
  }, [year, lists]);

  const today = new Date().toISOString().slice(0, 10);
  const shown = useMemo(() => {
    if (!list || "error" in list) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = list.filter((e) => {
      const hay = `${e.name} ${e.key} ${e.city ?? ""} ${e.state_prov ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    // Coming up first (soonest first), then past events (most recent first).
    const upcoming = hit.filter((e) => e.end_date >= today);
    const past = hit.filter((e) => e.end_date < today).reverse();
    return [...upcoming, ...past];
  }, [list, query, today]);
  const LIMIT = 40;

  return (
    <Card>
      <CardTitle aside={<button type="button" onClick={onClose} className="h-11 px-2 text-[14px] text-ink-2 underline underline-offset-4">Cancel</button>}>
        Choose the event
      </CardTitle>
      <div className="mt-3 flex gap-2">
        {years.map((y) => (
          <Chip key={y} on={year === y} onClick={() => setYear(y)}>
            <span className="tabular">{y}</span>
          </Chip>
        ))}
      </div>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, city or event code"
          aria-label="Search events"
          autoCapitalize="none"
          autoCorrect="off"
          className={cn(inputClass, "pl-10")}
        />
      </div>

      <div className="mt-3">
        {loading && <p className="py-6 text-center text-[14px] text-ink-3">Loading {year} events</p>}
        {list && "error" in list && (
          <div className="space-y-3">
            <Problem>Couldn&rsquo;t load the {year} events. {list.error}</Problem>
            <Button variant="secondary" onClick={() => {
              setLists((l) => {
                const rest = { ...l };
                delete rest[year];
                return rest;
              });
            }}>
              Try again
            </Button>
          </div>
        )}
        {list && !("error" in list) && (
          <>
            {shown.length === 0 ? (
              <p className="py-6 text-center text-[14px] text-ink-3">No {year} events match &ldquo;{query}&rdquo;.</p>
            ) : (
              <ul className="-mx-5 divide-y divide-line border-y border-line">
                {shown.slice(0, LIMIT).map((e) => (
                  <li key={e.key}>
                    <button
                      type="button"
                      onClick={() => setConfirm(e)}
                      disabled={e.key === current}
                      className="flex min-h-14 w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-raised disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] leading-5">{e.name}</span>
                        <span className="tabular mt-0.5 block text-[13px] text-ink-3">
                          {dates(e)}
                          {place(e) && ` · ${place(e)}`} · <span className="font-mono">{e.key}</span>
                        </span>
                      </span>
                      {e.key === current && <span className="shrink-0 text-[13px] text-ink-3">Current</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {shown.length > LIMIT && (
              <p className="tabular mt-3 text-[13px] text-ink-3">
                Showing {LIMIT} of {shown.length}. Search to narrow it down.
              </p>
            )}
          </>
        )}
      </div>

      <Sheet
        open={confirm != null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm ? `Switch everyone to ${confirm.name}?` : ""}
        description="Every phone on the team follows when it next gets internet. Reports from other events stay saved."
        footer={
          <div className="flex gap-2">
            <Button size="lg" variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button size="lg" className="flex-1" onClick={() => confirm && onPick(confirm)}>
              Switch event
            </Button>
          </div>
        }
      >
        {confirm && (
          <p className="tabular text-[14px] text-ink-2">
            {dates(confirm)}
            {place(confirm) && ` · ${place(confirm)}`} · <span className="font-mono">{confirm.key}</span>
          </p>
        )}
      </Sheet>
    </Card>
  );
}

/** One line for the tool list. */
export function EventSummary() {
  const settings = useSettings();
  const bundle = useBundle(settings?.eventKey);
  const now = useNow();
  if (settings === undefined) return null;
  if (!settings?.eventKey) return <>Not chosen yet</>;
  const name = bundle?.event.short_name || bundle?.event.name || settings.eventName || settings.eventKey;
  return <>{bundle ? `${name} · stats ${relTime(bundle.fetched.tba, now)}` : `${name} · not downloaded`}</>;
}
