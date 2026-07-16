# TempoJam

TempoJam is a free, two-thumb rhythm-learning game for Reddit communities. It
is designed for players ages 13 and older, including people with no musical
experience. Players listen to a short drum phrase, follow animated beat wheels
and standard rhythm notation, and play the phrase back with two large drum
pads. TempoJam includes reggae, salsa, samba, cumbia, funk, and Afrobeat
grooves.

When a moderator installs TempoJam, the app automatically creates the first
TempoJam Daily post. It creates one new Daily post each day at **00:05 UTC**.
Moderators can also use **Create a new post** from the subreddit app menu; the
app reuses that day's post instead of creating a duplicate. TempoJam does not
require installation settings, payments, external accounts, external services,
or access to content outside the community where it is installed.

TempoJam is independently developed. It is not affiliated with, sponsored by,
or endorsed by Reddit.

## Install and configure

After the public version is approved, a moderator can install TempoJam from the
Reddit App Directory. No configuration is required.

Installation grants the app permission to:

- Create and manage TempoJam custom posts and the optional Daily Score thread.
- Store game scores and player state in Devvit Redis.
- Run the daily post scheduler.
- Let a signed-in player explicitly post a score comment as themselves.
- Let a signed-in player explicitly join the community.
- Record built-in Devvit journey telemetry for app starts, play sessions, and
  optional social actions.

The app does not post a score comment or join a community without a separate,
clearly labeled action from the player.

## Moderator operations

- **On install:** TempoJam creates or reuses the current day's Daily post.
- **Daily schedule:** A new Daily post is created at 00:05 UTC.
- **Create manually:** Open the subreddit app menu and select **Create a new
  post**. If today's post already exists, TempoJam opens that post.
- **Removing a post:** When a TempoJam post is deleted, its stored leaderboard,
  displayed usernames, attempts, and post metadata are deleted automatically.
- **Support:** Players can select **Contact support** in the game to open Reddit
  Modmail for `r/tempo_jam`.

## How to play

### First screen

The inline post shows today's groove, tempo, leaderboard activity, time until
the next Daily Jam, and a **Play Daily** button. The inline view does not scroll.
Selecting the button opens the full game.

### Daily Jam

Daily Jam gives every player on a post the same deterministic rhythm sequence.
The player listens to each phrase and plays it back with the LOW and HIGH pads.
TempoJam grades each hit as Perfect, Good, or Miss. A completed signed-in run is
replayed and validated on the server before its score is accepted.

Each signed-in player receives one ranked entry per Daily post. Guests can play
without ranking. The leaderboard shows Reddit usernames, scores, nearby rivals,
and daily streak information.

After a ranked run, score sharing is optional. **Comment My Score** first shows
the complete comment and the account that will post it. The player must then
select **Post as u/username**. The comment is posted as that user beneath the
app's Daily Score thread. Joining is also optional and uses a separate **Join
r/community** button.

### Practice

Practice is unranked and has no fail state. Players can choose any included
groove, one of four difficulty tiers, and a tempo from 70% to 120%. Practice
does not post or subscribe on the player's behalf.

### Demo Tour

Demo Tour is an unranked six-stop walkthrough covering every groove and all
four difficulty tiers. Players may replay, move backward or forward, skip a
challenge, or exit without changing the leaderboard.

### Controls and accessibility

- Mobile and tablet: use the two on-screen drum pads; simultaneous touches are
  supported.
- Desktop: use the on-screen pads or the displayed keyboard controls.
- Sound can be muted inside the game.
- Layouts adapt to portrait, landscape, mobile, and desktop viewports.
- Reduced-motion preferences disable nonessential result animations.

## Player data, privacy, and deletion

TempoJam stores only the data needed for gameplay and community features:

- Reddit user ID and username for ranked scores and leaderboard display.
- Validated score, attempt state, streak state, and the posts where the player
  ranked.
- A temporary marker after the player selects **Join r/community** so the app
  can avoid showing the action repeatedly.
- Pending run input for server validation.
- Local device preferences for sound, tutorial completion, practice settings,
  and the last Daily visit. These never leave the device except for the
  separate built-in telemetry events described above.

Pending runs expire after one hour. User-linked scores, usernames, attempts,
streaks, join markers, player-post indexes, and post metadata expire after 30
days. TempoJam does not sell, export, profile, or use this data for advertising
or model training. Devvit journey telemetry is processed through Reddit's
built-in analytics service.

A signed-in player can select **Delete my data** on the main menu and then
**Confirm delete data**. This removes their active TempoJam scores, displayed
usernames, attempts, streak, join marker, player-post index, and local device
preferences. The action is permanent. Players can report privacy or support
issues through **Contact support**.

## Developer deployment

TempoJam requires Node.js 22 and a Reddit developer account.

1. Run `npm install`.
2. Run `npm run login`.
3. Use `npm run dev` for a live playtest in `r/tempo_jam_dev`.
4. Use `npm run testers:deploy` to type-check, lint, upload, and install a
   private candidate in `r/tempo_jam_dev`.
5. After mobile, web, moderator, regular-user, and guest testing passes, run
   `npm run launch` to type-check, lint, build, and submit a patch version for
   public App Directory review.

Useful commands:

- `npm run build`: Build the client and server.
- `npm run deploy`: Type-check, lint, and privately upload a version.
- `npm run type-check`: Check TypeScript types.
- `npm run lint`: Run ESLint.
- `npm run test`: Run the rhythm-engine and API test suite. Testing is performed
  manually by the project owner for launch candidates.

## Architecture

- `src/shared/rhythm.ts`: Groove catalog, daily selection, phrase generation,
  scoring, and deterministic server replay.
- `src/server/trpc.ts`: Bootstrap, run validation, leaderboard, social-action,
  and player-data deletion procedures backed by Devvit Redis.
- `src/server/core/post.ts`: Idempotent Daily post and score-thread creation.
- `src/client/scenes`: Responsive Phaser menu, tutorial, game, and results
  screens.
- `src/client/audio/RhythmAudio.ts`: Sample playback and synthesized
  accompaniment scheduled with the Web Audio clock.

## Assets and licenses

- Drum crew character atlas: original artwork generated for TempoJam with the
  OpenAI image-generation tool in July 2026.
- Drum samples: processed excerpts from SM Drums 1.2 by Scott McLean, Tod
  Stillwell, and Suleiman Ali, released to the public domain. Processing and
  source details are in `public/assets/audio/SOURCE.md`.
- Additional percussion and accompaniment are synthesized in real time with
  the Web Audio API.
- VexFlow renders conventional rhythm notation under the MIT License.
- Phaser, Hono, tRPC, Vite, TypeScript, and the bundled Fontsource packages are
  used under their respective open-source licenses.

TempoJam source code is provided under the BSD 3-Clause License in `LICENSE`.
