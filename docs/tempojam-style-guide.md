# TempoJam Visual Design System

## 1. Design direction

TempoJam should feel like a premium rhythm arcade game with the warmth of an
independent music zine.

- **80% neon arcade:** dark stages, precise geometry, luminous feedback, bold
  typography, and beat-driven motion.
- **20% hand-drawn charm:** small music stickers, expressive mascots, imperfect
  marks, and playful celebration art.
- **Always readable:** gameplay information takes priority over decoration,
  particles, glow, and background movement.

The visual keywords are **energetic, musical, precise, expressive, global, and
polished**.

The system may reference the broad visual language of futuristic rhythm games,
but it must not copy another game's branding, characters, interface layouts,
note designs, sound effects, or artwork.

## 2. Core principles

1. **Gameplay leads.** Timing targets, drum pads, judgments, life, score, and
   combo must remain readable at a glance.
2. **Darkness creates the stage.** Most of the screen stays dark so active
   notes, hits, and controls can carry the color.
3. **Color communicates.** Cyan and magenta identify the two playable voices;
   genre colors establish the theme without changing gameplay meaning.
4. **Motion follows music.** Pulses and transitions should align with beats or
   player actions instead of running as unrelated decoration.
5. **Doodles add personality.** Hand-drawn elements belong around titles,
   empty space, celebrations, and genre information—not over active gameplay.
6. **One system, two surfaces.** The lightweight Reddit inline view and the
   expanded Phaser game should look related even though they have different
   performance budgets.

## 3. Color system

### Foundation tokens

| Token                  | Value     | Use                                   |
| ---------------------- | --------- | ------------------------------------- |
| `color-bg`             | `#070812` | Main background                       |
| `color-surface`        | `#111426` | Panels and gameplay stage             |
| `color-surface-raised` | `#1B2037` | Selected or elevated panels           |
| `color-cyan`           | `#00E5FF` | Low voice, primary actions, focus     |
| `color-magenta`        | `#FF2BA6` | High voice, secondary actions         |
| `color-highlight`      | `#FFE85C` | Streaks, rewards, exceptional states  |
| `color-success`        | `#61FFB5` | Perfect results and confirmations     |
| `color-danger`         | `#FF4365` | Misses, low life, destructive actions |
| `color-text`           | `#F4F6FF` | Primary text                          |
| `color-text-muted`     | `#7F89A8` | Secondary text and metadata           |

Use `color-bg` for most of the screen. Surfaces may be 85–95% opaque when
placed over artwork. Borders should usually be white or cyan at 25–60% opacity.
Reserve fully saturated colors for interactive or time-sensitive information.

### Gameplay color semantics

- **Low drum voice:** cyan.
- **High drum voice:** magenta.
- **Both voices together:** a cyan-to-magenta blend with a white center flash.
- **Perfect:** success green or white with a short cyan halo.
- **Good:** highlight yellow.
- **Miss:** danger red; never use a large full-screen red flash.
- **Life:** success above 50%, highlight from 25–50%, danger below 25%.

These meanings remain fixed across every genre. A genre theme may tint
backgrounds, borders, illustrations, and inactive controls, but not the two
drum voices or judgment states.

### Genre accents

| Genre    | Accent    | Intended character           |
| -------- | --------- | ---------------------------- |
| Reggae   | `#58D68D` | Relaxed, spacious, organic   |
| Salsa    | `#FF8F5C` | Warm, social, percussive     |
| Samba    | `#F8D85A` | Bright, kinetic, celebratory |
| Cumbia   | `#A37CF0` | Dreamy, layered, nocturnal   |
| Funk     | `#46C8E5` | Crisp, electric, syncopated  |
| Afrobeat | `#FF6F91` | Bold, circular, propulsive   |

Genre accents should occupy no more than roughly 20% of a screen. They should
support the cyan/magenta gameplay language rather than replace it.

## 4. Typography

Bundle fonts locally as WOFF2 assets when this guide is implemented. Do not
depend on remote font requests inside the Reddit iframe.

