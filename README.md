# Talehoard

A self-hosted podcast site and feed that runs on Cloudflare Workers. One deploy gives you an admin, an RSS feed for Apple Podcasts and Spotify, audio served from R2, and a public site with a player that keeps playing as you move between pages.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/highseam/talehoard)

The button sets the site up in your own Cloudflare account and copies this repo into your GitHub. It asks for no secrets and takes about a minute. What it does, and what to do next, is under [Deploy](#deploy).

Built on [highseam](https://highseam.com), which supplies the admin, the database layer and the media library. Talehoard adds everything that is specific to podcasting.

**Status: first working slice (0.0.1).** It runs locally in both `vite dev` and the Workers runtime. It has been deployed for real with the one-click button (first on 4 Dec 2026), taken by hand from an empty site to a published episode, and used to import a 53-episode show from another host. It is a starter kit, not an npm package: you copy the repo and it is yours to change. See "Not built yet" below.

## What works today

- **Admin** at `/admin`: episodes with drafts and scheduled release, people, audio and image uploads, show settings. The home screen is a checklist of what Apple Podcasts and Spotify need, with the feed address to copy.
- **Live preview.** The episode form has a preview pane showing the real page. Text follows as you type; audio, artwork and people update on save.
- **Plain-language validation** on times, web addresses, slugs, language codes and colours.
- **Two kinds of episode.** Hosted episodes carry your own audio and appear in your feed. External ones are appearances on someone else's show: an embed and listen links, kept out of your feed.
- **Import from a feed.** Give `/admin/import` a show at another host (its name, its Apple Podcasts link, its website or its feed address; it finds the feed from any of them) and it brings across the show's details and every episode, with notes, release dates, chapters, credits and (where the feed links them) transcripts. Audio stays at the old host until you move it, so the site works the moment the import ends. See [Import a show](#import-a-show).
- **A website for a show that stays at its host.** Keep publishing at Libsyn, Podbean, Buzzsprout or wherever the show lives, and let this site follow its feed: new episodes appear here by themselves, corrections made at the host arrive too, and what you add here (transcripts, chapters, people) is never overwritten. See [Follow a show at its host](#follow-a-show-at-its-host).
- **Move a show here.** One button copies every imported episode's audio (and cover) from the old host into your own storage, a few at a time, and can be stopped and carried on. Then a short checklist sends listeners over: the address to give the old host, a check that its redirect has taken, and the two feed settings that finish the job. See [Move a show here](#move-a-show-here).
- **RSS feed** at `/feed.xml`, with the iTunes tags directories require and the Podcasting 2.0 tags for transcripts, chapters, people, funding, the show's permanent ID and the feed lock. It lists every published episode, however many there are.
- **An archive.** The home page shows the newest fifty episodes; older ones are on numbered pages behind it.
- **People.** Hosts and guests have a photo, a bio and links. The show's hosts are introduced on the home page, and each person has a page (`/people/<slug>`) listing the episodes they are on. Making audio drama? Tick **A character, not a real person** and your cast get pages too, without podcast apps being told a dragon was your guest.
- **Pages, if you want them.** About, the cast, how to get in touch: written in the admin like a document, with pictures, videos, episode players, people and buttons placed between paragraphs. They join the menu by themselves. A show with none looks exactly as it did. See [Pages](#pages).
- **Transcripts where you want them.** One show setting, "Where transcripts go": under the show notes (the opening lines, then the rest on request), in a tab beside the notes, or on a page of their own (`/episodes/<slug>/transcript`) for long episodes. Every line links to its moment in the audio in all three.
- **Listen in the admin.** An audio file's page, and any episode with audio, has a player with skip and speed, and what the file is: length, size, format, average bitrate, sample rate, channels, and whether it carries an ID3 tag. Listening there is not counted as a download. On an episode it plays the draft's audio: swap the file on a published episode and the panel plays the new one, marked "New audio, not published", and names the file listeners are still getting until the change is published.
- **Audio streaming** at `/audio/<key>`, straight from R2 with HTTP range support, so apps can seek and resume. No public bucket or custom domain needed.
- **Audio of any practical size.** Under Audio, a file goes to storage in pieces, three at a time, so an episode is not limited by what one request can carry (the old ceiling was 95 MB; it is now 2 GB). An interrupted upload carries on from where it stopped, even after the page was closed: choose the same file again. When it is in, one button starts a draft episode around it.
- **Durations read from the file.** The first time an episode is shown, a few kilobytes of the MP3 are read to get its exact length. Nothing to type in.
- **Public site**: home page, episode pages with show notes, chapters and transcript. Clicking a chapter or a transcript line plays from that point.
- **A storybook, if you have pictures.** Give chapters a picture each and the episode page shows one large picture that changes as the story plays, with the line being spoken. Pictures further on than the listener has got stay hidden. They go in the feed's chapters file too. See [Chapters](#chapters).
- **A full-screen player.** Press the picture in the player bar (or F) for a large picture, the line being spoken, the chapters, the episodes around this one, and next and previous. When an episode ends the next one starts, unless the listener turns that off. The phone's back button closes it.
- **Persistent player** with skip, speed and scrubbing, plus lock-screen controls. It remembers where each episode was left and the chosen speed, shows when audio is buffering, and takes keyboard shortcuts: space or K to play and pause, J and L (or the arrow keys) to skip.
- **Links to a moment.** `?t=2:05` on an episode URL starts playback there, and every transcript timestamp is such a link.
- **Embeddable player** at `/embed/<slug>` for other sites, with copy-paste code on each episode page.
- **Click-to-load embeds** for YouTube, Vimeo, Spotify and Apple Podcasts. Nothing loads from them until the visitor asks.
- **Download stats** at `/admin/stats`: per day, per episode, by app and by country, counted by the site itself and stored in its own D1 database. See [Download stats](#download-stats).
- **Stats prefixes** (OP3, Podtrac and the like) applied to audio links in the feed.
- **Support links.** Point listeners at wherever the show takes support (Patreon, Ko-fi, Open Collective, your own members page). The first link becomes a Support button on the site, and all of them go in the feed as Podcasting 2.0 funding tags, which some podcast apps show as a button. Talehoard itself takes no payments and holds no member list.
- **Draft from audio** (optional, uses AI on your own account): a transcript from an episode's MP3, then a suggested title, description and chapters, saved to a draft for you to review. See [Draft from audio](#draft-from-audio).
- **Live but not listed.** One show setting, "Keep this site out of search", for a site that is up and not ready: every page and the feed ask search engines not to list them, and the feed asks podcast directories the same. See [Deploy](#deploy).
- **Themes** chosen in show settings, with light, dark or automatic colour scheme and an optional accent colour.

## Run it locally

```sh
pnpm install
pnpm dev
```

Open http://localhost:5173/admin and create the first user. There is nothing to configure first: `.dev.vars.example` lists the optional settings, all of them commented out.

To load the demo show instead (two full episodes of *Nowhere Else to Be*, about 47 minutes each), keep `pnpm dev` running and, in a second terminal:

```sh
pnpm seed --audio ~/code/podcast-gen/out
```

The demo's audio is not in git. `--audio` points at the folder that holds the files named in `demo/nowhere-else-to-be/show.json` (`early-ned.mp3` and `the-campfire-problem-45.mp3`). The seed signs in as `admin@example.com` / `talehoard-demo`, creating that user if the site has none. It only seeds an empty site: to replace an older demo, stop the dev server, delete `.wrangler/state`, start it again and seed.

The demo's transcripts and chapters carry the times at which each line is really spoken, read from the render. After re-rendering an episode, rebuild them and seed again:

```sh
pnpm demo:transcripts --gen ~/code/podcast-gen --scripts ~/Documents/Vault/Nowhere-Else-To-Be/Scripts
```

Local data lives in `.wrangler/state` (a simulated D1 and R2). Delete that folder to start again.

Other commands:

| Command | What it does |
| --- | --- |
| `pnpm check` | Type check |
| `pnpm test` | Unit tests (feed, MP3 parsing, transcripts, audio requests, document mapping, themes, player memory, download counting, the AI step) |
| `pnpm build` | Production build |
| `pnpm preview` | Run the build in the Workers runtime (`wrangler dev --local`) |
| `pnpm dev:ai`, `pnpm preview:ai` | The same as `dev` and `preview`, with Workers AI connected. Needs `wrangler login` and a connection |

## Deploy

**One-click setup.** The button at the top of this page reads `wrangler.toml`, creates the database and the bucket in your own Cloudflare account, and copies the repo into your GitHub. It asks for no secrets. Name the project, the database and the bucket after your show when the form asks: the suggested names say `talehoard`, and each show needs its own. The descriptions the form shows beside each resource are in `package.json` under `cloudflare.bindings`. On its first full run (4 Dec 2026) it took about a minute from pressing Deploy to a working admin.

When it finishes, open `/admin` on the new address and create the first user straight away: until someone does, that page is open to whoever finds it.

**By hand, with wrangler.** This path has not been run against a real account yet; the button has.

```sh
pnpm exec wrangler d1 create talehoard          # paste the id it prints into wrangler.toml
pnpm exec wrangler r2 bucket create talehoard-media
pnpm run deploy
```

Then create the first user at `/admin`, as above.

**Your own domain.** A new site answers at the free address Cloudflare gives it, and builds every link from whatever address it is reached at, so there is nothing to set on day one. To use a domain of your own:

1. In Cloudflare, open the site under Workers & Pages, go to Domains and add the domain. Let Cloudflare make the DNS record; a name that already has a CNAME is refused.
2. Open the admin at the new address. The overview offers one button, "Make this the show's address".

From then on, visitors and podcast apps arriving at any other address are sent to that one, and the feed gives it as the show's home. The admin stays reachable at every address, so a mistake cannot lock you out. The setting is "Site address" in Show settings if you ever need to change it by hand. Do this before submitting the feed to podcast apps: a feed's address is how they know the show.

**The session secret looks after itself.** Logins are signed with a secret. Talehoard makes a random one the first time it is needed and keeps it in the site's own database, so a new install never runs on a value that is printed in a README or an example file. To manage it yourself, set `CMS_SECRET` (16 characters or more: `pnpm exec wrangler secret put CMS_SECRET`). A missing, short or well-known value is ignored in favour of the stored one. Changing the secret signs everyone out.

**A site that is live but not ready.** Tick "Keep this site out of search" in Show settings. Every page then carries a `noindex` tag and header, the feed is sent with the same header and with `<itunes:block>`, and `robots.txt` says why crawling is still allowed: a crawler that is turned away never reads the request not to be listed, so a blocked address can still be listed bare. This is a request, not a lock. Anyone with the address can open the site, and a directory that already lists the show can take a while to drop it.

`wrangler.toml` also asks for a Workers AI binding, for [Draft from audio](#draft-from-audio). It needs no setup and costs nothing until someone uses that page. Remove the `[ai]` block if you do not want it.

Talehoard deploys as a Worker with static assets, not as a Pages project. That is what Cloudflare's one-click Deploy button supports.

## Where things are

```
src/lib/talehoard/      the framework: everything podcast-specific
  preset.ts             content model, as a highseam plugin
  feed.ts               RSS builder (pure function, tested)
  audio.ts              range-aware streaming from R2
  mp3.ts                duration from the file header
  ai/                   Draft from audio: MP3 pieces, the two AI suppliers,
                        transcript shaping, the suggestion prompt and its checks,
                        and the AI connection kept by the admin
  import/               feed import: a forgiving XML reader, RSS → plain data,
                        show notes HTML → rich text, the mapping to episode
                        fields (all pure, tested), and the server side that saves
  support.ts            support links: checks, default button text
  upload.ts             large uploads: the rules both sides share (tested)
  uploadClient.ts       ...the browser side: pieces, retries, resume
  uploadServer.ts       ...the server side: R2 multipart, recording the file
  chapters.ts           chapters pasted as a list of times and titles (tested)
  time.ts               clock times, and release days in the show's time zone (tested)
  url.ts                the site's own address: its links, and sending other addresses to it (tested)
  editor.ts             the login-and-origin check for the admin's own endpoints
  installSecret.ts      the session secret an install makes for itself (see Deploy)
  stats.ts              download counting rules (pure functions, tested)
  statsStore.ts         the counts in D1
  statsTrack.ts         ties the audio route to the two above
  listen.ts             the player's "a minute was heard" report
  pages.ts              pages: their blocks, the menu, the ready-made starts (tested)
  transcript.ts         transcript parser and WebVTT writer
  load.ts               CMS documents → view models
  player.svelte.ts      player state, including which chapter picture to show
  components/           player, play button, chapters, transcript, embed
  themes/               base.css is the token contract; one small file per theme
  themes.ts             theme list, accent colour handling
src/routes/             thin routes that call into the above
  (site)/               public pages
  audio/, feed.xml/     audio and feed endpoints
  embed/                embeddable player
  admin/, api/, media/  highseam's scaffolded stubs
src/cms.config.ts       the site's highseam config
demo/                   demo show content (no audio)
scripts/seed.mjs        loads a demo show through the REST API
```

## Draft from audio

Every episode's edit page has a **Draft from audio** button. It opens a page with three steps:

1. **Transcript.** The episode's MP3 is sent to a speech model in pieces of about 75 seconds and the text comes back with timestamps, in the same `[1:05] text` format the transcript field uses.
2. **Title, description and chapters.** A language model reads the transcript and suggests three titles, a one or two sentence description, and chapters. It is told to use only what is in the transcript, and chapters are only kept when they land on a moment the transcript has.
3. **Save to draft.** You choose what to keep. It is saved as a draft of the episode; the published episode does not change until you publish. Where the episode already has a title, description, chapters or transcript, the default is to keep them.

Nothing is sent anywhere until someone presses a button on that page.

It runs on your own account with either of two services:

| | Workers AI | OpenRouter |
| --- | --- | --- |
| Set up | The `[ai]` binding in `wrangler.toml` (already there) | **AI connection** in the admin, or `wrangler secret put OPENROUTER_API_KEY` |
| Key to manage | None | One, on your OpenRouter account |
| Default speech model | `@cf/openai/whisper-large-v3-turbo` | `openai/whisper-large-v3` |
| Default writing model | `@cf/zai-org/glm-4.7-flash` | `openrouter/auto` |

With both set up, transcription goes to Workers AI and writing goes to OpenRouter.

**Connecting OpenRouter from the admin.** The **AI connection** page has a Connect OpenRouter button. It sends you to OpenRouter, where you approve a key for this site while signed in to your own account, and brings you back; no key is copied and your OpenRouter password is never typed into the site. A key made by hand can be pasted instead. The same page has a Test button (does the key work, and what is left on its limit), links to the key's own pages at OpenRouter (what it has spent; set a spending limit or delete it), and the choice of which service does the transcripts and which the writing. Disconnecting makes the site forget the key; it does not delete the key at OpenRouter, and the page says where to do that.

How the key is kept, and what that is worth:

- It is stored in the site's database in a table that is not part of the CMS, so the REST API cannot return it, and it is never sent to a browser. The admin shows only its last four characters.
- It is encrypted with a key made from the site's session secret. On a one-click install that secret was made by Talehoard and lives in the same database, so the encryption keeps the key out of a table view or an export but does not protect it from someone who holds the whole database or the Cloudflare account. Set `CMS_SECRET` as a Worker secret and the database alone is no longer enough to read it. (Changing `CMS_SECRET` later makes the stored key unreadable; the page says so and asks you to connect again.)
- Talehoard has no roles yet: everyone who can log in to the admin can connect, disconnect and choose services. Nobody can read the key back.
- Give the key a spending limit at OpenRouter. It is the one protection that holds whatever else goes wrong.

**Or in the environment.** `OPENROUTER_API_KEY` as a Worker secret (or in `.dev.vars` locally) does the same job and wins over anything stored in the admin; the page then shows the connection as managed there. To choose models that way, set `AI_TRANSCRIBE_MODEL` and `AI_TEXT_MODEL` (as `[vars]` in `wrangler.toml`, or in `.dev.vars`). A model id that starts with `@cf/` runs on Workers AI; any other id is sent to OpenRouter. `OPENROUTER_BASE_URL` points the OpenRouter calls at another endpoint that speaks the same API, such as a Cloudflare AI Gateway; with one of those there is no Connect button, and a key is pasted.

The Connect flow has been run against a stand-in for OpenRouter that checks the request the way OpenRouter's documentation describes. It has not been run against OpenRouter itself yet.

Locally: Workers AI has no offline stand-in, and with its binding connected the dev server will not start unless you are logged in to Cloudflare. So plain `pnpm dev` and `pnpm preview` leave it disconnected, and the page tells you so if you press a button. Use `pnpm dev:ai` after `wrangler login`, or put an OpenRouter key in `.dev.vars`. Workers AI calls made from local development are billed like any others.

Limits worth knowing:

- **Run for real once, with Workers AI** (5 Dec 2026): a 45-minute episode read from another host in 42 pieces, about 2 US cents at the listed price. That transcript came back in lower case with no full stops; each piece now opens with a properly written line naming the show, the episode and the people in it, which is meant to fix that and to help with how names are spelt. The fix has not been run against the real service yet. OpenRouter has only been tested against a stand-in server that speaks its API.
- **MP3 only.** The audio is cut on MP3 frame boundaries so each piece plays on its own; other formats are not cut yet.
- **An imported episode can be transcribed before its audio is moved here.** Each piece is fetched from the old host with a range request, the same kind a podcast app makes when a listener skips ahead. A host that will not answer range requests cannot be read this way, and the page says so; move the audio first. The old host sees these requests and may count them in its download figures. Run for real once, against Podbean (5 Dec 2026).
- **No speaker names.** The default models do not tell speakers apart. Lines come out as `[1:05] text` and names are added by hand.
- **The page has to stay open** while a transcript is made. The browser asks for one piece at a time, which keeps every request small and shows progress, and a failed piece can be retried from where it stopped. The pieces already done are kept in that browser, so a closed tab or a reload carries on from where it was, on the same device, for up to a week.
- **It makes mistakes.** Names and unusual words are the usual ones in a transcript. Titles, descriptions and chapters are a first draft to check against what was said.

## Download stats

The audio route counts downloads as it serves them. No extra service, no key and no setup: the numbers live in four small tables in the same D1 database as the content, created the first time they are needed.

What counts as a download:

- **A minute of audio.** Requests from one listener for one file are added up over the day. The download is counted when they cover the file's tag plus a minute at its average bitrate. Files of a minute or less need the whole file.
- **Once per listener, per file, per day** (UTC days). A listener is an IP address plus a user agent.
- **Plays on the site itself** are counted differently, because a browser asks for a whole file the moment a player loads. The site's player and the embeddable player report a play once a minute has really been heard.
- **Left out**: known bots and command-line tools, two-byte probes, requests with no user agent, requests from a short list of cloud hosting networks, and your own plays while logged in to the admin. The stats page shows how many requests were left out and why.

Counts belong to the audio file, not the episode. Replace an episode's audio and the episode's count starts again with the new file; what the old file was downloaded stays in the list on a row of its own, under its file name. Nothing is lost, but the two are not added together.

Privacy: no IP address is stored. Address and user agent are hashed with a random salt that changes daily and is deleted after two days, along with that day's per-listener rows. What is kept is a count per day, file, app and country. IPv6 addresses are cut to their /64 before hashing.

Limits worth knowing:

- These rules follow the IAB Tech Lab's published podcast measurement guidelines in spirit. The numbers are **not certified**, and the bot, app and data-centre lists are short and hand-written. For figures an advertiser will accept, add a prefix service in show settings and quote its numbers.
- For podcast apps the count uses the bytes a request **asked for**, not bytes confirmed delivered, so an app that asks for a whole file and stops early is still counted.
- Country comes from Cloudflare, so it is blank or a placeholder in local development.
- Audio is sent with `Cache-Control: private`. Apps and browsers still cache it, but Cloudflare's edge cache does not, because a cached copy would be served without the request ever reaching the counter. Every audio request therefore reads from R2.

## Import a show

`/admin/import` reads a podcast RSS feed and shows what it found before anything is saved. You do not need to know the feed's address. The box takes whichever of these you have:

- **The show's name.** It is looked up in Apple's podcast directory and you pick yours from the matches.
- **Its Apple Podcasts link.** Apple's directory says where the feed is.
- **Its website.** A podcast's own page names its feed, and that is followed.
- **The feed address itself,** or a feed saved as a file from the old host.

A Spotify link will not do: Spotify does not say where a show's feed lives.

Apple's directory is asked from your browser, not from the site: Apple answers a person's browser and turns a server away.

The first import asks what the site is for. **A new home for the show** (the default) keeps this copy out of search and out of podcast directories until you move: the show is already public at its current host, and a second listed copy helps nobody. **A website for the show, which stays where it is** makes the site follow the feed, below. Either can be changed later in Show settings. Then it brings the episodes across ten at a time, with a progress bar and a Stop button.

What comes across:

- **Show settings**: title, description, author, owner, language, category, copyright, support links (from `podcast:funding`) and artwork, which is copied into this site's media. Optional: on by default only for a show that is still untouched.
- **Every episode**: title, show notes, release date, running time, episode and season numbers, type, explicit flag, cover, keywords as topics.
- **Chapters**, from the feed's own chapter tags, from a linked chapters file, or (optional) from timestamps written into the show notes, a habit of many shows.
- **Transcripts**, where the feed links a WebVTT, SRT or plain-text file. Subtitle cues are gathered into paragraphs.
- **Hosts and guests** named with `podcast:person`, as people.

What it is careful about:

- **Three things are kept exactly**: each episode's GUID, its release date and its audio address. Podcast apps go by them, so a later move looks like the same episodes, not new ones. The show's `podcast:guid` is kept and repeated in the feed too.
- **Audio is not moved.** An imported episode plays from where its file already is, with whatever stats prefixes its address already carries. The old host goes on serving and counting it; the Downloads page here counts only files stored here. Upload a file to an episode and it takes over from the address.
- **Nothing is redirected and no directory is told anything.** Apps keep following the old feed until you redirect it yourself.
- **Running it again is safe.** An episode whose GUID is already here is left exactly as it is, so a second run adds only what is new and never undoes an edit. Show settings remember the feed, so the address is filled in next time. Tick "Bring the episodes already here up to date" and the fields the feed supplies follow the feed where it has changed, except any you have edited here.
- **A locked feed is not imported.** `<podcast:locked>yes</podcast:locked>` is a show's owner asking other platforms not to copy it. Unlock it at the old host first. Talehoard's own feed has the same lock, under Show settings.
- **Show notes are cleaned**, not copied as they are: paragraphs, headings, lists, quotes, links and bold or italic survive; images, tables, styles and scripts do not. Links that only worked on the old site (`#t=1:11`, `/sponsors`) become plain text.

Limits worth knowing:

- Import alone gives a website and a second feed for a show still hosted elsewhere. Either follow the feed (next section), and the site has no feed of its own, or move the show here (the section after).
- Only the show's own artwork is copied by the import. Episode covers come across with the audio, in the move.
- "Draft from audio" reads an imported episode's audio from its old host, as long as that host answers range requests (see [Draft from audio](#draft-from-audio)).
- Roles other than host and guest are not credited. JSON and HTML transcripts are not read.
- A feed's stated file size is passed on as given, and some hosts state none; the feed here then says `length="0"`, as theirs did.

## Follow a show at its host

For a show that is staying where it is. You publish at your host exactly as before; this site is the show's website.

Choose "A website for the show, which stays where it is" on the first import, or press **Follow this feed** on the Import page later. From then on:

- **New episodes appear by themselves.** About once an hour the site reads the host's feed and adds what it has not seen. **Check now** on the Import page does it on the spot, and the page says when the feed was last read and what was found.
- **Corrections arrive too.** The feed goes on owning what it supplies: title, show notes, excerpt, release date, audio, length, cover, episode and season number, type and the explicit flag. Fix a title or replace a file at the host and it changes here.
- **What you add here is yours.** Transcript, chapters, people, topics and the page's address are never touched by a refresh.
- **An edit here wins, field by field.** Change a title on this site and that episode keeps your title from then on, while its other fields still follow the feed. The check says so when it happens ("kept as edited here: title").
- **There is one feed, and it is the host's.** Subscribe buttons and the page's feed link point at it, and this site's own `/feed.xml` sends anyone who asks there (a temporary redirect, so the address is free to become the real feed if the show ever moves here).
- **The site is meant to be found.** Following does not keep it out of search. An import done for a move does; turn that off in Show settings.
- **Downloads are counted by the host.** The audio never passes through this site, so the Downloads page stays empty and says why.

How it decides, and what it does not do:

- For each field the feed supplies, the site remembers what the feed last said and what it held after writing that. A field is updated when the feed's value has changed and the site's has not. Only those two memories are compared, never the feed against the site directly, so the CMS storing notes or dates in its own shape is not mistaken for an edit.
- An episode imported before the site remembered anything is taken as it stands: a title, date or address that differs from the feed's is assumed to have been edited here and is kept for good; its notes follow the feed from then on.
- An episode with unpublished changes waiting in a draft is left alone until the draft is published or discarded.
- An hourly check looks at the feed's 60 newest episodes. To bring every episode up to date, read the feed on the Import page and tick "Bring the episodes already here up to date".
- An episode removed at the host is not removed here. Unpublish or delete it by hand.
- **The hourly check rides on visits.** There is no timer to set up: when someone opens a page and an hour has passed since the last look, the site reads the feed once that page is on its way. So a new episode shows up on the first visit after it, not before; a site nobody visits does not check. A real schedule (a Cloudflare cron trigger) would fix that and is not built.
- Run in a browser against a stand-in host whose feed was changed between checks. Not yet run against a real host or on a deployed site.

Turn it off with **Stop following**, or untick "This site follows the feed below" in Show settings: the site's own feed comes back, and nothing else changes.

## Move a show here

`/admin/import/move` finishes what import starts. It has two steps, and the first can be done days before the second.

**1. Bring the audio here.** It lists the episodes that still play from another host and copies them over, three at a time. For each, the Worker fetches the file from the address the old feed gave (following its stats redirects), passes it to R2 in pieces as it arrives, checks it is audio and not an error page, and only then points the episode at the copy. Covers come too, if you leave that ticked.

- Stop whenever you like; closing the page only pauses it. What has moved stays moved, and the button carries on with the rest.
- An episode that fails (the old host answers 404, or a sign-in page) is listed with the reason and keeps playing from where it was.
- Drafts are respected: a move never publishes anything, and an episode with an open draft keeps its edits.
- Nothing is deleted at the old host. The old address stays on the episode as a record, and is used again only if the file here is removed.
- From then on the episode's downloads are counted here, the feed lists the file here (with your own stats prefixes, if any), and "Draft from audio" reads it from here.

**2. Send listeners here.** Podcast apps follow the old feed until it redirects. That switch is at the old host, so the page gives you the address to paste there, then checks the old address for you and says what it found: a permanent redirect to this feed, a temporary one (which apps ignore), a redirect somewhere else, or nothing yet. Two buttons finish it: one adds `itunes:new-feed-url` to the feed here, which Apple Podcasts asks for alongside the redirect (keep both at least four weeks), and one locks the feed.

Limits worth knowing:

- **The copy is whatever the old address serves today.** A host that inserts adverts as a file is downloaded will have inserted them into the copy. Switch that off there before moving, or upload your own originals to those episodes afterwards.
- The move runs from an open browser tab, one request per episode. A long back catalogue takes a while: the time is the old host's download speed, three files at a time.
- Each fetch looks like a download to the old host and may be counted as one there.
- Files up to 2 GB. Lengths are read from MP3s; other formats keep the length the old feed stated.

## Themes

Pick a theme under **Show settings → Look** in the admin. The same tab sets light, dark or automatic colour scheme, and an optional accent colour (one hex value, usually from your artwork).

| Theme | What it is |
| --- | --- |
| Signal | The default. One sans typeface, black on white, a single red accent on things that play. |
| Plain | System fonts, black and white, no accent colour and no web font. The base the others extend. |
| Longform | One serif throughout, larger text, for narrative and interview shows. |
| Marquee | Large condensed uppercase titles. Set the colour scheme to Dark for the full effect. |

Every component reads the `--th-*` custom properties defined in `src/lib/talehoard/themes/base.css` and nothing else, so a theme is a short block of overrides. To write your own:

1. Copy `themes/signal.css` and rename the `[data-theme='…']` selector.
2. Import the file in `themes/index.css`.
3. Add the name to `THEMES` in `themes.ts` so it appears in show settings.

Two rules the bundled themes follow, worth keeping: the accent is only ever a fill (buttons, progress, markers), never a text colour, so any colour a show picks stays readable; and fonts are self-hosted from npm, so a site makes no requests to a font service.

## Transcript format

Transcripts are plain text, one line per turn. Timestamps and speaker names are both optional:

```
[0:00] Alex: Can I ask you something?
[0:12] Maya: Define everyone I know.
```

It is read forgivingly, because people paste what they have. A time may sit on a line of its own above the words, and a name with no colon after it is taken as the speaker when the whole transcript is written that way:

```
0:00
Alex Can I ask you something?

0:12
Maya Define everyone I know.
```

A pasted WebVTT or SRT file works too. Lines with timestamps become clickable on the episode page and are published as `/episodes/<slug>/transcript.vtt` for podcast apps.

## Release dates and time zones

A release date is a day, and the day is the show's: an episode comes out when that day begins in the show's time zone, and that is the date the site prints. A day still to come holds the episode back until then. Leave the date alone on a new episode and it is today.

The time zone is a show setting. Nobody has to find it: the first time someone opens the admin, the show takes their browser's zone. Change it in Show settings if the show keeps another zone's time.

Imported episodes keep the exact moment their old feed gave, so their dates in podcast apps do not move.

## Releasing episodes: scheduled, announced, previewed

Publish an episode with a release date to come and it waits. Until then it has three possible faces:

| | What the public sees |
| --- | --- |
| Published, date to come | Nothing. Its address answers as if it did not exist |
| The same, with **Announce it before it is out** ticked | Its title, excerpt and date, marked as coming soon, on the home page and at its own address |
| Draft | Nothing, and it does not come out by itself |

Waiting means locked on the server, not hidden on the page. The audio file, the pictures, the notes, the transcript, the chapters and the cast are refused to anyone who asks, and the episode is not in the feed. At the release moment all of it opens together; a page left open on the announcement turns into the episode. Anybody credited only on episodes still to come has no page either, so a guest or a character is not given away. A picture that is also used somewhere public stays up.

The excerpt is public as soon as an episode is announced. Write it knowing that.

**Preview** in the admin's menu shows the real site before then, on a computer or, by link, a phone. Choose *everything* (drafts too), or *a day* to see exactly what listeners will find by the end of it. It works by running the site at another time, so there is no second version to drift from the first. The feed never shows a preview, plays are not counted, and a yellow bar says what you are looking at. The same page lists what is waiting and what each one is missing. A link lasts three days and cannot be called back.

Reading `/api` needs a sign-in. The public reads pages.

## Seasons, and shows told in order

For a story, set **How the show is told** to *A story, in order* under Seasons in Show settings. Then:

- The home page offers two ways in: *Start at the beginning* for somebody new, and the latest episode for somebody who is up to date.
- Each season has a tab and an address (`/seasons/2`), oldest episode first. The home page opens on the season the show is up to. With one season there are no tabs.
- The player's next and previous follow the story.
- The feed is marked `serial`, so podcast apps start new listeners at episode one.

Give each episode a season and a number. A season can have a name, a few words and a picture, all optional.

An episode whose Type is **Bonus** gets a tab of its own, which the show can rename ("Detours", "Extras"). **Best after** says where it fits: it is pointed at from that place in the season, never plays by itself in the middle of the story, and leads back to it afterwards.

Left on *Newest first*, a show looks as it always has.

## Pages

Everything here is optional. To add a page, open **Pages** in the admin and press Create new. A title is all it needs; the address, the menu entry and the search text follow from it. Two starts come filled in from what the show already says about itself: **About the show** and **The people on it**.

Type `/` on an empty line to place something between paragraphs. Besides pictures, galleries and video or Spotify links, there are three blocks of Talehoard's own:

| Block | What it shows |
| --- | --- |
| Play an episode | One you choose, or always the latest, or always the first (for new listeners) |
| People | The ones you choose, in that order, or the show's hosts, or everyone under People |
| Button | A link to anywhere: a web address, `mailto:`, or a page here such as `/about` |

A page lives at the top of the site (`/about`). It is private until published, can be scheduled, and has the same live preview as an episode. Untick "Show in the menu" for a page you only link to. Addresses the site uses itself, such as `/admin` and `/episodes`, are refused with a reason.

To add a block of your own, describe it in `PAGE_BLOCKS` in `preset.ts`, read it in `sections` in `pages.ts` and draw it in `components/PageBody.svelte`.

## Hosts

Set the show's regular hosts once, in Show settings. An episode that names no hosts of its own has those: on its page, in the feed, and on each host's page. Fill in an episode's Hosts only when that episode's are different.

## Chapters

Add them one by one, or paste a list into "Chapters, as a list": one per line, the time and then the title. A web address at the end of a line becomes that chapter's link.

```
0:00 Cold open
12:30 - The hemlock
[41:05] What the rooster was for
```

**Pictures.** A chapter added one by one can have a picture, square for preference. Started with a list? Press **Add chapter pictures** at the top of the episode: it turns the list into rows, in the draft. With pictures, the episode page becomes a storybook that can fill the screen, and the player bar and the phone's lock screen are given the same picture. A chapter without one keeps the picture before it. For more than one picture in a chapter, add a row with a time and a picture and no title: the picture changes, and the list of chapters stays as it was. Podcast apps that read Podcasting 2.0 chapters get the pictures in the chapters file; what each app does with them varies, and an app may show later pictures early.

The list is used when no chapters have been added one by one. Either way they appear on the episode page (click one to play from there) and in the feed as Podcasting 2.0 chapters.

## Not built yet

- **Large files from inside an episode.** The file picker on the episode form still uses the ordinary upload, which tops out around 95 MB. Bigger files go up under Audio first and are then chosen in the episode.
- **First-run wizard** and setup checklist.
- **A move that runs without the page open**, and a true timer for the feed check of a show that stays at its host (today it rides on visits).
- **Host integrations.** Publishing from here to a host, or pulling a host's download numbers into the Downloads page, would need each host's own API. Following a feed works with every host and needs none.
- **Sitemap** and topic pages.
- **M4A durations.** MP3 is read automatically; other formats show no duration yet.
- **More from the AI step.** Speaker names, formats other than MP3, running without the page open, and show notes.
- **More from the stats.** Listen-through (how far people get), downloads in an episode's first 7 and 30 days, export, and pulling a prefix service's numbers in beside the site's own.

## Licence

MIT. See [LICENSE](./LICENSE).
