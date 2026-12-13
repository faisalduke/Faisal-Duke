# Social Hub: Deuk Gastronomy's social media control room

One private web dashboard to **post, schedule, watch stats, answer comments and get alerts**
for Instagram, TikTok, LinkedIn and Threads. It only uses each platform's **official API**,
so your accounts stay safe (no password sharing, no bots that break the rules).

| Page | What it does |
|------|--------------|
| **Dashboard** | Followers, likes, comments and views for every account, a chart over time, what needs a reply |
| **New post** | Write once, post to several platforms now or at a chosen date and time |
| **Posts** | Everything scheduled and published, with links, errors and a Retry button |
| **Inbox** | Comments (and Instagram DMs) from all accounts in one list; reply from here |
| **Alerts** | Watch words in comments (e.g. "price", "booking"), new DMs, follower drops, failed posts, expiring logins. Optional email |
| **Accounts** | Connect / reconnect each platform with its official login button |

## What each platform allows

The platforms decide what outside tools may do. Social Hub does everything they allow:

| | Post text | Post photo | Post video | Stats | Comments | Messages |
|---|---|---|---|---|---|---|
| **Instagram** (Business/Creator account) | – (needs media) | ✓ | ✓ as Reel | ✓ | ✓ read & reply | ✓ read & reply |
| **Threads** | ✓ (500 chars) | ✓ | ✓ | ✓ | ✓ read & reply | no API |
| **LinkedIn** company page | ✓ | ✓ | – | ✓ | ✓ read & reply | no API |
| **TikTok** | – | – | ✓ | ✓ | no API | no API |

TikTok note: until TikTok reviews and approves your app, videos posted through the API are
**private** (only you can see them). Approval is a form on developers.tiktok.com.

---

## Step 1: Try it with fake data (5 minutes)

You need Python 3.11+ on your computer.

```bash
cd social-hub
python3 -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
```

Open `.env` and set `ADMIN_PASSWORD`, a `SECRET_KEY` (any 64 random characters),
`PUBLIC_BASE_URL=http://localhost:8000` and `DEMO_MODE=true`. Then:

```bash
uvicorn app.main:app
```

Open <http://localhost:8000>, log in, go to **Accounts** and press each **Connect** button.

## Step 2: Put it online (Render, about US$7/month)

Instagram and Threads fetch your photos from Social Hub's web address, and scheduled posts
must go out while your computer is off, so Social Hub has to live online.

1. Sign up at <https://render.com> with your GitHub account.
2. **New → Blueprint**, pick the `Faisal-Duke` repository. Render reads `social-hub/render.yaml`.
3. Fill in `ADMIN_PASSWORD` and `PUBLIC_BASE_URL` (the `https://….onrender.com` address Render
   shows you; you can set it after the first deploy and redeploy). Leave the platform keys empty for now.
4. When it says **Live**, open the address and log in. It starts in demo mode.

(Any host that runs Docker and keeps a disk works too: Railway, Fly.io, a small VPS.
Use **one** instance only, and mount a disk at `/data`: that is where the database and uploads live.)

## Step 3: Connect your real accounts

For each platform you create a free "developer app" once. It gives you two keys that you paste into
Render → your service → **Environment**. Each app also asks for a **redirect URL**: copy it from
Social Hub's **Accounts** page (it looks like `https://your-hub.onrender.com/connect/instagram/callback`).
When all keys are in, set `DEMO_MODE=false`, save, and press **Connect** on the Accounts page.

### Connecting Instagram
1. Your Instagram must be a **Business** or **Creator** account (Instagram app → Settings → Account type).
2. <https://developers.facebook.com/apps> → **Create app** → use case **"Manage messaging & content on Instagram"**.
3. In **Instagram → API setup with Instagram login**: add your Instagram account as a tester,
   under **Set up Instagram business login** add the redirect URL.
4. Copy the **Instagram app ID** and **Instagram app secret** into `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET`.
5. While the app is in development mode it works for your own (tester) accounts, which is all you need.

### Connecting Threads
1. Same site → **Create app** → use case **"Access the Threads API"**.
2. Add all permissions (basic, content_publish, manage_insights, manage_replies, read_replies).
3. Add your Threads account as a tester (and accept the invite in Threads → Settings → Account → Website permissions).
4. Add the redirect URL under Threads settings, then copy the **Threads app ID / secret** into `THREADS_APP_ID` / `THREADS_APP_SECRET`.

### Connecting TikTok
1. <https://developers.tiktok.com> → **Manage apps → Connect an app**.
2. Add products **Login Kit** (with the redirect URL) and **Content Posting API** (turn on **Direct Post**).
3. Scopes: `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list`, `video.publish`.
4. Copy the **Client key / secret** into `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET`.
5. Add your TikTok account under **Sandbox → Target users** to test, then **Submit for review** so posts can be public.

### Connecting LinkedIn (company page)
1. <https://www.linkedin.com/developers/apps> → **Create app**, link it to the Deuk Gastronomy page.
2. **Products** → request **Community Management API** (LinkedIn reviews this; it can take a few days).
3. **Auth** tab → add the redirect URL; copy **Client ID / secret** into `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`.
4. You must be an admin of the company page. Social Hub finds the page automatically (or set `LINKEDIN_ORG_ID`).

## Step 4: Alerts by email (optional)

Set `ALERT_KEYWORDS` (comma separated) and, for email, the `SMTP_*` settings and `ALERT_EMAIL_TO`.
With Gmail: turn on 2-step verification, create an **App password** at
<https://myaccount.google.com/apppasswords>, and use `SMTP_HOST=smtp.gmail.com`, `SMTP_USER=<your gmail>`,
`SMTP_PASSWORD=<the app password>`.

---

## Good to know

- **Logins renew themselves.** Instagram, Threads and TikTok tokens are refreshed automatically.
  LinkedIn logins last 60 days; you get an alert to press **Reconnect** when one expires.
- **Photos must be .jpg and videos .mp4** (Instagram only accepts JPEG photos).
- **Stats** are recorded every 15 minutes from the moment you connect, so the chart grows over time.
- **Security:** one password protects the whole dashboard; after 5 wrong tries it locks for 15 minutes.
  Uploaded post media is public at a random address (Instagram and Threads must be able to download it)
  and is deleted 7 days after posting.
- **Removing** a post in Social Hub does not delete it from the platform.

## For developers

```
app/config.py          settings from environment variables
app/db.py              SQLite tables
app/platforms/*.py     one file per social network (official APIs only) + demo mode
app/jobs.py            scheduler: publish due posts, sync stats/inbox, refresh tokens
app/alerts.py          alert rules and email
app/main.py            FastAPI routes; templates/ and static/ for the pages
tests/                 pytest, with fake API responses (no network)
```

Run the tests: `pip install pytest && pytest`.
