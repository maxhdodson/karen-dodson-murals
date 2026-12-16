# Facebook auto-post: one-time setup (Max, at Karen's computer)

**What it does:** every morning a GitHub Action looks at Karen's Facebook Page. The photos of a post with a tag like **#nursery** land in the editor under **New from Facebook**, marked "To sort", with the tag's category as the suggestion. Nothing shows on the site until Karen picks a category and switches on **Show on site** (or picks **Don't add**). Posts without a tag are left out. Nothing is ever posted *to* Facebook; it only reads.

**Time:** about 20 minutes, once. **Cost:** free.
**Checked against Meta's docs on 16 Dec 2026.** Meta changes its screens often, so button names below may differ a little. Anything marked [Unverified] wasn't checked.

---

## 1. Make a Meta app (stays private, no review)
1. Karen logs in to Facebook on her computer (she must be an admin of the *Karen Dodson Murals* Page).
2. Go to **developers.facebook.com** → **Get started** and register her as a developer (Meta may ask for a phone number to confirm).
3. **My Apps → Create app.** Name it e.g. "Karen site photos". For the use case, pick the one about **managing a Page / Page content** (if none fits, "Other" → "Business") [Unverified: Meta renames these].
4. Leave the app in **Development mode**. Don't submit it for App Review. Meta's docs: an app in Development mode can use these permissions for people with a role on the app, and Karen is its admin.

## 2. Get the Page key (token)
1. Open **Graph API Explorer** (developers.facebook.com/tools/explorer).
2. On the right: pick the app from step 1. Under **Permissions**, add:
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_read_user_content`
3. Click **Generate Access Token** and allow it for the *Karen Dodson Murals* Page.
4. Make it long-lived: open **Access Token Debugger** (developers.facebook.com/tools/debug/accesstoken), paste the token, click **Debug**, then **Extend Access Token** at the bottom. Copy the new token.
5. Back in Graph API Explorer: paste the extended token in the token box, type `me/accounts` in the query box, click **Submit**. In the answer, find her Page and copy its `access_token` (the long string next to her Page's name).
6. Check it: paste that Page token into the Access Token Debugger. It should say **Type: Page** and **Expires: Never**.

Don't paste the token into chats, emails or files. It goes only into GitHub, next step.

## 3. Give the token to GitHub
1. github.com/maxhdodson/karen-dodson-murals → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name: `FB_PAGE_TOKEN`. Secret: paste the Page token. **Add secret.**

## 4. Test it
1. Repo → **Actions → Update site → Run workflow**.
2. Open the run → "Add new Facebook photo posts". It should say e.g. `0 new posts (0 photos), 12 posts without a tag or photos`.
3. Have Karen post (or edit an old post) with a tag, e.g. `#nursery`, and run it again. The photos appear in the editor under **New from Facebook**. She picks the category, switches on **Show on site** and saves; a minute or two later they're on the site.

## 5. Tell Karen the tags
Add one tag to a post, anywhere in the text. Upper or lower case doesn't matter.

| Tag | Category |
|---|---|
| #nursery | Nurseries |
| #superheroes | Superheroes |
| #jungle, #safari | Jungle & safari |
| #sports | Sports |
| #paris | Paris |
| #underthesea, #ocean | Under the sea |
| #disney | Disney favorites |
| #stripes | Stripes |
| #school | Schools |
| #storybook | Storybook characters |
| #modern | Modern murals |
| #castle | Castles |
| #words, #names | Words & names |
| #sky, #stars | Skies & stars |
| #teen | Teen rooms |
| #seuss, #drseuss | Dr. Seuss |
| #abstract | Abstract paintings |

She can change this list herself: Pages CMS → **About me & contact → Facebook tags**.
- **Sort new photos:** editor → **New from Facebook**. Pick a category + **Show on site** to publish (tick **Cover** to make it the category's cover), or **Don't add** to throw it away. Leave it on "To sort" to decide later.
- **Remove a photo** from the site: delete it in Pages CMS → Murals, or switch on **Hide from the site** to keep it but not show it. A deleted Facebook photo won't come back.
- **Post first, tag later** works: an untagged post is checked again each morning (the last 50 posts).

## If it stops working
- The run turns red and GitHub emails the repo owner. The log says `Facebook said no (…)`.
- The token stops working if Karen changes her Facebook password, stops being a Page admin, or removes the app. Fix: redo step 2 and update the secret (step 3, **Update**).
- GitHub pauses daily runs in a public repo after 60 days with no changes, and emails a warning [Unverified whether the Action's own commits count as changes]. Fix: Actions → Update site → **Enable workflow**.
- Meta retires each API version after about two years. The tool uses v26.0; update `GRAPH` in `tools/facebook_sync.py` when Meta announces v26.0's end date.

## Test without a token
```
python tools/facebook_sync.py --sample tools/facebook_sample.json --dry-run
```
