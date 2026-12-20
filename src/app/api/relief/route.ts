import { z } from "zod";
import { requireMember, route } from "@/lib/server/auth";
import { readBody } from "@/lib/server/members";
import { supabaseAdmin } from "@/lib/server/admin";
import { deliverMessages } from "@/lib/nexus/server/deliver";
import { matchLabel } from "@/lib/format";
import { stationLabel } from "@/lib/schedule";
import { Station } from "@/lib/model";

const Relief = z.object({
  matchKey: z.string().regex(/^\d{4}[a-z0-9]+_(qm|sf|f|qf|ef)\d+(m\d+)?$/, { error: "That match isn't valid" }),
  station: Station,
});

/**
 * POST /api/relief  { matchKey, station }
 * A scout asks to be covered for a match. Every head scout gets a push (and a
 * Slack DM when set up). The note itself syncs like any other; this only rings
 * their phones. Returns how many head scouts were reached.
 */
export const POST = route(async (req) => {
  const { member } = await requireMember(req);
  const body = await readBody(req, Relief);
  const { data, error } = await supabaseAdmin().from("members").select("id, via").eq("role", "lead").is("removed_at", null);
  if (error) throw new Error(`Reading head scouts failed: ${error.message}`);
  const leads = (data ?? []).filter((l) => l.id !== member.id);
  const text = `${member.name} needs relief for ${matchLabel(body.matchKey)} (${stationLabel(body.station)})`;
  const delivered = await deliverMessages(
    leads.map((l) => ({
      memberId: l.id,
      push: { title: "Relief needed", body: text, at: null, url: "/lead?tab=assign", tag: `relief-${body.matchKey}-${member.id}` },
      slack: `${text}. Open Steakout › Head scout to cover it.`,
      ttlSeconds: 20 * 60,
    })),
    new Map(leads.map((l) => [l.id, l])),
  );
  return Response.json({ reached: delivered.filter((d) => d.channels.length > 0).length, leads: leads.length });
});
