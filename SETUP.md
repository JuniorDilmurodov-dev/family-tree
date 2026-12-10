# Setup: what you need to do (about 20 minutes)

You need two free accounts: **Supabase** (database + login) and **Vercel** (hosting).
Nothing here costs money.

## 1. Supabase project

1. Go to <https://supabase.com>, sign up (GitHub login is easiest), click **New project**.
   - Name: `family-tree`. Region: **Frankfurt (eu-central-1)** is closest to Uzbekistan.
   - Save the database password somewhere safe (you rarely need it).
2. Create the tables: open **SQL Editor > New query**, paste each file in
   [`supabase/migrations/`](supabase/migrations/) in order (oldest first), click **Run** after each.
   You should see "Success. No rows returned".
3. Copy your keys: **Project Settings > API Keys**.
   - **Project URL** (looks like `https://abcd1234.supabase.co`, also shown under Project Settings > Data API)
   - **Publishable key** (starts with `sb_publishable_`). Do **not** use the secret key in this app.

## 2. Login emails (code + link)

Open **Authentication > Emails > Templates**. For **both** "Confirm signup" and "Magic Link":

- Subject: `Oila daraxti: kirish kodi · код для входа · sign-in code`
- Body: paste the whole file [`supabase/templates/login-code.html`](supabase/templates/login-code.html)

This makes the email contain a 6-digit code. The code matters: when the app is
installed on a phone's home screen, tapping a link opens the browser instead of
the app, but typing the code works everywhere.

Then open **Authentication > URL Configuration**:

- **Site URL**: your Vercel address once you have it (step 3), e.g. `https://family-tree-xyz.vercel.app`.
  Until then, `http://localhost:3000`.
- **Redirect URLs**: add `http://localhost:3000/**` and `https://YOUR-APP.vercel.app/**`.

**Important for real use:** Supabase's built-in email sender only allows a few emails per hour
and is meant for testing. Before inviting relatives, connect a free email service:

1. Sign up at <https://resend.com> (free: 3,000 emails/month), add and verify your domain
   (or use their test domain while trying things out), and create an API key.
2. In Supabase: **Authentication > Emails > SMTP Settings**, turn on custom SMTP:
   host `smtp.resend.com`, port `465`, user `resend`, password = your Resend API key,
   sender e.g. `noreply@yourdomain.com`, sender name `Oila daraxti`.
3. Then raise the email limit under **Authentication > Rate Limits** (e.g. 100 per hour).

### Sign in with Google (optional, about 10 minutes)

The Google button only works once both sides know each other. Until then it shows an error,
and the email code keeps working.

1. In Supabase: **Authentication > Sign In / Providers > Google**. Copy the **Callback URL**
   shown there (`https://<project-ref>.supabase.co/auth/v1/callback`).
2. In <https://console.cloud.google.com>: create a project (e.g. "Oila daraxti").
   - **Google Auth Platform > Branding**: app name, support email, and your Vercel address as
     the home page. **Audience**: External, then **Publish app** (otherwise only test users
     can sign in). Scopes: leave the defaults (email, profile, openid).
   - **Clients > Create client**: type **Web application**.
     Authorized JavaScript origins: `https://YOUR-APP.vercel.app` and `http://localhost:3000`.
     Authorized redirect URIs: the Supabase Callback URL from step 1.
   - Copy the **Client ID** and **Client secret**.
3. Back in Supabase (Google provider): turn it on, paste the Client ID and secret, **Save**.

Google's account picker will say "to continue to <project-ref>.supabase.co". Showing your own
domain there needs Supabase's paid custom domain, so we leave it.

Locally: set `google.enabled` to `true` in `supabase/config.jsonc` and export
`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` before
`npx supabase start` (add `http://127.0.0.1:54321/auth/v1/callback` as a redirect URI in Google).

## 3. Vercel (hosting)

1. Go to <https://vercel.com>, sign up with GitHub, click **Add New > Project**, pick `family-tree`.
2. Before clicking Deploy, open **Environment Variables** and add:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = your publishable key
3. Click **Deploy**. When it is done, copy the address (e.g. `https://family-tree-xyz.vercel.app`)
   and put it in Supabase **Site URL** and **Redirect URLs** (step 2).

## 4. Try it

1. Open your Vercel address on your phone, sign in with your email, enter the code.
2. Type your name, create your family.
3. Tap **Send in Telegram** and send the link to a relative (or to yourself on another phone).
4. To install it like an app: Android Chrome menu > **Install app**; iPhone Safari > Share > **Add to Home Screen**.

## Running it on your computer (optional)

```bash
npm install
cp .env.example .env.local   # then paste your URL and publishable key
npm run dev                  # open http://localhost:3000
```

With Docker installed you can also run a full local Supabase instead (`npx supabase start`);
its login emails show up at <http://127.0.0.1:54324>.

## Later steps will need

- **Cloudflare R2** (video; 10 GB free). Not needed yet: photos and voice notes use Supabase Storage, which the database migrations set up.
- Birthday reminders need nothing extra: the push keys are created automatically (see docs/schema.md, "Reminders").
