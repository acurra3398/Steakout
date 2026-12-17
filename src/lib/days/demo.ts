import { dayId, type DayAck, type DayRole, type ScoutingDay } from "@/lib/model";
import { eventDays } from "./plan";

/**
 * A believable scouting-days plan for the demo event: most people scout matches,
 * someone covers pits, someone has a day off. Some have tapped "Got it" and some
 * haven't, so the head scout has people to chase.
 */
export function demoDays(
  eventKey: string,
  start: string,
  end: string,
  memberIds: string[],
  setBy: string,
  now: number,
): { days: ScoutingDay[]; acks: DayAck[] } {
  const list = eventDays(start, end);
  const days: ScoutingDay[] = [];
  const acks: DayAck[] = [];
  list.forEach((day, d) => {
    memberIds.forEach((memberId, i) => {
      // Day 1 the 5th person scouts pits; day 2 the 6th has the day off; the last day everyone scouts.
      const role: DayRole = d === 0 && i === 4 ? "pit" : d === 1 && i === 5 ? "off" : d === 1 && i === 2 ? "pit" : "match";
      days.push({
        id: dayId(eventKey, day, memberId),
        updatedAt: now,
        deletedAt: null,
        eventKey,
        day,
        memberId,
        role,
        note: d === 0 ? "Bring a charged phone and a battery pack" : null,
        setBy,
      });
      // The head scout and two others have seen everything; the rest haven't yet.
      if (i === 0 || i === 2 || i === 3) {
        acks.push({ id: dayId(eventKey, day, memberId), updatedAt: now, deletedAt: null, eventKey, day, memberId, role, seenAt: now - 3_600_000 });
      }
    });
  });
  return { days, acks };
}
