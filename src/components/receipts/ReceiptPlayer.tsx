"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, ExternalLink, Volume2 } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { game } from "@/game";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import type { Report } from "@/lib/model";
import { DEMO_EVENT } from "@/lib/demo";
import { refreshMatchVideo, useCurrentEvent } from "@/lib/event";
import { clock, matchLabel, parseMatchKey, timecode } from "@/lib/format";
import { noteMoments, notesAt } from "@/lib/live-notes";
import { stationLabel, stationOf } from "@/lib/schedule";
import { useMember } from "@/lib/session";
import { applyCorrections } from "@/lib/stats";
import { save } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { matchVideoPlan, type PlannedVideo } from "@/lib/video";
import {
  advance,
  clipWindow,
  isTapRef,
  nextWithVideo,
  resolveMoments,
  startMoment,
  type Moment,
  type PlayItem,
  type ReportLike,
} from "./moments";
import { Timecode } from "./Timecode";
import { loadYouTube, YT_STATE, youtubeError, youtubeUrl, type YTPlayer } from "./youtube";

export type { MomentInput, PlayItem } from "./moments";

/* ---------------------------------------------------------------- context */

export interface PlayOptions {
  /** Start in "Play all": each clip plays, then the next. */
  all?: boolean;
}

export interface Receipts {
  /**
   * Open the clip player on a list of evidence (taps, or bare moments like a
   * match start) at `startIndex`. Previous and next step through the list.
   */
  play(items: PlayItem[], startIndex?: number, opts?: PlayOptions): void;
  close(): void;
}

const noop: Receipts = { play: () => {}, close: () => {} };
const ReceiptsContext = createContext<Receipts>(noop);

/** Open clips from anywhere inside the signed-in app. */
export function useReceipts(): Receipts {
  return useContext(ReceiptsContext);
}

interface Request {
  id: number;
  items: PlayItem[];
  index: number;
  all: boolean;
}

/** Holds the clip player. Mounted once, inside the signed-in app shell. */
export function ReceiptsProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const value = useMemo<Receipts>(
    () => ({
      play(items, startIndex = 0, opts) {
        if (!items.length) return;
        setRequest((prev) => ({
          id: (prev?.id ?? 0) + 1,
          items,
          index: Math.min(Math.max(0, startIndex), items.length - 1),
          all: opts?.all === true,
        }));
      },
      close: () => setRequest(null),
    }),
    [],
  );
  return (
    <ReceiptsContext.Provider value={value}>
      {children}
      {request && <ReceiptPlayer key={request.id} request={request} onClose={value.close} />}
    </ReceiptsContext.Provider>
  );
}

/* ---------------------------------------------------------------- online */

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** navigator.onLine as React state. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/* ---------------------------------------------------------------- player */

const allianceText = (station: string | null) =>
  station?.startsWith("red") ? "text-red-ink" : station?.startsWith("blue") ? "text-blue-ink" : "text-ink-2";

interface YtBox {
  player: YTPlayer | null;
  /** What the player was last told to show. */
  loaded: { videoId: string; from: number } | null;
  /** Ignore "Play all" ticks until this time (ms), while a seek lands. */
  settleUntil: number;
}

/** Also show notes while watching a match from the start or playing stat clips. */
function LiveCaptions({
  moment, start, readTime, playing,
}: {
  moment: Moment;
  start: number;
  readTime: () => number | undefined;
  playing: boolean;
}) {
  const { matchKey, team } = moment;
  const notes = useLiveQuery(async () => {
    const reports = await db.reports.where("matchKey").equals(matchKey).toArray();
    const corrections = await db.corrections.where("targetId").anyOf(reports.map((r) => r.id)).toArray();
    return noteMoments(applyCorrections(reports, corrections).filter((r) => r.team === team && !r.discarded));
  }, [matchKey, team]);
  const [seconds, setSeconds] = useState<number | null>(null);
  const tick = useEffectEvent(() => setSeconds(readTime() ?? null));
  useEffect(() => {
    if (!playing || !notes?.length) return;
    const id = window.setInterval(tick, 150);
    return () => window.clearInterval(id);
  }, [playing, notes?.length]);
  if (!notes?.length) return null;
  const visible = playing
    ? notesAt(notes, start, seconds ?? -1)
    : notes.filter((n) => n.t === moment.t);
  return (
    <div aria-live="polite" className="mx-4 mt-2 min-h-12 space-y-1 lg:mx-0">
      {visible.map((n, i) => (
        <p key={i} className="rounded-xl bg-brand-soft px-3 py-2 text-[15px] wrap-anywhere">
          <span className="mr-2 font-mono text-[14px] font-semibold text-brand-ink">{clock(n.t)}</span>
          <span className="font-semibold">{n.by}</span> · {n.body}
        </p>
      ))}
      {!visible.length && (
        <p className="py-2 text-[13px] text-ink-2">
          {notes.length === 1 ? "1 live note" : `${notes.length} live notes`} · Shown during replay
        </p>
      )}
    </div>
  );
}

