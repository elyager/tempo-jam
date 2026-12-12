# TempoJam

**Two thumbs. Six world grooves. One daily rhythm challenge on Reddit.**

[![Play on Reddit](https://img.shields.io/badge/Play%20on%20Reddit-r%2Ftempo__jam__dev-FF4500?style=for-the-badge&logo=reddit&logoColor=white)](https://www.reddit.com/r/tempo_jam_dev)
[![Community](https://img.shields.io/badge/Community-r%2Ftempo__jam-00E5FF?style=for-the-badge&logo=reddit&logoColor=070812)](https://www.reddit.com/r/tempo_jam)
[![Devvit App](https://img.shields.io/badge/Devvit%20App-tempo--jam-FF2BA6?style=for-the-badge)](https://developers.reddit.com/apps/tempo-jam)

<p align="center">
  <img src="docs/media/tempojam-promo.gif" alt="TempoJam 10-second gameplay preview" width="720" />
</p>

<p align="center">
  <a href="docs/media/tempojam-promo.mp4"><strong>▶ Watch the 10-second HD promo video with drum audio (MP4)</strong></a>
</p>

---

## Try TempoJam on Reddit

- **Play live right now:** [r/tempo_jam_dev](https://www.reddit.com/r/tempo_jam_dev)
- **Official community & support:** [r/tempo_jam](https://www.reddit.com/r/tempo_jam)
- **Reddit Devvit App Directory page:** [developers.reddit.com/apps/tempo-jam](https://developers.reddit.com/apps/tempo-jam)

---

## What is TempoJam?

TempoJam is a free, two-thumb call-and-response rhythm game built for Reddit communities with Devvit Web and Phaser. Designed for players ages 13+ (no musical background required), you listen to a short drum phrase, follow the **60fps dual-lane rhythm track**, and play it back using two drum pads: **LOW** (cyan circles) and **HIGH** (magenta diamonds), plus glowing gold chord bars when both voices hit together.

Explore six world percussion grooves: **Reggae**, **Salsa**, **Samba**, **Cumbia**, **Funk**, and **Afrobeat**.

---

## Screenshots

| Daily Challenge & Main Menu | 60fps Dual-Lane Gameplay |
| :---: | :---: |
| ![TempoJam Main Menu](docs/media/screenshot-menu.png) | ![TempoJam Gameplay](docs/media/screenshot-gameplay.png) |
| **Practice Studio (6 Grooves × 4 Tiers)** | **Results, Grade Reveal & Leaderboard** |
| ![TempoJam Practice Studio](docs/media/screenshot-practice.png) | ![TempoJam Results](docs/media/screenshot-results.png) |

---

## Highlights

- **60fps Dual-Lane Rhythm Track:** Audio-clock-synced laser playhead, beat & subdivision markers, live per-node hit/miss rings, and `EARLY` / `LATE` timing hints.
- **Groove Flow & Hyper Jam:** Build streaks of 10× and 20× to ignite performer aura rings, combo milestone chimes, and beat-reactive stage equalizers.
- **Daily Jam & Server-Validated Leaderboards:** Everyone on a post plays the exact same deterministic sequence. Signed-in runs are replayed and validated on the server, complete with nearby rivals, percentile ranks, and daily streaks.
- **Practice Studio & World Tour:** Pick any of the 6 world genres, 4 difficulty tiers (quarters, eighths, triplets, sixteenths), and custom tempos (`75%`–`115%`), or run the 6-stop World Tour walkthrough.
- **Daily Goals & Personal Bests:** Track per-genre best scores and grades (`S+` through `D`) plus rotating daily mini-goals.
- **Built for Mobile & Desktop:** Full-half ergonomic thumb zones, multi-touch support, expanded keyboard controls (`F`/`D`/`A`/`←` and `J`/`K`/`L`/`→`), in-game Pause, and **Audio Offset calibration** (`-100ms` to `+100ms`).

---

## Install and configure

When a moderator installs TempoJam, the app automatically creates the first TempoJam Daily post and schedules one new Daily post each day at **00:05 UTC**. Moderators can also select **Create a new post** from the subreddit app menu (reusing that day's post instead of creating a duplicate). No installation settings, payments, or external accounts are required.

Installation grants the app permission to:

- Create and manage TempoJam custom posts and the optional Daily Score thread.
- Store game scores and player state in Devvit Redis.
- Run the daily post scheduler.
- Let a signed-in player explicitly post a score comment as themselves.
- Let a signed-in player explicitly join the community.
- Record built-in Devvit journey telemetry for app starts, play sessions, and optional social actions.

The app never posts a score comment or joins a community without a separate, clearly labeled action from the player.

TempoJam is independently developed. It is not affiliated with, sponsored by, or endorsed by Reddit.

## Moderator operations

- **On install:** TempoJam creates or reuses the current day's Daily post.
- **Daily schedule:** A new Daily post is created at 00:05 UTC.
- **Create manually:** Open the subreddit app menu and select **Create a new post**. If today's post already exists, TempoJam opens that post.
- **Removing a post:** When a TempoJam post is deleted, its stored leaderboard, displayed usernames, attempts, and post metadata are deleted automatically.
- **Support:** Players can select **Contact support** in the game to open Reddit Modmail for `r/tempo_jam`.

## Controls and accessibility

- **Mobile and tablet:** Tap the lower left/right drum zones; simultaneous two-thumb hits are supported.
- **Desktop:** Click the pads or use `F` / `D` / `A` / `←` for LOW, `J` / `K` / `L` / `→` for HIGH, and `Esc` / `P` to pause.
- **Color-vision accessible:** LOW uses cyan circles; HIGH uses magenta diamonds; simultaneous hits link with a gold vertical bar.
- **Audio & timing:** Mute toggle on the menu and pause screen, plus `-100ms` to `+100ms` audio offset calibration for Bluetooth/mobile devices.
- **Reduced motion:** Respects `prefers-reduced-motion` by disabling camera shakes, particles, and nonessential animations while keeping all timing feedback intact.

## Player data, privacy, and deletion

TempoJam stores only the data needed for gameplay and community features:

- Reddit user ID and username for ranked scores and leaderboard display.
- Validated score, attempt state, streak state, and the posts where the player ranked.
- A temporary marker after the player selects **Join r/community** so the app can avoid showing the action repeatedly.
- Pending run input for server validation.
- Local device preferences and personal best progress (sound, audio offset, tutorial completion, practice settings, daily mini-goals). These never leave the device except for the separate built-in telemetry events described above.

Pending runs expire after one hour. User-linked scores, usernames, attempts, streaks, join markers, player-post indexes, and post metadata expire after 30 days. TempoJam does not sell, export, profile, or use this data for advertising or model training.

A signed-in player can select **Delete my data** on the main menu and then **Confirm delete data** to permanently remove their active TempoJam scores, displayed usernames, attempts, streak, join marker, player-post index, and local device preferences.

## Developer deployment

TempoJam requires Node.js 22 and a Reddit developer account.

1. Run `npm install`.
2. Run `npm run login`.
3. Use `npm run dev` for a live playtest in `r/tempo_jam_dev`.
4. Use `npm run testers:deploy` to type-check, lint, upload, and install a private candidate in `r/tempo_jam_dev`.
5. Run `npm run launch` to type-check, lint, build, and submit a patch version for public App Directory review.

Useful commands:

- `npm run build`: Build the client and server.
- `npm run deploy`: Type-check, lint, and privately upload a version.
- `npm run type-check`: Check TypeScript types.
- `npm run lint`: Run ESLint.
- `npm run test`: Run the rhythm-engine and API test suite.

## Architecture

- `src/shared/rhythm.ts`: Groove catalog, daily selection, phrase generation, scoring, and deterministic server replay.
- `src/server/trpc.ts`: Bootstrap, run validation, leaderboard, social-action, and player-data deletion procedures backed by Devvit Redis.
- `src/server/core/post.ts`: Idempotent Daily post and score-thread creation.
- `src/client/RhythmTrack.ts`: 60fps dual-lane rhythm track with audio-clock playhead and live hit resolution.
- `src/client/scenes`: Responsive Phaser preloader, main menu & practice studio, interactive tutorial, gameplay, and results scenes.
- `src/client/audio/RhythmAudio.ts`: Genre-voiced sample playback and synthesized accompaniment scheduled with the Web Audio clock.

## Assets and licenses

- Drum crew character atlas: original artwork generated for TempoJam.
- Drum samples: processed excerpts from SM Drums 1.2 by Scott McLean, Tod Stillwell, and Suleiman Ali, released to the public domain. Details are in `public/assets/audio/SOURCE.md`.
- Additional percussion and accompaniment are synthesized in real time with the Web Audio API.
- Phaser, Hono, tRPC, Vite, TypeScript, and the bundled Fontsource packages are used under their respective open-source licenses.

TempoJam source code is provided under the BSD 3-Clause License in `LICENSE`.
