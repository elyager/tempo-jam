import * as Phaser from 'phaser';
import type {
  DrumVoice,
  HitEvent,
  PatternDefinition,
  PhraseLog,
  PhraseResult,
} from '../../shared/api';
import {
  DEMO_CHALLENGES,
  GENRES,
  GOOD_WINDOW_MS,
  createPhrase,
  getDailyConfig,
  getDemoChallenge,
  phraseDurationMs,
  scorePhrase,
  summarizeRun,
} from '../../shared/rhythm';
import { BeatWheels } from '../BeatWheels';
import { CrewPerformer } from '../CrewPerformer';
import { RhythmAudio } from '../audio/RhythmAudio';
import {
  type HitFeedback,
  type PhrasePhase,
  previewHitGrade,
} from '../rhythmFeedback';
import {
  appState,
  createDemoSession,
  type SessionOptions,
} from '../state';
import { endPlayJourney, startPlayJourney } from '../telemetry';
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

type PadView = {
  container: Phaser.GameObjects.Container;
  outer: Phaser.GameObjects.Arc;
  inner: Phaser.GameObjects.Arc;
  pulse: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
};

const PRACTICE_PHRASES = 8;

export class Game extends Phaser.Scene {
  private options: SessionOptions = {
    mode: 'daily',
    genre: 'reggae',
    tier: 1,
    tempoScale: 1,
  };
  private phase: PhrasePhase = 'countIn';
  private phraseIndex = 0;
  private pattern: PatternDefinition | null = null;
  private phraseHits: HitEvent[] = [];
  private logs: PhraseLog[] = [];
  private result: PhraseResult | undefined;
  private responseStartAudio = 0;
  private displayStartAudio = 0;
  private displayDurationSeconds = 1;
  private timeline: Phaser.Time.Timeline | null = null;
  private transitionTimer: Phaser.Time.TimerEvent | null = null;
  private audio: RhythmAudio;
  private wheels: BeatWheels;
  private performer: CrewPerformer;
  private background: Phaser.GameObjects.Container;
  private stage: Phaser.GameObjects.Graphics;
  private scoreText: Phaser.GameObjects.Text;
  private accuracyText: Phaser.GameObjects.Text;
  private phraseText: Phaser.GameObjects.Text;
  private phaseBanner: Phaser.GameObjects.Graphics;
  private phaseText: Phaser.GameObjects.Text;
  private cueBackdrop: Phaser.GameObjects.Graphics;
  private judgmentText: Phaser.GameObjects.Text;
  private lifeGraphics: Phaser.GameObjects.Graphics;
  private lifeText: Phaser.GameObjects.Text;
  private helpText: Phaser.GameObjects.Text;
  private skipButton: Phaser.GameObjects.Container | null = null;
  private lowPad: PadView;
  private highPad: PadView;
  private lowParticles: Phaser.GameObjects.Particles.ParticleEmitter;
  private highParticles: Phaser.GameObjects.Particles.ParticleEmitter;
  private confetti: Phaser.GameObjects.Particles.ParticleEmitter;
  private vignette: Phaser.Filters.Vignette | null = null;
  private lowGlow: Phaser.Filters.Glow | null = null;
  private highGlow: Phaser.Filters.Glow | null = null;
  private lowPressed = false;
  private highPressed = false;
  private visibilityInterrupted = false;
  private ending = false;
  private readonly visibilityHandler = (): void => this.handleVisibility();

  constructor() {
    super('Game');
  }

  init(options?: SessionOptions): void {
    const daily = appState.bootstrap?.daily ?? getDailyConfig();
    this.options = options ?? {
      mode: 'daily',
      genre: daily.genre,
      tier: 1,
      tempoScale: 1,
    };
    this.phase = 'countIn';
    this.phraseIndex = 0;
    this.pattern = null;
    this.phraseHits = [];
    this.logs = [];
    this.result = undefined;
    this.ending = false;
  }

