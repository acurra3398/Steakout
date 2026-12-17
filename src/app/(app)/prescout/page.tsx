import type { Metadata } from "next";
import { Suspense } from "react";
import { PrescoutClient } from "./PrescoutClient";

export const metadata: Metadata = { title: "Pre-scout" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <PrescoutClient />
    </Suspense>
  );
}
