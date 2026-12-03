# Talehoard

A self-hosted podcast site and feed that runs on Cloudflare Workers. One deploy gives you an admin, an RSS feed for Apple Podcasts and Spotify, audio served from R2, and a public site with a player that keeps playing as you move between pages.

Built on [highseam](https://highseam.com), which supplies the admin, the database layer and the media library. Talehoard adds everything that is specific to podcasting.

**Status: first working slice (0.0.1).** It runs locally in both `vite dev` and the Workers runtime. It has not been deployed to a Cloudflare account yet, and it is not packaged for npm yet. See "Not built yet" below.

## What works today

- **Admin** at `/admin`: episodes with drafts and scheduled release, people, audio and image uploads, show settings.
- **Two kinds of episode.** Hosted episodes carry your own audio and appear in your feed. External ones are appearances on someone else's show: an embed and listen links, kept out of your feed.
- **RSS feed** at `/feed.xml`, with the iTunes tags directories require and the Podcasting 2.0 tags for transcripts, chapters and people.
- **Audio streaming** at `/audio/<key>`, straight from R2 with HTTP range support, so apps can seek and resume. No public bucket or custom domain needed.
- **Durations read from the file.** The first time an episode is shown, a few kilobytes of the MP3 are read to get its exact length. Nothing to type in.
- **Public site**: home page, episode pages with show notes, chapters and transcript. Clicking a chapter or a transcript line plays from that point.
- **Persistent player** with skip, speed and scrubbing, plus lock-screen controls.
- **Embeddable player** at `/embed/<slug>` for other sites, with copy-paste code on each episode page.
- **Click-to-load embeds** for YouTube, Vimeo, Spotify and Apple Podcasts. Nothing loads from them until the visitor asks.
- **Stats prefixes** (OP3, Podtrac and the like) applied to audio links in the feed.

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
| `pnpm test` | Unit tests (feed, MP3 parsing, transcripts, range requests) |
| `pnpm build` | Production build |
| `pnpm preview` | Run the build in the Workers runtime (`wrangler dev`) |

## Deploy

Not yet run against a real account; these are the intended steps.

```sh
pnpm exec wrangler d1 create talehoard          # paste the id it prints into wrangler.toml
pnpm exec wrangler r2 bucket create talehoard-media
pnpm exec wrangler secret put CMS_SECRET        # a long random string
pnpm run deploy
```

Talehoard deploys as a Worker with static assets, not as a Pages project. That is what Cloudflare's one-click Deploy button supports.

## Where things are

```
src/lib/talehoard/      the framework: everything podcast-specific
  preset.ts             content model, as a highseam plugin
  feed.ts               RSS builder (pure function, tested)
  audio.ts              range-aware streaming from R2
  mp3.ts                duration from the file header
  transcript.ts         transcript parser and WebVTT writer
  load.ts               CMS documents → view models
  player.svelte.ts      player state
  components/           player, play button, chapters, transcript, embed
  theme.css             design tokens for the public site
src/routes/             thin routes that call into the above
  (site)/               public pages
  audio/, feed.xml/     audio and feed endpoints
  embed/                embeddable player
  admin/, api/, media/  highseam's scaffolded stubs
src/cms.config.ts       the site's highseam config
demo/                   demo show content (no audio)
scripts/seed.mjs        loads a demo show through the REST API
```

To restyle a site, override the `--th-*` variables from `theme.css` in your own stylesheet.

## Transcript format

Transcripts are plain text, one line per turn. Timestamps and speaker names are both optional:

```
[0:00] Alex: Can I ask you something?
[0:12] Maya: Define everyone I know.
```

A pasted WebVTT file works too. Lines with timestamps become clickable on the episode page and are published as `/episodes/<slug>/transcript.vtt` for podcast apps.

## Not built yet

- **Large uploads.** Audio currently uploads through highseam's standard path, which holds the file in memory. Fine for typical episodes; chunked upload for long or high-bitrate files is next.
- **Packaging.** This repo is the framework and its demo in one. The `talehoard` npm package, the `create-talehoard` scaffolder and the starter repo for the Deploy button come after this slice is agreed.
- **First-run wizard** and setup checklist.
- **Feed import** from an existing host.
- **Sitemap**, people and topic pages.
- **M4A durations.** MP3 is read automatically; other formats show no duration yet.
- **Built-in download stats.** Use a prefix service for now.