  create(): void {
    this.game.loop.setFPSLimit(0);
    this.input.addPointer(2);
    this.audio = new RhythmAudio(this, appState.settings.soundEnabled);
    this.createParticleTexture();
    this.createInterface();
    this.configureInput();
    this.configureFilters();
    this.layout();

    this.scale.on('resize', this.layout, this);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    this.events.once('shutdown', () => this.shutdownGame());
    void this.beginRun();
  }

  override update(): void {
    if (!this.pattern) return;
    if (this.phase !== 'demonstrate' && this.phase !== 'respond') return;
    const elapsed = this.audio.now - this.displayStartAudio;
    this.wheels.setProgress(elapsed / this.displayDurationSeconds);
  }

  private async beginRun(): Promise<void> {
    this.phaseText.setText('CONNECTING // PREPARE');
    await this.audio.unlock();
    const started = await appState.beginSession(this.options);
    startPlayJourney(
      this.options.mode === 'daily'
        ? started?.ranked
          ? 'ranked_attempt'
          : 'practice_replay'
        : this.options.mode
    );
    if (this.options.mode === 'daily' && started) {
      this.options = { ...this.options, genre: started.daily.genre };
      this.performer.setGenre(started.daily.genre);
    }
    if (!this.scene.isActive()) return;
    this.startPhrase();
  }

  private startPhrase(): void {
    if (this.ending) return;
    this.transitionTimer?.remove(false);
    this.transitionTimer = null;
    this.timeline?.stop();
    this.audio.cancelScheduled();
    this.phraseHits = [];

    const daily =
      appState.startRun?.daily ?? appState.bootstrap?.daily ?? getDailyConfig();
    const demoChallenge = getDemoChallenge(this.options.demoIndex ?? 0);
    const seed =
      this.options.mode === 'daily'
        ? daily.seed
        : this.options.mode === 'demo'
          ? demoChallenge.seed
          : 17;
    this.pattern = createPhrase(
      this.options.genre,
      seed,
      this.phraseIndex,
      this.options.mode === 'daily' ? undefined : this.options.tier,
      this.options.tempoScale
    );
    this.wheels.setPattern(this.pattern);
    this.updateHud();

    const beatMs = 60_000 / this.pattern.bpm;
    const countInBeats = 4;
    const countInMs = beatMs * countInBeats;
    const demonstrateMs = phraseDurationMs(this.pattern);
    const responseMs = demonstrateMs;
    const audioNow = this.audio.now + 0.08;
    const audioLeadMs = 80;
    const demonstrationStart = audioNow;
    const countInStart = demonstrationStart + demonstrateMs / 1000;
    this.responseStartAudio = countInStart + countInMs / 1000;

    for (let beat = 0; beat < countInBeats; beat += 1) {
      this.audio.playTick(beat === 0, countInStart + (beat * beatMs) / 1000);
    }
    this.audio.schedulePattern(this.pattern, demonstrationStart, true);
    this.audio.schedulePattern(this.pattern, this.responseStartAudio, false);

    const events: Phaser.Types.Time.TimelineEventConfig[] = [
      {
        at: 0,
        run: () => {
          if (!this.pattern) return;
          this.phase = 'demonstrate';
          this.showListeningCue();
          this.displayStartAudio = demonstrationStart;
          this.displayDurationSeconds = demonstrateMs / 1000;
        },
      },
      {
        at: audioLeadMs + demonstrateMs,
        run: () => {
          this.phase = 'countIn';
          this.showCountInBeat(1, beatMs);
          this.wheels.setProgress(0);
        },
      },
      {
        at: audioLeadMs + demonstrateMs + beatMs,
        run: () => this.showCountInBeat(2, beatMs),
      },
      {
        at: audioLeadMs + demonstrateMs + beatMs * 2,
        run: () => this.showCountInBeat(3, beatMs),
      },
      {
        at: audioLeadMs + demonstrateMs + beatMs * 3,
        run: () => this.showCountInBeat(4, beatMs),
      },
      {
        at: audioLeadMs + demonstrateMs + countInMs,
        run: () => {
          this.phase = 'respond';
          this.showPlayingCue();
          this.displayStartAudio = this.responseStartAudio;
          this.displayDurationSeconds = responseMs / 1000;
        },
      },
      {
        at:
          audioLeadMs +
          demonstrateMs +
          countInMs +
          responseMs +
          GOOD_WINDOW_MS,
        run: () => this.finishPhrase(),
      },
    ];

    this.pattern.events.forEach((event) => {
      events.push({
        at: audioLeadMs + (event.step / this.pattern!.subdivision) * beatMs,
        run: () => this.performer.demonstrate(event.voice),
      });
    });

    this.phaseTransition();
    this.timeline = this.add.timeline(events);
    this.timeline.play();
  }

