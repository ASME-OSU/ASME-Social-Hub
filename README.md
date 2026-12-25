# ASME Social Hub

Create an event once, schedule Instagram feed and story posts, sync a native GroupMe event, and leave an archive for the next officer team. The dashboard is plain HTML, CSS, and JavaScript; GitHub Actions runs the scheduler and stores public campaign records in this repository.

**Dashboard:** https://asme-osu.github.io/ASME-Social-Hub/

The repository includes clearly labeled example campaigns. They never publish. Duplicate an example and choose new dates to create a real campaign. Instagram and GroupMe publishing require the account setup in [SETUP.md](SETUP.md).

```sh
npm ci
npm test
npm run build
npm run dev
```

Open the printed local URL. Without a repository connection, the form exports campaign JSON. To save directly, officers click **Sign in with GitHub** in Settings once [sign-in is set up](docs/operations/github-sign-in.md). Otherwise, or as a backup, connect a fine-grained PAT scoped to this repository with Contents read/write in Settings. Add Actions read/write to use Preview dispatcher and Run live; a successful connection checks repository reading only. If a workflow request returns 403, update those Actions permissions, obtain organization approval if required, and reconnect. The token stays in memory unless you explicitly choose browser persistence. Uploading a flyer requires a repository connection. Publishing credentials belong only in Actions secrets.

- `config/chapter.json`: chapter, branding, timezone, event types, captions, calendar feed, repository, and active year.
- `data/campaigns/<year>/<id>.json`: source records, revisions, statuses, published IDs, insights, and officer notes.
- `docs/`: GitHub Pages dashboard and generated public data, JPEGs, and calendar files.
- `templates/`: configurable flyer layout; feed 1080×1350 and story 1080×1920 JPEGs.
- `scripts/`: dispatcher, API adapters, iCal parser, renderer, doctor, and maintenance.

`npm run dry-run` prints currently due actions without network calls or writes. `npm run doctor` reports setup gaps; `node scripts/doctor.mjs --live` also performs read-only service checks. Missing credentials intentionally fail production readiness checks while the local dashboard remains usable.

The dispatcher is scheduled every 30 minutes and uses chapter-local calendar dates across DST. A lightweight watchdog is scheduled every 10 minutes and requests recovery when no successful live pass has completed for 40 minutes, unless a dispatcher is active or was requested within the last 20 minutes. Both schedules use GitHub's best-effort scheduler; these intervals are targets, not delivery guarantees. To narrow that gap, every live dispatcher, Insights or render run also requests one **wake-up run** (`post-wake-up.yml`) when a post is due within 5.5 hours: it waits on a GitHub runner until the due time, then requests the dispatcher, which GitHub starts within about a minute. The waiter holds no publishing secrets and skips its request when a dispatcher already succeeded after the due time. See [SETUP.md](SETUP.md#independent-dispatcher-timer) for an independent timer. The dashboard distinguishes a delayed completion from a failed run or an extended gap. It skips feed/story windows missed by more than 24 hours. It checkpoints intent to GitHub before publishing; ambiguous network outcomes stop for officer reconciliation instead of risking duplicate posts. An edit updates future content and the existing GroupMe event; published Instagram posts remain recorded. Cancellation stops pending posts and removes the native GroupMe event on the next dispatcher run. No retroactive Instagram deletion is performed.

Campaign details group **Cancel campaign** (stop pending posts and retain the archive record) beside **Delete from hub** (hide the campaign from the dashboard and archive while retaining publishing receipts). Click a feed or story image to open a centered preview; close it with X, Escape, or the backdrop.

GroupMe bot announcements include one member event link instead of separate calendar and flyer links. `events/<year>/<campaign-id>/` displays public event details, RSVP, the flyer, and separate Google Calendar and Apple Calendar actions, with event-specific sharing previews. Older `event.html?year=<year>&id=<campaign-id>` links remain supported. Dates use Columbus time with the correct EDT/EST abbreviation. It follows the device’s light/dark appearance automatically, including changes while the page is open. Campaign details include a link to this member view.

