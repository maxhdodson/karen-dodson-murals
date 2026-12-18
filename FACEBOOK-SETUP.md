# New Instagram photos on the site: one-time setup (Max, at Karen's computer)

**What it does:** Karen posts on Instagram, and Instagram copies each post to her Facebook Page. Every morning a GitHub Action reads her recent Instagram posts. The photos of each new post land in the editor under **New photos**, marked "To sort". Nothing shows on the site until Karen picks a category and switches on **Show on site** (or picks **Don't add**).
- **Every photo post comes in**, tagged or not. If the caption has a tag from her list (e.g. **#nursery**), its category is filled in as a suggestion. Her other hashtags (#mural etc.) are ignored.
- **Videos and reels are left out.** In a post with several photos and a video, the photos come in and the video doesn't.
- **Never twice:** the Facebook copy of an Instagram post is recognized (same caption, posted within two days) and skipped.
- **Backup:** if Instagram can't be read (not linked yet, or the permission is missing), it reads the Facebook Page's posts instead, and says so in the run's log.
- **The first run only takes note** of her recent posts (most are on the site already). Posts after that come in. To pull in the recent ones too, see step 4.
- It only reads. Nothing is ever posted to Instagram or Facebook.

**Time:** about 25 minutes, once. **Cost:** free.
**Checked against Meta's developer docs on 16 Dec 2026.** Meta changes its screens often, so button names may differ a little. Anything marked [Unverified] wasn't checked.

---

## What Max or Karen must do (summary)
1. **Switch her Instagram to a free professional account** (Business or Creator). *(Karen, on her phone, step 0A.)*
2. **Link it to the KarenDodsonMurals Facebook Page** (not just to her personal Facebook). *(Karen, on her phone, step 0B.)*
3. **Make the private Meta app** and **approve the permissions** for her Page and her Instagram account. *(Karen logged in, Max clicking, 15 min.)*
4. **Paste the token into GitHub** as `FB_PAGE_TOKEN`. *(Max, 2 min.)*
5. **Run it once** to check. *(Max, 2 min.)*

Claude doesn't do any of these: they're her accounts and her settings.

## 0. Her Instagram, on her phone (Karen, about 5 minutes)
Her Instagram (@karendodsonmurals) looks like a personal account, so it needs two free changes first. Her posts, followers and name stay the same. [Unverified: button names, Instagram's help pages didn't load for checking; Instagram moves them now and then]

**A. Switch to a professional account**
1. Open Instagram → tap her picture (bottom right) → **☰** (top right).
2. Tap **Account type and tools** → **Switch to professional account**.
3. Tap **Continue** through the screens. Pick a category such as **Artist**.
4. Choose **Business** (Creator also works, Meta's docs say). Tap **Done**.
5. If it offers to connect a Facebook Page, do it: pick **KarenDodsonMurals**, and skip **B**.

**B. Link it to her Facebook Page**
1. On her profile tap **Edit profile**.
2. Under **Public business information**, tap **Page** → **Connect existing Page**.
3. Log in to Facebook if asked, pick **KarenDodsonMurals**, tap **Done**.

**Check:** her profile shows **Professional dashboard**, and **Edit profile → Page** shows **KarenDodsonMurals**.

**Good to know:** a professional account can't be set to private (hers is already public). She can switch back any time: ☰ → **Account type and tools** → **Switch to personal account**. Switching back stops the photo sync (it then reads the Facebook Page instead).

## 1. Make a Meta app (stays private, no review)
1. Karen logs in to Facebook on her computer (she must be an admin of the *Karen Dodson Murals* Page).
2. Go to **developers.facebook.com** → **Get started** and register her as a developer (Meta may ask for a phone number to confirm).
3. **My Apps → Create app.** Name it e.g. "Karen site photos". For the use case, pick the one about **Instagram API with Facebook Login** or **managing a Page / Page content** (if none fits, "Other" → "Business") [Unverified: Meta renames these].
4. Leave the app in **Development mode**. Don't submit it for App Review. Meta's docs say App Review is needed for *other* people to use an app in Live mode; Karen is the app's admin and it only reads her own Page [Unverified that Development mode is enough for Instagram, Meta's docs imply it but don't say so; step 5 will show it].

## 2. Get the Page key (token) and approve the permissions
1. Open **Graph API Explorer** (developers.facebook.com/tools/explorer).
2. On the right: pick the app from step 1. Under **Permissions**, add all four:
   - `instagram_basic` (read her Instagram posts)
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_read_user_content` (read the Facebook Page, the backup)
3. Click **Generate Access Token**. Facebook asks which Pages and which Instagram accounts to allow: **tick the *Karen Dodson Murals* Page and her Instagram account**, then allow.
4. Make it long-lived: open **Access Token Debugger** (developers.facebook.com/tools/debug/accesstoken), paste the token, click **Debug**, then **Extend Access Token** at the bottom. Copy the new token.
5. Back in Graph API Explorer: paste the extended token in the token box, type `me/accounts` in the query box, click **Submit**. In the answer, find her Page and copy its `access_token` (the long string next to her Page's name).
6. Check it: paste that Page token into the Access Token Debugger. It should say **Type: Page**, **Expires: Never**, and list `instagram_basic` under Scopes.
7. Optional check in Graph API Explorer, with the Page token in the box: query `me?fields=instagram_business_account`. It should answer with an `id`. No `instagram_business_account` in the answer means step 0B isn't done.

Don't paste the token into chats, emails or files. It goes only into GitHub, next step.

## 3. Give the token to GitHub
1. github.com/maxhdodson/karen-dodson-murals → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name: `FB_PAGE_TOKEN`. Secret: paste the Page token. **Add secret.**

## 4. Test it
1. Repo → **Actions → Update site → Run workflow**. (To bring in her recent posts too, not just new ones, tick **Also add her recent posts** before **Run workflow**. This only matters on the very first run.)
2. Open the run → "Add new Instagram photo posts". It should say `Read 25 recent Instagram posts.` (or similar) and then how many were added or noted.
   If it says `Instagram couldn't be read (…). Reading the Facebook Page instead.`, the brackets say why: usually step 0B or the `instagram_basic` permission in step 2. It still works through Facebook in the meantime.
3. Have Karen post on Instagram as usual, and run it again (or wait for the next morning). The photos appear in the editor under **New photos**. She picks the category, switches on **Show on site** and saves; a minute or two later they're on the site.

## 5. Tell Karen
- **She doesn't have to do anything different on Instagram.** Every photo post shows up under **New photos** the next morning.
- **Sort new photos:** editor → **New photos**. Pick a category + **Show on site** to publish (tick **Cover** to make it the category's cover), or **Don't add** to throw it away. Leave it on "To sort" to decide later.
- **Optional shortcut:** one of these tags anywhere in a caption fills in the category for her. Upper or lower case doesn't matter.

| Tag | Category |
|---|---|
| #nursery | Nurseries |
| #superheroes | Superheroes |
| #jungle, #safari | Jungle & Safari |
| #sports | Sports |
| #paris | Paris |
| #underthesea, #ocean | Under the Sea |
| #disney | Animated Movie Characters |
| #stripes | Stripes |
| #school | Schools |
| #storybook, #literary, #seuss, #drseuss | Literary Characters |
| #modern | Modern Murals |
| #castle | Castles |
| #words, #names, #quotes | Words & Quotes |
| #sky, #stars | Skies & Stars |
| #teen | Teen Rooms |
| #abstract | Abstract Paintings |
| #illustrative | Illustrative Paintings |
| #restaurant, #restaurants | Restaurants |
| #corporate, #office | Corporate |
| #medical, #hospital | Medical |
| #sculpture, #sculptures | Sculptures |
| #landscape, #landscapes | Landscapes |

She can change this list herself: editor → **About me & contact → Photo tags**.
- **Remove a photo** from the site: delete it in the editor → Murals, or switch on **Hide from the site** to keep it but not show it. A photo she removed won't come back.

## Bring in older Instagram posts
Each morning only her newest 50 posts are checked. To catch up on older ones: repo → **Actions → Update site → Run workflow**, tick **Catch up on older Instagram posts**, **Run workflow**.
- It reads back up to 2000 posts and adds at most 100 posts per run, newest first (photos already on the site don't count). If the log says `… older posts not added yet`, run it again.
- Photos already on the site are left out, even when Instagram cropped them (the log names the site photo each one matched). A rare miss just shows up in **New photos**; Karen picks **Don't add**.
- Videos and reels are left out as usual. Everything else waits as "To sort".

## If it stops working
- The run turns red and GitHub emails the repo owner. The log says `Facebook said no (…)`.
- The token stops working if Karen changes her Facebook password, stops being a Page admin, or removes the app. Fix: redo step 2 and update the secret (step 3, **Update**).
- If her Instagram is unlinked from the Page or switched back to a personal account, the run quietly uses the Facebook Page instead (the log says so). Fix: step 0.
- A caption changed on Facebook only, or a post copied to Facebook more than two days later, could come in twice. Karen picks **Don't add** on the extra one.
- GitHub pauses daily runs in a public repo after 60 days with no changes, and emails a warning [Unverified whether the Action's own commits count as changes]. Fix: Actions → Update site → **Enable workflow**.
- Meta retires each API version after about two years. The tool uses v27.0 (the newest on 16 Dec 2026); update `GRAPH` in `tools/facebook_sync.py` when Meta announces its end date.

## Test without a token
```
python tools/facebook_sync.py --sample tools/facebook_sample.json --dry-run --backfill
```
Made-up posts: an Instagram photo, a carousel with a video in it, a reel, an untagged post, a post with no caption, and their Facebook copies. Add `--source facebook` to test the backup.
