# Setting up Steakout

About 20 minutes. You'll set up four things: the Supabase project, a Slack app, the environment variables, and the first head scout.

Keep one note open as you go. You'll copy these into it:

- Project URL
- Publishable key
- Secret key
- Slack client ID and client secret
- Slack team ID

Never put the secret key or the Slack client secret in code, a commit, or a chat message.

## 1. Supabase project

### Run the migration

1. In the Supabase dashboard, open your project.
2. In the left sidebar, click **SQL Editor**, then **New query**.
3. In this repo, open `supabase/migrations/20261216000000_init.sql`, copy the whole file, and paste it into the editor.
4. Click **Run**. If it asks you to confirm, confirm.
5. You should see "Success. No rows returned".

Check that it worked:

- **Table Editor** lists 13 tables, from `assignments` to `team_secrets`.
- **Storage** has a bucket called `photos`, marked private.
- **Database > Publications > supabase_realtime** has 9 tables turned on.

Run the file only once. If it stops with an error, nothing was saved. Fix the cause, then run it again.

### Turn on anonymous sign-ins

Scouts without Slack join with the team code. They sign in anonymously first.

1. Go to **Authentication > Sign In / Providers**.
2. Turn on **Allow anonymous sign-ins**.
3. Click **Save changes**.
4. Go to **Authentication > Rate Limits**. By default, each internet address can make 30 anonymous sign-ins an hour. At an event, the whole team shares one Wi-Fi, so raise this limit to 150.

### Find your project URL and keys

1. Click **Connect** at the top of the dashboard. Copy the project URL. It looks like `https://abcdefghijkl.supabase.co`. The part before `.supabase.co` is your project ref.
2. Go to **Project Settings > API Keys**.
3. Copy the **publishable key** (starts with `sb_publishable_`). This one is safe in the browser.
4. Copy the **secret key** (starts with `sb_secret_`). This one can do anything to your database, so keep it private. If a key is missing, create it on this page.

## 2. Slack app

Do this in a second browser tab, and keep Supabase open.

1. Go to [api.slack.com/apps](https://api.slack.com/apps) and sign in.
2. Click **Create New App**, then **From scratch**.
3. Name it `Steakout`, pick 686's workspace, and click **Create App**.
4. On **Basic Information**, under **App Credentials**, copy the **Client ID** and the **Client Secret** (click **Show**).
5. In the sidebar, click **OAuth & Permissions**.
6. Under **Redirect URLs**, click **Add New Redirect URL**. Paste the following, with your project ref in place of `<ref>`:

   ```
   https://<ref>.supabase.co/auth/v1/callback
   ```

   Click **Add**, then **Save URLs**.

7. On the same page, under **Scopes > User Token Scopes**, click **Add an OAuth Scope** and add each of these: `openid`, `email`, `profile`. Don't add any others.

If Slack says a workspace admin has to approve the app, ask them to approve it.

### Find 686's Slack team ID

1. Open Slack in a web browser at [app.slack.com](https://app.slack.com) and go to 686's workspace.
2. Look at the address bar. It looks like `https://app.slack.com/client/T01ABCDEF/C02...`.
3. The part that starts with `T` is the team ID. In this example, it's `T01ABCDEF`.

Only people in this workspace can sign in with Slack.

### Connect Slack to Supabase

1. Back in Supabase, go to **Authentication > Sign In / Providers**.
2. Click **Slack (OIDC)** and turn it on.
3. Paste the **Client ID** and **Client Secret** from Slack.
4. Check that the **Callback URL** shown there matches the redirect URL you added in Slack.
5. Click **Save**.

## 3. Site URL and redirect URLs

After Slack sign-in, Supabase only sends people back to addresses on this list.

1. Go to **Authentication > URL Configuration**.
2. Set **Site URL** to `https://scout686.alexcurrano.dev` and save.
3. Under **Redirect URLs**, click **Add URL** and add both of these:
   - `https://scout686.alexcurrano.dev/welcome`
   - `http://localhost:3000/welcome`
4. Save.

## 4. Environment variables

| Name | Value | Secret |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | No |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_...`) | No |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_...`) | Yes |
| `SLACK_TEAM_ID` | 686's Slack team ID (starts with `T`) | No |
| `TBA_KEY` | Read API key from [thebluealliance.com/account](https://www.thebluealliance.com/account) | Yes |

### On your laptop

1. In the repo folder, copy `.env.example` to a new file called `.env.local`.
2. Fill in each value. Git ignores `.env.local`, so it won't be committed.
3. Restart `npm run dev` if it's running.

### On Vercel

1. Open the project on Vercel, then go to **Settings > Environment Variables**.
2. Add each variable from the table. Select **Production** and **Preview**.
3. For `SUPABASE_SECRET_KEY` and `TBA_KEY`, turn on **Sensitive**.
4. Redeploy: go to **Deployments**, open the menu on the latest one, and click **Redeploy**. The app only picks up new variables when it rebuilds.

## 5. The first head scout

The first person to join becomes head scout. Make sure that's you.

1. Open [scout686.alexcurrano.dev](https://scout686.alexcurrano.dev), or `http://localhost:3000`.
2. Sign in with Slack. You're now the head scout.
3. In the app, set the team code. Use at least 6 characters. Capital letters don't matter.
4. Share the code only with the team. Scouts with Slack can sign in with Slack instead.

To change the code later, set a new one in the app. People who already joined stay on the team.

## If something goes wrong

**"That Slack account isn't in 686's workspace"**
Check `SLACK_TEAM_ID`. On Vercel, redeploy after you change it.

**"A head scout needs to set a team code first"**
Nobody has set a code yet. A head scout sets it in the app.

**Slack sign-in sends you to the wrong site**
Check the Site URL and redirect URLs in step 3.

**Someone else became head scout first, or you need another head scout**
In the **SQL Editor**, run this with the right name:

```sql
update public.members
set role = 'lead', updated_at = (extract(epoch from now()) * 1000)::bigint
where name = 'Their Name';
```

## Checking the database rules

The tests load the migration into a database on your laptop and act as different people. They don't need a Supabase project or the internet.

```
npx vitest run supabase
```
