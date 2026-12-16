import { z } from "zod";
import { HttpError, requireLead, route } from "@/lib/server/auth";
import { MIN_CODE_LENGTH, normalizeCode, readBody, saveTeamCode } from "@/lib/server/members";

const Body = z.object({
  code: z.string({ error: "Enter a code" }).max(200, { error: "That code is too long" }),
});

/**
 * Head scouts only: set a new team code. Sends { code }. Answers { ok: true } or
 * { error }. Only a salted scrypt hash is stored. People already on the team stay on it.
 */
export const POST = route(async (req) => {
  await requireLead(req);
  const { code } = await readBody(req, Body);
  if (normalizeCode(code).length < MIN_CODE_LENGTH) {
    throw new HttpError(400, `Use at least ${MIN_CODE_LENGTH} characters`);
  }
  await saveTeamCode(code);
  return Response.json({ ok: true });
});