| Role      | Typeface          | Rules                                       |
| --------- | ----------------- | ------------------------------------------- |
| Display   | **Teko**          | Uppercase; titles, scores, combo, grades    |
| Interface | **Space Grotesk** | Menus, instructions, buttons, body copy     |
| Technical | **IBM Plex Mono** | BPM, ranks, timing, dates, compact metadata |

### Type scale

| Style           | Desktop reference | Minimum compact size |
| --------------- | ----------------- | -------------------- |
| Hero title      | 64 px             | 40 px                |
| Score / combo   | 56 px             | 40 px                |
| Screen title    | 40 px             | 30 px                |
| Section heading | 24 px             | 20 px                |
| Button / label  | 18 px             | 16 px                |
| Body            | 16 px             | 15 px                |
| Metadata        | 13 px             | 12 px                |

- Use tabular numerals for scores, BPM, accuracy, and ranks.
- Use uppercase display text sparingly; body copy remains sentence case.
- Use weight, size, and spacing before adding glow.
- Keep text shadows tight. Display text may use a 1–2 px dark stroke for
  separation; body text should not glow.
- Never communicate a gameplay state through color alone. Pair it with a word,
  icon, shape, or animation.

## 5. Shape and surface language

### Geometry

- Use chamfered corners on major panels and primary buttons.
- Use shallow skewed bars for rhythm, progress, and selection accents.
- Use thin vertical dividers and timing ticks to suggest music hardware.
- Use square or hexagonal badges for difficulty and rank.
- Avoid large collections of rounded mobile-app cards.

### Surfaces

- Base panel: `color-surface` with a 1 px low-opacity border.
- Raised panel: `color-surface-raised`, brighter border, and a restrained cyan
  or genre-accent edge.
- Glass overlay: dark translucent fill over artwork; do not blur the gameplay
  canvas continuously on lower-powered devices.
- Selected state: brighter border plus a 2–4 px side or bottom energy bar.
- Disabled state: reduce saturation and opacity; retain readable text.

### Doodle accents

Use small, white-outlined stickers such as drumsticks, stars, lightning,
speakers, records, music notes, and genre mascots.

- Keep their fill colors to cyan, magenta, yellow, white, and the active genre
  accent.
- Allow slight rotation and hand-drawn irregularity.
- Place them near headings, panel corners, empty margins, and result
  celebrations.
- Do not place them over hit targets, timing paths, score, life, instructions,
  or interactive labels.
- Limit a normal screen to 1–3 decorative stickers. Results may use more during
  the reveal, then settle back.

## 6. Components

### Buttons

- **Primary:** cyan fill or cyan outline with dark fill; chamfered corners.
- **Secondary:** transparent surface with a low-contrast border.
- **Genre action:** dark surface with the genre accent as an edge, icon, or
  underline—not a fully saturated card.
- **Danger:** danger outline; use a solid danger fill only for final
  confirmation.
- Minimum touch target: 44 × 44 CSS pixels.
- Hover/focus: border brightens and the panel shifts or scales by no more than
  2%.
- Press: 60–90 ms compression followed by a short release pulse.
- Keyboard focus must use a visible 2 px cyan outline independent of hover.

### Cards and panels

- Place the title at the upper left and compact technical metadata at the
  upper right.
- Use a strong internal grid rather than many boxed subsections.
- Selected cards may reveal extra information, but their size should not jump.
- Use a 16–24 px internal padding range and an 8 px baseline spacing grid.

### Meters

- Build meters from a dark track, segmented or continuous fill, and a thin
  luminous edge.
- Animate the displayed value toward the real value over 120–200 ms.
- Life and progress meters must include a label or icon.
- Avoid permanent bloom around the full meter; glow the leading edge instead.

### Badges

- Difficulty tiers use one to four illuminated ticks or diamonds plus a text
  label.
- Rank badges may use yellow and white, but must remain distinct from Perfect
  judgments.
- Genre badges use the genre accent and a genre-specific doodle or pattern.

### Drum pads

- The low pad is cyan; the high pad is magenta.
- Each pad needs idle, prompted, pressed, hit, disabled, and missed states.
- The active hit area must remain visually stable; animate its border, inner
  fill, particles, and scale rather than moving its position.
- A prompted pad should brighten before the expected hit. A successful hit
  produces a sharp white core and colored outward burst.
