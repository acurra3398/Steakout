"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AssignSection, AssignSummary } from "@/components/lead/AssignSection";
import { CoverageSection, CoverageSummary } from "@/components/lead/CoverageSection";
import { DaysLeadSection } from "@/components/days/DaysSection";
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
  here: "Here today",
  assign: "Assignments",
  coverage: "Coverage",
  review: "Review",
  nexus: "FRC Nexus and alerts",
  days: "Scouting days",
};

export function LeadClient() {
  const { isLead } = useMember();
  const params = useSearchParams();
  const settings = useSettings();
  const tab = params.get("tab");
  const report = tab === "review" ? params.get("report") : null;
  const scout = tab === "review" ? params.get("scout") : null;

  if (!isLead) {
    return (
      <Screen title="Head scout">
        <section className="rounded-[var(--radius-card)] border border-line bg-card p-5">
          <h2 className="text-[17px] font-medium">Only head scouts</h2>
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
        <LeadSection id="event" title="Event" summary={<EventSummary />}>
          <EventSection />
        </LeadSection>
        <LeadSection id="here" title="Here today" summary={<HereSummary />}>
          <HereSection />
        </LeadSection>
        <LeadSection id="assign" title="Assignments" summary={<AssignSummary />}>
          <AssignSection />
        </LeadSection>
        <LeadSection id="coverage" title="Coverage" summary={<CoverageSummary />}>
          <CoverageSection />
        </LeadSection>
        <LeadSection id="review" title="Review" summary={<ReviewSummary />}>
          {report ? <ReportReview key={report} reportId={report} /> : <ReviewSection scout={scout} />}
        </LeadSection>
        {/* Nexus section */}
        <NexusLeadSection />
        <DaysLeadSection />
        <LeadSection id="prescout" title="Pre-scouting" summary="Split teams among scouts" href="/prescout" />
        <LeadSection id="people" title="People" summary={<PeopleSummary />}>
          <PeopleSection />
        </LeadSection>
      </LeadSections>
    </Screen>
  );
}
