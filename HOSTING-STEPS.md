# Hosting steps (Max does each one; step 1 is done)

Goal: move from Squarespace (~$200–400/yr) to free hosting plus ~$10/yr for the domain **[Estimate; check current prices]**.
Order matters: **don't cancel Squarespace until the new site is live on her domain.**

## 0. Her email: karen@karendodson.com runs on Google Workspace
Checked from public DNS on 16 Dec 2026. These records must exist in Cloudflare **before** the nameservers change, or her email stops.

| Type | Name | Value | Priority |
|---|---|---|---|
| MX | @ | aspmx.l.google.com | 1 |
| MX | @ | alt1.aspmx.l.google.com | 5 |
| MX | @ | alt2.aspmx.l.google.com | 5 |
| MX | @ | alt3.aspmx.l.google.com | 10 |
| MX | @ | alt4.aspmx.l.google.com | 10 |
| TXT | @ | `v=spf1 a mx ptr include:bluehost.com ?all` | |
| CNAME | mail | karendodson.com | |

- Public lookups can't see every record. **Before the switch, in Squarespace → Domains → karendodson.com → DNS, take a screenshot of every record** and check each one is in Cloudflare too (Google site-verification TXT, DKIM `google._domainkey`, anything else).
- The SPF line is an old one (it names Bluehost, not Google). Copy it **exactly as it is** for the move. Fixing it to `v=spf1 include:_spf.google.com ~all` helps her email avoid spam folders, but it's a separate change: do it later, on purpose, and send a test email after.
- After the switch, send an email to karen@karendodson.com from another account and reply from it. Both ways must work.

## 1. Put the site on GitHub: done
The site is at https://karen-dodson-murals.pages.dev/ (Cloudflare Pages in Karen's Cloudflare account, project `karen-dodson-murals`, built from repo `maxhdodson/karen-dodson-murals`, branch `main`, no build step, output `/`). Every push to `main` republishes it in about a minute. Send that link to Karen to review. (Moved from GitHub Pages to Cloudflare Pages 16 Dec 2026, Max's decision; GitHub Pages is switched off.)
For the daily Facebook photos, see `FACEBOOK-SETUP.md`.

## 2. Let Karen edit it (Pages CMS)
1. Go to pagescms.org and sign in with GitHub, then open the repo. It reads `.pages.yml`.
2. Check that "Murals" and "About me & contact" show up and that a test photo upload works. (The config is [Unverified] until this step; fix it here if a field looks wrong.)
3. Add Karen as a collaborator. Pages CMS can invite her by email, so she doesn't need to learn GitHub.

## 3. Google Analytics
1. Karen (or you, in her Google account) creates a GA4 property for the site.
2. Copy the Measurement ID (starts with `G-`) into "About me & contact" → Google Analytics ID.
3. In Google Ads, link the GA4 property so she can see ad visitors (Ads → Tools → Linked accounts → Google Analytics).

## 4. Move the DNS to Cloudflare (after Karen approves the site)
Nothing visible changes in this step: the domain still shows the Squarespace site.
1. Make a free Cloudflare account (Karen's email) → **Add a domain** → `karendodson.com` → Free plan. Cloudflare copies the records it finds.
2. Compare Cloudflare's list with the step 0 table and the Squarespace screenshot. Add anything missing. Set every record to **DNS only** (grey cloud), not Proxied.
3. In Squarespace → Domains → karendodson.com: turn **DNSSEC off** if it's on [Unverified where Squarespace shows it], then change the **nameservers** to the two Cloudflare gives you.
4. Wait until Cloudflare says the domain is **Active** (minutes to a day). Do the email test from step 0.

## 5. Point the domain at the new site (go live)
**Done 17 Dec 2026.** Squarespace website records removed (backup: `KarenDodsonMurals-editor/dns-backup-2026-12-17.md`); `@` and `www` are proxied CNAMEs to karen-dodson-murals.pages.dev; both custom domains Active with HTTPS. Email (MX, TXT, mail) untouched. Step 6 still open: transfer pending (~22-23 Dec), then cancel the Squarespace plan.

Cloudflare does the DNS for this step itself, because the domain and the site are in the same Cloudflare account.
1. Cloudflare DNS: delete the four Squarespace `A` records for `@` (198.185.159.144, 198.185.159.145, 198.49.23.144, 198.49.23.145) and the `www` CNAME to `ext-sq.squarespace.com`. Leave the MX, TXT and `mail` records alone.
2. Cloudflare → **Workers & Pages → karen-dodson-murals → Custom domains → Set up a custom domain**: add `karendodson.com`, then again for `www.karendodson.com`. Cloudflare adds the records and the HTTPS certificate (can take a few minutes).
3. Optional: a redirect rule so `www.karendodson.com` goes to `karendodson.com` (one address in search results).
4. Check on a phone: karendodson.com and www.karendodson.com load the new site with the padlock, and her email still works (send one in, reply out).

## 6. Move the registration to Cloudflare, then cancel Squarespace
Can start once step 4 is Active; the site and email keep working during it.
1. Squarespace → Domains → karendodson.com: turn off the **transfer lock** and get the **transfer (auth) code**.
2. Cloudflare → **Domain Registration → Transfer**: enter the code and pay ~1 year (Karen enters her card). The year is added to her remaining time.
3. Karen approves the transfer email. It can take about 5 days.
4. **Only after** the site is live on her domain (step 5) and the transfer is done: cancel the Squarespace site plan. Check first that nothing else she uses (e.g. email forwarding, a Squarespace email campaign) is tied to it.

## Optional: contact form
- Formspree free tier: create a form with Karen's email, and paste its form ID into "Contact form ID". The form appears on the site automatically.
