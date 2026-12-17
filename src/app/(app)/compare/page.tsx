import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareClient } from "./CompareClient";

export const metadata: Metadata = { title: "Compare" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <CompareClient />
    </Suspense>
  );
}
