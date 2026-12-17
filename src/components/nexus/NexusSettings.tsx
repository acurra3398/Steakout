"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useOnline, useMembers, serverError, shortNames } from "@/components/lead/data";
import { LeadSection } from "@/components/lead/LeadSection";
import { Card, CardTitle, Chip, Label, OfflineNote, Problem, inputClass } from "@/components/lead/ui";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { isDemo } from "@/lib/demo";
import { useSettings } from "@/lib/event";
import { matchLabel, relTime } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useNexus } from "@/lib/nexus/client";
import { parseNexusKey, type NexusSetup, type SentAlert, type TestAlertResult } from "@/lib/nexus/types";
import { useMember } from "@/lib/session";
import { authHeader } from "@/lib/supabase";
import { save } from "@/lib/sync";
import { PushToggle } from "./PushControls";
import { asOf, NexusLink } from "./parts";

const HEADS_UP = [5, 10, 15, 20, 30];

/** The head scout tool, ready to drop into <LeadSections>. */
export function NexusLeadSection() {
  return (
    <LeadSection id="nexus" title="FRC Nexus and alerts" summary={<NexusSummary />} icon={BellRing} hue="blue">
      <NexusSettings />
    </LeadSection>
  );
}

/** One line for the head scout list: "Now queuing Q44" or why not. */
export function NexusSummary() {
  const { config, data } = useNexus();
  if (!config) return <>Pick an event first</>;
  if (!config.on) return <>Alerts off</>;
  if (data?.error && !data.status) return <>Nexus has no status yet</>;
  if (data?.status?.nowQueuingShort) return <>Now queuing {data.status.nowQueuingShort}</>;
  return <>Alerts on, {config.headsUpMin} min ahead</>;
}

const SETUP_NAMES: { key: keyof NexusSetup; name: string }[] = [
  { key: "nexusKey", name: "the Nexus API key (NEXUS_API_KEY)" },
  { key: "webhookToken", name: "the webhook token (NEXUS_WEBHOOK_TOKEN)" },
  { key: "push", name: "the push keys (VAPID)" },
];

/**
 * Head scout settings for FRC Nexus and shift alerts: on or off, the event's
 * Nexus key, how early to tell scouts, a test alert, and the webhook to register.
 */
