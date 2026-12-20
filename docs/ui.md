# Steakout UI conventions

Steakout is a light, phone-first scouting tool. Give each task a recognizable color, keep team numbers easy to find, and make the clip behind each observation one tap away.

## Pages

- Every signed-in page is two files in `src/app/(app)/<route>/`: a server `page.tsx` that sets `metadata`, exports `instant = false` and renders `<Suspense><XClient /></Suspense>`, and a `"use client"` `XClient.tsx` with the UI (copy `teams/page.tsx`). The client renders `<Screen title=… actions=… back=… wide>` from `@/components/shell/AppShell`, which handles the nav, the sync dot and the "stats N min ago" event line.
- **No dynamic route segments.** Use query params instead (`/team?n=254`, `/compare?t=254,1678`), so one cached page works offline for every team.
- Full-screen modes, like live scouting, render a `fixed inset-0 z-50` layer over the nav.

## Data

- Hooks: `useMember()` → `{ member, isLead }`; `useCurrentEvent()` → `{ eventKey, bundle }` (TBA data on the device); `useLiveQuery` from dexie-react-hooks over `db` (`@/lib/db`).
- Write with `save(table, record)` from `@/lib/sync`. It stamps `updatedAt`, marks the record dirty and syncs. Never write to Supabase directly from pages.
- Soft delete: `save(table, { ...row, deletedAt: Date.now() })`. Filter out `deletedAt` rows when reading.
- Make ids with `newId()`, `pickId()` or `checkinId()` from `@/lib/model`.
- Stats: `useEventStats()` from `@/lib/use-stats` gives everything for the current event (per-team `TeamStats` with evidence and trust, `claims`, `tba` checks, `scoutAccuracy`, effective `reports`, and `videos`: the video plan per match key). It recomputes live. Every number carries `evidence: TapRef[]`. `useEventRecords(eventKey)` gives the raw rows (reports, corrections, pit, notes, videos, photos).
- Clocks: `useNow(ms)` from `@/lib/hooks` for anything that says "3 min ago" or counts down. Never call `Date.now()` during render.
- Format: `matchLabel`, `clock`, `timecode`, `pct`, `relTime` from `@/lib/format`.
- Schedule helpers: `@/lib/schedule`. Videos: `@/lib/video`.
- Alliance selection: the pick list follows it with `useAllianceFollow` (Nexus first, then TBA, every 10 s while open). A cross-off the app makes has `updatedBy: ALLIANCE_BOT` and a readable `lastAction`; putting back a team that's on an alliance saves `lastAction: "restored"` so no phone crosses it off again. In demo mode, "Run a demo selection" on the pick list plays one out.

## Components and color

Use `Screen` and `AppShell` to set `data-area`. The header fades from the area's soft tint into the page. Sheets and dialogs inherit the area from the document. Use `bg-area-fill text-area-on` for selected controls and `bg-area-soft text-area-ink` for lighter ones. The shared Button and focus ring follow the area.

| Area | Fill | Text on fill |
| --- | --- | --- |
| Home, More, Scoreboard and clip controls | Blue `#1d4ed8` | White |
| Scout | Pink `#d01a63` | White |
| Teams and Compare | Cyan `#0e7490` | White |
| Pick list | Violet `#6d28d9` | White |
| Pit | Orange `#cc4409` | White |
| Pre-scout | Lime `#8bd11c` | Ink |
| Head scout and Scan | Gold `#ffc21a` | Ink |

