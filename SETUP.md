# Setup

## GitHub and Pages

1. Use Node 22+. Run `npm ci`, `npm test`, and `npm run build`.
2. In repository **Settings → Pages**, select **GitHub Actions** as the source. Allow Actions to write repository contents. The render workflow deploys `docs/`.
3. Set `repository`, `siteUrl`, `timezone`, `activeYear`, chapter branding, captions, and event types in `config/chapter.json`. Calendar and Instagram handle are intentionally blank until officers supply them. All committed data, uploaded flyers, and dashboard content are public.
4. Run **Render and publish dashboard** after changing configuration or campaigns. A dashboard save with an officer PAT triggers this automatically. The issue fallback automatically renders and deploys after a successful import.
5. Connect a fine-grained PAT with access only to this repository and **Contents read/write** for campaign JSON and flyer uploads, plus **Actions read/write** for the dashboard’s **Preview dispatcher** and **Run live** buttons. Approve organization access and updated permissions if required. Connecting verifies a repository read only; it does not establish either write capability. Store it in the browser only on a trusted personal device. Clear connection on shared computers.

## Instagram Login

Use a chapter-owned Instagram **Business** account and Meta developer app with Instagram API / Instagram Login. This implementation uses `graph.instagram.com`, not the Facebook Login publishing flow; a Facebook Page is not required by that flow.

1. Configure the app redirect URI and add the chapter account and setup officer to the appropriate app/tester roles. Complete human OAuth consent in the Meta dashboard with `instagram_business_basic` and `instagram_business_content_publish`. Request the insights permission offered for Instagram Login in the current dashboard; confirm its exact scope and approval requirements using the linked official documentation in INTEGRATIONS.md.
2. Exchange the authorization code for a short-lived token, then exchange it for a long-lived token using Meta's documented server-side flow. Keep the client secret and tokens out of repository files, screenshots, logs, URLs shared with others, and this chat. Save the returned account ID and token directly as Actions secrets.
3. Test a private/test campaign with your own account. Own-account dev-mode access, App Review requirements, and insights access must be verified in the current Meta dashboard; they are not assumed to work without review.
4. Add Actions secrets `IG_USER_ID`, `IG_ACCESS_TOKEN`, and `IG_TOKEN_EXPIRES_AT` (the actual ISO expiry timestamp). Optional repository variable `IG_API_VERSION` selects the version tested by your app; the code defaults to `v25.0`.
5. Add `SECRETS_ADMIN_PAT`, a separate fine-grained token restricted to this repository with **Secrets read/write** so refresh can update the two Instagram secrets. Add Contents read access if GitHub requires it. The default workflow token cannot update Actions secrets.
6. Run **Refresh Token** only after the long-lived token is at least 24 hours old. The workflow runs twice monthly and stores the new token and expiry. A fully expired or revoked token requires OAuth consent again; repeat steps 1–4 and run doctor.

JPEGs must be publicly reachable before Instagram container creation. Render and deploy first. A custom feed/story image URL must return `image/jpeg`; uploaded PNGs and JPEGs (up to 8 MB) are placed in a generated chapter template, then rendered as JPEGs for Instagram. Uploaded PNGs retain their `.png` extension in the repository. Instagram may enforce additional image/account limits. Stories are Business-only in the current reference, contain no interactive stickers, and disappear from Instagram; saved campaign metadata remains in the archive.

Each campaign has separate feed, story, and GroupMe announcement switches. Turn off any combination, including all three, before saving; turning off an unsent step prevents its publication. Published posts remain published. The GroupMe switch is visible but unavailable while the chapter-wide integration is off. In bot mode its schedule follows the feed schedule even when the feed post itself is off.

In **Settings → Default posting channels**, save preferred starting choices for feed, story, and GroupMe announcements. These non-credential preferences persist for this repository and branch in the current browser/profile; they do not sync to other browsers/devices or change existing campaigns. New manual campaigns and calendar suggestions use them. Duplicates retain the source feed/story choices and start GroupMe off. Reset restores feed/story on and GroupMe off. A GroupMe-on preference never bypasses the chapter-wide off switch. Preferences do not change whether a GitHub token is remembered.

## GroupMe

Create a dedicated chapter account, add it to the target group, and obtain its user access token. Native calendar events use an **unofficial** endpoint, and only their creator can edit/delete them. Keep ownership with the chapter at handoff.

