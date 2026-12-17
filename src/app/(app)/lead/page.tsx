import type { Metadata } from "next";
import { Suspense } from "react";
import { LeadClient } from "./LeadClient";

export const metadata: Metadata = { title: "Head scout" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <LeadClient />
    </Suspense>
  );
}
