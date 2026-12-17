import { z } from "zod";
import { HttpError, requireUser, route } from "@/lib/server/auth";
import {
  cleanName,
  joinCodeTries,
  joinMember,
  normalizeCode,
  readBody,
  hashCode,
  readTeamCode,
  saveTeamCode,
  verifyCode,
} from "@/lib/server/members";

const Body = z.object({
  code: z.string({ error: "Enter the team code" }).max(200, { error: "That code is too long" }),
  name: z.string({ error: "Enter your name" }).max(200, { error: "That name is too long" }),
});

/**
 * Join the team with the team code. The caller signs in first
 * and sends { code, name }. Answers { member } or { error }.
 */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  if (user.is_anonymous || !user.email_confirmed_at) throw new HttpError(403, "Verify your email before joining the team");
  const body = await readBody(req, Body);

  const name = cleanName(body.name);
  if (!name) throw new HttpError(400, "Enter your name");
  if (!normalizeCode(body.code)) throw new HttpError(400, "Enter the team code");

  // Before anyone has set a team code, STARTER_TEAM_CODE (server only) lets the
  // first person in. They become head scout, and the code is saved so it can be changed in the app.
  const saved = await readTeamCode();
  const starter = process.env.STARTER_TEAM_CODE?.trim();
  const stored = saved ?? (starter && starter.length >= 6 ? await hashCode(starter) : null);
  if (!stored) throw new HttpError(409, "A head scout needs to set a team code first");

  if (!joinCodeTries.take(user.id)) throw new HttpError(429, "Too many tries. Try again in a few minutes");
  if (!(await verifyCode(body.code, stored))) throw new HttpError(403, "That code didn't work");

  const member = await joinMember({ id: user.id, name, via: "code", avatarUrl: null });
  if (!saved) await saveTeamCode(body.code);
  return Response.json({ member });
});
