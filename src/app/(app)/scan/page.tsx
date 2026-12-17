import type { Metadata } from "next";
import { Suspense } from "react";
import { ScanClient } from "./ScanClient";

export const metadata: Metadata = { title: "Scan codes" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <ScanClient />
    </Suspense>
  );
}
