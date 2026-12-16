import { z } from "zod";
import { HttpError, requireUser, route } from "@/lib/server/auth";
import {
  cleanName,
  joinCodeTries,
  joinMember,
  normalizeCode,
  readBody,
  readTeamCode,
  verifyCode,
} from "@/lib/server/members";

const Body = z.object({
  code: z.string({ error: "Enter the team code" }).max(200, { error: "That code is too long" }),
  name: z.string({ error: "Enter your name" }).max(200, { error: "That name is too long" }),
});

/**
 * Join the team with the team code. The caller signs in first (anonymous is fine)
 * and sends { code, name }. Answers { member } or { error }.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const body = await readBody(req, Body);

  const name = cleanName(body.name);
  if (!name) throw new HttpError(400, "Enter your name");
  if (!normalizeCode(body.code)) throw new HttpError(400, "Enter the team code");

  const stored = await readTeamCode();
  if (!stored) throw new HttpError(409, "A head scout needs to set a team code first");

  if (!joinCodeTries.take(user.id)) throw new HttpError(429, "Too many tries. Try again in a few minutes");
  if (!(await verifyCode(body.code, stored))) throw new HttpError(403, "That code didn't work");

  const member = await joinMember({ id: user.id, name, via: "code", avatarUrl: null });
  return Response.json({ member });
});
