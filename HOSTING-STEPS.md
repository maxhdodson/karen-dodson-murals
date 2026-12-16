# Hosting steps (Max does each one; nothing here has been done yet)

Goal: move from Squarespace (~$200–400/yr) to free hosting plus ~$10/yr for the domain **[Estimate; check current prices]**.
Order matters: **don't cancel Squarespace until the new site is live on her domain.**

## 0. Before anything: check her email
- Does her email use her domain (e.g. karen@herdomain.com)? Look at her email address, or in Squarespace under Domains → her domain → Email.
- If yes, write down where it's hosted (Google Workspace? Squarespace email?) and its DNS records (MX, SPF/TXT) **before** moving. Those records must be copied to Cloudflare, or her email stops.
- If her email is Gmail/Outlook/etc. (not on the domain), there's nothing to protect.

## 1. Put the site on GitHub (needs your yes)
1. Create a GitHub repo (e.g. `karen-dodson-murals`) under your account. Public is simplest for free GitHub Pages.
2. Push this folder to it.
3. Repo → Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
4. After a minute, it's live at `https://<your-username>.github.io/karen-dodson-murals/`. Send that link to Karen to review.

## 2. Let Karen edit it (Pages CMS)
1. Go to pagescms.org and sign in with GitHub, then open the repo. It reads `.pages.yml`.
2. Check that "Murals" and "About me & contact" show up and that a test photo upload works. (The config is [Unverified] until this step; fix it here if a field looks wrong.)
3. Add Karen as a collaborator. Pages CMS can invite her by email, so she doesn't need to learn GitHub.

## 3. Google Analytics
1. Karen (or you, in her Google account) creates a GA4 property for the site.
2. Copy the Measurement ID (starts with `G-`) into "About me & contact" → Google Analytics ID.
3. In Google Ads, link the GA4 property so she can see ad visitors (Ads → Tools → Linked accounts → Google Analytics).

## 4. Move the domain to Cloudflare (after Karen approves the site)
1. Karen logs into Squarespace: Domains → her domain → turn off the transfer lock, and get the **transfer (auth) code**.
2. On Cloudflare (free account; Karen's email if it's her domain), add the site and copy over any email DNS records from step 0.
3. Cloudflare → Domain Registration → Transfer: enter the code and pay ~1 year (Karen enters her card). The year is added to her remaining time.
4. Karen approves the transfer email in her inbox. It can take about 5 days.

## 5. Point the domain at the site
- In the GitHub repo → Settings → Pages → Custom domain: enter her domain. Turn on "Enforce HTTPS" once it's offered.
- In Cloudflare DNS: add the records GitHub's Pages docs list for a custom domain (A records for the bare domain, a CNAME for `www`).
- Check the site loads on her domain, on a phone, with the padlock.
- **Then** cancel the Squarespace site plan.

## Optional: contact form
- Formspree free tier: create a form with Karen's email, and paste its form ID into "Contact form ID". The form appears on the site automatically.
