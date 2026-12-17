"use client";

import { Share, SquarePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Timecode, TrustDot } from "@/components/receipts/Timecode";
import { Wordmark } from "@/components/shell/Wordmark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mergeRemote } from "@/lib/db";
import { useMe } from "@/lib/session";
import { emailAuth, joinWithSlack, signInWithCode, signInWithSlack, signOut } from "@/lib/supabase";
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
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="w-fit rounded-full bg-violet-soft px-3 py-1 text-[13px] font-semibold text-violet-ink">2363 · End game</p>
          <p className="figure mt-2 text-[36px] leading-none text-violet-ink">4 of 7</p>
        </div>
        <span className="flex items-center gap-2 text-[13px] text-ink-2">
          <TrustDot level="green" />
          Matches TBA 7 of 7
        </span>
      </div>
      <p className="mt-4 border-t border-line pt-3 text-[13px] font-medium text-ink-2">The 3 misses</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Timecode disabled note="Climb failed">Q8 · 2:31</Timecode>
        <Timecode disabled note="Climb failed">Q19 · 2:28</Timecode>
        <Timecode disabled note="Tipped">Q31 · 2:40</Timecode>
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
  // Check provider availability before leaving Steakout.
  const slackOn = process.env.NEXT_PUBLIC_SLACK_SIGNIN !== "0";
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const needsCode = me.status === "not-joined" && me.provider !== "slack_oidc" && me.provider !== "demo";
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

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const result = await emailAuth(mode, email, password);
      setPassword("");
      if (result === "confirm-email") {
        setNotice("Check your inbox to confirm your email, then sign in here.");
        setMode("signin");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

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

  const needsInstall = (me.status !== "not-joined" || me.provider === "demo") && env && env.platform !== "desktop" && !env.standalone && !skipInstall;

  return (
    <main className="pt-safe pb-safe min-h-dvh bg-linear-to-b from-brand-soft to-page to-72 px-5">
      <div className="mx-auto max-w-md lg:grid lg:min-h-dvh lg:max-w-4xl lg:grid-cols-[1fr_360px] lg:content-center lg:gap-x-16">
        <header className="flex h-16 items-center lg:col-span-2 lg:mb-6">
          <Wordmark />
        </header>

        <section className="mt-2 lg:mt-0">
          <h1 className="text-[30px] leading-[1.08] font-extrabold tracking-tight text-balance lg:text-[42px]">
            Team 686&rsquo;s scouting app.
          </h1>
          <p className="mt-2 text-[16px] leading-6 text-ink-2 lg:text-[18px]">Every stat comes with the clip that proves it.</p>
          <div className="mt-5">
            <Preview />
          </div>
        </section>

        <section className="mt-6 mb-10 lg:my-0 lg:self-start lg:rounded-[var(--radius-panel)] lg:border lg:border-line lg:bg-card lg:p-6 lg:shadow-[var(--shadow-soft)]">
          {me.status === "unconfigured" ? (
            <p className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-4 text-[14px] text-ink-2">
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
              <h2 className="text-[18px] leading-6 font-bold">First, add it to your home screen</h2>
              <p className="mt-1 text-[14px] text-ink-2">
                Steakout keeps your scouting on your phone, and Safari keeps a separate copy from the home-screen app. Add
                it first, then sign in from there.
              </p>
              {env.platform === "ios" ? (
                <ol className="mt-4 space-y-3 text-[15px]">
                  <li className="flex items-center gap-3">
                    <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">
                      1
                    </span>
                    <span className="flex items-center gap-1.5">
                      Tap <Share className="size-[18px] text-ink-2" strokeWidth={1.5} aria-label="Share" /> in Safari&rsquo;s
                      toolbar
                    </span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">
                      2
                    </span>
                    <span className="flex items-center gap-1.5">
                      Choose <SquarePlus className="size-[18px] text-ink-2" strokeWidth={1.5} /> Add to Home Screen
                    </span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-ink">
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
                className="mt-3 min-h-11 text-[14px] font-semibold text-brand-ink underline underline-offset-4"
                onClick={() => setSkipInstall(true)}
              >
                Continue in the browser
              </button>
            </div>
          ) : me.status === "not-joined" && me.provider === "slack_oidc" ? (
            <div>
              <h2 className="text-[18px] font-bold">{error ? "Slack sign-in" : "Joining with Slack…"}</h2>
              <Button variant="secondary" disabled={busy} className="mt-3" onClick={() => {
                joining.current = false;
                setError(null);
                void signOut();
              }}>Use another account</Button>
            </div>
          ) : needsCode ? (
            <form onSubmit={submitCode}>
              <h2 className="text-[18px] leading-6 font-bold">Join with the team code</h2>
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
              <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => {
                setError(null);
                setCode("");
                void signOut();
              }}>Use another account</Button>
            </form>
          ) : (
            <form onSubmit={submitEmail} className="space-y-4">
              <h2 className="text-[22px] font-bold">{mode === "signin" ? "Sign in" : "Create an account"}</h2>
              {slackOn && (
                <>
                  <Button type="button" variant="outline" size="lg" className="w-full" disabled={busy} onClick={slack}>
                    Continue with Slack
                  </Button>
                  <p className="text-center text-[13px] text-ink-2">or use your email</p>
                </>
              )}
              {notice && <p role="status" className="rounded-xl bg-good-soft p-3 text-[14px] text-good-ink">{notice}</p>}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" required autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)} className="h-11 bg-card text-[16px]" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" required minLength={mode === "signup" ? 8 : undefined}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 bg-card text-[16px]" />
              </div>
              {mode === "signup" && <p className="text-[13px] text-ink-2">Use at least 8 characters. You’ll need the team code the first time you join.</p>}
              <Button type="submit" size="lg" className="w-full" disabled={busy || me.status === "loading"}>
                {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
              </Button>
              <Button type="button" variant="ghost" className="w-full text-brand-ink" disabled={busy}
                onClick={() => {
                  setError(null);
                  setNotice("");
                  setMode(mode === "signin" ? "signup" : "signin");
                }}>
                {mode === "signin" ? "Create an account" : "Back to sign in"}
              </Button>
            </form>
          )}
          {error && <p role="alert" className="mt-4 rounded-lg bg-bad-soft p-3 text-[14px] text-bad-ink">{error}</p>}
        </section>
      </div>
    </main>
  );
}
