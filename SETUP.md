# Setting up Steakout

About 20 minutes, once. You need four things: a Supabase project, a Slack app, a TBA key, and the keys in Vercel.

## 1. Supabase

1. In your new project, open **SQL Editor**, then **New query**. Paste all of `supabase/migrations/20261216000000_init.sql` and press **Run**. This creates every table, the security rules, live updates, and the private `photos` bucket.
2. **Authentication › Sign In / Providers**: turn on **Allow anonymous sign-ins**. The team-code login needs it.
3. **Authentication › URL Configuration**:
   - Site URL: `https://scout686.alexcurrano.dev`
   - Redirect URLs: add `https://scout686.alexcurrano.dev/**` and `http://localhost:3000/**`
4. **Project Settings › API Keys**: copy the **Project URL**, the **publishable key** (`sb_publishable_…`) and the **secret key** (`sb_secret_…`). The secret key can read and change everything. It goes only in Vercel and `.env.local`, never in the code or in Slack.

The free plan pauses a project after a week with no use. In the offseason, open the dashboard and press **Restore** before the team needs it.

## 2. Slack sign-in

1. Go to [api.slack.com/apps](https://api.slack.com/apps), then **Create New App › From scratch**. Name it Steakout and pick 686's workspace.
2. **OAuth & Permissions › Redirect URLs**: add `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`. The ref is the part before `.supabase.co` in your Project URL. Press **Save URLs**.
3. Same page, **User Token Scopes**: add `openid`, `email` and `profile`.
4. **Basic Information › App Credentials**: copy the **Client ID** and **Client Secret**.
5. Back in Supabase, **Authentication › Sign In / Providers › Slack (OIDC)**: turn it on, paste the Client ID and secret, and save.
6. Find the workspace ID. Open Slack in a browser: the address looks like `app.slack.com/client/T0123ABCD/…`. The part starting with `T` is `SLACK_TEAM_ID`. Only people in that workspace can sign in with Slack.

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
| `SLACK_TEAM_ID` | `T…` |

In Vercel, add the same five under **Project › Settings › Environment Variables** for Production and Preview. Mark `SUPABASE_SECRET_KEY` and `TBA_KEY` as sensitive.

## 5. First sign-in

The first person to join becomes a head scout. Sign in first yourself, then in **Head scout**:

1. Set a team code (at least 6 characters) for anyone who can't use Slack.
2. Make the real head scouts head scouts.
3. Pick the event. Everyone's app follows it.

Scouts should add Steakout to their home screen **before** signing in. On iPhone, Safari and the home-screen app keep separate data, and the welcome screen walks them through it.

## FRC Nexus and alerts

Steakout reads live queuing from [FRC Nexus](https://frc.nexus) and tells each scout when to head to the stands: one alert per shift, about 15 minutes before its first match (the head scout can change that). The same alerts carry the head scout's scouting-day plan. Alerts go to phones by Web Push, and the app shows a banner while it's open. Slack DMs are an optional extra.

1. **Database.** In the Supabase SQL editor, run `supabase/migrations/20261217000500_nexus.sql`, then `supabase/migrations/20261217001000_scouting_days.sql`. Run them before deploying this version: the app syncs the new settings and scouting-day fields, and sync fails without the columns.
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
