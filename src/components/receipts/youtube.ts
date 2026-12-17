"use client";

/**
 * The YouTube IFrame Player API, loaded once per page. Only the parts the clip
 * player uses are typed here.
 * https://developers.google.com/youtube/iframe_api_reference
 */

export const YT_STATE = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  cueVideoById(opts: { videoId: string; startSeconds?: number }): void;
  destroy(): void;
}

export interface YTPlayerOptions {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (e: { target: YTPlayer }) => void;
    onStateChange?: (e: { data: number; target: YTPlayer }) => void;
    onError?: (e: { data: number; target: YTPlayer }) => void;
  };
}

export interface YTNamespace {
  Player: new (el: HTMLElement, opts: YTPlayerOptions) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;

/** Loads https://www.youtube.com/iframe_api once. Rejects if the script can't load (offline). */
export function loadYouTube(): Promise<YTNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("YouTube didn't load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** A plain link that opens the moment in YouTube (or the YouTube app on a phone). */
export function youtubeUrl(videoId: string, seconds: number): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.max(0, Math.floor(seconds))}s`;
}

/** What YouTube's error codes mean, in words a scout can act on. */
export function youtubeError(code: number): string {
  switch (code) {
    case 2:
    case 100:
      return "YouTube can't find this video. A head scout can paste a new link";
    case 101:
    case 150:
      return "This video can't play inside Steakout. Open it in YouTube";
    case 5:
      return "This video can't play on this device. Open it in YouTube";
    default:
      return "The video didn't load. Open it in YouTube";
  }
}
