import { describe, expect, it, vi } from "vitest";

// members.ts is server-only; the marker package throws outside the server bundle.
vi.mock("server-only", () => ({}));

const { cleanName, createRateLimiter, hashCode, isTeamWorkspace, memberFromRow, normalizeCode, slackProfile, verifyCode } = await import(
  "@/lib/server/members"
);

describe("team code hashing", () => {
  it("hashes with a random hex salt and verifies the same code", async () => {
    const stored = await hashCode("steak686");
    expect(stored.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(await verifyCode("steak686", stored)).toBe(true);
  });

  it("rejects a different code", async () => {
    const stored = await hashCode("steak686");
    expect(await verifyCode("steak687", stored)).toBe(false);
    expect(await verifyCode("", stored)).toBe(false);
  });

  it("ignores case and outer spaces, which phones add on their own", async () => {
    const stored = await hashCode("Steak686");
    expect(await verifyCode("  steak686 ", stored)).toBe(true);
    expect(await verifyCode("STEAK686", stored)).toBe(true);
    expect(normalizeCode(" AbC ")).toBe("abc");
  });

  it("uses a new salt each time, so the same code hashes differently", async () => {
    const a = await hashCode("steak686");
    const b = await hashCode("steak686");
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it("is repeatable with the same salt", async () => {
    const a = await hashCode("steak686", "00".repeat(16));
    const b = await hashCode("steak686", "00".repeat(16));
    expect(a.hash).toBe(b.hash);
  });

  it("returns false instead of throwing for a damaged stored hash", async () => {
    const stored = await hashCode("steak686");
    expect(await verifyCode("steak686", { ...stored, hash: stored.hash.slice(0, 10) })).toBe(false);
  });
});

describe("rate limiter", () => {
  it("allows 10 tries in 10 minutes, then waits for the window to pass", () => {
    const limiter = createRateLimiter(10, 10 * 60_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(limiter.take("user", t0 + i)).toBe(true);
    expect(limiter.take("user", t0 + 60_000)).toBe(false);
    expect(limiter.take("someone else", t0 + 60_000)).toBe(true);
    expect(limiter.take("user", t0 + 10 * 60_000 + 10)).toBe(true);
  });
});

describe("names", () => {
  it("trims, squashes spaces and cuts to 40 characters", () => {
    expect(cleanName("  Sam   Lee ")).toBe("Sam Lee");
    expect(cleanName("x".repeat(60))).toHaveLength(40);
    expect(cleanName("   ")).toBe("");
  });
});

describe("Slack identity", () => {
  const slackUser = (identityData: Record<string, unknown>, userMetadata: Record<string, unknown> = {}) => ({
    user_metadata: userMetadata,
    identities: [
      {
        id: "U1",
        user_id: "u",
        identity_id: "i",
        provider: "slack_oidc",
        identity_data: identityData,
      },
    ],
  });

  it("reads the workspace id from Supabase's custom_claims", () => {
    const profile = slackProfile(
      slackUser({
        name: "Sam Lee",
        picture: "https://avatars.slack-edge.com/sam.png",
        custom_claims: { "https://slack.com/team_id": "T0686" },
      }),
    );
    expect(profile).toEqual({ teamId: "T0686", teamDomain: null, name: "Sam Lee", avatarUrl: "https://avatars.slack-edge.com/sam.png" });
  });

  it("accepts the exact workspace claim, giving a configured ID precedence", () => {
    const claims = { "https://slack.com/team_domain": "team-686", "https://slack.com/team_id": "T0686" };
    const profile = slackProfile(slackUser({ custom_claims: claims }))!;
    expect(isTeamWorkspace(profile, "")).toBe(true);
    expect(isTeamWorkspace(profile, "TOTHER")).toBe(false);
    expect(isTeamWorkspace({ ...profile, teamDomain: "team-686.other" }, "")).toBe(false);
    expect(isTeamWorkspace(slackProfile(slackUser({}, claims))!, "")).toBe(false);
  });

  it("never trusts user_metadata, which users can edit", () => {
    const profile = slackProfile(
      slackUser({ name: "Sam" }, { custom_claims: { "https://slack.com/team_id": "T0686" } }),
    );
    expect(profile?.teamId).toBeNull();
  });

  it("is null without a Slack identity", () => {
    expect(slackProfile({ identities: [] })).toBeNull();
    expect(slackProfile({ identities: undefined })).toBeNull();
  });
});

describe("memberFromRow", () => {
  it("turns a snake_case row into a camelCase Member", () => {
    expect(
      memberFromRow({
        id: "u1",
        updated_at: 2,
        deleted_at: null,
        name: "Sam",
        role: "scout",
        via: "code",
        avatar_url: null,
        removed_at: null,
        created_at: 1,
      }),
    ).toEqual({
      id: "u1",
      updatedAt: 2,
      deletedAt: null,
      name: "Sam",
      role: "scout",
      via: "code",
      avatarUrl: null,
      removedAt: null,
      createdAt: 1,
    });
  });
});