export function NexusSettings() {
  const { member } = useMember();
  const settings = useSettings();
  const { config, data } = useNexus();
  const online = useOnline();
  const now = useNow();
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  if (settings === undefined) return null;
  if (!settings?.eventKey || !config) {
    return (
      <Card>
        <CardTitle>FRC Nexus and alerts</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">Pick the event first. Alerts follow it.</p>
      </Card>
    );
  }

  const change = (patch: Partial<typeof settings>) => void save("settings", { ...settings, ...patch, updatedBy: member.id });

  const typed = keyDraft ?? settings.nexusEventKey ?? "";
  const typedKey = typed.trim() ? parseNexusKey(typed) : null;
  const keyChanged = keyDraft != null && (typedKey ?? null) !== (settings.nexusEventKey ?? null);
  const keyBad = typed.trim() !== "" && !typedKey;

  async function sendTest() {
    if (isDemo()) {
      toast("In the demo nothing is sent. On the real app this alerts every phone you turned alerts on for");
      return;
    }
    setTesting(true);
    try {
      const res = await fetch("/api/nexus/test", { method: "POST", headers: await authHeader() });
      const body = (await res.json().catch(() => ({}))) as Partial<TestAlertResult> & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "The test didn't go out. Try again");
      const phones = body.push?.phones ?? 0;
      const parts = [
        phones === 0
          ? "No phone has alerts on for you yet. Turn them on below"
          : `Sent to ${body.push?.sent ?? 0} of ${phones} ${phones === 1 ? "phone" : "phones"}`,
      ];
      if (body.slack === "sent") parts.push("and Slack");
      toast(parts.join(" "));
    } catch (e) {
      toast.error(serverError(e, "Demo mode has no server"));
    } finally {
      setTesting(false);
    }
  }

  const status = data?.status;
  const missing = data?.setup ? SETUP_NAMES.filter((s) => !data.setup![s.key]).map((s) => s.name) : [];
  const webhookUrl = typeof window === "undefined" ? "" : `${window.location.origin}/api/nexus/webhook`;

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle aside={<NexusLink eventKey={config.key} />}>Shift alerts</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Nexus runs queuing at many events. Steakout reads it and tells each scout when to head to the stands: one
          alert per shift, on their phone and as a banner in the app.
        </p>

        <label className="mt-4 flex min-h-11 items-center justify-between gap-3">
          <span className="text-[15px]">Alerts on</span>
          <Switch checked={config.on} onCheckedChange={(on) => change({ nexusAlerts: on })} aria-label="Shift alerts" />
        </label>

        <div className="mt-4">
          <Label>Heads-up before a shift&rsquo;s first match</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {HEADS_UP.map((m) => (
              <Chip key={m} on={config.headsUpMin === m} onClick={() => change({ nexusHeadsUpMin: m })} disabled={!config.on}>
                <span className="tabular">{m} min</span>
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-ink-3">Or as soon as the match starts queuing, if that comes first.</p>
        </div>

        <div className="mt-4">
          <Label htmlFor="nexus-key">Nexus event key</Label>
          <div className="mt-2 flex gap-2">
            <input
              id="nexus-key"
              className={`${inputClass} font-mono`}
              value={typed}
              placeholder={settings.eventKey}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setKeyDraft(e.target.value)}
            />
            <Button
              variant="secondary"
              disabled={!keyChanged || keyBad}
              onClick={() => {
                change({ nexusEventKey: typedKey });
                setKeyDraft(null);
              }}
            >
              Save
            </Button>
          </div>
          <p className="mt-2 text-[13px] text-ink-3">
            {keyBad ? "Letters and numbers only, like 2027mnbt." : "Usually the same as The Blue Alliance's. Leave it empty to use that."}
          </p>
        </div>
      </Card>

      <Card>
        <CardTitle aside={status ? asOf(status.dataAsOf, now) : undefined}>Live from Nexus</CardTitle>
        <p className="mt-1 text-[15px]">
          {status
            ? status.nowQueuingShort
              ? `Now queuing ${status.nowQueuingShort}`
              : status.matches.length
                ? "Nothing queuing right now"
                : "Nexus has no schedule for this event yet"
            : data === undefined
              ? "Checking"
              : "No status yet"}
        </p>
        {data?.error && <Problem className="mt-3">{data.error}</Problem>}
        {missing.length > 0 && (
          <Problem className="mt-3">
            The server is missing {missing.join(", ")}. See SETUP.md, FRC Nexus and alerts.
          </Problem>
        )}
        {!online && <div className="mt-3"><OfflineNote>Showing the last status. It updates when you&rsquo;re back online.</OfflineNote></div>}
      </Card>

      <Card>
        <CardTitle>Webhook</CardTitle>
        <p className="mt-1 text-[14px] text-ink-2">
          Paste this at frc.nexus/api as a live event status webhook, and put the token it shows in
          NEXUS_WEBHOOK_TOKEN. Then alerts go out even when nobody has Steakout open.
        </p>
        <div className="mt-3 flex gap-2">
          <code className="flex h-11 min-w-0 flex-1 items-center truncate rounded-[12px] bg-sunken px-3 font-mono text-[13px]">
            {webhookUrl}
          </code>
          <Button
            variant="secondary"
            onClick={() =>
              void navigator.clipboard
                ?.writeText(webhookUrl)
                .then(() => toast("Copied"))
                .catch(() => toast.error("Couldn't copy. Select the address and copy it"))
            }
          >
            Copy
          </Button>
        </div>
        <p className="tabular mt-3 text-[13px] text-ink-3">
          {data?.lastWebhookAt
            ? `Last webhook ${relTime(data.lastWebhookAt, now)}`
            : "No webhook yet. Until one arrives, alerts go out while someone has Steakout open."}
        </p>
      </Card>

      <Card>
        <CardTitle>Your phone</CardTitle>
        <div className="mt-2">
          <PushToggle />
        </div>
        <Button className="mt-4" variant="secondary" disabled={testing || (!online && !isDemo())} onClick={() => void sendTest()}>
          {testing ? "Sending" : "Send me a test alert"}
        </Button>
      </Card>

      <RecentAlerts eventKey={config.tbaKey} />
    </div>
  );
}

/** The last few alerts sent, so the head scout can see they're going out. */
function RecentAlerts({ eventKey }: { eventKey: string }) {
  const members = useMembers();
  const now = useNow();
  const online = useOnline();
  const [alerts, setAlerts] = useState<SentAlert[] | null>(null);

  useEffect(() => {
    if (isDemo() || !online) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/nexus/alerts?event=${encodeURIComponent(eventKey)}`, { headers: await authHeader() });
      if (!res.ok || cancelled) return;
      const body = (await res.json()) as { alerts: SentAlert[] };
      if (!cancelled) setAlerts(body.alerts);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [eventKey, online]);

  const names = shortNames(members ?? []);
  return (
    <Card>
      <CardTitle>Alerts sent</CardTitle>
      {!alerts?.length ? (
        <p className="mt-1 text-[14px] text-ink-2">Each shift alert shows up here once it goes out.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {alerts.map((a) => (
            <li key={`${a.scoutId}:${a.matchKey}`} className="tabular flex min-h-11 items-center justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate">
                <span className="font-mono">{matchLabel(a.matchKey)}</span> · {names.get(a.scoutId) ?? "Someone"}
                <span className="text-ink-3"> · {a.channels.length ? a.channels.join(", ") : "in the app"}</span>
              </span>
              <span className="shrink-0 text-[13px] text-ink-3">{relTime(a.sentAt, now)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
