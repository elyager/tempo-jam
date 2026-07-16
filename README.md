## TempoJam

A two-thumb world-groove rhythm game for Reddit. TempoJam teaches reggae,
salsa, samba, cumbia, funk, and Afrobeat through call-and-response phrases,
segmented beat wheels, drum notation, Daily Jam leaderboards, and no-fail
practice. A six-stop Demo Tour gives judges a fast, unranked walkthrough of
every featured groove and all four difficulty tiers.

- [Devvit](https://developers.reddit.com/): A way to build and deploy immersive games on Reddit
- [Vite](https://vite.dev/): For compiling the webView
- [Phaser](https://phaser.io/): 2D game engine
- [Hono](https://hono.dev/): For backend logic
- [TypeScript](https://www.typescriptlang.org/): For type safety

## Getting Started

> Make sure you have Node 22 downloaded on your machine before running!

1. Run `npm install`.
2. Run `npm run login` and connect the Devvit CLI to your Reddit developer account.
3. Change the `name` in `devvit.json` if `tempo-jam` is not available for your account.
4. Run `npm run dev` to start a live Reddit playtest.

## Private tester access

TempoJam can be tested by invited Reddit users before it is published. The
private build is installed in `r/tempo_jam_dev`, which must remain under 200
members while it is used as a Devvit test subreddit.

1. Run `npm run testers:deploy` to type-check, lint, privately upload, and
   install the latest build in `r/tempo_jam_dev`. This does not publish the app.
2. In the subreddit's **Mod Tools > User Management > Approved**, add each
   tester's Reddit username. Approved users can open the private subreddit but
   do not need to be moderators or Devvit developers.
3. Share the TempoJam Daily post from `https://reddit.com/r/tempo_jam_dev` with
   the testers. Installing the app creates the first Daily post, and moderators
   can use **Create a new post** from the subreddit app menu when needed.

For live development, `npm run dev` installs each saved change in the same test
subreddit. The last playtest build remains installed after the command is
stopped, so invited testers can keep playing it.

## Commands

- `npm run dev`: Starts a development server where you can develop your application live on Reddit.
- `npm run build`: Builds your client and server projects
- `npm run deploy`: Uploads a new version of your app
- `npm run testers:deploy`: Uploads and installs a private tester build in `r/tempo_jam_dev`
- `npm run launch`: Publishes your app for review
- `npm run login`: Logs your CLI into Reddit
- `npm run type-check`: Checks client, server, and shared TypeScript types
- `npm run lint`: Runs ESLint across the TypeScript source
- `npm run test`: Runs the deterministic rhythm-engine and API tests

## Game architecture

- `src/shared/rhythm.ts`: curated pattern catalog, UTC daily selection, phrase
  generation, scoring, and server replay
- `src/server/trpc.ts`: typed bootstrap, run, score submission, and leaderboard
  procedures backed by Devvit Redis
- `src/client/scenes`: responsive Phaser menu, tutorial, game, and results scenes
- `src/client/audio/RhythmAudio.ts`: original procedural percussion synthesis

## Asset credits

- Drum crew character atlas: original artwork generated for TempoJam with the
  built-in OpenAI image-generation tool, July 2026.
- Percussion and accompaniment: original real-time Web Audio synthesis. No
  third-party recordings or copyrighted songs are included.
- VexFlow is used to render conventional rhythm notation under the MIT license.

## Credits

Thanks to the Phaser team for [providing a great template](https://github.com/phaserjs/template-vite-ts)!
