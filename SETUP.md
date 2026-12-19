# Setting up Steakout

Use Supabase for team data and a Blue Alliance key for event data and match videos. Sign in by email and password, then join with a team code. Slack sign-in and Nexus alerts are optional.

## 1. Supabase

1. In **SQL Editor › New query**, run the following [migrations](supabase/migrations) in order. On an existing project, run only the missing migrations. Finish before deploying so every device can sync.

   1. [Initial tables, permissions and storage](supabase/migrations/20261216000000_init.sql)
   2. [Shared pick list](supabase/migrations/20261216120000_pick_list.sql)
   3. [Nexus alerts](supabase/migrations/20261217000500_nexus.sql)
   4. [Lead-managed event roster](supabase/migrations/20261217003000_event_roster.sql)
   5. [Teams we already know](supabase/migrations/20261219000000_skip_teams.sql)

   Verify the schema by running `select skip_teams from public.settings limit 0;` in SQL Editor. It should succeed even with an empty settings table.

   Current installations can skip the older daily plan and member video link migrations.

2. Under **Authentication › Sign In / Providers**, enable Email and allow new accounts. Keep email confirmation on. Anonymous sign-ins are unnecessary.
3. **Authentication › URL Configuration**:
   - Site URL: `https://scout686.alexcurrano.dev`
   - Redirect URLs: add `https://scout686.alexcurrano.dev/**` and your local sign-in URLs, including `http://localhost:3000/welcome` and `http://localhost:3201/welcome`
4. **Project Settings › API Keys**: copy the **Project URL**, the **publishable key** (`sb_publishable_…`) and the **secret key** (`sb_secret_…`). The secret key can read and change everything. It goes only in Vercel and `.env.local`, never in the code or in Slack.

The free plan pauses a project after a week with no use. In the offseason, open the dashboard and press **Restore** before the team needs it.

## 2. Slack sign-in (optional)

