import type { ReactNode } from "react";

export interface Topic {
  q: string;
  a: ReactNode;
}

export interface Section {
  title: string;
  /** Pages this section helps with, for Bessie's help sheet. */
  routes: string[];
  topics: Topic[];
}

/** The things people ask about at events, grouped by where they come up. Plain answers, no jargon. */
export const SECTIONS: Section[] = [
  {
    title: "Scouting a match",
    routes: ["/", "/scout"],
    topics: [
      {
        q: "Can I practice first?",
        a: "Open More › Scout training for a practice match. It stays out of the team’s reports. A Super Scout watches alliance interactions, like traffic and defense, and adds observations to the drive team plan.",
      },
      {
        q: "Where are the tower buttons?",
        a: "Auto has Level 1 and Climb failed. The three teleop levels appear during the final 30 seconds. After the horn use More › My reports to request a correction.",
      },
      {
        q: "What if I lose sight of the robot?",
        a: "Tap Bookmark to save a replay time. After Done, mark the phases you missed. Teleop fuel includes endgame, so missing either removes the combined total. Use My reports to flag mistakes after submitting.",
      },
      {
        q: "When do I hit Start?",
        a: "The moment the robots start moving in auto. Every tap is saved with how many seconds into the match it happened, which is how stats jump to the right spot in the video. If you were a couple of seconds late, that's fine.",
      },
      {
        q: "Do I count every ball?",
        a: "No. Hold Shooting down for as long as the robot is shooting and let go when it stops. A quick tap counts as one second. Tap Missed volley when a burst misses. Fuel is estimated using shooting time and available scoreboard windows, shift totals or alliance totals. Incomplete coverage uses an event rate or a provisional guess.",
      },
      {
        q: "How do I compare partners?",
        a: "After Done, choose the robot that contributed most to the alliance. Choose Not sure if you didn’t see all three. The comparison appears before Submit and you can change your answer.",
      },
      {
        q: "Why did all the buttons go grey?",
        a: "Robots are stopped for a few seconds between auto and teleop, so nothing can be scored. The buttons come back when teleop starts. If they scored right at the end of auto, tap the left arrow to count it in Auto.",
      },
      {
        q: "Auto ended but the app still says Auto",
        a: "Tap the right arrow next to the phase name to start the next phase now. If you tapped it by mistake, Undo skip shows for a few seconds.",
      },
      {
        q: "They scored right as the shift ended",
        a: "Tap the left arrow. The header turns gold and says Counting in, and your taps count in the phase that just ended. It goes back to the live phase by itself 10 seconds after your last tap, or tap the arrow again.",
      },
      {
        q: "What does tapping the field do?",
        a: "Open Mark shooting spot. Each tap on the field marks a spot the robot shot from. Tap a new spot every time they shoot from somewhere else. These build the shot map on the team's page. You don't need to track where the robot drives.",
      },
      {
        q: "I tapped the wrong thing",
        a: "Undo removes your last tap. Tap it again to go back further.",
      },
      {
        q: "I'm scouting the wrong robot or match",
        a: "Tap the X in the top left, then Throw it away. Nothing from that match is kept.",
      },
      {
        q: "The robot didn't show up or broke down",
        a: "If it never came out, tap Robot didn't show up under Start. If it stops mid-match, tap Stopped, then Moving again if it recovers. Choose the cause after Done if you know it.",
      },
    ],
  },
  {
    title: "Internet, sending and QR codes",
    routes: ["/scan", "/more", "/tools"],
    topics: [
      {
        q: "Does it work without internet?",
        a: "Yes, once the event is downloaded on Home. Scouting, pit scouting, pre-scouting notes and team pages all work in airplane mode. Your reports stay on your phone and send by themselves when you're back online.",
      },
      {
        q: "How do I know my reports reached the team?",
        a: "More › My reports shows whether each submission is saved here or synced. A QR copy can reach your lead first. More › Sync now retries outstanding uploads.",
      },
      {
        q: "No internet and the head scout needs my data now",
        a: "On More, tap Show as QR code and let the head scout scan it with Scan codes. Some reports take a few codes; it flips through them on its own.",
      },
      {
        q: "Will sending twice make copies?",
        a: "No. Sending the same report by QR and later by internet, or scanning a code twice, keeps one copy.",
      },
      {
        q: "Why didn't my pit photos send by QR?",
        a: "Photos are too big for QR codes, so they only upload over the internet. They wait on your phone until you're online.",
      },
    ],
  },
  {
    title: "Breaks and swaps",
    routes: ["/", "/lead", "/scout"],
    topics: [
      {
        q: "When is my break?",
        a: "Home shows it. When your next match isn't the next one on the field, a green card says you're on break and which match you're back for. Under your next match it also says when your next break starts.",
      },
      {
        q: "I need someone to take my match",
        a: "On Home, tap Ask for relief under your next match. The head scouts get a notification and see it at the top of their app. Stay in your seat until one of them says you're covered: they move your match to someone else.",
      },
      {
        q: "I'm the head scout. How do I get out of a match?",
        a: "You don't need to ask anyone. On Home, tap Hand off under your next match and pick who takes it. They see it on their Home right away.",
      },
      {
        q: "Someone asked for relief. What do I do?",
        a: "Tap Cover it on the alert, or open Head scout › Assign. Move their seat to someone free, tell them in person, then tap Mark covered.",
      },
    ],
  },
  {
    title: "Reading the stats",
    routes: ["/teams", "/team", "/compare", "/prescout"],
    topics: [
      {
        q: "What do the green, yellow and red dots mean?",
        a: (
          <>
            How much to trust a number. Red: under 3 matches scouted, or scouts disagree a lot, or it doesn&rsquo;t match The Blue
            Alliance. Yellow includes uncalibrated estimates, 3 to 5 matches, some disagreement or a flagged report. Green: 6 or more matches and
            everything agrees. Team pages give the reason next to each stat.
          </>
        ),
      },
      {
        q: "Tapping a stat plays a video",
        a: "That's the point of the app: every number comes with proof. Tapping a stat plays the moments behind it, a few seconds before each one happened.",
      },
      {
        q: "The clip starts at the wrong time",
        a: "The app guesses where the match starts in the video. Under the video, scrub to the moment auto starts and tap Auto starts here. You only do this once per match, and every clip from that match uses it.",
      },
      {
        q: "What are EPA, OPR and CCWM?",
        a: "All three estimate how many points a team adds to its alliance. EPA comes from Statbotics, OPR from The Blue Alliance, and CCWM is OPR minus the points they let the other alliance score. They come from official scores, not our scouting, so they cover every match even the ones we missed.",
      },
      {
        q: "What does Scores a lot / some / a little mean?",
        a: "Where a team's average points sit at this event: top third, middle third or bottom third. After each match you scout, Steakout asks which robot did the most for its alliance, then shows the three side by side. The ★ is how many times scouts picked that team.",
      },
      {
        q: "What is Claims vs reality?",
        a: "What a team told us in pit scouting, next to what we actually saw. For example: they said they climb level 3, and we saw it 2 of 7 times, with the clips.",
      },
      {
        q: "The stats look out of date",
        a: "The line under the page title shows how old they are, like stats 2 hours ago. They update by themselves every few minutes while you have internet, so open the app once you're back online and give it a moment.",
      },
    ],
  },
  {
    title: "Pick list",
    routes: ["/picks"],
    topics: [
      {
        q: "Who can change the order?",
        a: "Anyone, and everyone sees changes live. Drag a team by its number, or open it with ⋯ to move it to a spot. During alliance selection a head scout can lock the order so only crossing off works.",
      },
      {
        q: "Cross off or do not pick?",
        a: "Cross off when another alliance picks a team, so it keeps its place but is greyed out. Do not pick is our own decision: the team leaves the ranking and moves to the Do not pick list at the bottom. Clear do not pick to rank it again.",
      },
      {
        q: "Teams crossed themselves off",
        a: "During alliance selection the app follows the picks live and crosses off teams that join an alliance. If it got one wrong, put it back; it won't cross that team off again.",
      },
      {
        q: "What's the speech bubble on each team?",
        a: "Comments on that team. The number shows how many there are. Notes from the team's last match also show under its name.",
      },
    ],
  },
  {
    title: "Your account and the app",
    routes: ["/more", "/scouts", "/help"],
    topics: [
      {
        q: "How do I get assigned to robots?",
        a: "The head scout marks who's scouting and assigns robots. Home shows your next match and which robot, or Nothing assigned right now.",
      },
      {
        q: "Why am I always watching our partners and opponents?",
        a: "We don't have enough scouts for all six robots, so auto-fill puts you on the teams in 686's next two matches first: those are the ones our match strategy needs. Then it fills in teams we have the least data on. The head scout can mark the event's best teams as ones we already know, so we stop spending scouts on them.",
      },
      {
        q: "Who's the cow?",
        a: "Bessie, your scouting buddy. She cheers when you save a match, thanks you for your pick, celebrates at 5, 10, 25, 50 and 100 matches, and tells you what's next on Home. She says something new every 20 seconds, or tap her. She stays out of the way while a match is running.",
      },
      {
        q: "When do I go down to scout?",
        a: "The app follows the event's queue and tells you when your match is getting close. Turn on notifications when it asks so you get the alert with the phone locked.",
      },
      {
        q: "It says New version available",
        a: "Tap Update. Anything you've scouted is saved on your phone first, so nothing is lost. It never pops up while you're scouting a match.",
      },
      {
        q: "Why add it to the home screen?",
        a: "It opens full screen like a normal app, gets notifications, and your phone is much less likely to clear its saved data when storage runs low.",
      },
      {
        q: "What's the scoreboard?",
        a: "How often each scout's counts match the official scores. It only shows a score after 5 checks, so one bad match doesn't count against you.",
      },
    ],
  },
];

/** The help sections for a page, most specific first. Falls back to scouting help. */
export function sectionsFor(pathname: string): Section[] {
  const exact = SECTIONS.filter((s) => s.routes.includes(pathname));
  const nested = SECTIONS.filter((s) => !exact.includes(s) && s.routes.some((r) => r !== "/" && pathname.startsWith(r + "/")));
  const found = [...exact, ...nested];
  return found.length ? found : SECTIONS.slice(0, 1);
}
