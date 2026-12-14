# Deuk Gastronomy FnB Solutions: Website

*Food Redefine*

A simple, fast, free website made from three files. No website builder, no monthly fee.

| File | What it does | Analogy |
|------|--------------|---------|
| `index.html` | The **content**: text, headings, sections, form | The ingredients |
| `styles.css` | The **look**: colours, fonts, layout, phone version | The plating |
| `script.js`  | The **behaviour**: mobile menu, sending the form | The service |

Open any of them: the comments marked **LESSON 1–6** walk you through how each part works.

---

## Step 1: Edit your content

Your business name, logo, contacts, services, projects, bio and photos are already in
(taken from your CV and the DEUK company profile). The page is built around four services:
**F&B consultation**, **training**, **kitchen & central kitchen setup** and **F&B startup**,
with a step-by-step "opening order" ticket for new businesses in the F&B startups section.

**Photos** live in `images/photos/`. To swap a photo, replace the file with one of the same name,
or add a new file and point an `<img src="images/photos/your-file.jpg" alt="what it shows">` at it.
Keep photos under ~1400px wide so the site stays fast (most phones can resize when sharing).

**Add a project:** copy one `<article class="project"> … </article>` block in the "Our work" section.

**Logo files** live in `images/`: `logo-full.png` (with DEUK wordmark), `logo-mark.png`
(the "D" icon) and `favicon.png` (browser-tab icon). To swap one, replace the file with the same name.

**Change colours:** at the top of `styles.css`, edit the values under `:root`
(e.g. `--red: #e00000;` for buttons). Find colour codes at <https://coolors.co>.

**Add a service:** copy one `<article class="pillar"> … </article>` block and change the text.

**Change the startup steps:** edit the `<li>` lines inside `<ol class="ticket">` in the "F&B startups" section.

**Preview:** double-click `index.html` and it opens in your browser. Refresh after each change.

---

## Step 2: Put it online for free (GitHub Pages)

The site is already on the `main` branch, ready to publish. Two settings on GitHub:

1. **Make the repository public.** Free GitHub accounts can only publish public repositories.
   Repository → **Settings** → **General** → scroll to **Danger Zone** → **Change visibility** → **Public**.
   (Everything in this repository is already meant for the public website.)
2. **Turn on Pages.** Repository → **Settings** → **Pages** → under **Build and deployment** choose
   **Deploy from a branch**, branch **main**, folder **/ (root)** → **Save**.
3. Wait 1–2 minutes and refresh the Pages settings. Your site will be live at
   **`https://faisalduke.github.io/Faisal-Duke/`**

Every time a change is pushed to `main`, the site updates automatically.

> Prefer to keep the repository private? Drag this folder onto <https://app.netlify.com/drop>
> (free) and you get a live link in seconds.

---

## Step 3: The enquiry form (already working)

The form needs no sign-up: when a visitor presses **Send via WhatsApp**, `script.js` writes their
answers into a WhatsApp message to +60 10-805 5081 and they just tap Send. To change the number,
edit `WHATSAPP_NUMBER` at the top of section 3 in `script.js`.

---

## Step 4 (optional): Your own domain name

A domain like `deukgastronomy.com` costs about USD 10–15 a year (Namecheap, Cloudflare, Porkbun).
This is the only part that isn't free.

1. Buy the domain.
2. GitHub → **Settings → Pages → Custom domain** → enter it → Save.
3. At your domain provider, add the DNS records GitHub shows you
   (guide: <https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site>).
4. Tick **Enforce HTTPS**.

---

## Step 5: Get found

- **Google Business Profile** (free, <https://business.google.com>): the most important step for a local consultant.
- **Google Search Console** (free): submit your site so Google indexes it.
- Put your website link on Instagram, LinkedIn, WhatsApp Business and your email signature.
- Add real testimonials and before/after results from clients as you get them. They're your best sales tool.

---

## Video editing skill (`.claude/skills/faisalduke-video-edit/`)

Not part of the website: it's a Claude skill for DEUK videos, so any Claude Code session that opens this
repository edits TikTok, Reels and Shorts the DEUK way:

- **Brand:** the logo (red and white, transparent background), DEUK red `#FF0000` on black, Montserrat type, and a logo end card on every video
- **Voice:** the narrator is Faisal Duke's ElevenLabs voice. The API key is *not* stored here; it lives in the cloud environment's settings
- **Style:** the editing rules (pacing about 1 second per shot, word-timed captions, hooks, -14 LUFS loudness)
- **Pipeline:** scripts that turn raw footage plus a script into a finished vertical MP4 (Whisper, FFmpeg, Remotion)

Start with `SKILL.md` in that folder. GitHub Pages serves files from the published branch, so keep this folder off the
live site's branch, or delete it there, if you don't want the skill files online.

---

## Social Hub (social media dashboard)

The `social-hub/` folder holds a separate app for posting, scheduling, stats, comments and alerts
on Instagram, TikTok, LinkedIn and Threads, for both Deuk Gastronomy and Faisal Duke. It does not affect the website.
See [`social-hub/README.md`](social-hub/README.md).
Its code is public along with the website, but it holds no passwords or keys: those are set only on the hosting service.