1. Go to [api.slack.com/apps](https://api.slack.com/apps), then **Create New App › From scratch**. Name it Steakout and pick 686's workspace.
2. **OAuth & Permissions › Redirect URLs**: add `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`. The ref is the part before `.supabase.co` in your Project URL. Press **Save URLs**.
3. Same page, **User Token Scopes**: add `openid`, `email` and `profile`.
4. **Basic Information › App Credentials**: copy the **Client ID** and **Client Secret**.
5. Back in Supabase, **Authentication › Sign In / Providers › Slack (OIDC)**: turn it on, paste the Client ID and secret, and save.
6. Find the workspace ID. Open Slack in a browser: the address looks like `app.slack.com/client/T0123ABCD/…`. The part starting with `T` is `SLACK_TEAM_ID`. Configure this to pin sign-in to one workspace ID. Otherwise Steakout requires the Slack identity to supply both a workspace ID and the exact `team-686` domain.

If the workspace makes apps wait for admin approval, Slack will ask you to request it.

## 3. The Blue Alliance

At [thebluealliance.com/account](https://www.thebluealliance.com/account), under **Read API Keys**, add a key called Steakout and copy it.

## 4. Keys

For your laptop, copy `.env.example` to `.env.local` and fill it in:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` |
| `TBA_KEY` | your TBA read key |
| `STARTER_TEAM_CODE` | Private code of at least 6 characters for the first team-code sign-in |
| `NEXT_PUBLIC_SLACK_SIGNIN` | Set to `0` to hide Slack. By default the app checks whether Supabase has enabled the provider before redirecting |
| `SLACK_TEAM_ID` | Optional fixed Slack workspace ID beginning with `T` |

Restart local development after changing environment variables. When deploying, add the same settings in **Vercel › Project › Settings › Environment Variables**. Keep `SUPABASE_SECRET_KEY`, `STARTER_TEAM_CODE` and `TBA_KEY` server-only and mark them sensitive. Leave `NEXT_PUBLIC_DEMO` unset.

## 5. First sign-in

The first person to join becomes a head scout. Create an email account, confirm it, then sign in and enter your name and starter code. Returning members only need their email and password. With Slack configured, workspace members can also join through Slack. Once a code is saved, the app uses that code and ignores the starter value. Open **Head scout** and follow these steps.

1. Set a new team code of at least 6 characters before inviting scouts. You can then remove the starter value from your environment.
2. Pick the event. Everyone's app follows it.
3. In **Event roster**, select the match scouts. Tap a person's name to promote them to head scout or remove that team-wide access. The roster persists until you change the event or edit it.
4. Open **Assignments › Auto-fill**. Small crews prioritize partners and opponents in 686’s upcoming matches, then teams with less coverage. Check the preview for breaks.

Scouts should add Steakout to their home screen **before** signing in. On iPhone, Safari and the home-screen app keep separate data, and the welcome screen walks them through it.

## Live notes and video

Start scouting when auto begins. Tap **Note** or press **N** to mark the moment, then type and save. The time comes from the first tap. After **Done**, choose the alliance’s top contributor or **Not sure**, review the notes, mark missed phases, then submit to share them with the team. They use the report's existing JSON fields, including for offline QR transfer.

Tap a timestamp on **Saved**, in **Teams › Scouted matches** or in head scout review. Steakout uses the match's YouTube video from The Blue Alliance when available. It starts the clip three seconds early and displays the note under the video at the recorded time. When the match has no video yet, the notes remain readable. The player checks the match on The Blue Alliance when it opens and every minute while waiting. The pick list shows plain text from each team's latest scouted match. If the video starts before the action, a head scout can pause at the start of auto and tap **Auto starts here**.

## FRC Nexus and alerts

Steakout reads live queuing from [FRC Nexus](https://frc.nexus) and tells each scout when to head to the stands: one alert per shift, about 15 minutes before its first match (the head scout can change that). Alerts go to phones by Web Push, and the app shows a banner while it's open. Slack DMs are an optional extra.

1. **Database.** Complete all migrations in step 1 above.
2. **Nexus API key.** Sign in at [frc.nexus/api](https://frc.nexus/api) and copy your API key into `NEXUS_API_KEY`.
3. **Webhook (recommended).** On the same page, add a live event status webhook with the URL `https://scout686.alexcurrano.dev/api/nexus/webhook`. Copy the token Nexus shows into `NEXUS_WEBHOOK_TOKEN`. With the webhook, alerts go out even when nobody has Steakout open. Without it, they go out while someone has the app open. **Head scout › FRC Nexus and alerts** shows when the last webhook arrived.
4. **Push keys.** Run `npx web-push generate-vapid-keys` once. Put the public key in `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and the private key in `VAPID_PRIVATE_KEY`. Set `VAPID_SUBJECT` to `mailto:` and an address that push services can contact about problems. Keep the same keys from then on: new keys stop every phone's alerts until they're turned on again.
5. **Slack DMs (optional).** Skip this unless you want DMs too. In the Steakout Slack app, add the bot scope `chat:write` under **OAuth & Permissions**, turn on **App Home › Messages Tab**, install the app to the workspace, and copy the **Bot User OAuth Token** (`xoxb-…`) into `SLACK_BOT_TOKEN`. Only people who signed in with Slack get DMs.
6. **Vercel.** Add the variables for Production and Preview. Mark `NEXUS_API_KEY`, `NEXUS_WEBHOOK_TOKEN`, `VAPID_PRIVATE_KEY` and `SLACK_BOT_TOKEN` as sensitive. Redeploy, since the public VAPID key is built into the app.

Then, in **Head scout › FRC Nexus and alerts**: check the Nexus event key (usually the same as TBA's; at events where it isn't, type the frc.nexus one), turn on alerts on your phone, and press **Send me a test alert**.

Everyone turns on alerts from Home. On iPhone, push works only in the home-screen app on iOS 16.4 or later; in Safari, Home explains how to add it.

## Working on it

```sh
npm install        # also copies the QR decoder into public/zxing
npm run dev        # http://localhost:3000 (no offline caching in dev)
npm test           # unit tests, including the database security rules
npm run build      # production build plus the offline service worker
```

To swap in a new game after kickoff, see `src/game/types.ts` and write `src/game/biocore.ts` like `rebuilt.ts`.