  private triggerHit(voice: DrumVoice): void {
    if (this.phase !== 'respond' || !this.pattern) return;
    const hit: HitEvent = {
      voice,
      offsetMs: (this.audio.now - this.responseStartAudio) * 1000,
    };
    this.phraseHits.push(hit);
    this.audio.playVoice(voice, this.pattern.genre);
    const grade = previewHitGrade(this.pattern, hit);
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    const baseCombo = this.result?.combo ?? 0;
    this.showHitFeedback({
      voice,
      grade,
      x: pad.container.x,
      y: pad.container.y,
      combo: grade === 'miss' ? 0 : baseCombo + this.phraseHits.length,
    });
  }

  private showHitFeedback(feedback: HitFeedback): void {
    const color =
      feedback.grade === 'perfect'
        ? COLORS.success
        : feedback.grade === 'good'
          ? COLORS.highlight
          : COLORS.danger;
    this.judgmentText
      .setFontSize(this.scale.width < 720 || this.scale.height < 650 ? 30 : 38)
      .setText(
        feedback.grade === 'perfect'
          ? `PERFECT  ×${feedback.combo}`
          : feedback.grade.toUpperCase()
      )
      .setColor(colorHex(color))
      .setAlpha(1)
      .setScale(1.14);
    this.tweens.killTweensOf(this.judgmentText);
    this.tweens.add({
      targets: this.judgmentText,
      scale: 1,
      alpha: { from: 1, to: 0.25 },
      duration: prefersReducedMotion() ? 1 : 320,
      ease: 'Quad.Out',
    });

    const emitter =
      feedback.voice === 'low' ? this.lowParticles : this.highParticles;
    emitter.explode(
      feedback.grade === 'perfect' ? 10 : 5,
      feedback.x,
      feedback.y
    );
    this.performer.hit(feedback.voice, feedback.grade);

    if (prefersReducedMotion()) return;
    if (feedback.grade === 'perfect') {
      this.cameras.main.flash(55, 97, 255, 181, false);
    } else if (feedback.grade === 'miss') {
      this.cameras.main.shake(90, 0.004);
    }
  }

  private showListeningCue(): void {
    const compact = this.scale.width < 720 || this.scale.height < 650;
    this.tweens.killTweensOf(this.judgmentText);
    this.phaseText
      .setText('LISTEN NOW // WATCH THE PATTERN')
      .setColor(colorHex(COLORS.highlight));
    this.judgmentText
      .setText('LISTEN')
      .setFontSize(compact ? 42 : 54)
      .setColor(colorHex(COLORS.highlight))
      .setAlpha(1)
      .setScale(1);
    this.drawCueBackdrop(
      compact ? 190 : 230,
      compact ? 62 : 72,
      COLORS.highlight
    );
    this.setPadsReady(false);
    if (prefersReducedMotion()) return;
    this.tweens.add({
      targets: this.judgmentText,
      scale: 1.08,
      alpha: 0.72,
      duration: 520,
      ease: 'Sine.InOut',
      yoyo: true,
      repeat: -1,
    });
  }

  private showCountInBeat(beat: number, beatMs: number): void {
    const compact = this.scale.width < 720 || this.scale.height < 650;
    this.tweens.killTweensOf(this.judgmentText);
    this.phaseText
      .setText('GET READY // YOU PLAY AFTER 4')
      .setColor(colorHex(COLORS.highlight));
    this.judgmentText
      .setText(beat.toString())
      .setFontSize(compact ? 96 : 128)
      .setColor(colorHex(COLORS.highlight))
      .setAlpha(1)
      .setScale(prefersReducedMotion() ? 1 : 0.3);
    this.drawCueBackdrop(
      compact ? 124 : 154,
      compact ? 124 : 154,
      COLORS.highlight
    );
    this.setPadsReady(false);
    if (prefersReducedMotion()) return;
    this.tweens.add({
      targets: this.judgmentText,
      scale: 1.12,
      duration: Math.max(180, beatMs * 0.72),
      ease: 'Back.Out',
    });
  }

