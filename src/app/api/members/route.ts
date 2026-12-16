import { z } from "zod";
import { Role } from "@/lib/model";
import { HttpError, requireLead, route } from "@/lib/server/auth";
import { cleanName, readBody, updateMember } from "@/lib/server/members";

const Body = z.object({
  id: z.string({ error: "Pick a person" }).min(1, { error: "Pick a person" }),
  role: Role.optional(),
  removed: z.boolean().optional(),
  name: z.string().max(200, { error: "That name is too long" }).optional(),
});

/**
 * Head scouts only: change someone's role or name, remove them, or add them back.
 * Sends { id, role?, removed?, name? }. Answers { member } or { error }.
 * The last head scout can't demote or remove themselves.
 */
export const POST = route(async (req) => {
  await requireLead(req);
  const body = await readBody(req, Body);

  const name = body.name === undefined ? undefined : cleanName(body.name);
  if (name === "") throw new HttpError(400, "Enter a name");
  if (body.role === undefined && body.removed === undefined && name === undefined) {
    throw new HttpError(400, "Nothing to change");
  }

  const member = await updateMember({ id: body.id, role: body.role, removed: body.removed, name });
  return Response.json({ member });
});
