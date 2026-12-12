import * as Phaser from 'phaser';
import type { DrumVoice, PatternDefinition } from '../../shared/api';
import { createPhrase, GENRES } from '../../shared/rhythm';
import { RhythmAudio } from '../audio/RhythmAudio';
import { RhythmTrack } from '../RhythmTrack';
import { appState, type SessionOptions } from '../state';
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  FONT_UI,
  TEXT_RESOLUTION,
  colorHex,
  createArcadeButton,
  createStageBackground,
  drawChamferedRect,
  prefersReducedMotion,
} from '../theme';

type TutorialPage = {
  eyebrow: string;
  heading: string;
  copy: string;
  hint: string;
  trackProgress: number;
};

const PAGES: TutorialPage[] = [
  {
    eyebrow: 'STEP 1 OF 3 // TWO VOICES',
    heading: 'MEET YOUR TWO DRUMS',
    copy: 'CYAN (left) is your LOW kick drum.\nMAGENTA (right) is your HIGH snare drum.\nTap both pads below right now to hear them!',
    hint: 'KEYBOARD: F / D / ← FOR LOW   •   J / K / → FOR HIGH',
    trackProgress: 0.25,
  },
  {
    eyebrow: 'STEP 2 OF 3 // READ THE TRACK',
    heading: 'FOLLOW THE LASER PLAYHEAD',
    copy: 'Circles on the bottom lane are LOW (cyan).\nDiamonds on the top lane are HIGH (magenta).\nA gold vertical bar means tap BOTH together!',
    hint: 'EVERY BEAT IS MARKED 1 — 2 — 3 — 4 WITH SUBDIVISION TICKS',
    trackProgress: 0.52,
  },
  {
    eyebrow: 'STEP 3 OF 3 // CALL & RESPONSE',
    heading: 'LISTEN, COUNT IN, PLAY BACK',
    copy: '1. LISTEN while the crew plays the groove.\n2. Feel the 1-2-3-4 count-in.\n3. PLAY IT BACK! Perfect hits build combo & life.',
    hint: 'STREAKS OF 10+ IGNITE FLOW MODE!',
    trackProgress: 0.78,
  },
];

export class Tutorial extends Phaser.Scene {
  private options: SessionOptions = {
    mode: 'daily',
    genre: 'reggae',
    tier: 1,
    tempoScale: 1,
  };
  private page = 0;
  private audio: RhythmAudio | null = null;
  private track: RhythmTrack | null = null;
  private layoutContainer: Phaser.GameObjects.Container | null = null;
  private lowPad: Phaser.GameObjects.Container | null = null;
  private highPad: Phaser.GameObjects.Container | null = null;
  private demoPattern: PatternDefinition | null = null;

  constructor() {
    super('Tutorial');
  }

  init(options?: SessionOptions): void {
    const daily = appState.bootstrap?.daily;
    this.options = options ?? {
      mode: 'daily',
      genre: daily?.genre ?? 'reggae',
      tier: 1,
      tempoScale: 1,
    };
    this.page = 0;
  }

