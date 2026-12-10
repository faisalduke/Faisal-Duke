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

Your business name, logo, contacts, services, projects, awards, bio and photos are already in
(taken from your CV and the DEUK company profile).

**Photos** live in `images/photos/`. To swap a photo, replace the file with one of the same name,
or add a new file and point an `<img src="images/photos/your-file.jpg" alt="what it shows">` at it.
Keep photos under ~1400px wide so the site stays fast (most phones can resize when sharing).

**Add a project:** copy one `<article class="project"> … </article>` block in the "Our work" section.

**Logo files** live in `images/`: `logo-full.png` (with DEUK wordmark), `logo-mark.png`
(the "D" icon) and `favicon.png` (browser-tab icon). To swap one, replace the file with the same name.

**Change colours:** at the top of `styles.css`, edit the values under `:root`
(e.g. `--red: #f00000;`). Find colour codes at <https://coolors.co>.

**Add a service:** copy one `<article class="card"> … </article>` block and change the text.

**Preview:** double-click `index.html` and it opens in your browser. Refresh after each change.

---

## Step 2: Put it online for free (GitHub Pages)

Your files are already in a GitHub repository (`faisalduke/Faisal-Duke`).

1. Merge this branch into your main branch (or ask Claude to open a pull request).
2. On GitHub, open the repository → **Settings** → **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/ (root)**, then **Save**.
4. Wait 1–2 minutes. Your site will be live at
   **`https://faisalduke.github.io/Faisal-Duke/`**

Every time you change a file and push it to `main`, the site updates automatically.

> **Note:** GitHub Pages is free for public repositories. If your repository is private,
> make it public (Settings → General → Danger Zone → Change visibility), or use
> **Netlify** or **Cloudflare Pages** instead. Both are free: drag-and-drop this folder at
> <https://app.netlify.com/drop>.

---

## Step 3: Make the contact form send you emails (free)

Static websites can't send email on their own, so we use **Formspree** (free for 50 messages/month).

1. Sign up at <https://formspree.io>.
2. Create a new form. You'll get an address like `https://formspree.io/f/abcdwxyz`.
3. In `index.html`, replace `YOUR_FORM_ID` with your code (e.g. `abcdwxyz`).
4. Push the change. Messages from your site now arrive in your inbox.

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