See [SETUP.md](SETUP.md), [HANDOFF.md](HANDOFF.md), [FORKING.md](FORKING.md), [INTEGRATIONS.md](INTEGRATIONS.md) and [CONTRIBUTING.md](CONTRIBUTING.md). Past audits and incident reports are in [reports/](reports/). Calendar recurrence parsing was extracted from the neighboring ASME Newsletter Builder and uses `node-ical@0.26.1`.


Every build generates `docs/data/posting-health.json` for the Officer Hub. Its version 1 schema includes the build timestamp, active year, chapter timezone/default cadence, resolved GroupMe mode, the calendar-candidate heartbeat and identities, and current campaign posting status. Campaign records come directly from `data/campaigns`, including dispatcher receipts newer than the archive index. The feed explicitly selects public identities, schedules, flags, revisions, receipt IDs/timestamps and unresolved-attempt timestamps; it excludes notes, descriptions, errors, logs, captions and credentials.

Officers schedule each post in a **posting window** — Early morning (7–9 AM), Late morning (9 AM–noon), Midday (noon–2 PM), Afternoon (2–5 PM) or Evening (5–8 PM) — or choose **Exact time**. A window is saved as its start time in the existing `time` field, so the dispatcher aims for the start of the window and older campaigns keep working; 12:00 campaigns read as Midday. Each channel record also includes `windowEndsAt` (null for exact times); a post is on time until then.

Feed/story and bot deadlines use the dispatcher's `fireAt` calculation, including daylight-saving behavior. A bad schedule produces `dueAt: null` and `scheduleInvalid: true` for that channel. Native GroupMe creation/update is immediate (`immediate: true`, `dueAt: null`); the feed does not invent a creation deadline. Explicitly disabled channels remain disabled. `calendar.generatedAt` reports the last candidate refresh independently of the build's `generatedAt`; a newly built feed does not imply a fresh calendar fetch. Building this feed does not dispatch posts or messages.

**Next up and the content calendar.** The dashboard opens with a Next up strip: the next post to go out, its window, a countdown and the two after it. **Calendar** in the navigation shows every planned feed, story, GroupMe, follow-up and LinkedIn post for the month, with each event day marked. A **Busy day** tag marks a day when one channel has posts from two different events. Select any post to open its campaign. On phones the calendar becomes a list of the days that have something on them. Posts the dispatcher can no longer send (more than 24 hours late, or after the event started) count as missed and leave Next up. Posts for an inactive academic year or a channel that is turned off show as paused.

**Planning ahead.** When nothing is scheduled, Next up offers the next calendar event without a campaign. Each suggestion shows a **Plan by** date: when its first Instagram post would go out on the chapter's usual schedule. An event whose date is three days away or closer also shows in Next up beside the scheduled posts. The content calendar marks events that still need a campaign with a dashed outline (select one to start it) and names all-day calendar dates such as breaks. In the editor, **Worth a look** notes point out an event or post that falls during a break or closure, and a post on the same day and channel as another campaign; they never block saving. A new campaign from the calendar starts with last time's event type, or a guess from the title, and says food is provided only when the calendar entry mentions it.

**Quick schedule.** Under Schedule, **Standard**, **Big event** and **Last minute** fill in every channel's days-before and posting window in one click. A same-day post moves to an earlier window, or to the day before, when its window would start less than two hours before the event. Each value can still be changed afterwards.

**Reuse last time.** When a new campaign's title matches an earlier real campaign (for example "Study Tables" and last year's "ASME Study Tables"), the editor offers to reuse its description, schedule, GroupMe formats, event extras and flyer style. The title, dates and location stay as entered. RSVP links and deadlines are left blank because they belong to one date.