  private showPlayingCue(): void {
    const compact = this.scale.width < 720 || this.scale.height < 650;
    this.tweens.killTweensOf(this.judgmentText);
    this.phaseText
      .setText('YOUR TURN // PLAY NOW')
      .setColor(colorHex(COLORS.success));
    this.judgmentText
      .setText('PLAY NOW')
      .setFontSize(compact ? 42 : 56)
      .setColor(colorHex(COLORS.success))
      .setAlpha(1)
      .setScale(prefersReducedMotion() ? 1 : 0.55);
    this.drawCueBackdrop(compact ? 220 : 270, compact ? 62 : 76, COLORS.success);
    this.setPadsReady(true);
    if (prefersReducedMotion()) return;
    this.tweens.add({
      targets: this.judgmentText,
      scale: 1,
      duration: 220,
      ease: 'Back.Out',
      onComplete: () => {
        this.tweens.add({
          targets: this.judgmentText,
          alpha: 0.22,
          duration: 420,
          delay: 180,
          ease: 'Quad.Out',
        });
      },
    });
  }

  private setPadsReady(ready: boolean): void {
    if (!ready) {
      this.setPadPressed('low', false);
      this.setPadPressed('high', false);
    }
    [this.lowPad, this.highPad].forEach((pad) => {
      pad.container.setAlpha(ready ? 1 : 0.42);
      pad.label.setAlpha(ready ? 1 : 0.68);
    });
  }

  private drawCueBackdrop(
    width: number,
    height: number,
    accent: number
  ): void {
    this.cueBackdrop.clear();
    drawChamferedRect(
      this.cueBackdrop,
      width,
      height,
      COLORS.surface,
      accent,
      0.96,
      12
    );
  }

  private finishPhrase(): void {
    if (
      !this.pattern ||
      this.phase === 'judging' ||
      this.phase === 'complete'
    ) {
      return;
    }
    this.phase = 'judging';
    this.phaseText.setText('JUDGING // LOCKED');
    this.setPadsReady(false);
    this.logs.push({
      phraseIndex: this.phraseIndex,
      hits: [...this.phraseHits],
    });
    this.result = scorePhrase(
      this.pattern,
      this.phraseHits,
      this.result,
      this.options.mode !== 'daily'
    );
    this.updateHud();

    if (this.result.phrasePerfect) {
      this.drawCueBackdrop(360, 82, COLORS.success);
      this.judgmentText
        .setText('PHRASE PERFECT +250')
        .setColor(colorHex(COLORS.success))
        .setAlpha(1);
      this.performer.celebrate();
      this.confetti.explode(28, this.scale.width / 2, this.scale.height * 0.33);
    } else if (this.result.grades.some((grade) => grade === 'miss')) {
      this.drawCueBackdrop(330, 82, COLORS.danger);
      this.judgmentText
        .setText('KEEP THE GROOVE')
        .setColor(colorHex(COLORS.danger))
        .setAlpha(1);
      this.performer.miss();
      if (!prefersReducedMotion()) this.cameras.main.shake(120, 0.003);
    } else {
      this.drawCueBackdrop(290, 82, COLORS.highlight);
      this.judgmentText
        .setText('PHRASE CLEAR')
        .setColor(colorHex(COLORS.highlight))
        .setAlpha(1);
    }

    const runComplete =
      (this.options.mode === 'daily' && this.result.life <= 0) ||
      this.options.mode === 'demo' ||
      (this.options.mode === 'practice' &&
        this.phraseIndex + 1 >= PRACTICE_PHRASES);
    this.transitionTimer = this.time.delayedCall(
      prefersReducedMotion() ? 250 : 850,
      () => {
        this.transitionTimer = null;
        if (runComplete) void this.completeRun();
        else {
          this.phraseIndex += 1;
          this.startPhrase();
        }
      }
    );
  }

