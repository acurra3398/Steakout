import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Member, type Role } from "./model";

/**
 * The browser's Supabase client and the sign-in helpers. Browser only: call these
 * from effects and event handlers, not while rendering on the server.
 *
 * Sign-in flow choice: PKCE, with a full-page redirect.
 * The app runs as an iPhone home-screen web app, where popups don't work, so
 * signInWithOAuth sends the whole page to Slack and Slack sends it back to
 * /welcome. Since iOS 12.2, a home-screen app opens out-of-scope pages (Supabase,
 * Slack) inside its own window and comes back to the same window, with the same
 * localStorage. PKCE keeps its one-time code verifier in that localStorage before
 * leaving, finds it on the way back, and trades ?code= for a session. Tokens never
 * appear in the URL, unlike the implicit flow's #access_token, which would sit in
 * history and the address bar. If iOS ever finished the trip in Safari instead,
 * neither flow could sign in the home-screen app (Safari's storage is separate);
 * PKCE then fails openly instead of quietly signing in Safari.
 */

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/** The one Supabase client for this page. Throws if the env vars are missing. */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  // Written out in full so Next.js can inline them into the browser bundle.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase isn't set up: add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local (see SETUP.md)",
    );
  }
  client = createClient(url, key, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      // Finishes the Slack sign-in when the page loads at /welcome?code=...
      detectSessionInUrl: true,
      storage: typeof window === "undefined" ? undefined : window.localStorage,
    },
  });
  return client;
}

/** An error from one of our API routes. `message` is ready to show to the user. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** { Authorization: "Bearer <access token>" } for our API routes, or {} when signed out. */
export async function authHeader(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured()) return {};
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await authHeader()) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection");
  }
  const json = (await res.json().catch(() => ({}))) as { error?: unknown };
  if (!res.ok) {
    throw new ApiError(res.status, typeof json.error === "string" ? json.error : "Something went wrong. Try again");
  }
  return json as T;
}

async function postMember(path: string, body: unknown): Promise<Member> {
  const { member } = await post<{ member: unknown }>(path, body);
  return Member.parse(member);
}

/**
 * Start Sign in with Slack. Leaves the page; Slack sends the user back to /welcome,
 * where the session is picked up and the page should call joinWithSlack().
 */
export async function signInWithSlack(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new ApiError(503, "Sign-in requires a connected Supabase project.");
  const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: "no-store" });
  if (!response.ok) throw new ApiError(response.status, "Can’t check Slack sign-in. Try again.");
  const settings = await response.json();
  if (!settings.external?.slack_oidc) {
    throw new ApiError(503, "Slack sign-in isn’t enabled for this team yet. Use email for now.");
  }
  const { error } = await getSupabase().auth.signInWithOAuth({
    provider: "slack_oidc",
    options: { redirectTo: `${window.location.origin}/welcome`, scopes: "openid email profile" },
  });
  if (error) throw new ApiError(error.status ?? 0, "Couldn't start Slack sign-in. Try again");
}

/** After coming back from Slack: join the team. Throws ApiError (403 for the wrong workspace). */
export async function joinWithSlack(): Promise<Member> {
  return postMember("/api/join/slack", {});
}

/** Supabase verifies the email. Team membership is a separate, code-protected step. */
export async function emailAuth(mode: "signin" | "signup", email: string, password: string) {
  if (!isSupabaseConfigured()) throw new ApiError(503, "Sign-in requires a connected Supabase project.");
  const auth = getSupabase().auth;
  const credentials = { email: email.trim(), password };
  const { data, error } = mode === "signup"
    ? await auth.signUp({ ...credentials, options: { emailRedirectTo: `${window.location.origin}/welcome` } })
    : await auth.signInWithPassword(credentials);
  if (error) throw error;
  return data.session ? "signed-in" : "confirm-email";
}

export async function signInWithCode(code: string, name: string): Promise<Member> {
  return postMember("/api/join/code", { code, name });
}

/** Sign out on this device only. */
export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  await getSupabase().auth.signOut({ scope: "local" });
}

/** Head scouts only: set a new team code (at least 6 characters). */
export async function setTeamCode(code: string): Promise<void> {
  await post<{ ok: true }>("/api/team-code", { code });
}

/** Head scouts only: change someone's role or name, remove them, or add them back. */
export async function updateMember(change: {
  id: string;
  role?: Role;
  removed?: boolean;
  name?: string;
}): Promise<Member> {
  return postMember("/api/members", change);
}
