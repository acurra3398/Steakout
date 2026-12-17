import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Does the webhook's Nexus-Token header match ours? Both sides are hashed first,
 * so the compare takes the same time whatever the length or content.
 */
export function tokensMatch(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected) return false;
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}
