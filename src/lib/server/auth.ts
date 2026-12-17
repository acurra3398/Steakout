import "server-only";
import { connection } from "next/server";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin } from "./admin";

export interface Caller {
  user: User;
  member: { id: string; name: string; role: "scout" | "lead" } | null;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The signed-in Supabase user behind this request (Authorization: Bearer <access token>). */
export async function requireUser(req: Request): Promise<User> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Sign in first");
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Your sign-in expired. Sign in again.");
  return data.user;
}

/** The caller, who must be a current member of the team. */
export async function requireMember(req: Request): Promise<Caller & { member: NonNullable<Caller["member"]> }> {
  const user = await requireUser(req);
  const { data } = await supabaseAdmin()
    .from("members")
    .select("id, name, role, removed_at")
    .eq("id", user.id)
    .maybeSingle();
  if (!data || data.removed_at) throw new HttpError(403, "You're not on the team yet");
  return { user, member: { id: data.id, name: data.name, role: data.role } };
}

export async function requireLead(req: Request) {
  const caller = await requireMember(req);
  if (caller.member.role !== "lead") throw new HttpError(403, "Only a head scout can do that");
  return caller;
}

/** Wrap a route handler so HttpErrors become JSON responses. */
export function route(handler: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    // Every API route is per-request (auth headers). Outside the try, so Next can
    // stop it at build time instead of us turning that into a 500.
    await connection();
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: "Something went wrong on the server" }, { status: 500 });
    }
  };
}
