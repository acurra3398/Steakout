"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { db, getMeta, setMeta } from "./db";
import { demoUserId, isDemo, seedDemo } from "./demo";
import type { Member } from "./model";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { requestSync } from "./sync";

export type Me =
  | { status: "loading" }
  | { status: "unconfigured" }
  | { status: "signed-out" }
  /** Signed in, but the server hasn't made them a member yet (or they were removed). */
  | { status: "not-joined"; userId: string; provider: string | null; removed: boolean }
  | { status: "member"; member: Member; isLead: boolean };

const MeContext = createContext<Me>({ status: "loading" });

/**
 * Who is using this device. Works offline: the auth user id is cached, and the
 * member record lives in Dexie, so a scout who signed in at home is still
 * themselves in airplane mode.
 */
export function MeProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<{ userId: string | null; provider: string | null } | "loading" | "unconfigured">(
    () =>
      isDemo()
        ? { userId: demoUserId(), provider: "demo" }
        : isSupabaseConfigured()
          ? "loading"
          : "unconfigured",
  );

  useEffect(() => {
    if (isDemo()) {
      void seedDemo();
      return;
    }
    if (!isSupabaseConfigured()) return;
    const sb = getSupabase();
    let cancelled = false;
    const apply = async (userId: string | null, provider: string | null) => {
      if (cancelled) return;
      if (userId) {
        await setMeta("authUserId", userId);
        await setMeta("authProvider", provider);
      } else if (!navigator.onLine) {
        // Offline and the session couldn't refresh: trust the last known user.
        userId = (await getMeta<string>("authUserId")) ?? null;
        provider = (await getMeta<string>("authProvider")) ?? null;
      }
      setAuth({ userId, provider });
    };
    void sb.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      return apply(u?.id ?? null, (u?.app_metadata?.provider as string | undefined) ?? null);
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      const u = session?.user;
      if (event === "SIGNED_OUT") void setMeta("authUserId", null);
      void apply(u?.id ?? null, (u?.app_metadata?.provider as string | undefined) ?? null);
      if (u) requestSync(100);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = typeof auth === "object" ? auth.userId : null;
  const member = useLiveQuery(async () => (userId ? ((await db.members.get(userId)) ?? null) : null), [userId]);

  let me: Me;
  if (auth === "loading" || (userId && member === undefined)) me = { status: "loading" };
  else if (auth === "unconfigured") me = { status: "unconfigured" };
  else if (!userId) me = { status: "signed-out" };
  else if (!member || member.removedAt)
    me = { status: "not-joined", userId, provider: auth.provider, removed: Boolean(member?.removedAt) };
  else me = { status: "member", member, isLead: member.role === "lead" };

  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function useMe(): Me {
  return useContext(MeContext);
}

/** The signed-in member. Only call inside pages that are wrapped in <RequireMember>. */
export function useMember(): { member: Member; isLead: boolean } {
  const me = useMe();
  if (me.status !== "member") throw new Error("useMember outside RequireMember");
  return { member: me.member, isLead: me.isLead };
}
