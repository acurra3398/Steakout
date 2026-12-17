import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import type { z } from "zod";
import type { Member, Role } from "@/lib/model";
import { supabaseAdmin } from "./admin";
import { HttpError } from "./auth";

/* ------------------------------------------------------------------------ */
/* Team code hashing                                                         */
/* ------------------------------------------------------------------------ */

export const MIN_CODE_LENGTH = 6;
const KEY_LENGTH = 32;
// Node's defaults (16 MB of memory, about 50 ms). Plenty for a code that is also rate-limited.
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

/**
 * Codes are compared without case or outer spaces. Phones capitalize the first
 * letter on their own, and nobody should be locked out by that.
 */
export function normalizeCode(code: string): string {
  return code.normalize("NFKC").trim().toLowerCase();
}

function scryptKey(code: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(normalizeCode(code), Buffer.from(saltHex, "hex"), KEY_LENGTH, SCRYPT_OPTIONS, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export interface CodeHash {
  hash: string;
  salt: string;
}

/** Hash a team code with a new random salt (or the one given). Both come back as hex. */
export async function hashCode(code: string, salt = randomBytes(16).toString("hex")): Promise<CodeHash> {
  const key = await scryptKey(code, salt);
  return { hash: key.toString("hex"), salt };
}

/** Does this code match the stored hash? Compares in constant time. */
export async function verifyCode(code: string, stored: CodeHash): Promise<boolean> {
  const expected = Buffer.from(stored.hash, "hex");
  const actual = await scryptKey(code, stored.salt);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ------------------------------------------------------------------------ */
/* Rate limiting (in memory, best effort)                                    */
/* ------------------------------------------------------------------------ */

/**
 * At most `max` tries per key in any `windowMs`. Lives in this server instance's
 * memory, so it resets on a redeploy and isn't shared between instances. It only
 * has to make guessing the team code slow, not impossible.
 */
export function createRateLimiter(max: number, windowMs: number) {
  const tries = new Map<string, number[]>();
  return {
    /** Records a try. False when the key is over its limit, and the try isn't recorded. */
    take(key: string, now = Date.now()): boolean {
      const recent = (tries.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        tries.set(key, recent);
        return false;
      }
      recent.push(now);
      tries.set(key, recent);
      if (tries.size > 5000) {
        for (const [k, times] of tries) if (times.every((t) => now - t >= windowMs)) tries.delete(k);
      }
      return true;
    },
  };
}

/** Team code tries: 10 per user per 10 minutes. */
export const joinCodeTries = createRateLimiter(10, 10 * 60 * 1000);

/* ------------------------------------------------------------------------ */
/* Request helpers                                                           */
/* ------------------------------------------------------------------------ */

/** Parse a JSON body with a zod schema. A bad body is a 400 with the first problem. */
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "That request wasn't valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "That request is missing something");
  return parsed.data;
}

export const MAX_NAME_LENGTH = 40;

/** Trim, squash runs of spaces, and cut to 40 characters. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
}

/* ------------------------------------------------------------------------ */
/* Slack                                                                     */
/* ------------------------------------------------------------------------ */

/** Slack's OIDC claim for the workspace id (starts with T). */
const SLACK_DOMAIN_CLAIM = "https://slack.com/team_domain";
export const SLACK_TEAM_CLAIM = "https://slack.com/team_id";

export interface SlackProfile {
  teamId: string | null;
  teamDomain: string | null;
  name: string;
  avatarUrl: string | null;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/**
 * The caller's Slack (OIDC) identity, or null if they didn't sign in with Slack.
 *
 * Supabase keeps the Slack claims in identities[].identity_data, and puts the
 * workspace id under custom_claims["https://slack.com/team_id"]. Only identity_data
 * is trusted: users can edit their own user_metadata, so it is never read here.
 */
export function slackProfile(user: Pick<User, "identities">): SlackProfile | null {
  const identity = user.identities?.find((i) => i.provider === "slack_oidc");
  if (!identity) return null;
  const data: Record<string, unknown> = identity.identity_data ?? {};
  const claims = (data.custom_claims ?? {}) as Record<string, unknown>;
  const teamId = str(claims[SLACK_TEAM_CLAIM]) ?? str(data[SLACK_TEAM_CLAIM]) ?? null;
  const name = cleanName(str(data.name) ?? str(data.full_name) ?? str(data.email)?.split("@")[0] ?? "") || "Scout";
  const avatarUrl = str(data.picture) ?? str(data.avatar_url) ?? null;
  const teamDomain = str(claims[SLACK_DOMAIN_CLAIM]) ?? str(data[SLACK_DOMAIN_CLAIM]) ?? null;
  return { teamId, teamDomain, name, avatarUrl };
}

/** Prefer the stable Slack team ID when configured. Only trust Slack identity claims. */
export function isTeamWorkspace(profile: SlackProfile, teamId = process.env.SLACK_TEAM_ID) {
  if (teamId?.trim()) return profile.teamId === teamId.trim();
  return Boolean(profile.teamId && profile.teamDomain?.toLowerCase() === "team-686");
}

/* ------------------------------------------------------------------------ */
/* Members                                                                   */
/* ------------------------------------------------------------------------ */

export interface MemberRow {
  id: string;
  updated_at: number;
  deleted_at: number | null;
  name: string;
  role: Role;
  via: "slack" | "code";
  avatar_url: string | null;
  removed_at: number | null;
  created_at: number;
}

const ms = (v: number | string | null | undefined) => (v == null ? null : Number(v));

/** A members row (snake_case) as the app's Member (camelCase). */
export function memberFromRow(row: MemberRow): Member {
  return {
    id: row.id,
    updatedAt: Number(row.updated_at),
    deletedAt: ms(row.deleted_at),
    name: row.name,
    role: row.role,
    via: row.via,
    avatarUrl: row.avatar_url,
    removedAt: ms(row.removed_at),
    createdAt: Number(row.created_at),
  };
}

/**
 * Add the caller to the team, or refresh their name and picture if they're on it.
 * The first person ever to join becomes head scout. Runs in one locked database
 * call (public.join_member), so two people joining at once can't both become head
 * scout. A removed member is turned away.
 */
export async function joinMember(input: {
  id: string;
  name: string;
  via: "slack" | "code";
  avatarUrl: string | null;
}): Promise<Member> {
  const { data, error } = await supabaseAdmin()
    .rpc("join_member", { p_id: input.id, p_name: input.name, p_via: input.via, p_avatar_url: input.avatarUrl })
    .single<MemberRow>();
  if (error || !data) throw new Error(`join_member failed: ${error?.message ?? "no row"}`);
  if (data.removed_at != null) throw new HttpError(403, "A head scout removed you from the team");
  return memberFromRow(data);
}

/**
 * Change a member's role, name, or removed state (public.update_member). Refuses
 * to leave the team without a current head scout.
 */
export async function updateMember(input: {
  id: string;
  role?: Role;
  removed?: boolean;
  name?: string;
}): Promise<Member> {
  const { data, error } = await supabaseAdmin()
    .rpc("update_member", {
      p_id: input.id,
      p_role: input.role ?? null,
      p_removed: input.removed ?? null,
      p_name: input.name ?? null,
    })
    .single<MemberRow>();
  if (error?.message === "member_not_found") throw new HttpError(404, "That person isn't on the team");
  if (error?.message === "last_lead")
    throw new HttpError(409, "You're the last head scout. Make someone else head scout first");
  if (error || !data) throw new Error(`update_member failed: ${error?.message ?? "no row"}`);
  return memberFromRow(data);
}

/* ------------------------------------------------------------------------ */
/* Team code storage                                                         */
/* ------------------------------------------------------------------------ */

/** The stored team code hash, or null if no head scout has set one yet. */
export async function readTeamCode(): Promise<CodeHash | null> {
  const { data, error } = await supabaseAdmin()
    .from("team_secrets")
    .select("team_code_hash, team_code_salt")
    .eq("id", true)
    .maybeSingle<{ team_code_hash: string; team_code_salt: string }>();
  if (error) throw new Error(`Reading the team code failed: ${error.message}`);
  return data ? { hash: data.team_code_hash, salt: data.team_code_salt } : null;
}

/** Hash a new team code with a new salt and save it. Members already on the team stay on it. */
export async function saveTeamCode(code: string): Promise<void> {
  const { hash, salt } = await hashCode(code);
  const { error } = await supabaseAdmin()
    .from("team_secrets")
    .upsert({ id: true, team_code_hash: hash, team_code_salt: salt, updated_at: Date.now() }, { onConflict: "id" });
  if (error) throw new Error(`Saving the team code failed: ${error.message}`);
}
