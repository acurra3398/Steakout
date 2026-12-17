"use client";

import { CalendarDays, Flag, Grid3x3, ListChecks, ScanSearch, Trophy, UserCheck, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AssignSection, AssignSummary } from "@/components/lead/AssignSection";
import { CoverageSection, CoverageSummary } from "@/components/lead/CoverageSection";
import { NexusLeadSection } from "@/components/nexus/NexusSettings";
import { EventSection, EventSummary } from "@/components/lead/EventSection";
import { HereSection, HereSummary } from "@/components/lead/HereSection";
import { LeadSection, LeadSections } from "@/components/lead/LeadSection";
import { PeopleSection, PeopleSummary } from "@/components/lead/PeopleSection";
import { ReportReview } from "@/components/lead/ReportReview";
import { ReviewSection, ReviewSummary } from "@/components/lead/ReviewSection";
import { Screen } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/lib/event";
import { useMember } from "@/lib/session";

/** Screen titles for ?tab=. A tool not listed here keeps "Head scout". */
const TITLES: Record<string, string> = {
  event: "Event",
  people: "People",
  here: "Event roster",
  assign: "Assignments",
  coverage: "Coverage",
  review: "Review",
  nexus: "FRC Nexus and alerts",
};

export function LeadClient() {
  const { isLead } = useMember();
  const params = useSearchParams();
  const settings = useSettings();
  const tab = params.get("tab") === "days" ? "here" : params.get("tab");
  const report = tab === "review" ? params.get("report") : null;
  const scout = tab === "review" ? params.get("scout") : null;

  if (!isLead) {
    return (
      <Screen title="Head scout">
        <section className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-soft)] p-5">
          <h2 className="text-[18px] leading-6 font-bold">Only head scouts</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            This page sets the event, assignments and corrections for the team. Ask a head scout if something needs changing.
          </p>
          <Button asChild variant="secondary" className="mt-4">
            <Link href="/">Back to Home</Link>
          </Button>
        </section>
      </Screen>
    );
  }

  const back = report ? `/lead?tab=review${scout ? `&scout=${encodeURIComponent(scout)}` : ""}` : tab ? "/lead" : undefined;
  const title = report ? "Report" : tab ? (TITLES[tab] ?? "Head scout") : "Head scout";
  // On a laptop, the right pane opens on assignments, or on the event when there isn't one yet.
  const fallback = settings?.eventKey ? "assign" : "event";

  return (
    <Screen title={title} back={back} wide>
      <LeadSections tab={tab} fallback={fallback}>
        <LeadSection id="event" title="Event" summary={<EventSummary />} icon={CalendarDays} hue="gold">
          <EventSection />
        </LeadSection>
        <LeadSection id="here" title="Event roster" summary={<HereSummary />} icon={UserCheck} hue="good">
          <HereSection />
        </LeadSection>
        <LeadSection id="assign" title="Assignments" summary={<AssignSummary />} icon={ListChecks} hue="brand">
          <AssignSection />
        </LeadSection>
        <LeadSection id="coverage" title="Coverage" summary={<CoverageSummary />} icon={Grid3x3} hue="cyan">
          <CoverageSection />
        </LeadSection>
        <LeadSection id="review" title="Review" summary={<ReviewSummary />} icon={Flag} hue="orange">
          {report ? <ReportReview key={report} reportId={report} /> : <ReviewSection scout={scout} />}
        </LeadSection>
        {/* Nexus section */}
        <NexusLeadSection />
        <LeadSection id="prescout" title="Pre-scouting" summary="Split teams among scouts" href="/prescout" icon={ScanSearch} hue="lime" />
        <LeadSection id="scouts" title="Scoreboard" summary="Who scouted what, and accuracy against TBA" href="/scouts" icon={Trophy} hue="brand" />
        <LeadSection id="people" title="People" summary={<PeopleSummary />} icon={Users} hue="violet">
          <PeopleSection />
        </LeadSection>
      </LeadSections>
    </Screen>
  );
}