  create(): void {
    this.game.loop.setFPSLimit(30);
    this.audio = new RhythmAudio(this, appState.settings.soundEnabled);
    this.demoPattern = createPhrase(this.options.genre, 17, 0, 2, 0.9);
    this.track = new RhythmTrack(
      this,
      this.demoPattern,
      GENRES[this.options.genre].accentColor
    );
    this.track.setMode('listen');

    this.configureKeys();
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
      this.track?.destroy();
      this.track = null;
      this.audio?.cancelScheduled();
    });
  }

  private configureKeys(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    [
      Phaser.Input.Keyboard.KeyCodes.F,
      Phaser.Input.Keyboard.KeyCodes.D,
      Phaser.Input.Keyboard.KeyCodes.LEFT,
    ].forEach((code) => {
      kb.addKey(code).on('down', () => this.tapPad('low'));
    });
    [
      Phaser.Input.Keyboard.KeyCodes.J,
      Phaser.Input.Keyboard.KeyCodes.K,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
    ].forEach((code) => {
      kb.addKey(code).on('down', () => this.tapPad('high'));
    });
  }

  private tapPad(voice: DrumVoice): void {
    void this.audio?.unlock();
    this.audio?.playVoice(voice, this.options.genre);
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    if (!pad || prefersReducedMotion()) return;
    this.tweens.killTweensOf(pad);
    pad.setScale(0.92);
    this.tweens.add({
      targets: pad,
      scale: 1,
      duration: 110,
      ease: 'Back.Out',
    });
  }

  private advance(): void {
    this.audio?.playUiClick(720);
    if (this.page < PAGES.length - 1) {
      this.page += 1;
      this.render();
      return;
    }
    appState.completeTutorial();
    this.scene.start('Game', this.options);
  }

  private skip(): void {
    this.audio?.playUiClick(580);
    appState.completeTutorial();
    this.scene.start('Game', this.options);
  }

  private render(): void {
    this.layoutContainer?.destroy(true);
    const { width, height } = this.scale;
    const compact = width < 700 || height < 660;
    const accent = GENRES[this.options.genre].accentColor;
    const pageData = PAGES[this.page] ?? PAGES[0];
    if (!pageData) return;

    this.cameras.resize(width, height);
    this.layoutContainer = this.add.container(0, 0);
    this.layoutContainer.add(createStageBackground(this, width, height, accent));

    // Skip chip top right
    const skipBtn = this.add
      .text(width - (compact ? 22 : 34), compact ? 24 : 32, 'SKIP →', {
        fontFamily: FONT_MONO,
        fontSize: '11px',
        color: colorHex(COLORS.muted),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.skip());

    const eyebrow = this.add
      .text(width / 2, compact ? 38 : 48, pageData.eyebrow, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '10px' : '11px',
        color: colorHex(accent),
        letterSpacing: 1.8,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const heading = this.add
      .text(width / 2, compact ? 78 : 96, pageData.heading, {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '40px' : '54px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const copy = this.add
      .text(width / 2, compact ? 148 : 172, pageData.copy, {
        fontFamily: FONT_UI,
        fontSize: compact ? '14px' : '17px',
        color: colorHex(COLORS.text),
        align: 'center',
        lineSpacing: 7,
        wordWrap: { width: Math.min(width - 44, 620) },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    // RhythmTrack preview
    const trackW = Math.min(width - 36, 680);
    const trackH = compact ? 116 : 136;
    const trackY = compact ? height * 0.36 : height * 0.38;
    this.track?.setArea(width / 2 - trackW / 2, trackY, trackW, trackH);
    this.track?.setProgress(pageData.trackProgress);

    // Interactive Drum Pads
    const padRadius = Math.min(compact ? 54 : 66, width * 0.14);
    const padY = compact ? height * 0.68 : height * 0.69;
    const padGap = Math.min(width * 0.24, 175);
    this.lowPad = this.buildDemoPad('low', width / 2 - padGap, padY, padRadius);
    this.highPad = this.buildDemoPad('high', width / 2 + padGap, padY, padRadius);

    const hint = this.add
      .text(width / 2, padY + padRadius + 24, pageData.hint, {
        fontFamily: FONT_MONO,
        fontSize: compact ? '9px' : '10px',
        color: colorHex(COLORS.muted),
        letterSpacing: 1,
        align: 'center',
        wordWrap: { width: width - 32 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const nextButton = createArcadeButton(
      this,
      width / 2,
      height - (compact ? 42 : 52),
      this.page === PAGES.length - 1 ? 'Start Jamming ▶' : 'Next Step →',
      () => this.advance(),
      {
        width: Math.min(320, width - 44),
        height: compact ? 48 : 54,
        fontSize: 15,
        accent: this.page === PAGES.length - 1 ? COLORS.success : COLORS.cyan,
      }
    );

    this.layoutContainer.add([
      skipBtn,
      eyebrow,
      heading,
      copy,
      this.lowPad,
      this.highPad,
      hint,
      nextButton,
    ]);
  }

  private buildDemoPad(
    voice: DrumVoice,
    x: number,
    y: number,
    radius: number
  ): Phaser.GameObjects.Container {
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    const config = GENRES[this.options.genre];
    const instrument =
      voice === 'low' ? config.lowInstrument : config.highInstrument;
    const container = this.add.container(x, y);
    const outer = this.add
      .circle(0, 0, radius, COLORS.surface, 0.96)
      .setStrokeStyle(3, accent, 0.95);
    const inner = this.add
      .circle(0, 0, radius * 0.74, accent, 0.14)
      .setStrokeStyle(1, accent, 0.5);
    const label = this.add
      .text(0, 0, `${voice.toUpperCase()}\n${instrument.toUpperCase()}`, {
        fontFamily: FONT_UI,
        fontSize: `${Math.max(11, Math.round(radius * 0.2))}px`,
        fontStyle: '600',
        align: 'center',
        color: colorHex(accent),
        lineSpacing: 4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const badge = this.add.graphics();
    drawChamferedRect(badge, 0, 0, COLORS.surface, accent, 0, 1);

    container.add([outer, inner, label, badge]);
    container.setSize(radius * 2, radius * 2);
    container.setInteractive(
      new Phaser.Geom.Circle(radius, radius, radius),
      Phaser.Geom.Circle.Contains
    );
    if (container.input) container.input.cursor = 'pointer';
    container.on('pointerdown', () => this.tapPad(voice));
    return container;
  }
}
