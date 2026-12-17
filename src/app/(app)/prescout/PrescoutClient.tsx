"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Card, TeamTitle } from "@/components/pit/parts";
import { MatchBrief } from "@/components/prescout/MatchBrief";
import { PrescoutHome, type PrescoutTab } from "@/components/prescout/PrescoutHome";
import { PrescoutTeam } from "@/components/prescout/PrescoutTeam";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { useCurrentEvent } from "@/lib/event";
import { matchLabel } from "@/lib/format";
import { teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";

/**
 * /prescout             your teams (tabs: ?tab=briefs, ?tab=split for head scouts)
 * /prescout?n=254       one team: EPA, season, videos, notes
 * /prescout?m=<match>   a brief on one of our matches
 */
export function PrescoutClient() {
  const params = useSearchParams();
  const { member, isLead } = useMember();
  const { eventKey, bundle, loading } = useCurrentEvent();
  const raw = params.get("n");
  const team = raw && /^\d{1,5}$/.test(raw) ? Number(raw) : null;
  const matchKey = params.get("m");
  const tabParam = params.get("tab");
  const tab: PrescoutTab = tabParam === "briefs" || tabParam === "split" ? tabParam : "teams";

  const title =
    team != null ? (
      <TeamTitle team={team} name={teamName(bundle, team)} />
    ) : matchKey ? (
      <>
        <span className="tabular font-mono">{matchLabel(matchKey)}</span> brief
      </>
    ) : (
      "Pre-scout"
    );
  const back = team != null ? "/prescout" : matchKey ? "/prescout?tab=briefs" : undefined;

  if (loading) return <Screen title={title} back={back}>{null}</Screen>;

  if (!eventKey || !bundle) {
    return (
      <Screen title={title} back={back}>
        <Card>
          <h2 className="text-[18px] leading-6 font-bold">{eventKey ? "Event not on this phone yet" : "No event yet"}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {eventKey
              ? "Download it from Home while you have internet. Pre-scouting then works offline."
              : "A head scout picks the event. Pre-scouting opens once it's downloaded."}
          </p>
          <Button asChild variant="secondary" className="mt-4">
            <Link href="/">Go to Home</Link>
          </Button>
        </Card>
      </Screen>
    );
  }

  let body: React.ReactNode;
  if (team != null) {
    body = <PrescoutTeam key={team} eventKey={eventKey} bundle={bundle} team={team} member={member} isLead={isLead} />;
  } else if (matchKey) {
    const match = bundle.matches.find((m) => m.key === matchKey);
    body = match ? (
      <MatchBrief key={match.key} eventKey={eventKey} bundle={bundle} match={match} member={member} isLead={isLead} />
    ) : (
      <Card>
        <h2 className="text-[18px] leading-6 font-bold">Match not on the schedule</h2>
        <p className="mt-1 text-[14px] text-ink-2">It may be from another event. Pick one from the list.</p>
        <Button asChild variant="secondary" className="mt-4">
          <Link href="/prescout?tab=briefs">Match briefs</Link>
        </Button>
      </Card>
    );
  } else {
    body = <PrescoutHome tab={tab} eventKey={eventKey} bundle={bundle} member={member} isLead={isLead} />;
  }

  return (
    <Screen title={title} back={back}>
      {body}
    </Screen>
  );
}
