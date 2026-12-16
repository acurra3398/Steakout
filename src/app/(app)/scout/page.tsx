import type { Metadata } from "next";
import { Suspense } from "react";
import { ScoutClient } from "./ScoutClient";

export const metadata: Metadata = { title: "Scout" };

export default function ScoutPage() {
  return (
    <Suspense>
      <ScoutClient />
    </Suspense>
  );
}
