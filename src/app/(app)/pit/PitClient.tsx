"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PitList } from "@/components/pit/PitList";
import { PitTeam } from "@/components/pit/PitTeam";
import { Card, TeamTitle } from "@/components/pit/parts";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { useCurrentEvent } from "@/lib/event";
import { teamName } from "@/lib/schedule";
import { useMember } from "@/lib/session";

/** /pit lists the event's teams; /pit?n=254 is the pit form for one team. */
export function PitClient() {
  const params = useSearchParams();
  const { member, isLead } = useMember();
  const { eventKey, bundle, loading } = useCurrentEvent();
  const raw = params.get("n");
  const team = raw && /^\d{1,5}$/.test(raw) ? Number(raw) : null;

  const title = team != null ? <TeamTitle team={team} name={teamName(bundle, team)} /> : "Pit";
  const back = team != null ? "/pit" : undefined;

  if (loading) return <Screen title={title} back={back}>{null}</Screen>;

  if (!eventKey || !bundle) {
    return (
      <Screen title={title} back={back}>
        <Card>
          <h2 className="text-[18px] leading-6 font-bold">{eventKey ? "Event not on this phone yet" : "No event yet"}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {eventKey
              ? "Download it from Home while you have internet. Pit scouting then works offline."
              : "A head scout picks the event. Pit scouting opens once it's downloaded."}
          </p>
          <Button asChild variant="secondary" className="mt-4">
            <Link href="/">Go to Home</Link>
          </Button>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title={title} back={back}>
      {team != null ? (
        <PitTeam key={team} eventKey={eventKey} bundle={bundle} team={team} member={member} isLead={isLead} />
      ) : (
        <PitList eventKey={eventKey} bundle={bundle} />
      )}
    </Screen>
  );
}