- Metrics get a hue from `metricHue(def)` in `src/lib/hues.ts`: auto cyan, end game lime, points gold, things you want fewer of orange, teleop scoring brand purple. Metric cards show it as a `HueLabel` pill and a colored `Figure`. Stat tiles (`Stat` with `hue`) are soft tiles with a bold `figure` value: EPA gold, OPR cyan, CCWM violet.
- Live scouting colors buttons by group: the first group gold, then violet and cyan. Any group whose id contains "problem" is red. Score buttons are solid fills with the press lip, misses are white with red text, neutral actions use the group's soft tint and toggles fill when on.
- Show a station as `StationChip` (alliance soft pill) when it stands alone, and as `StationText` inside a sentence. Team numbers in lists and titles use `figure`.
- Use `HUE` in `src/lib/hues.ts` for runtime choices. Alliance red and blue belong to stations and the field. Keep the station label visible. Use `good`, `warn` and `bad` for trust and status.
- Use white `bg-card` on cool `bg-page`. Use `bg-raised` and `bg-sunken` for secondary surfaces, `border-line` for separators and `border-line-strong` for control edges. Use `text-ink` for primary copy, `text-ink-2` for supporting text and `text-ink-3` for metadata.
- Use `Wordmark` in the shell and on Welcome, and Lucide icons for actions. Use `FieldMap` for position input and `FormFieldInput` for game fields.
- Located taps (shots, misses, passes) draw as `FieldMap` marks: made shots are fuel-yellow dots, misses red crosses, passes grey diamonds. Legends use `MarkSwatch`. Viewing maps pass `plain`, `show` (how much of the field from the own wall) and `tapMode="click"` so the page still scrolls; `ShotMapCard` turns a tap into the nearest clip.
- Show a pit address as `PitAddress` ("Pit A12", pit orange). Read addresses with `usePits(eventKey)`; pit pages pass `{ refresh: true }`. No pit map on Nexus means no pill.
- Anything shown from FRC Nexus carries a `NexusLink`.
- Pair `TrustDot` with evidence. Use the purple `Clip` timecode button to play a moment. For live notes use `NoteClips`. Keep the text visible when video is unavailable.
- Store live notes as `{ t, body }` in `report.fields.liveNotes`. Capture tenths from Start when the scout taps Note. Read through `liveNotes` or `noteMoments` to include clock corrections. Replay captions follow the player clock relative to the video's match start.

## Type, space and touch

- Use Bricolage Grotesque for headings and bold tabular `figure` values, Geist for body text and Geist Mono for timecodes, match labels and codes. Page titles are 26px on phones and 30px on desktop. Body text is 14–16px and metadata is 12–13px. Use sentence case.
- Use a 4px spacing grid with 16px phone gutters and 24–32px desktop gutters. Prefer the shared 12px control, 18px card and 22px panel radii. Use the soft shadow for cards and the floating shadow for overlays.
- Aim for 44px touch targets. Use 48 or 56px buttons for primary actions and at least 64px for live scoring. Keep sticky selection controls clear of the fixed Nexus reminder and phone tabs.
- Keep focus visible, meet WCAG AA text contrast, and include labels alongside color cues.

## Copy

- Plain and short. No exclamation marks, no emoji, no hype, no greetings. Labels and buttons have no trailing period. Error messages say what to do next.
- Say what a number compares to: "Matches TBA 5 of 6", "3 of 9 matches".
- Claims vs reality reads: "They said 3-fuel auto. We saw it work 2 of 7 times".

## Motion

Use 100–150ms transitions on specific properties. A filled control moves down slightly on press and swaps `--shadow-press` for `--shadow-pressed`. Respect the reduced-motion overrides in `globals.css`.

## Trying it

Run the demo with the public Supabase settings blank for that process. Reuse an existing demo server if one is running. Demo data stays in this browser. Switch scouts or reset the event on More.

The demo is Battle o' Baltimore 2026 (src/lib/demo-data/event.json): real teams, schedule, scores, climbs, OPRs and videos, saved from TBA by `TBA_KEY=... node scripts/demo-snapshot.mjs [eventKey]`. Quals after `PLAYED` in src/lib/demo.ts show as upcoming. The scouting reports, pit answers, notes and scouts are made up. Bump `DEMO_VERSION` when the demo changes so browsers reseed.

```sh
NEXT_PUBLIC_DEMO=1 NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY= npm run dev -- --port 3200
node scripts/shots.mjs /tmp/steakout-shots /teams '/team?n=686' /picks
node scripts/shots.mjs /tmp/steakout-shots --wide --as demo-scout-1 /scout
node scripts/shots.mjs /tmp/steakout-shots --as demo-no-membership /welcome
```

Check phone and desktop screenshots, including long team numbers and the reminder banner. On Scout, try Note, type a scoring shortcut into the input, save it and resume the draft. Confirm that the recorded time stayed fixed and the score did not change.

## Live scouting controls