- Show both an icon/label and color so the pads remain distinguishable for
  color-vision differences.

### Judgments

- Show `PERFECT`, `GOOD`, or `MISS` close to the action without covering the
  next prompt.
- Perfect: crisp scale-in with a short white/cyan spark.
- Good: smaller yellow response with minimal particles.
- Miss: brief red outline, small lateral shake, and no celebratory particles.
- Remove routine judgment text within 350–500 ms.

## 7. Screen specifications

### Reddit inline splash

The inline view must remain fast and lightweight. Use HTML/CSS and compressed
static assets only; keep Phaser and other heavy assets in the expanded view.

- Dark poster-like background with one genre or mascot illustration.
- TempoJam logo, a one-line description, and one unmistakable **Play** button.
- Show the daily genre and player-best score only when the data is already
  available without delaying interaction.
- Use one subtle ambient animation and respect `prefers-reduced-motion`.
- Do not reproduce the full game HUD in the feed card.

### Preloader

- Dark background, centered TempoJam mark, one segmented progress bar, and one
  changing technical label such as `LOADING RHYTHMS`.
- Progress uses cyan with a magenta leading spark.
- Avoid fake progress percentages unless the loader reports real progress.
- Transition with a short fade or panel wipe; never flash a bright full screen.

### Daily Challenge / Main Menu

- Make the daily genre the visual hero.
- Primary information: genre, origin, short rhythm description, BPM, player
  best, and daily rank.
- Primary action: **Play Daily**. Secondary actions: **Practice** and
  **How to Play**.
- Use the genre accent in artwork and framing while keeping the primary action
  cyan.
- A mascot or doodle may overlap the hero frame but not the action labels.

### Genre and practice selection

- Present the six genres as a stable grid or horizontal carousel.
- Every genre card includes name, origin, base BPM, accent, and a small visual
  motif.
- Difficulty tiers use the shared badge system.
- Clearly identify practice as unranked before play begins.

### Gameplay

The gameplay screen is a two-voice call-and-response stage—not a six-lane
falling-note field.

Layer order:

1. Genre background artwork or low-motion visualizer.
2. Dark readability overlay.
3. Beat grid, measure ticks, or prompt path.
4. Upcoming low/high rhythm prompts.
5. Two drum pads and their receptors.
6. Hit particles and judgment text.
7. HUD: score, life, combo, phrase, BPM, and pause.
8. Short camera flashes or scene-wide effects.

Keep score and combo near the top, life in a stable edge position, and the two
pads in the lower interaction zone. The central prompt area must remain free of
stickers and high-contrast background details.

### Pause

- Darken and desaturate the frozen gameplay state.
- Use one compact chamfered panel with **Resume**, **Restart**, **Settings**, and
  **Quit**.
- Do not blur the full scene if it affects performance.
- Pause should suppress gameplay flashes, particles, and beat pulses.

### Results and leaderboard

- Reveal grade first, then score, accuracy, max combo, judgment counts, and
  phrases cleared.
- Highlight a new best with yellow and a short sticker celebration.
- Keep leaderboard rows compact and use mono numerals for rank and score.
- Clearly mark the current player without relying only on color.
- Primary action: **Play Again**. Secondary actions: **Practice** and
  **Main Menu**.
- Celebration effects should peak during the reveal and settle within two
  seconds.

## 8. Motion and effects

### Timing

| Interaction            | Duration   |
| ---------------------- | ---------- |
| Button press           | 60–90 ms   |
| Hover/focus response   | 100–140 ms |
| Judgment reveal        | 100–160 ms |
| Small panel transition | 180–240 ms |
| Scene transition       | 300–450 ms |
| Result grade reveal    | 500–700 ms |

Use `Quad.Out` for direct feedback, `Cubic.Out` for panels, and a restrained
back-out ease only for major rewards.

### Beat-reactive motion

- Pulse background light or border intensity by 2–5%, not entire layouts.
- Use authored beat and phrase timing when available instead of live audio
  analysis.
- Reserve camera shake for strong successful hits, streak milestones, and
  failures; routine taps should not shake the HUD.