Set Actions secrets `GROUPME_TOKEN` and `GROUPME_GROUP_ID`. Optionally create an official GroupMe bot and set `GROUPME_BOT_ID`. To request an announcement/fallback message, set `campaign.groupme.announce: true` in a campaign record. The dispatcher records intent before sending a bot message and never blindly repeats an ambiguous send. Native failure falls back to a hosted `.ics` link when announcements are enabled; one repository issue, **Campaign automation needs attention**, lists every current problem (failed posts, token expiry, jobs that did not finish). Each new problem is added as a comment, and the issue closes by itself once everything is healthy, so leave it open while you work. Officers are never messaged in GroupMe; only member event announcements go there. Without an enabled bot, use the dashboard and GitHub alert to share the calendar file manually.

The native API uses GroupMe's uploaded image service, at most two allowed reminders, and chapter timezone. The doctor lists upcoming events without creating anything.

## Calendar, verification, and recovery

Set a public `icalUrl` in config. Calendar refresh runs daily; suggestions exclude already-used occurrence UIDs and flag changed source events in `data/candidates.json`. An event that was moved is reported against its campaign instead of appearing as a new suggestion, and an upcoming campaign whose event left the calendar is flagged as removed. Posts follow the saved campaign until an officer updates or cancels it. Officers review source changes rather than applying them automatically. All-day events require selecting an actual meeting time before saving.

Run `node scripts/doctor.mjs --live` in an environment with the secrets. It checks account access, GroupMe event listing, Pages, calendar, and configuration without publishing. Use the Actions **Dispatch campaigns** manual run with **dry_run checked** first. Then use a test Business account/group for real feed, story, edit, cancel, and refresh tests. Those credentialed acceptance checks cannot be certified by local tests.

When a campaign reports an ambiguous publish/create outcome, inspect Instagram/GroupMe before retrying. If it succeeded, record the returned `mediaId`/`eventId`, posted/created timestamp, and `status: done`; set GroupMe `syncedRevision` to the campaign revision. If the provider confirms nothing was created, remove the corresponding `publishAttemptedAt` or `createAttemptedAt` and container ID if expired, and set the step pending. Preserve the log. A stale local `data/.dispatch-lock` can be removed only after confirming no dispatcher process is active. Actions concurrency serializes all workflow mutations; dashboard writes can still cause a Git conflict, which aborts the run safely and needs a fresh rerun.

GitHub cron is best-effort and can be late or disabled after prolonged inactivity. Keepalive writes a monthly maintenance record; check Actions schedules manually at handoff and after quiet periods. Do not rely on this app for time-critical announcements. The insights workflow runs hourly. It updates a story's metrics on every run until Instagram stops reporting them after 24 hours, and snapshots feed metrics after 1 and 7 days; unsupported metrics stay unavailable rather than becoming fabricated zeros.

### Independent dispatcher timer

The built-in watchdog checks every 10 minutes and considers the successful live heartbeat stale after 40 minutes. It suppresses requests while a dispatcher or scheduled Insights run is active, or a dispatch was requested within the last 20 minutes. This reduces ordinary recovery latency but cannot fix GitHub delaying both scheduled workflows.

Wake-up runs cover most of that gap inside GitHub. After each live run, `scripts/wake-up.mjs schedule` finds the next feed, story, GroupMe or LinkedIn deadline between 2 minutes and 5.5 hours away and requests `post-wake-up.yml` for it (titled `Wake-up for <UTC time>`), unless a waiter for that time or earlier is already pending. The waiter sleeps until the due time and requests `dispatch.yml` with `dry_run: false`; because the dispatcher it starts schedules the next waiter, a busy week chains from post to post. Deadlines further out are picked up by a later cron run. A waiter occupies one runner for up to 5.5 hours; Actions minutes are free for public repositories. Cancel a pending waiter from the Actions tab to drop it; the next live run requests a new one if still needed.

For independence from GitHub's scheduled-event delivery, run `node scripts/dispatch-watchdog.mjs` every 5 minutes on an always-on external scheduler with Node 22 or newer. Use a reviewed copy of the script; it has no npm dependencies. Provide these variables through the scheduler's secret store:

- `GITHUB_REPOSITORY=ASME-OSU/ASME-Social-Hub`
- `GH_TOKEN`: a repository-scoped GitHub token with Contents read and Actions write, with organization approval if required.
- `WATCHDOG_DRY_RUN=true` for initial validation. Change to `false` to enable recovery requests after checking the preview output.

The external process reads the current main-branch heartbeat and workflow runs, then requests the existing `dispatch.yml` workflow with `dry_run: false` only when overdue. It does not need Instagram or GroupMe credentials. The GitHub runner keeps the existing repository lock and durable publishing receipts. Failed GitHub reads stop without requesting a run; monitor nonzero exits on the external scheduler. Keep token expiry and rotation with the chapter's other integration credentials.

No external timer is provisioned by this repository. An external timer bypasses delayed GitHub cron delivery; runner availability, API outages, and repository queueing can still delay completion.

## Current chapter integrations