- Tapping the field records a shooting spot right away (the game's action with `onField: true`, like the iPad app). There's no robot marker to drag. Count buttons never carry a location.
- Shift arrows under the clock: back holds the previous phase, so the next taps land in its last tenth of a second, until 10 s after the last tap or until forward is tapped. Forward jumps the clock to the next phase, and "Undo skip" puts it back for 6 s. Phases still come from tap times, so stats and clips need no special cases.
- X asks before deleting a draft. The phone keeps unsent drafts, including the post-match form, across reloads. Only submitted reports enter the sync queue.
- Open **Mark shooting spot** for the field. The initial view prioritizes shooting, play and stoppages. Use **Stopped** immediately, then choose a cause after **Done**. **Bookmark** adds a timestamp that can be renamed on the form.
- Auto includes a Level 1 climb. Teleop tower actions appear at 133 seconds, with 30 seconds left. Pauses and the horn stop active shooting timers.
- More includes **My reports**, **Scout training**, **Autonomous paths** and lead-only **Fuel validation**. Training runs the same controls on a practice report in memory.

## Versions and help

- Every build is stamped with its commit (`NEXT_PUBLIC_BUILD_ID`, set in next.config.ts). `/api/version` returns the live one. `UpdateBanner` checks on open, every 3 minutes and when the app comes back to the front, then shows "New version available" with the build and commit title. Update waits for the new service worker, then reloads. Live scouting (z-50) covers the banner (z-40), so it never interrupts a match. More shows the current build at the bottom.
- `/help` (More › Help) answers the questions scouts ask at events. When a feature changes, update its answer there too.

## Scouting for a small team

- **Fuel estimation** uses held seconds, averaging scouts per robot. Exact historical counts consume part of the official alliance budget first. Full coverage uses verified replay windows, then available shift totals, then phase totals. Incomplete coverage uses a calibrated event rate or 3 fuel per second with a shared cap when official results exist. Uncalibrated estimates cannot earn green trust.
- **Replay validation** accepts consecutive end times in elapsed seconds and fuel increases for one alliance. The operator adjusts for scoreboard delay before entry. Windows must end at 20 seconds for auto or 163 for teleop and add up to the official phase total. Overlapping shooters split each increase by time. An increase without a recorded shooter triggers a coarser estimate. Independent video counts measure mean absolute error and never change the estimates.
- **Pauses.** `GameConfig.pauses` (REBUILT: 20–23 s, between auto and teleop) greys every button and the field out with "Field paused. Teleop starts in N". The back arrow still works for a last-second auto score. See src/lib/stats/estimates.ts. Estimated values carry `estimated: true` and skip the TBA alliance check, which would be circular. The old +1/+5/+10 actions are `retired`: hidden, still counted for old reports.
- **Auto-fill** leaves roughly one third of the roster off each shift by default and caps the crew at six. Adjust the crew or set whole-shift availability in the preview. Short crews prioritize upcoming partners and opponents, then lower coverage. Focus mode limits assignments to two earlier appearances before each meeting. Reserving a seat for 686 is independent. Scouts can request relief from Home.
- **Alliance comparison** requires a top contributor or **Not sure** before submission on scheduled reports with three partners including the scouted robot. The choice is part of the draft and the first QR payload. Prior averages and EPA appear after the choice. No-shows and unknown lineups skip the question.
- **Report delivery** shows which scheduled reports exist on the lead’s device, including QR imports. The lead cannot infer connectivity from a missing submission. Scouts can ask for a correction under My reports. Leads can assign replay review, edit tower outcomes and resolve requests. Changes preserve the original observations.
- **Bessie the cow** (components/buddy, lines in src/lib/buddy.ts): Saved screen and Home only, never during live scouting. New line every 20 s or on tap; thanks the scout after their top-robot pick. Hops at milestones; no motion with reduced motion.

## Bessie, breaks and relief

- **Bessie in the corner.** `HeaderCow` sits at the right of every `Screen` header. Every 50 s she says a line in a bubble that doesn't block taps (`pageTip`, or lines a page gives her with `<BuddySays>`: Home passes `homeLine`). She stays quiet when the page has its own talking cow (`[data-inline-buddy]`, the Saved screen). Tapping her opens a drawer with the Help sections for the page (`sectionsFor` in `components/help/topics.tsx`, the same list the Help page shows).
- **Breaks.** `breakPlan` (`lib/breaks.ts`) finds a scout's gaps from their open seats, counting only matches after the last one they sent. Home shows a green "You're on break" card with the match they're back for and its predicted time, plus the next break under the next match. The Saved screen says "Break time until Qx" or "Qx is next, right away".
- **Relief.** A scout taps "Ask {head scouts} for relief" on Home: a `relief` note syncs, and `POST /api/relief` pushes (and Slacks) every head scout. Head scouts see `ReliefAlert` at the top of every page (from the synced note, so it works without push) and cover it in Assignments with one tap (`HandOff`: moves the seat and marks the note covered). A head scout hands off their own match the same way from Home, with no request.
- **Live scouting.** The bar under the header runs down through the current period with "0:18 left in Auto" beside it, turning yellow in the last 5 s. The field is open by default.
- **Starting spot.** Only the robot's own half shows (`position.area`, default 500), so a start can't land on the far side.