  private async completeRun(): Promise<void> {
    if (!this.result || this.ending) return;
    this.ending = true;
    this.phase = 'complete';
    this.timeline?.stop();
    this.audio.cancelScheduled();
    this.phaseText.setText('SESSION COMPLETE');
    const result = summarizeRun(this.result, this.logs.length);
    if (this.options.mode === 'daily') {
      this.judgmentText.setText('SUBMITTING SCORE').setAlpha(1);
      await appState.submitDaily(this.logs, result, this.options.genre);
    } else if (this.options.mode === 'practice') {
      appState.completePractice(result, this.options.genre);
    } else {
      appState.completeDemo(
        result,
        this.options.genre,
        this.options.demoIndex ?? 0
      );
    }
    endPlayJourney(result.score, appState.results?.submission?.accepted === true);
    this.scene.start('GameOver');
  }

  private createInterface(): void {
    const config = GENRES[this.options.genre];
    this.background = createStageBackground(
      this,
      this.scale.width,
      this.scale.height,
      config.accentColor
    ).setDepth(-20);
    this.stage = this.add.graphics().setDepth(-5);
    this.scoreText = this.add.text(0, 0, '000000', {
      fontFamily: FONT_DISPLAY,
      fontSize: '46px',
      fontStyle: '600',
      color: colorHex(COLORS.text),
      letterSpacing: 1.4,
      resolution: TEXT_RESOLUTION,
    });
    this.accuracyText = this.add.text(0, 0, 'SYNC 0%', {
      fontFamily: FONT_MONO,
      fontSize: '11px',
      color: colorHex(COLORS.text),
      resolution: TEXT_RESOLUTION,
    });
    this.phraseText = this.add.text(0, 0, '', {
      fontFamily: FONT_MONO,
      fontSize: '10px',
      color: colorHex(COLORS.muted),
      resolution: TEXT_RESOLUTION,
    });
    this.phaseBanner = this.add.graphics().setDepth(28);
    this.phaseText = this.add
      .text(0, 0, 'PREPARE', {
        fontFamily: FONT_MONO,
        fontSize: '12px',
        color: colorHex(config.accentColor),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(29);
    this.cueBackdrop = this.add.graphics().setDepth(29);
    this.judgmentText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_DISPLAY,
        fontSize: '38px',
        fontStyle: '600',
        color: colorHex(COLORS.success),
        letterSpacing: 1.5,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setStroke(colorHex(COLORS.ink), 8)
      .setDepth(30);
    this.lifeGraphics = this.add.graphics();
    this.lifeText = this.add
      .text(0, 0, 'LIFE // 70', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.success),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.helpText = this.add
      .text(0, 0, 'LOW  F / ←       HIGH  J / →', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.muted),
        letterSpacing: 0.8,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const placeholder = createPhrase(this.options.genre, 17, 0, 1, 1);
    this.wheels = new BeatWheels(this, placeholder);
    this.performer = new CrewPerformer(this, this.options.genre);
    this.lowPad = this.createPad('low');
    this.highPad = this.createPad('high');
    this.setPadsReady(false);

    if (this.options.mode === 'demo') {
      const demoIndex = this.options.demoIndex ?? 0;
      const isLast = demoIndex >= DEMO_CHALLENGES.length - 1;
      this.skipButton = createArcadeButton(
        this,
        0,
        0,
        isLast ? 'Finish Tour' : 'Skip Challenge',
        () => this.skipDemoChallenge(),
        {
          width: 190,
          height: 36,
          fontSize: 11,
          accent: COLORS.highlight,
          secondary: true,
        }
      );
      this.helpText.setVisible(false);
    }

    this.lowParticles = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 180, max: 360 },
        speed: { min: 80, max: 190 },
        angle: { min: 200, max: 340 },
        scale: { start: 1, end: 0 },
        tint: COLORS.cyan,
        maxParticles: 48,
      })
      .stop();
    this.highParticles = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 180, max: 360 },
        speed: { min: 80, max: 190 },
        angle: { min: 200, max: 340 },
        scale: { start: 1, end: 0 },
        tint: COLORS.magenta,
        maxParticles: 48,
      })
      .stop();
    this.confetti = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 500, max: 900 },
        speed: { min: 120, max: 260 },
        angle: { min: 205, max: 335 },
        gravityY: 240,
        scale: { start: 1.4, end: 0.3 },
        tint: [COLORS.cyan, COLORS.magenta, COLORS.highlight, COLORS.success],
        maxParticles: 72,
      })
      .stop();
  }

  private createPad(voice: DrumVoice): PadView {
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    const config = GENRES[this.options.genre];
    const instrument =
      voice === 'low' ? config.lowInstrument : config.highInstrument;
    const container = this.add.container(0, 0);
    const outer = this.add
      .circle(0, 0, 76, COLORS.surface, 0.98)
      .setStrokeStyle(3, accent, 0.9);
    const inner = this.add
      .circle(0, 0, 58, accent, 0.1)
      .setStrokeStyle(1, accent, 0.48);
    const pulse = this.add.circle(0, 0, 35, accent, 0.16);
    const label = this.add
      .text(0, 0, `${voice.toUpperCase()}\n${instrument.toUpperCase()}`, {
        fontFamily: FONT_UI,
        fontSize: '14px',
        fontStyle: '600',
        align: 'center',
        color: colorHex(accent),
        lineSpacing: 7,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    container.add([outer, inner, pulse, label]);
    container.setSize(152, 152);
    container.setInteractive(
      new Phaser.Geom.Circle(76, 76, 76),
      Phaser.Geom.Circle.Contains
    );
    if (container.input) container.input.cursor = 'pointer';
    container.on('pointerdown', () => {
      this.setPadPressed(voice, true);
      this.triggerHit(voice);
    });
    container.on('pointerup', () => this.setPadPressed(voice, false));
    container.on('pointerout', () => this.setPadPressed(voice, false));
    return { container, outer, inner, pulse, label };
  }

  private configureInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const lowKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
    ];
    const highKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    ];
    lowKeys.forEach((key) => {
      key.on('down', () => {
        if (this.lowPressed) return;
        this.setPadPressed('low', true);
        this.triggerHit('low');
      });
      key.on('up', () => this.setPadPressed('low', false));
    });
    highKeys.forEach((key) => {
      key.on('down', () => {
        if (this.highPressed) return;
        this.setPadPressed('high', true);
        this.triggerHit('high');
      });
      key.on('up', () => this.setPadPressed('high', false));
    });
  }

  private setPadPressed(voice: DrumVoice, pressed: boolean): void {
    if (pressed && this.phase !== 'respond') return;
    if (voice === 'low') this.lowPressed = pressed;
    else this.highPressed = pressed;
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    const glow = voice === 'low' ? this.lowGlow : this.highGlow;
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    pad.container.setScale(pressed ? 0.94 : 1);
    pad.inner.setFillStyle(accent, pressed ? 0.28 : 0.1);
    pad.pulse.setFillStyle(
      pressed ? COLORS.white : accent,
      pressed ? 0.82 : 0.16
    );
    if (glow) glow.outerStrength = pressed ? 2.8 : 1.3;
  }

  private configureFilters(): void {
    if (prefersReducedMotion() || this.game.renderer.type !== Phaser.WEBGL) {
      return;
    }
    this.lowPad.container.enableFilters();
    this.highPad.container.enableFilters();
    this.lowGlow =
      this.lowPad.container.filters?.external.addGlow(
        COLORS.cyan,
        1.3,
        0,
        0.65,
        false,
        5,
        6
      ) ?? null;
    this.highGlow =
      this.highPad.container.filters?.external.addGlow(
        COLORS.magenta,
        1.3,
        0,
        0.65,
        false,
        5,
        6
      ) ?? null;
    this.vignette = this.cameras.main.filters.internal.addVignette(
      0.5,
      0.5,
      0.72,
      0.08,
      COLORS.danger
    );
  }

  private phaseTransition(): void {
    if (prefersReducedMotion()) return;
    this.cameras.main.fadeIn(140, 7, 8, 18);
  }

  private updateHud(): void {
    const result = this.result;
    const score = result?.score ?? 0;
    this.scoreText.setText(score.toString().padStart(6, '0'));
    const graded = result ? result.perfect + result.good + result.miss : 0;
    const accuracy =
      !result || graded === 0
        ? 0
        : Math.round(((result.perfect + result.good * 0.6) / graded) * 100);
    this.accuracyText.setText(
      `SYNC ${accuracy}%  //  COMBO ${result?.combo ?? 0}`
    );
    const modeLabel =
      this.options.mode === 'demo'
        ? `DEMO ${(this.options.demoIndex ?? 0) + 1}/${DEMO_CHALLENGES.length}`
        : this.options.mode.toUpperCase();
    this.phraseText.setText(
      `PHRASE ${(this.phraseIndex + 1).toString().padStart(2, '0')}  //  ${this.pattern?.bpm ?? GENRES[this.options.genre].baseBpm} BPM  //  ${modeLabel}`
    );
    this.drawLife(result?.life ?? 70);
  }

  private drawLife(life: number): void {
    const { width, height } = this.scale;
    const compact = width < 720 || height < 650;
    const barWidth = Math.min(width * 0.32, 280);
    const y = compact ? 91 : 105;
    this.lifeGraphics.clear();
    this.lifeGraphics.setPosition(width / 2, y);
    drawChamferedRect(
      this.lifeGraphics,
      barWidth,
      14,
      COLORS.surface,
      life > 30 ? COLORS.success : COLORS.danger,
      0.95,
      4
    );
    this.lifeGraphics.fillStyle(life > 30 ? COLORS.success : COLORS.danger, 1);
    this.lifeGraphics.fillRect(
      -barWidth / 2 + 4,
      -3,
      Math.max(0, (barWidth - 8) * (life / 100)),
      6
    );
    this.lifeText
      .setPosition(width / 2, y - 18)
      .setText(
        this.options.mode !== 'daily'
          ? this.options.mode === 'demo'
            ? 'NO-FAIL DEMO'
            : 'NO-FAIL PRACTICE'
          : `LIFE // ${life}`
      )
      .setColor(colorHex(life > 30 ? COLORS.success : COLORS.danger));
    if (this.vignette) {
      this.vignette.strength = life < 40 ? 0.1 + (40 - life) / 90 : 0.06;
    }
  }

  private layout(): void {
    const { width, height } = this.scale;
    const compact = width < 720 || height < 650;
    this.cameras.resize(width, height);
    this.background?.destroy(true);
    this.background = createStageBackground(
      this,
      width,
      height,
      GENRES[this.options.genre].accentColor
    ).setDepth(-20);

    const safeX = compact ? 18 : 30;
    this.scoreText
      .setPosition(safeX, compact ? 24 : 28)
      .setFontSize(compact ? 34 : 46);
    this.accuracyText
      .setPosition(width - safeX, compact ? 31 : 37)
      .setOrigin(1, 0);
    this.phraseText
      .setPosition(width - safeX, compact ? 53 : 61)
      .setOrigin(1, 0);
    const phaseY = compact ? 128 : 145;
    const phaseBannerWidth = Math.min(width - 36, compact ? 330 : 410);
    this.phaseBanner.clear().setPosition(width / 2, phaseY);
    drawChamferedRect(
      this.phaseBanner,
      phaseBannerWidth,
      compact ? 30 : 34,
      COLORS.surface,
      GENRES[this.options.genre].accentColor,
      0.98,
      7
    );
    this.phaseText.setPosition(width / 2, phaseY);

    const stageWidth = Math.min(width - 28, 820);
    const stageHeight = Math.min(height * (compact ? 0.67 : 0.7), 570);
    const stageY = compact ? height * 0.58 : height * 0.59;
    this.stage.setPosition(width / 2, stageY);
    drawChamferedRect(
      this.stage,
      stageWidth,
      stageHeight,
      COLORS.surface,
      COLORS.muted,
      0.84,
      18
    );

    const wheelsTop = compact ? 150 : 168;
    const wheelsHeight = compact ? Math.min(118, height * 0.18) : 138;
    this.wheels.setArea(
      width / 2 - stageWidth * 0.43,
      wheelsTop,
      stageWidth * 0.86,
      wheelsHeight
    );
    const performerSize = Math.min(compact ? 150 : 190, width * 0.24);
    this.performer.sprite.setPosition(width / 2, stageY + stageHeight * 0.13);
    this.performer.setDisplaySize(performerSize);
    const cueY = Math.min(
      height - (compact ? 82 : 92),
      stageY + stageHeight * 0.45
    );
    this.cueBackdrop.setPosition(width / 2, cueY);
    this.judgmentText
      .setPosition(width / 2, cueY)
      .setFontSize(compact ? 30 : 38);

    const padRadius = Math.min(
      compact ? 62 : 76,
      width * 0.105,
      height * 0.105
    );
    const padGap = Math.min(stageWidth * 0.32, 260);
    const padY = stageY + stageHeight * 0.3;
    this.layoutPad(this.lowPad, width / 2 - padGap, padY, padRadius);
    this.layoutPad(this.highPad, width / 2 + padGap, padY, padRadius);
    this.helpText.setPosition(
      width / 2,
      Math.min(height - 18, stageY + stageHeight / 2 - 16)
    );
    this.skipButton?.setPosition(width / 2, height - 30);
    this.drawLife(this.result?.life ?? 70);
  }

  private skipDemoChallenge(): void {
    if (this.options.mode !== 'demo' || this.ending) return;
    this.ending = true;
    this.timeline?.stop();
    this.transitionTimer?.remove(false);
    this.audio.cancelScheduled();
    const nextIndex = (this.options.demoIndex ?? 0) + 1;
    if (nextIndex >= DEMO_CHALLENGES.length) {
      this.scene.start('MainMenu');
      return;
    }
    this.scene.start('Game', createDemoSession(nextIndex));
  }

  private layoutPad(pad: PadView, x: number, y: number, radius: number): void {
    pad.container.setPosition(x, y).setSize(radius * 2, radius * 2);
    pad.outer.setRadius(radius);
    pad.inner.setRadius(radius * 0.76);
    pad.pulse.setRadius(radius * 0.46);
    pad.label.setFontSize(Math.max(10, radius * 0.17));
    pad.container.input?.hitArea.setTo(radius, radius, radius);
  }

  private createParticleTexture(): void {
    if (this.textures.exists('tempo-spark')) return;
    const graphics = this.make.graphics({ x: 0, y: 0 });
    graphics.fillStyle(COLORS.white, 1);
    graphics.fillCircle(5, 5, 5);
    graphics.generateTexture('tempo-spark', 10, 10);
    graphics.destroy();
  }

  private handleVisibility(): void {
    if (document.hidden) {
      if (this.phase === 'complete') return;
      this.visibilityInterrupted = true;
      this.transitionTimer?.remove(false);
      this.transitionTimer = null;
      this.timeline?.pause();
      this.audio.cancelScheduled();
      this.phaseText.setText('PAUSED // RETURN TO RESTART PHRASE');
      this.setPadsReady(false);
      this.game.loop.setFPSLimit(15);
      return;
    }
    this.game.loop.setFPSLimit(0);
    if (!this.visibilityInterrupted || this.ending) return;
    this.visibilityInterrupted = false;
    this.timeline?.stop();
    this.transitionTimer?.remove(false);
    this.transitionTimer = null;
    this.time.delayedCall(180, () => this.startPhrase());
  }

  private shutdownGame(): void {
    this.scale.off('resize', this.layout, this);
    document.removeEventListener('visibilitychange', this.visibilityHandler);
    this.timeline?.stop();
    this.transitionTimer?.remove(false);
    this.transitionTimer = null;
    this.audio.cancelScheduled();
    this.wheels.destroy();
    this.performer.destroy();
    this.game.loop.setFPSLimit(30);
  }
}