GroupMe bot announcements are enabled (`integrations.groupme.enabled: true`, `mode: "bot"` in `config/chapter.json`). Each campaign must opt in; browser defaults can preselect that choice for new campaigns. Existing calendar suggestions and demo data do not send announcements. Set `enabled: false` to pause every GroupMe call. Instagram and newsletter calendar suggestions remain enabled.

## GroupMe bot announcements (optional)

`integrations.groupme.mode: "bot"` uses only `GROUPME_BOT_ID`. The per-campaign announcement checkbox starts unchecked unless an officer saves a browser default. Use `enabled: false` as the chapter-wide pause switch. Bot mode never creates native GroupMe events, accesses the conversation history, or uploads images using a personal account token. Leave the GroupMe bot callback blank for outbound-only use.

An opted-in campaign sends one text announcement at its feed schedule (also when Instagram feed publishing is unchecked). Messages include chapter-local event time, location, food when provided, and links to the flyer and calendar. Calendar suggestions and demo campaigns do not send messages by themselves. Inspect a dry run before enabling. Edits after a successful send do not resend or update the existing message. Cancellation stops an unsent announcement; it does not remove an existing message.

The scheduler saves a durable intent before sending. After an ambiguous failure, an officer must inspect GroupMe before reconciling state; automatic retries could duplicate a message. A saved bot credential is not a delivery test. A real test message requires chapter approval.

At officer handoff, register a replacement bot with the same name/avatar under the incoming officer, replace `GROUPME_BOT_ID` in GitHub Actions, verify delivery, then retire the old bot before the outgoing owner leaves the group. Do not hand over a personal GroupMe access token.

For private delivery testing, create a separate bot in **ASME Bot Testing** and save its ID as `GROUPME_TEST_BOT_ID`. The **Test private GroupMe bot** workflow defaults to preview only. Selecting `send_test` sends one setup message with the separate test credential; this job never receives the production bot credential. Confirm the message appears in the private group. Production announcements remain disabled until explicitly enabled.

## Optional advertising details

Expand **Event extras** when creating or editing a campaign to add food details, RSVP link and deadline, audience, cost, preparation/dress, speaker/company, attendance benefit, and accessibility contact. Blank fields are omitted. RSVP deadlines use the chapter timezone, and links must use HTTPS without embedded credentials. Use an organizational contact appropriate for public advertising; these details are saved in the public repository.

Food details appear only when Food provided is checked. Captions and announcements include completed details; flyers highlight key information and direct readers to the caption for fuller instructions. Keep copy concise: Instagram captions and GroupMe announcements have provider length limits, and excessive content produces an actionable error rather than silently losing information.

Stories are generated as one static 1080×1920 JPEG from the event fields and selected chapter template. The publisher sends the image as a Story, without a visible feed caption or interactive music, polls, or link stickers. Story artwork therefore omits references to a caption. The scheduled dispatcher runs hourly at minute 17; scheduled times are targets and GitHub Actions can run late.

## Flyer styles and maintenance feedback

Choose **Flyer style** in the campaign editor: **Refined blueprint**, **Editorial poster**, or **Assembly card**. The choice is saved per campaign and preserved when editing or duplicating. The default is Refined blueprint; legacy Blueprint and Editorial values remain supported for older records. Both feed and Story artwork use the simpler circular chapter logo configured by `brand.logoFlyer`. The dashboard corner logo and tab icon use the separate Social Hub branding.

The renderer fits long titles and optional event details before saving JPEGs. Shorten copy if it reports insufficient space. Actions caches revision markers, but missing images are always regenerated and published assets remain protected.

Settings displays a renewal warning when a known Instagram expiry is within 14 days or has passed. Unknown expiry does not invent a deadline. Each maintenance check replaces the previous status, and warnings show when their last check is stale. Issue imports now comment with validation guidance on authorized failures; success is confirmed and the issue closed after the campaign commit is pushed.

The event editor places the event fields on the left and an always-open **Live flyer preview** on the right on desktop. The fields scroll independently so the artwork stays visible. Select **Enlarge preview** to inspect it in Fit or 100% zoom; scroll the enlarged canvas at 100%. Escape or Close preview returns focus to the opener. A text summary is available to screen readers. The preview pane can receive keyboard focus for scrolling. Below 960 pixels, the preview stacks beneath the fields; the header and save controls remain available. A footer **Preview** button opens the enlarged view, and selecting a Story background opens it automatically on smaller screens. Switch between Feed and Story to see the actual templates update with title, chapter-local date/time, location, food, and event extras. Empty required fields show labeled placeholders. Selected uploads appear in the template; a channel's direct image URL previews that override instead. Previewing never saves a campaign or publishes anything. Final JPEGs are rendered by Actions after saving, so allow small differences between browser font rendering and the final image.

