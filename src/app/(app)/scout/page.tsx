import type { Metadata } from "next";
import { Suspense } from "react";
import { ScoutClient } from "./ScoutClient";

export const metadata: Metadata = { title: "Scout" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function ScoutPage() {
  return (
    <Suspense>
      <ScoutClient />
    </Suspense>
  );
}