- Apply expensive glow, distortion, or glitch effects to a camera, container,
  or render texture—not to every object independently.

### Reduced motion

When reduced motion is enabled:

- Remove camera shake, looping parallax, glitch, and sticker bounce.
- Replace large wipes and zooms with 120–180 ms fades.
- Keep essential timing pulses and pad-state changes, but reduce their scale.
- Never remove judgment information or input feedback.

## 9. Responsive layout

- Design against a fluid viewport rather than fixed `1024 × 768` positions.
- Preserve safe-area insets on mobile Reddit clients.
- Use a central gameplay column with edge HUD regions that collapse inward on
  narrow screens.
- Keep both drum pads reachable by thumbs in landscape and portrait layouts.
- On compact layouts, reduce decoration first, then metadata; never reduce
  active targets or essential feedback first.
- Avoid text smaller than 12 px and body/instruction text smaller than 15 px.
- Test at minimum: compact phone portrait, phone landscape, tablet, and desktop.

## 10. Phaser implementation guidance

- Keep timing and scoring logic independent from visual animation.
- Store foundation tokens, genre accents, spacing, typography roles, and effect
  intensity in one shared theme definition.
- Build panels, dividers, grids, simple icons, meters, and masks with Phaser
  primitives where practical.
- Export complex illustrations, mascots, textured frames, and authored hit
  bursts as optimized WebP/PNG assets or texture atlases.
- Use separate containers or cameras for background, gameplay, effects, and HUD
  so feedback can animate without reducing HUD readability.
- Pool frequently created hit effects instead of creating new objects on every
  input.
- Use bitmap or signed-distance-field text for rapidly changing scores and
  combo counters if normal text becomes a performance issue.
- Drive prompt position and judgment from the audio clock, never from rendered
  frame counts.
- Keep the splash implementation separate and light; it should share tokens and
  artwork direction, not the Phaser runtime.

## 11. Asset checklist

### Required for the first visual pass

- TempoJam logo and compact logo mark.
- Local WOFF2 versions of the three font roles.
- Six genre background treatments or reusable genre patterns.
- Six genre icons or mascot poses.
- Low and high drum-pad state graphics.
- Perfect, Good, Miss, and combined-hit effects.
- Difficulty, life, score, combo, BPM, pause, and leaderboard icons.
- Reusable panel edge, divider, timing tick, and beat-grid textures.
- Small sticker set: star, lightning, notes, drumsticks, speaker, and record.

### Later polish

- Animated genre backgrounds or lightweight visualizers.
- Larger result-grade emblems.
- Expanded mascot celebrations.
- Alternate drum-pad skins.
- Additional particle and transition atlases.
- Optional background video with a static fallback.

Every exported asset should have a documented logical size, source file,
optimized runtime format, and fallback behavior.

## 12. Do and avoid

### Do

- Keep the active rhythm path visually quiet and readable.
- Use cyan and magenta consistently for the two drum voices.
- Let genre colors shape atmosphere without changing gameplay semantics.
- Make feedback immediate, short, and proportional to the event.
- Use data-driven tokens so skins and genre themes do not require scene rewrites.
- Use doodles to make TempoJam feel human and playful.

### Avoid

- Copying another game's branding, interface, notes, characters, or artwork.
- Filling every edge with technical markings or stickers.
- Permanent heavy bloom, chromatic aberration, or full-screen scanlines.
- Effects that cover the next prompt or move the hit target.
- Rounded generic app cards as the dominant interface language.
- Remote runtime font dependencies.
- Hard-coded colors and sizes scattered across individual scenes.
- Decorative animation that competes with the beat or player input.

## 13. Definition of done for the redesign

The visual redesign is complete when:

- The inline splash, preloader, menus, gameplay, pause, and results share these
  tokens and component rules.
- Low/high voices and Perfect/Good/Miss states remain instantly recognizable in
  every genre theme.
- Essential information remains readable with backgrounds, particles, and
  motion enabled.
- Compact phone, landscape phone, tablet, and desktop layouts preserve usable
  controls and information hierarchy.
- Reduced-motion mode retains all gameplay information and feedback.
- Assets are original, optimized, and documented.
- Timing and scoring behavior remain independent of the visual skin.