**Story backgrounds** adds three optional treatments: **Color wash**, **Blueprint rings**, and **Folded paper**. Upload a PNG or JPEG, select a treatment, and review it in Story preview. Each gives the full flyer a large, centered showcase without cropping, with an attached date/time and location caption. **Chapter template** uses chapter artwork without the uploaded flyer as a background effect. These choices affect Stories only. Feed posts use the uploaded flyer directly, preserving its proportions with no added text, borders, logos, or background design. Uploads are resized to 1080 pixels wide and converted to JPEG for publishing; transparent pixels become white. If no flyer is uploaded, Feed falls back to the selected chapter template.

**Use flyer colors** samples the artwork locally and shows its palette beside the choices. Turn it off to use chapter colors. Edit the labeled Primary, Accent, and Tint color swatches to customize the palette; **Use flyer colors** restores the sampled palette. The swatches apply to the three alternate backgrounds, while Chapter template retains chapter branding. Transparent, monochrome, or unreadable remote images fall back to chapter colors with an explanatory note. The selected treatment, color source, and sampled or custom palette are saved with the campaign and restored when editing or duplicating, so publishing uses the reviewed colors. Wait for sampling to finish before saving a new treatment. A direct Story image URL overrides these backgrounds and disables their controls until cleared.

When Instagram feed is enabled, uploaded or direct-URL feed images are measured before saving. The conservative feed publishing range is 4:5 to 1.91:1; an incompatible flyer is retained unchanged and the editor suggests a different feed image or Story only. The publisher also checks JPEG dimensions and file size before creating a container. Story-only campaigns are not blocked by feed proportions. Invalid inputs inside collapsed sections reveal that section and show a visible error.

## Social quick links

`socialLinks` in `config/chapter.json` controls the Instagram, LinkedIn, Facebook, and Linktree icon links. Use the chapter's exact public HTTPS profile URLs. Empty or invalid entries are hidden. Icons appear above the connection status in the sidebar, remain available in its collapsed rail, and are available from the header link icon and page footer on mobile. Each opens a new tab with an accessible label. Instagram and LinkedIn match the links published on the chapter website; Facebook and Linktree use the chapter URLs confirmed by the officers.

## Multiple flyer images

Add up to **10 JPEG or PNG images** in the campaign editor. Additional selections append to the list. Drag thumbnails or use **Move earlier / Move later** to choose the publishing order; the first image is the feed cover and supplies the Story. Click a thumbnail to preview that feed slide. Remove images individually, or choose **Reset images** to restore the saved selection. Saving preserves this order when editing or duplicating the campaign.

The feed publishes the uploaded images as one ordered carousel, without adding a design. Story publishes one generated Story using the first image and the selected Story treatment. Carousel images must have matching proportions and fit the feed publishing range; the editor explains incompatible selections before saving. A direct Feed image URL replaces the entire carousel with one image. A direct Story image URL replaces only the Story.

Desktop previews use a larger canvas with controls at the side. The enlarged view fills the window and keeps Feed, Story, zoom, and Close controls beside the artwork; mobile uses a compact toolbar.

## Repository connects, but Preview dispatcher returns 403

The manual preview starts a GitHub Actions workflow even though the workflow itself does not publish. Both Preview dispatcher and Run live therefore require **Actions → Read and write**, separately from the **Contents → Read and write** permission used to save campaigns. A loaded token or successful repository read does not prove either write permission. The dashboard shows the last observed result of reading, saving, and requesting a workflow separately.

This applies to personal access tokens. Officers who [sign in with GitHub](docs/operations/github-sign-in.md) already have both permissions.

In [fine-grained token settings](https://github.com/settings/personal-access-tokens), edit the token used by this dashboard. Confirm the resource owner is ASME-OSU, repository access includes ASME-Social-Hub, and repository permissions include Contents read/write and Actions read/write. Save the change; if GitHub requires approval, have an ASME-OSU owner approve the updated permissions. Reconnect in dashboard Settings, then explicitly request Preview dispatcher again. This does not change publishing credentials in Actions secrets. A 403 may also reflect organization policy or your account’s repository role; if permissions and approval are correct, ask an organization owner to review those restrictions. A rate-limit response requires waiting rather than adding permissions.

See GitHub’s [workflow dispatch permissions](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event) and [REST API access troubleshooting](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api#resource-not-accessible).

## LinkedIn Page publishing

The integration is prepared and paused pending Community Management approval and credentialed acceptance testing. See [LinkedIn setup](docs/operations/linkedin-setup.md) for the two chapter applications, required Actions secrets, activation, token renewal, and recovery. Officers can prepare an independently scheduled LinkedIn post and caption now; existing campaigns remain opted out. The privacy disclosure is available at [privacy.html](docs/privacy.html) after deployment.