**Captions that fit the event.** A new campaign starts with an opening line, one or two sentences on what to expect, a closing line, a date-and-place layout and hashtags chosen from its title, avoiding what recent campaigns used. **Try another** swaps the wording, and officers can edit every part; a field someone has changed is left alone. The date, place and food always come from the event fields, so a caption can't go out of date. When the event has its own description, that replaces the what-to-expect lines. The choice is saved as `caption` (`opening`, `about`, `closing`, `layout`); campaigns without it keep the standard format. Themes, their wording and their hashtags live in `docs/event-themes.mjs`. Keep the wording plain, without puns or jokes. It must not promise anything the event record doesn't say, such as food, prizes or price.

**Story backgrounds.** Stories have 11 backgrounds besides the chapter template, each with a dark, light or bold-color look. New campaigns get one that suits the event and differs from the last two; **Try another** picks from all of them. Colors come from the uploaded flyer or the chapter palette, and text-only Stories adjust them to keep text readable. The look is saved as `storyDesign.tone`; Stories saved without one look the same as before. Drawn backgrounds live in `docs/story-patterns.mjs`.

**Extra hashtags.** Each campaign can add up to 10 hashtags after the chapter's own (`hashtags` in the campaign record). They appear in the Instagram caption only, never on the flyer. Buttons add a saved set; chapters can replace the default sets with `"hashtagSets": {"Career": ["Internships", "Networking"]}` in `config/chapter.json`. A bar under the field shows how much of Instagram's 2,200-character caption limit is used.

**When feed posts do best.** The Archive compares average feed reach by posting window, from the insights the hub already records. Exact times count toward the window they fall in. A window needs at least two posts before it is compared; once two windows qualify, the Schedule step suggests the best one.

The hub is an installable progressive web app. Open Settings → Install Social Hub, or use the browser’s Install app command. On iPhone/iPad, use Safari → Share → Add to Home Screen. Installation and offline support require HTTPS (as provided by GitHub Pages) or localhost.

After an online visit finishes preparing the offline cache, the installed app can reopen the workspace and the last saved public campaign/calendar copy without a connection. A visible notice marks offline or fallback data. Repository saves, uploads, dispatcher controls, and current publishing health require the network; writes are never queued and API responses and credentials never enter the service worker cache. Flyers and member event pages are currently available online only. Reconnect and reload before editing to refresh public data.

Builds generate a content-versioned service worker. Updates wait until all hub windows/tabs close, so an update cannot interrupt an open editor. Settings reports when an update is ready. Run `npm run build` before deploying `docs/`; `npm run dev` also refreshes the local worker. Run `npm run check:pwa` for focused browser checks at both root and GitHub Pages project paths.

Appearance follows the device by default in the website and installed app. Settings → Appearance offers Follow device, Light, or Dark; the header sun/moon button sets a manual override. Choose Follow device to resume automatic changes.

GroupMe bot announcements are configured under Schedule. The initial message has its own posting time; an optional follow-up defaults to one day before the event. Choose Event details, Friendly invite, or Quick bulletin for each message, or shuffle to select another format at random. Previews and dispatch share the saved formats. Each send records a separate durable attempt and receipt; a follow-up requires a confirmed initial send. Existing campaigns keep their previous timing until edited, and follow-ups are off by default.

LinkedIn Page posting can be prepared under Schedule with its own time and optional caption. The integration remains paused while Community Management approval and credentials are pending; existing campaigns stay opted out. See [LinkedIn setup](docs/operations/linkedin-setup.md) before enabling it.


Campaign editing protects unsaved changes: Close and Escape offer Keep editing or Discard, and the browser warns before leaving a dirty editor. Changing event type applies defaults only to fields you have not customized. Instagram caption limits are checked before uploads or saving; the editor shows the complete caption character budget.

The dashboard refreshes campaign data every minute and on return to the tab, with a manual Refresh action and a sync time. The page opens with the next event; posting status and sync share one line under it, which grows into a warning box only when a post failed or checks have stopped. The connection explanation and time zone are in Settings. Automatic refresh waits while a dialog is open. Connected refresh reads authoritative campaign receipts from the repository; disconnected refresh reads the published snapshot. The attention queue above campaigns includes failed, missed, and delayed steps, including older events that have left the home cards.