function ReceiptPlayer({ request, onClose }: { request: Request; onClose: () => void }) {
  const { member, isLead } = useMember();
  const { eventKey, bundle } = useCurrentEvent();
  const online = useOnline();

  const reportIds = useMemo(
    () => [...new Set(request.items.filter(isTapRef).map((r) => r.reportId))].sort(),
    [request.items],
  );
  const data = useLiveQuery(async () => {
    const [reports, corrections, videos] = await Promise.all([
      db.reports.bulkGet(reportIds),
      db.corrections.where("targetId").anyOf(reportIds).toArray(),
      eventKey ? db.videos.where("eventKey").equals(eventKey).toArray() : db.videos.limit(0).toArray(),
    ]);
    const found: Report[] = [];
    for (const r of reports) if (r) found.push(r);
    const effective = applyCorrections(found, corrections);
    return {
      reports: new Map<string, ReportLike>(effective.map((r) => [r.id, r])),
      videos: videos.filter((v) => !v.deletedAt),
    };
  }, [reportIds.join("|"), eventKey]);

  const plan = useMemo<Record<string, PlannedVideo>>(
    () => (bundle && data ? matchVideoPlan(bundle, data.videos) : {}),
    [bundle, data],
  );
  const moments = useMemo<Moment[] | null>(() => {
    if (!data) return null;
    const stationFor = (matchKey: string, team: number) => {
      const m = bundle?.matches.find((x) => x.key === matchKey);
      return m ? stationOf(m, team) : null;
    };
    return resolveMoments(request.items, data.reports, game, stationFor);
  }, [data, bundle, request.items]);

  const [index, setIndex] = useState<number | null>(null);
  const idx = index ?? (moments ? startMoment(moments, request.index) : 0);
  const cur = moments?.[idx];
  const video = cur ? plan[cur.matchKey] : undefined;
  const from = cur && video ? clipWindow(video, cur.t, game.leadIn).from : 0;
  const hasAnyVideo = !!moments?.some((m) => plan[m.matchKey]);

  const [api, setApi] = useState<"pending" | "ready" | "failed">("pending");
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [all, setAll] = useState(request.all);
  const [muted, setMuted] = useState(false);
  const [ytError, setYtError] = useState<number | null>(null);
  const [lookup, setLookup] = useState<{ key: string; failed: boolean } | null>(null);
  const missingKey = cur && (!video || video.source === "estimated") ? cur.matchKey : null;
  useEffect(() => {
    if (!online || !eventKey || eventKey === DEMO_EVENT || !missingKey) return;
    let active = true;
    let timer: number;
    async function check() {
      let failed = false;
      try {
        await refreshMatchVideo(eventKey!, missingKey!);
      } catch {
        failed = true;
      }
      if (!active) return;
      setLookup({ key: missingKey!, failed });
      timer = window.setTimeout(check, 60_000);
    }
    void check();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [online, eventKey, missingKey]);

  const hostRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const yt = useRef<YtBox>({ player: null, loaded: null, settleUntil: 0 });

  // Load the IFrame API once there's something to play and a connection.
  useEffect(() => {
    if (!online || !hasAnyVideo) return;
    let live = true;
    loadYouTube().then(
      () => live && setApi("ready"),
      () => live && setApi("failed"),
    );
    return () => {
      live = false;
    };
  }, [online, hasAnyVideo]);

  // Make the player the first time a clip with a video is on screen.
  useEffect(() => {
    const box = yt.current;
    const host = hostRef.current;
    if (api !== "ready" || !video || box.player || !host || !window.YT) return;
    const el = document.createElement("div");
    host.appendChild(el);
    box.loaded = { videoId: video.videoId, from };
    box.player = new window.YT.Player(el, {
      videoId: video.videoId,
      width: "100%",
      height: "100%",
      playerVars: { playsinline: 1, start: Math.floor(from), rel: 0, origin: window.location.origin },
      events: {
        onReady: () => setReady(true),
        onError: (e) => setYtError(e.data),
        onStateChange: (e) => {
          if (e.data === YT_STATE.playing) {
            setYtError(null);
            setStarted(true);
          }
        },
      },
    });
  }, [api, video, from]);

  // Tear the player down when the sheet closes.
  useEffect(() => {
    const box = yt.current;
    return () => {
      box.player?.destroy();
      box.player = null;
    };
  }, []);

  /** Point the player at moment i. `play` only works once someone has tapped play. */
  function cue(i: number, play: boolean) {
    if (!moments?.length) return;
    const target = Math.min(Math.max(0, i), moments.length - 1);
    setIndex(target);
    const m = moments[target];
    const v = plan[m.matchKey];
    const box = yt.current;
    const p = box.player;
    if (!v || !p || !ready) return;
    const start = clipWindow(v, m.t, game.leadIn).from;
    const same = box.loaded?.videoId === v.videoId;
    if (!same) setYtError(null);
    if (play) {
      if (same) {
        p.seekTo(start, true);
        p.playVideo();
      } else p.loadVideoById({ videoId: v.videoId, startSeconds: start });
    } else if (same && started) p.seekTo(start, true);
    else p.cueVideoById({ videoId: v.videoId, startSeconds: start });
    box.loaded = { videoId: v.videoId, from: start };
    box.settleUntil = performance.now() + 1200;
  }

  // Keep the player on the current clip when the plan moves under it (a new start was marked).
  useEffect(() => {
    const box = yt.current;
    const p = box.player;
    if (!ready || !p || !video) return;
    const loaded = box.loaded;
    if (loaded && loaded.videoId === video.videoId && Math.abs(loaded.from - from) < 0.05) return;
    if (loaded?.videoId === video.videoId && started) p.seekTo(from, true);
    else p.cueVideoById({ videoId: video.videoId, startSeconds: from });
    box.loaded = { videoId: video.videoId, from };
  }, [ready, video, from, started]);

  // Play all: move on when a clip is over.
  const onTick = useEffectEvent(() => {
    const box = yt.current;
    const p = box.player;
    if (!p || !moments || performance.now() < box.settleUntil) return;
    const state = p.getPlayerState();
    if (state !== YT_STATE.playing && state !== YT_STATE.ended) return;
    const time = p.getCurrentTime();
    if (video && time < from - 1.5) return; // the seek hasn't landed yet
    const next = advance(moments, plan, idx, time, game.leadIn);
    if (!next) {
      if (state === YT_STATE.playing) p.pauseVideo();
      setAll(false);
      return;
    }
    if (next.index === idx) return;
    if (next.seek) return cue(next.index, true);
    const m = moments[next.index];
    const v = plan[m.matchKey];
    if (v) box.loaded = { videoId: v.videoId, from: clipWindow(v, m.t, game.leadIn).from };
    setIndex(next.index);
  });
  useEffect(() => {
    if (!all || !started || !ready) return;
    const id = window.setInterval(onTick, 250);
    return () => window.clearInterval(id);
  }, [all, started, ready]);

  // Keep the current chip in view.
  useEffect(() => {
    stripRef.current?.querySelector("[data-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [idx]);

  /** The big play button: the tap iPhone needs before a video may play. */
  function startPlaying() {
    setStarted(true);
    const p = yt.current.player;
    if (!p || !ready || !video) return; // YouTube's own play button takes over
    p.seekTo(from, true);
    p.playVideo();
    yt.current.settleUntil = performance.now() + 1200;
    window.setTimeout(() => {
      const s = p.getPlayerState();
      if (s !== YT_STATE.playing && s !== YT_STATE.buffering) {
        // Safari blocked sound: play muted rather than not at all.
        p.mute();
        setMuted(true);
        p.playVideo();
      }
    }, 900);
  }

  function toggleAll() {
    if (all) return setAll(false);
    setAll(true);
    if (!moments) return;
    const first = nextWithVideo(moments, plan, idx);
    if (first === null) return;
    if (!started) {
      if (first !== idx) cue(first, false);
      return startPlaying();
    }
    cue(first, true);
  }

  async function markStart() {
    const p = yt.current.player;
    if (!p || !cur || !video) return;
    const seconds = Math.round(p.getCurrentTime() * 10) / 10;
    await save("videos", {
      id: cur.matchKey,
      eventKey: parseMatchKey(cur.matchKey)?.eventKey || eventKey || "",
      matchKey: cur.matchKey,
      videoId: video.videoId,
      startSeconds: seconds,
      source: "manual",
      setBy: member.id,
      deletedAt: null,
    });
    toast.success(`Start saved for ${matchLabel(cur.matchKey)}`);
  }

  function nudge(by: number) {
    const p = yt.current.player;
    if (!p) return;
    p.seekTo(Math.max(0, p.getCurrentTime() + by), true);
  }

  const total = moments?.length ?? 0;
  const blocked = !online || api === "failed";

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 hidden bg-black/30 lg:block" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="pt-safe pb-safe fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-page outline-none lg:inset-auto lg:top-1/2 lg:left-1/2 lg:max-h-[calc(100dvh-64px)] lg:w-[min(880px,calc(100vw-64px))] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[18px] lg:border lg:border-line lg:bg-card lg:shadow-[var(--shadow-soft)]"
        >
          <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 px-2 lg:px-3">
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" className="text-[15px] text-ink-2">
                Close
              </Button>
            </DialogPrimitive.Close>
            {total > 1 && (
              <span className="tabular px-3 text-[13px] text-ink-3">
                {idx + 1} of {total}
              </span>
            )}
          </header>

          {/* Banner: whose robot, where, and what happened. */}
          <div className="shrink-0 px-4 pb-3 lg:px-6">
            <DialogPrimitive.Title className="flex items-baseline gap-2 text-[22px] leading-7 font-medium">
              {cur ? (
                <>
                  <span className="tabular font-mono">{cur.team}</span>
                  {cur.station && (
                    <span className={cn("text-[17px]", allianceText(cur.station))}>· {stationLabel(cur.station)}</span>
                  )}
                </>
              ) : (
                "Clips"
              )}
            </DialogPrimitive.Title>
            {cur && (
              <p className="mt-1 text-[15px] text-ink-2">
                <span className="tabular font-mono">{timecode(cur.matchKey, cur.t)}</span>
                {cur.label && <> · {cur.label}</>}
              </p>
            )}
          </div>

          {/* The video, or why there isn't one. */}
          <div className="shrink-0 lg:px-6">
            <div
              className={cn(
                "relative aspect-video w-full overflow-hidden bg-black lg:rounded-[var(--radius-card)]",
                (blocked || !video) && "hidden",
              )}
            >
              <div ref={hostRef} className="absolute inset-0 [&_iframe]:size-full" />
              {!started && (
                <button
                  type="button"
                  onClick={startPlaying}
                  aria-label="Play clip"
                  className="absolute inset-0 flex items-center justify-center bg-black/35 transition-colors hover:bg-black/25"
                >
                  <span className="flex size-20 items-center justify-center rounded-full bg-white transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97]">
                    <svg viewBox="0 0 8 10" aria-hidden className="ml-1 h-7 w-6 fill-ink">
                      <path d="M0 0 L8 5 L0 10 Z" />
                    </svg>
                  </span>
                </button>
              )}
            </div>

            {cur && blocked && (
              <div className="mx-4 rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5 lg:mx-0">
                <p className="text-[17px] font-medium">Clips need internet</p>
                <p className="mt-1 text-[14px] text-ink-2">
                  {online
                    ? "YouTube didn't load. Check the connection, then open the clip again."
                    : "The timecodes are below. They play once you're back online."}
                </p>
              </div>
            )}

            {cur && !blocked && !video && (
              <div className="mx-4 rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5 lg:mx-0">
                <p className="text-[17px] font-medium">No video for {matchLabel(cur.matchKey)} yet</p>
                <p className="mt-1 text-[14px] text-ink-2">
                  {eventKey === DEMO_EVENT
                    ? "This match hasn’t been played yet in the demo. Played matches show the real Battle o’ Baltimore video."
                    : lookup?.key !== cur.matchKey
                      ? "Checking The Blue Alliance for match footage…"
                      : lookup.failed
                        ? "Couldn’t reach The Blue Alliance. We’ll retry in a minute."
                        : "Waiting for The Blue Alliance to publish this match. We’ll check again in a minute."}
                </p>
              </div>
            )}

            {!moments && <p className="px-4 py-6 text-[14px] text-ink-3">Loading</p>}
            {cur && (
              <LiveCaptions
                key={`${cur.matchKey}:${cur.team}:${video?.videoId}`}
                moment={cur}
                start={video?.startSeconds ?? 0}
                playing={!!video && !blocked && started && ready && ytError === null}
                readTime={() => yt.current.player?.getCurrentTime()}
              />
            )}
            {moments && total === 0 && (
              <p className="mx-4 rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5 text-[14px] text-ink-2 lg:mx-0">
                These reports aren&rsquo;t on this device yet. Sync, then try again.
              </p>
            )}
          </div>

          {cur && video && !blocked && (
            <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 lg:px-6">
              {video.estimated && (
                <span className="inline-flex h-7 items-center rounded-md bg-warn-soft px-2.5 text-[13px] text-warn-ink">
                  Estimated start, check it
                </span>
              )}
              {ytError !== null && <span className="text-[13px] text-bad-ink">{youtubeError(ytError)}</span>}
              {muted && (
                <button
                  type="button"
                  onClick={() => {
                    yt.current.player?.unMute();
                    setMuted(false);
                  }}
                  className="inline-flex h-11 items-center gap-1.5 text-[13px] text-ink-2"
                >
                  <Volume2 className="size-[18px] text-ink-3" strokeWidth={1.5} />
                  Sound on
                </button>
              )}
              <a
                href={youtubeUrl(video.videoId, from)}
                target="_blank"
                rel="noopener"
                className="ml-auto inline-flex h-11 items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"
              >
                Open in YouTube
                <ExternalLink className="size-4 text-ink-3" strokeWidth={1.5} />
              </a>
            </div>
          )}

          {total > 0 && (
            <div className="grid shrink-0 grid-cols-3 gap-2 px-4 pt-3 max-sm:[&_button]:gap-1 max-sm:[&_button]:px-1 max-sm:[&_button]:text-[14px] max-sm:[&_svg]:hidden lg:px-6">
              <Button variant="secondary" size="lg" disabled={idx <= 0} onClick={() => cue(idx - 1, started)}>
                <ChevronLeft strokeWidth={1.5} />
                Previous
              </Button>
              <Button
                variant="secondary"
                size="lg"
                disabled={blocked || !hasAnyVideo}
                aria-pressed={all}
                onClick={toggleAll}
                className={cn(all && "bg-brand-fill text-white hover:bg-brand-fill")}
              >
                {all ? "Stop" : total > 1 ? "Play all" : "Play"}
              </Button>
              <Button variant="secondary" size="lg" disabled={idx >= total - 1} onClick={() => cue(idx + 1, started)}>
                Next
                <ChevronRight strokeWidth={1.5} />
              </Button>
            </div>
          )}

          {total > 1 && (
            <div ref={stripRef} className="flex shrink-0 gap-2 overflow-x-auto px-4 pt-4 pb-1 [scrollbar-width:none] lg:flex-wrap lg:px-6">
              {moments!.map((m, i) => (
                <Timecode
                  key={m.key}
                  data-current={i === idx ? "" : undefined}
                  aria-current={i === idx}
                  muted={!plan[m.matchKey]}
                  note={m.label ?? undefined}
                  onClick={() => cue(i, started)}
                  className={cn("h-11", i === idx && "border-brand bg-brand-soft hover:border-brand hover:bg-brand-soft")}
                >
                  {timecode(m.matchKey, m.t)}
                </Timecode>
              ))}
            </div>
          )}

          {/* Head scouts fix where the match starts in the video. */}
          {cur && video && !blocked && isLead && (
            <section className="mx-4 mt-4 shrink-0 rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5 lg:mx-6">
              <h2 className="text-[15px] font-medium">Where {matchLabel(cur.matchKey)} starts</h2>
              <p className="mt-1 text-[14px] text-ink-2">
                {video.source === "manual" && !video.estimated
                  ? "A head scout marked it. To fix it, pause where auto begins and tap Auto starts here."
                  : "Pause the video where auto begins, then tap Auto starts here."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[auto_auto_1fr]">
                <Button variant="secondary" size="lg" disabled={!ready} onClick={() => nudge(-1)} aria-label="Back 1 second">
                  −1 s
                </Button>
                <Button variant="secondary" size="lg" disabled={!ready} onClick={() => nudge(1)} aria-label="Forward 1 second">
                  +1 s
                </Button>
                <Button className="max-sm:col-span-2" size="lg" disabled={!ready} onClick={() => void markStart()}>
                  Auto starts here
                </Button>
              </div>
            </section>
          )}

          <div className="h-6 shrink-0" />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
