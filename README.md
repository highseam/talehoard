# Talehoard

A self-hosted podcast site and feed that runs on Cloudflare Workers. One deploy gives you an admin, an RSS feed for Apple Podcasts and Spotify, audio served from R2, and a public site with a player that keeps playing as you move between pages.

Built on [highseam](https://highseam.com), which supplies the admin, the database layer and the media library. Talehoard adds everything that is specific to podcasting.

**Status: first working slice (0.0.1).** It runs locally in both `vite dev` and the Workers runtime. It has not been deployed to a Cloudflare account yet, and it is not packaged for npm yet. See "Not built yet" below.

## What works today

- **Admin** at `/admin`: episodes with drafts and scheduled release, people, audio and image uploads, show settings. The home screen is a checklist of what Apple Podcasts and Spotify need, with the feed address to copy.
- **Live preview.** The episode form has a preview pane showing the real page. Text follows as you type; audio, artwork and people update on save.
- **Plain-language validation** on times, web addresses, slugs, language codes and colours.
- **Two kinds of episode.** Hosted episodes carry your own audio and appear in your feed. External ones are appearances on someone else's show: an embed and listen links, kept out of your feed.
- **RSS feed** at `/feed.xml`, with the iTunes tags directories require and the Podcasting 2.0 tags for transcripts, chapters and people.
- **Audio streaming** at `/audio/<key>`, straight from R2 with HTTP range support, so apps can seek and resume. No public bucket or custom domain needed.
- **Audio of any practical size.** Under Audio, a file goes to storage in pieces, three at a time, so an episode is not limited by what one request can carry (the old ceiling was 95 MB; it is now 2 GB). An interrupted upload carries on from where it stopped, even after the page was closed: choose the same file again. When it is in, one button starts a draft episode around it.
- **Durations read from the file.** The first time an episode is shown, a few kilobytes of the MP3 are read to get its exact length. Nothing to type in.
- **Public site**: home page, episode pages with show notes, chapters and transcript. Clicking a chapter or a transcript line plays from that point.
- **Persistent player** with skip, speed and scrubbing, plus lock-screen controls. It remembers where each episode was left and the chosen speed, shows when audio is buffering, and takes keyboard shortcuts: space or K to play and pause, J and L (or the arrow keys) to skip.
- **Links to a moment.** `?t=2:05` on an episode URL starts playback there, and every transcript timestamp is such a link.
- **Embeddable player** at `/embed/<slug>` for other sites, with copy-paste code on each episode page.
- **Click-to-load embeds** for YouTube, Vimeo, Spotify and Apple Podcasts. Nothing loads from them until the visitor asks.
- **Download stats** at `/admin/stats`: per day, per episode, by app and by country, counted by the site itself and stored in its own D1 database. See [Download stats](#download-stats).
- **Stats prefixes** (OP3, Podtrac and the like) applied to audio links in the feed.
- **Support links.** Point listeners at wherever the show takes support (Patreon, Ko-fi, Open Collective, your own members page). The first link becomes a Support button on the site, and all of them go in the feed as Podcasting 2.0 funding tags, which some podcast apps show as a button. Talehoard itself takes no payments and holds no member list.
- **Draft from audio** (optional, uses AI on your own account): a transcript from an episode's MP3, then a suggested title, description and chapters, saved to a draft for you to review. See [Draft from audio](#draft-from-audio).
- **Themes** chosen in show settings, with light, dark or automatic colour scheme and an optional accent colour.

## Run it locally

```sh
pnpm install
cp .dev.vars.example .dev.vars
pnpm dev
```

Open http://localhost:5173/admin and create the first user.

To load the demo show instead (four episodes of *Nowhere Else to Be*), keep `pnpm dev` running and, in a second terminal:

```sh
pnpm seed --audio ~/code/podcast-gen/out
```

The demo's audio is not in git. `--audio` points at the folder that holds the files named in `demo/nowhere-else-to-be/show.json`. The seed signs in as `admin@example.com` / `talehoard-demo`, creating that user if the site has none.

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

Not yet run against a real account; these are the intended steps.

```sh
pnpm exec wrangler d1 create talehoard          # paste the id it prints into wrangler.toml
pnpm exec wrangler r2 bucket create talehoard-media
pnpm exec wrangler secret put CMS_SECRET        # a long random string
pnpm run deploy
```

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
                        transcript shaping, the suggestion prompt and its checks
  support.ts            support links: checks, default button text
  upload.ts             large uploads: the rules both sides share (tested)
  uploadClient.ts       ...the browser side: pieces, retries, resume
  uploadServer.ts       ...the server side: R2 multipart, recording the file
  editor.ts             the login-and-origin check for the admin's own endpoints
  stats.ts              download counting rules (pure functions, tested)
  statsStore.ts         the counts in D1
  statsTrack.ts         ties the audio route to the two above
  listen.ts             the player's "a minute was heard" report
  transcript.ts         transcript parser and WebVTT writer
  load.ts               CMS documents → view models
  player.svelte.ts      player state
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
| Set up | The `[ai]` binding in `wrangler.toml` (already there) | `wrangler secret put OPENROUTER_API_KEY` |
| Key to manage | None | One, kept as a Worker secret |
| Default speech model | `@cf/openai/whisper-large-v3-turbo` | `openai/whisper-large-v3` |
| Default writing model | `@cf/zai-org/glm-4.7-flash` | `openrouter/auto` |

With both set up, transcription goes to Workers AI and writing goes to OpenRouter. To choose models, set `AI_TRANSCRIBE_MODEL` and `AI_TEXT_MODEL` (as `[vars]` in `wrangler.toml`, or in `.dev.vars`). A model id that starts with `@cf/` runs on Workers AI; any other id is sent to OpenRouter. `OPENROUTER_BASE_URL` points the OpenRouter calls at another endpoint that speaks the same API, such as a Cloudflare AI Gateway.

The key is read from the Worker's secrets. It is never stored in the database, never sent to the browser, and there is no field for it in the admin.

Locally: Workers AI has no offline stand-in, and with its binding connected the dev server will not start unless you are logged in to Cloudflare. So plain `pnpm dev` and `pnpm preview` leave it disconnected, and the page tells you so if you press a button. Use `pnpm dev:ai` after `wrangler login`, or put an OpenRouter key in `.dev.vars`. Workers AI calls made from local development are billed like any others.

Limits worth knowing:

- **Not yet run against the real services.** The whole flow is tested against a stand-in server that speaks OpenRouter's API, and the request and reply shapes follow each service's documentation. The first run with real Workers AI or a real OpenRouter key has not happened.
- **MP3 only.** The audio is cut on MP3 frame boundaries so each piece plays on its own; other formats are not cut yet.
- **No speaker names.** The default models do not tell speakers apart. Lines come out as `[1:05] text` and names are added by hand.
- **The page has to stay open** while a transcript is made. The browser asks for one piece at a time, which keeps every request small and shows progress, and a failed piece can be retried from where it stopped.
- **It makes mistakes.** Names and unusual words are the usual ones in a transcript. Titles, descriptions and chapters are a first draft to check against what was said.

## Download stats

The audio route counts downloads as it serves them. No extra service, no key and no setup: the numbers live in four small tables in the same D1 database as the content, created the first time they are needed.

What counts as a download:

- **A minute of audio.** Requests from one listener for one file are added up over the day. The download is counted when they cover the file's tag plus a minute at its average bitrate. Files of a minute or less need the whole file.
- **Once per listener, per file, per day** (UTC days). A listener is an IP address plus a user agent.
- **Plays on the site itself** are counted differently, because a browser asks for a whole file the moment a player loads. The site's player and the embeddable player report a play once a minute has really been heard.
- **Left out**: known bots and command-line tools, two-byte probes, requests with no user agent, requests from a short list of cloud hosting networks, and your own plays while logged in to the admin. The stats page shows how many requests were left out and why.

Privacy: no IP address is stored. Address and user agent are hashed with a random salt that changes daily and is deleted after two days, along with that day's per-listener rows. What is kept is a count per day, file, app and country. IPv6 addresses are cut to their /64 before hashing.

Limits worth knowing:

- These rules follow the IAB Tech Lab's published podcast measurement guidelines in spirit. The numbers are **not certified**, and the bot, app and data-centre lists are short and hand-written. For figures an advertiser will accept, add a prefix service in show settings and quote its numbers.
- For podcast apps the count uses the bytes a request **asked for**, not bytes confirmed delivered, so an app that asks for a whole file and stops early is still counted.
- Country comes from Cloudflare, so it is blank or a placeholder in local development.
- Audio is sent with `Cache-Control: private`. Apps and browsers still cache it, but Cloudflare's edge cache does not, because a cached copy would be served without the request ever reaching the counter. Every audio request therefore reads from R2.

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

A pasted WebVTT file works too. Lines with timestamps become clickable on the episode page and are published as `/episodes/<slug>/transcript.vtt` for podcast apps.

## Not built yet

- **Large files from inside an episode.** The file picker on the episode form still uses the ordinary upload, which tops out around 95 MB. Bigger files go up under Audio first and are then chosen in the episode.
- **Packaging.** This repo is the framework and its demo in one. The `talehoard` npm package, the `create-talehoard` scaffolder and the starter repo for the Deploy button come after this slice is agreed.
- **First-run wizard** and setup checklist.
- **Feed import** from an existing host.
- **Sitemap**, people and topic pages.
- **M4A durations.** MP3 is read automatically; other formats show no duration yet.
- **More from the AI step.** Speaker names, formats other than MP3, running without the page open, and show notes.
- **More from the stats.** Listen-through (how far people get), downloads in an episode's first 7 and 30 days, export, and pulling a prefix service's numbers in beside the site's own.
