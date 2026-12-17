"use client";

import { Share, SquarePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Timecode, TrustDot } from "@/components/receipts/Timecode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mergeRemote } from "@/lib/db";
import { useMe } from "@/lib/session";
import { joinWithSlack, signInWithCode, signInWithSlack, signOut } from "@/lib/supabase";
import { requestSync } from "@/lib/sync";

type Platform = "ios" | "android" | "desktop";

type Env = { platform: Platform; standalone: boolean };
let cachedEnv: Env | null = null;
const noSubscribe = () => () => {};

function detect(): Env {
  if (cachedEnv) return cachedEnv;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  cachedEnv = { platform: ios ? "ios" : android ? "android" : "desktop", standalone };
  return cachedEnv;
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/** A real stat card, as the team page shows it: the number, its trust, and the clips behind it. */
function Preview() {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-soft)]">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-[13px] text-ink-3">2363 · End game</p>
          <p className="tabular mt-1 text-[28px] leading-none font-medium">4 of 7</p>
        </div>
        <span className="flex items-center gap-2 text-[13px] text-ink-2">
          <TrustDot level="green" />
          Matches TBA 7 of 7
        </span>
      </div>
      <p className="mt-4 text-[13px] text-ink-2">The 3 misses</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Timecode tabIndex={-1} note="Climb failed">Q8 · 2:31</Timecode>
        <Timecode tabIndex={-1} note="Climb failed">Q19 · 2:28</Timecode>
        <Timecode tabIndex={-1} note="Tipped">Q31 · 2:40</Timecode>
      </div>
    </div>
  );
}

export function WelcomeClient() {
  const me = useMe();
  const router = useRouter();
  // Device facts never change while the page is open; read them without an effect.
  const env = useSyncExternalStore(noSubscribe, detect, () => null);
  const [skipInstall, setSkipInstall] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  // Slack sign-in shows only once the Slack app is set up (SETUP.md).
  const slackOn = process.env.NEXT_PUBLIC_SLACK_SIGNIN === "1";
  const [mode, setMode] = useState<"slack" | "code">(slackOn ? "slack" : "code");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const joining = useRef(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  // Already on the team: go in.
  useEffect(() => {
    if (me.status === "member") router.replace("/");
  }, [me.status, router]);

  // Back from Slack: finish joining.
  useEffect(() => {
    if (me.status !== "not-joined" || me.provider !== "slack_oidc" || me.removed || joining.current) return;
    joining.current = true;
    setBusy(true);
    joinWithSlack()
      .then(async (member) => {
        await mergeRemote("members", member);
        requestSync(0);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, [me]);

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const member = await signInWithCode(code.trim(), name.trim());
      await mergeRemote("members", member);
      requestSync(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function slack() {
    setBusy(true);
    setError(null);
    try {
      await signInWithSlack();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const needsInstall = env && env.platform !== "desktop" && !env.standalone && !skipInstall;

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-5">
      <header className="flex h-14 items-center">
        <span className="flex items-baseline gap-2">
          <span className="text-[17px] leading-none font-semibold tracking-[-0.01em]">Steakout</span>
          <span className="font-mono text-[12px] leading-none text-ink-3">686</span>
        </span>
      </header>

      <section className="mt-6">
        <h1 className="text-[28px] leading-[34px] font-medium tracking-[-0.015em]">
          Team 686&rsquo;s scouting app. Every stat comes with the clip that proves it
        </h1>
        <div className="mt-6">
          <Preview />
        </div>
      </section>

      <section className="mt-10 mb-10">
        {me.status === "unconfigured" ? (
          <p className="rounded-[var(--radius-card)] border border-line bg-card p-4 text-[14px] text-ink-2">
            Steakout isn&rsquo;t connected to its database yet. Add the Supabase keys from SETUP.md, then reload.
          </p>
        ) : me.status === "not-joined" && me.removed ? (
          <div className="space-y-3">
            <p className="text-[15px] text-ink-2">A head scout removed you from the team. Ask them to add you back.</p>
            <Button variant="secondary" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        ) : needsInstall ? (
          <div>
            <h2 className="text-[17px] font-medium">First, add it to your home screen</h2>
            <p className="mt-1 text-[14px] text-ink-2">
              Steakout keeps your scouting on your phone, and Safari keeps a separate copy from the home-screen app. Add
              it first, then sign in from there.
            </p>
            {env.platform === "ios" ? (
              <ol className="mt-4 space-y-3 text-[15px]">
                <li className="flex items-center gap-3">
                  <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-[13px]">
                    1
                  </span>
                  <span className="flex items-center gap-1.5">
                    Tap <Share className="size-[18px] text-ink-2" strokeWidth={1.5} aria-label="Share" /> in Safari&rsquo;s
                    toolbar
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-[13px]">
                    2
                  </span>
                  <span className="flex items-center gap-1.5">
                    Choose <SquarePlus className="size-[18px] text-ink-2" strokeWidth={1.5} /> Add to Home Screen
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-raised text-[13px]">
                    3
                  </span>
                  Open Steakout from your home screen
                </li>
              </ol>
            ) : installEvent ? (
              <Button className="mt-4 w-full" size="lg" onClick={() => void installEvent.prompt()}>
                Install Steakout
              </Button>
            ) : (
              <p className="mt-4 text-[15px]">Open your browser menu and choose Install app or Add to Home screen.</p>
            )}
            <button
              type="button"
              className="mt-6 text-[14px] text-ink-3 underline underline-offset-4"
              onClick={() => setSkipInstall(true)}
            >
              Continue in the browser
            </button>
          </div>
        ) : mode === "slack" ? (
          <div>
            <h2 className="text-[17px] font-medium">Sign in</h2>
            <p className="mt-1 text-[14px] text-ink-2">Use your 686 Slack account.</p>
            <Button className="mt-4 w-full" size="lg" disabled={busy || me.status === "loading"} onClick={slack}>
              {busy ? "Signing in" : "Continue with Slack"}
            </Button>
            <button
              type="button"
              className="mt-4 text-[14px] text-ink-3 underline underline-offset-4"
              onClick={() => setMode("code")}
            >
              Use a team code instead
            </button>
          </div>
        ) : (
          <form onSubmit={submitCode}>
            <h2 className="text-[17px] font-medium">Join with the team code</h2>
            <p className="mt-1 text-[14px] text-ink-2">Ask your head scout for it.</p>
            <div className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Your name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  required
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 text-[16px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="code">Team code</Label>
                <Input
                  id="code"
                  required
                  autoCapitalize="off"
                  autoCorrect="off"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="h-11 font-mono text-[16px]"
                />
              </div>
            </div>
            <Button type="submit" className="mt-5 w-full" size="lg" disabled={busy}>
              {busy ? "Joining" : "Join"}
            </Button>
            {slackOn && (
              <button
                type="button"
                className="mt-4 text-[14px] text-ink-3 underline underline-offset-4"
                onClick={() => setMode("slack")}
              >
                Use Slack instead
              </button>
            )}
          </form>
        )}
        {error && <p className="mt-4 text-[14px] text-bad-ink">{error}</p>}
      </section>
    </main>
  );
}
