import type { Metadata } from "next";
import { Suspense } from "react";
import { ToolsClient } from "./ToolsClient";

export const metadata: Metadata = { title: "Scouting tools" };
// Signed-in pages render on the device once it knows who you are; see docs/ui.md.
export const instant = false;

export default function ToolsPage() {
  return (
    <Suspense>
      <ToolsClient />
    </Suspense>
  );
}
