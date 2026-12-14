import * as Phaser from 'phaser';
import type {
  DrumVoice,
  HitEvent,
  HitGrade,
  PatternDefinition,
  PhraseLog,
  PhraseResult,
} from '../../shared/api';
import {
  CUSTOM_CHALLENGE_PHRASES,
  customGrooveToPattern,
} from '../../shared/customGroove';
import {
  DEMO_CHALLENGES,
  GENRES,
  GOOD_WINDOW_MS,
  createPhrase,
  expectedOffsetMs,
  getDailyConfig,
  getDemoChallenge,
  phraseDurationMs,
  scorePhrase,
  summarizeRun,
} from '../../shared/rhythm';
import { CalibrationOverlay } from '../CalibrationOverlay';
import { CrewPerformer } from '../CrewPerformer';
import { RhythmTrack } from '../RhythmTrack';
import { RhythmAudio } from '../audio/RhythmAudio';
import { formatOffsetMs } from '../audioCalibration';
import {
  type PhrasePhase,
  type TimingHint,
  evaluateLiveHit,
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
  type StageBackgroundHandle,
  colorHex,
  createArcadeButton,
  createReactiveStageBackground,
  drawChamferedRect,
  prefersReducedMotion,
} from '../theme';

type PadView = {
  container: Phaser.GameObjects.Container;
  outer: Phaser.GameObjects.Arc;
  inner: Phaser.GameObjects.Arc;
  core: Phaser.GameObjects.Arc;
  telegraphRing: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  keyBadge: Phaser.GameObjects.Text;
};

const PRACTICE_PHRASES = 8;
const POOL_SIZE = 8;
const EQ_BAR_COUNT = 12;

export class Game extends Phaser.Scene {
  private options: SessionOptions = {
    mode: 'daily',
    genre: 'reggae',
    tier: 1,
    tempoScale: 1,
  };
  private phase: PhrasePhase = 'countIn';
  private phraseIndex = 0;
  private perfectPhrases = 0;
  private pattern: PatternDefinition | null = null;
  private phraseHits: HitEvent[] = [];
  private matchedLiveIndices = new Set<number>();
  private liveCombo = 0;
  private lastMilestoneTier = 0;
  private logs: PhraseLog[] = [];
  private result: PhraseResult | undefined;
  private responseStartAudio = 0;
  private displayStartAudio = 0;
  private displayDurationSeconds = 1;
  private lastBeatIndex = -1;
  private displayedLife = 70;
  private targetLife = 70;

  private timeline: Phaser.Time.Timeline | null = null;
  private transitionTimer: Phaser.Time.TimerEvent | null = null;
  private audio!: RhythmAudio;
  private track!: RhythmTrack;
  private performer!: CrewPerformer;
  private bgHandle!: StageBackgroundHandle;

  // Stage & HUD
  private stageFrame!: Phaser.GameObjects.Graphics;
  private eqGraphics!: Phaser.GameObjects.Graphics;
  private eqHeights: number[] = Array(EQ_BAR_COUNT).fill(0.15);
  private lowLifeBorder!: Phaser.GameObjects.Rectangle;
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private flowBadge!: Phaser.GameObjects.Text;
  private accuracyText!: Phaser.GameObjects.Text;
  private phraseText!: Phaser.GameObjects.Text;
  private rivalText!: Phaser.GameObjects.Text;
  private phaseBanner!: Phaser.GameObjects.Graphics;
  private phaseText!: Phaser.GameObjects.Text;
  private cueBackdrop!: Phaser.GameObjects.Graphics;
  private cueText!: Phaser.GameObjects.Text;
  private lifeGraphics!: Phaser.GameObjects.Graphics;
  private lifeText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private pauseChip!: Phaser.GameObjects.Container;
  private skipButton: Phaser.GameObjects.Container | null = null;

  // Pads & ergonomic touch zones
  private lowPad!: PadView;
  private highPad!: PadView;
  private lowTouchZone!: Phaser.GameObjects.Zone;
  private highTouchZone!: Phaser.GameObjects.Zone;

  // Pooled effects (zero allocations during gameplay)
  private shockwavePool: Phaser.GameObjects.Arc[] = [];
  private shockwaveCursor = 0;
  private calloutPool: Phaser.GameObjects.Text[] = [];
  private calloutCursor = 0;
  private lowParticles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private highParticles!: Phaser.GameObjects.Particles.ParticleEmitter;
  private confetti!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Pause modal
  private paused = false;
  private pauseOverlay: Phaser.GameObjects.Container | null = null;
  private calibrationOverlay: CalibrationOverlay | null = null;

  // Input state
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
    this.perfectPhrases = 0;
    this.pattern = null;
    this.phraseHits = [];
    this.matchedLiveIndices.clear();
    this.liveCombo = 0;
    this.lastMilestoneTier = 0;
    this.logs = [];
    this.result = undefined;
    this.displayedLife = 70;
    this.targetLife = 70;
    this.paused = false;
    this.ending = false;
  }

  create(): void {
    this.game.loop.setFPSLimit(0);
    this.input.addPointer(2);
    this.audio = new RhythmAudio(this, appState.settings.soundEnabled);
    this.createParticleTexture();
    this.createInterface();
    this.createPools();
    this.configureInput();
    this.layout();

    this.scale.on('resize', this.layout, this);
    document.addEventListener('visibilitychange', this.visibilityHandler);
    this.events.once('shutdown', () => this.shutdownGame());
    void this.beginRun();
  }

  override update(_time: number, delta: number): void {
    if (this.paused || this.ending) return;

    // Smoothly animate life bar toward target
    if (Math.abs(this.displayedLife - this.targetLife) > 0.2) {
      const step = Math.min(1, delta / 140);
      this.displayedLife += (this.targetLife - this.displayedLife) * step;
      this.drawLifeBar(this.displayedLife);
    }

    // Decay equalizer bars smoothly
    if (!prefersReducedMotion()) {
      let anyActive = false;
      for (let i = 0; i < this.eqHeights.length; i += 1) {
        const current = this.eqHeights[i] ?? 0.12;
        const next = Math.max(0.12, current - delta * 0.0022);
        this.eqHeights[i] = next;
        if (next > 0.13) anyActive = true;
      }
      if (anyActive) this.drawEqualizer();
    }

    if (!this.pattern) return;
    if (this.phase !== 'demonstrate' && this.phase !== 'respond') return;

    const offsetSec = appState.settings.audioOffsetMs / 1000;
    const elapsed = this.audio.now - offsetSec - this.displayStartAudio;
    const progress = elapsed / this.displayDurationSeconds;
    this.track.setProgress(progress);

    // Beat pulse tracking
    const currentBeat = Math.floor(progress * this.pattern.beats);
    if (currentBeat !== this.lastBeatIndex && currentBeat >= 0) {
      this.lastBeatIndex = currentBeat;
      const isDownbeat = currentBeat % 4 === 0;
      this.bgHandle.pulse(isDownbeat ? 1.2 : 0.7);
      this.performer.pulseBeat(isDownbeat);
      this.kickEqualizer(isDownbeat ? 0.75 : 0.48);
    }

    // During respond phase, mark missed notes as they pass the late window
    if (this.phase === 'respond') {
      const elapsedMs = elapsed * 1000;
      this.pattern.events.forEach((event, index) => {
        if (this.matchedLiveIndices.has(index)) return;
        const expected = expectedOffsetMs(this.pattern!, event);
        if (elapsedMs > expected + GOOD_WINDOW_MS + 15) {
          this.matchedLiveIndices.add(index);
          this.track.markNodeGrade(event.step, event.voice, 'miss');
          this.liveCombo = 0;
          this.updateComboVisuals();
        }
      });
    }
  }

  private async beginRun(): Promise<void> {
    this.phaseText.setText('SYNCING STAGE // PREPARE');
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
      this.track.setAccent(GENRES[started.daily.genre].accentColor);
    } else if (this.options.mode === 'custom' && started?.customChallenge) {
      this.options = {
        ...this.options,
        genre: started.customChallenge.genre,
        customGroove: started.customChallenge,
      };
      this.performer.setGenre(started.customChallenge.genre);
      this.track.setAccent(GENRES[started.customChallenge.genre].accentColor);
    }
    if (!this.scene.isActive()) return;
    this.startPhrase();
  }

  private startPhrase(): void {
    if (this.ending || this.paused) return;
    this.transitionTimer?.remove(false);
    this.transitionTimer = null;
    this.timeline?.stop();
    this.audio.cancelScheduled();
    this.phraseHits = [];
    this.matchedLiveIndices.clear();
    this.lastBeatIndex = -1;

    const daily =
      appState.startRun?.daily ?? appState.bootstrap?.daily ?? getDailyConfig();
    const demoChallenge = getDemoChallenge(this.options.demoIndex ?? 0);
    const seed =
      this.options.mode === 'daily' || this.options.mode === 'ghost'
        ? daily.seed
        : this.options.mode === 'demo'
          ? demoChallenge.seed
          : 17;
    const usesDailyProgression =
      this.options.mode === 'daily' || this.options.mode === 'ghost';
    this.pattern =
      this.options.mode === 'custom' && this.options.customGroove
        ? customGrooveToPattern(
            this.options.customGroove,
            `custom-${this.phraseIndex}`
          )
        : createPhrase(
            this.options.genre,
            seed,
            this.phraseIndex,
            usesDailyProgression ? undefined : this.options.tier,
            this.options.tempoScale
          );
    this.track.setPattern(this.pattern);
    this.updateHud();

    const beatMs = 60_000 / this.pattern.bpm;
    const countInBeats = 4;
    const countInMs = beatMs * countInBeats;
    const demonstrateMs = phraseDurationMs(this.pattern);
    const responseMs = demonstrateMs;
    const audioLeadMs = 90;
    const demonstrationStart = this.audio.now + audioLeadMs / 1000;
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
          this.track.setMode('listen');
          this.showListeningCue();
          this.displayStartAudio = demonstrationStart;
          this.displayDurationSeconds = demonstrateMs / 1000;
        },
      },
      {
        at: audioLeadMs + demonstrateMs,
        run: () => {
          this.phase = 'countIn';
          this.track.setMode('idle');
          this.track.setProgress(0);
          this.showCountInBeat(1, beatMs);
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
          this.lastBeatIndex = -1;
          this.track.setMode('play');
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
          GOOD_WINDOW_MS +
          30,
        run: () => this.finishPhrase(),
      },
    ];

    // Sync crew demonstration + pad preview flashes during LISTEN
    this.pattern.events.forEach((event) => {
      const eventMs = (event.step / this.pattern!.subdivision) * beatMs;
      events.push({
        at: audioLeadMs + eventMs,
        run: () => {
          this.performer.demonstrate(event.voice);
          this.flashPadPreview(event.voice);
          this.kickEqualizer(0.85);
        },
      });
      // Telegraph ring on pads 140ms before expected hit during PLAY
      const telegraphAt =
        audioLeadMs + demonstrateMs + countInMs + Math.max(0, eventMs - 140);
      events.push({
        at: telegraphAt,
        run: () => this.telegraphPad(event.voice),
      });
    });

    if (this.options.mode === 'ghost' && this.options.ghost) {
      const ghostPhrase = this.options.ghost.logs.find(
        (log) => log.phraseIndex === this.phraseIndex
      );
      ghostPhrase?.hits.forEach((hit) => {
        if (hit.offsetMs < -120 || hit.offsetMs > responseMs + GOOD_WINDOW_MS) {
          return;
        }
        events.push({
          at: Math.max(
            0,
            audioLeadMs + demonstrateMs + countInMs + hit.offsetMs
          ),
          run: () => this.flashGhostPad(hit.voice),
        });
      });
    }

    this.timeline = this.add.timeline(events);
    this.timeline.play();
  }

  private triggerHit(voice: DrumVoice): void {
    if (this.paused || this.phase !== 'respond' || !this.pattern) return;
    const rawOffsetMs =
      (this.audio.now - this.responseStartAudio) * 1000 -
      appState.settings.audioOffsetMs;
    const hit: HitEvent = {
      voice,
      offsetMs: rawOffsetMs,
    };
    this.phraseHits.push(hit);
    this.audio.playVoice(voice, this.pattern.genre);

    const evaluation = evaluateLiveHit(
      this.pattern,
      hit,
      this.matchedLiveIndices
    );
    if (evaluation.matchedIndex >= 0) {
      this.matchedLiveIndices.add(evaluation.matchedIndex);
      this.track.markNodeGrade(evaluation.step, voice, evaluation.grade);
    }

    if (evaluation.grade === 'miss') {
      this.liveCombo = 0;
      this.lastMilestoneTier = 0;
      this.audio.playMissThud();
    } else {
      this.liveCombo += 1;
      const milestoneTier = Math.floor(this.liveCombo / 10);
      if (milestoneTier > this.lastMilestoneTier) {
        this.lastMilestoneTier = milestoneTier;
        this.audio.playComboMilestone(milestoneTier);
      }
    }

    this.updateComboVisuals();
    this.kickEqualizer(evaluation.grade === 'perfect' ? 1 : 0.65);

    const pad = voice === 'low' ? this.lowPad : this.highPad;
    this.spawnHitEffects(
      voice,
      evaluation.grade,
      evaluation.timingHint,
      pad.container.x,
      pad.container.y
    );
    this.performer.hit(voice, evaluation.grade);
  }

  private spawnHitEffects(
    voice: DrumVoice,
    grade: HitGrade,
    timingHint: TimingHint,
    x: number,
    y: number
  ): void {
    const color =
      grade === 'perfect'
        ? COLORS.success
        : grade === 'good'
          ? COLORS.highlight
          : COLORS.danger;

    // Pooled floating judgment callout above tapped pad
    const callout = this.calloutPool[this.calloutCursor];
    this.calloutCursor = (this.calloutCursor + 1) % this.calloutPool.length;
    if (callout) {
      const label =
        grade === 'perfect'
          ? 'PERFECT'
          : grade === 'good'
            ? timingHint
              ? `GOOD · ${timingHint}`
              : 'GOOD'
            : 'MISS';
      this.tweens.killTweensOf(callout);
      callout
        .setText(label)
        .setColor(colorHex(color))
        .setPosition(x, y - 58)
        .setAlpha(1)
        .setScale(prefersReducedMotion() ? 1 : 1.18)
        .setVisible(true);
      this.tweens.add({
        targets: callout,
        y: y - (prefersReducedMotion() ? 58 : 96),
        scale: 1,
        alpha: 0,
        duration: prefersReducedMotion() ? 220 : 420,
        ease: 'Quad.Out',
        onComplete: () => callout.setVisible(false),
      });
    }

    // Pooled expanding shockwave ring on the pad
    if (!prefersReducedMotion()) {
      const ring = this.shockwavePool[this.shockwaveCursor];
      this.shockwaveCursor =
        (this.shockwaveCursor + 1) % this.shockwavePool.length;
      if (ring) {
        const ringColor =
          grade === 'miss'
            ? COLORS.danger
            : voice === 'low'
              ? COLORS.cyan
              : COLORS.magenta;
        this.tweens.killTweensOf(ring);
        ring
          .setPosition(x, y)
          .setStrokeStyle(grade === 'perfect' ? 4 : 2.5, ringColor, 0.92)
          .setScale(0.75)
          .setAlpha(0.95)
          .setVisible(true);
        this.tweens.add({
          targets: ring,
          scale: grade === 'perfect' ? 1.55 : 1.25,
          alpha: 0,
          duration: 240,
          ease: 'Quad.Out',
          onComplete: () => ring.setVisible(false),
        });
      }
    }

    // Directional sparks
    if (grade !== 'miss') {
      const emitter = voice === 'low' ? this.lowParticles : this.highParticles;
      emitter.explode(grade === 'perfect' ? 12 : 5, x, y);
    } else if (!prefersReducedMotion()) {
      this.cameras.main.shake(75, 0.003);
    }
  }

  private updateComboVisuals(): void {
    const flowTier = this.liveCombo >= 20 ? 2 : this.liveCombo >= 10 ? 1 : 0;
    this.performer.setFlowTier(flowTier);

    if (this.liveCombo >= 2) {
      const comboColor =
        flowTier === 2
          ? COLORS.magenta
          : flowTier === 1
            ? COLORS.highlight
            : COLORS.cyan;
      this.comboText
        .setVisible(true)
        .setText(`${this.liveCombo}×`)
        .setColor(colorHex(comboColor));
      if (!prefersReducedMotion()) {
        this.tweens.killTweensOf(this.comboText);
        this.comboText.setScale(1.22);
        this.tweens.add({
          targets: this.comboText,
          scale: 1,
          duration: 120,
          ease: 'Quad.Out',
        });
      }
    } else {
      this.comboText.setVisible(false);
    }

    if (flowTier === 2) {
      this.flowBadge
        .setVisible(true)
        .setText('⚡ HYPER JAM')
        .setColor(colorHex(COLORS.magenta));
    } else if (flowTier === 1) {
      this.flowBadge
        .setVisible(true)
        .setText('✦ GROOVE FLOW')
        .setColor(colorHex(COLORS.highlight));
    } else {
      this.flowBadge.setVisible(false);
    }
  }

  private flashPadPreview(voice: DrumVoice): void {
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    pad.inner.setFillStyle(accent, 0.42);
    pad.core.setFillStyle(COLORS.white, 0.72);
    this.time.delayedCall(120, () => {
      if (this.phase === 'demonstrate') {
        pad.inner.setFillStyle(accent, 0.12);
        pad.core.setFillStyle(accent, 0.16);
      }
    });
  }

  private flashGhostPad(voice: DrumVoice): void {
    if (this.phase !== 'respond' || prefersReducedMotion()) return;
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    this.tweens.killTweensOf(pad.outer);
    pad.outer.setStrokeStyle(3, COLORS.highlight, 1);
    this.time.delayedCall(110, () => {
      const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
      pad.outer.setStrokeStyle(3, accent, 0.95);
    });
  }

  private telegraphPad(voice: DrumVoice): void {
    if (this.phase !== 'respond' || prefersReducedMotion()) return;
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    this.tweens.killTweensOf(pad.telegraphRing);
    pad.telegraphRing.setScale(1.36).setAlpha(0.75).setVisible(true);
    this.tweens.add({
      targets: pad.telegraphRing,
      scale: 0.98,
      alpha: 0,
      duration: 150,
      ease: 'Quad.In',
      onComplete: () => pad.telegraphRing.setVisible(false),
    });
  }

  private showListeningCue(): void {
    const compact = this.scale.width < 700 || this.scale.height < 640;
    this.tweens.killTweensOf(this.cueText);
    this.phaseText
      .setText('LISTEN // WATCH THE CREW')
      .setColor(colorHex(COLORS.highlight));
    this.cueText
      .setText('LISTEN')
      .setFontSize(compact ? 34 : 44)
      .setColor(colorHex(COLORS.highlight))
      .setAlpha(1)
      .setScale(1);
    this.drawCueBackdrop(compact ? 156 : 192, compact ? 48 : 56, COLORS.highlight);
    this.setPadsReady(false);
  }

  private showCountInBeat(beat: number, beatMs: number): void {
    const compact = this.scale.width < 700 || this.scale.height < 640;
    this.tweens.killTweensOf(this.cueText);
    this.phaseText
      .setText('GET READY // PLAY ON 1')
      .setColor(colorHex(COLORS.highlight));
    this.cueText
      .setText(beat.toString())
      .setFontSize(compact ? 64 : 84)
      .setColor(colorHex(beat === 4 ? COLORS.success : COLORS.highlight))
      .setAlpha(1)
      .setScale(prefersReducedMotion() ? 1 : 0.45);
    this.drawCueBackdrop(
      compact ? 88 : 104,
      compact ? 88 : 104,
      beat === 4 ? COLORS.success : COLORS.highlight
    );
    this.setPadsReady(false);
    this.bgHandle.pulse(beat === 4 ? 1.3 : 0.8);
    this.kickEqualizer(beat === 4 ? 0.9 : 0.55);
    if (prefersReducedMotion()) return;
    this.tweens.add({
      targets: this.cueText,
      scale: 1.08,
      duration: Math.max(150, beatMs * 0.65),
      ease: 'Back.Out',
    });
  }

  private showPlayingCue(): void {
    const compact = this.scale.width < 700 || this.scale.height < 640;
    this.tweens.killTweensOf(this.cueText);
    this.phaseText
      .setText('YOUR TURN // LOCK THE GROOVE')
      .setColor(colorHex(COLORS.success));
    this.cueText
      .setText('GO!')
      .setFontSize(compact ? 42 : 52)
      .setColor(colorHex(COLORS.success))
      .setAlpha(1)
      .setScale(prefersReducedMotion() ? 1 : 0.65);
    this.drawCueBackdrop(compact ? 140 : 168, compact ? 52 : 60, COLORS.success);
    this.setPadsReady(true);
    if (prefersReducedMotion()) {
      this.time.delayedCall(350, () => {
        if (this.phase === 'respond') {
          this.cueText.setAlpha(0);
          this.cueBackdrop.clear();
        }
      });
      return;
    }
    this.tweens.add({
      targets: this.cueText,
      scale: 1.05,
      duration: 180,
      ease: 'Back.Out',
      onComplete: () => {
        this.tweens.add({
          targets: this.cueText,
          alpha: 0,
          duration: 300,
          delay: 140,
          ease: 'Quad.Out',
          onComplete: () => {
            if (this.phase === 'respond') this.cueBackdrop.clear();
          },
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
      pad.container.setAlpha(ready ? 1 : 0.48);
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
      0.94,
      10,
      1.8,
      0.9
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
    this.track.setMode('idle');
    this.phaseText.setText('PHRASE COMPLETE');
    this.setPadsReady(false);
    this.logs.push({
      phraseIndex: this.phraseIndex,
      hits: [...this.phraseHits],
    });
    const isRankedCustom =
      this.options.mode === 'custom' && this.options.customRanked === true;
    const isLifeMode =
      this.options.mode === 'daily' ||
      this.options.mode === 'ghost' ||
      isRankedCustom;
    this.result = scorePhrase(
      this.pattern,
      this.phraseHits,
      this.result,
      !isLifeMode
    );
    this.liveCombo = this.result.combo;
    this.updateComboVisuals();
    this.updateHud();

    const compact = this.scale.width < 700 || this.scale.height < 640;
    this.tweens.killTweensOf(this.cueText);
    this.cueText.setFontSize(compact ? 30 : 38).setAlpha(1).setScale(1);

    if (this.result.phrasePerfect) {
      this.perfectPhrases += 1;
      this.drawCueBackdrop(compact ? 290 : 350, 62, COLORS.success);
      this.cueText
        .setText('PHRASE PERFECT  +250')
        .setColor(colorHex(COLORS.success));
      this.audio.playPhrasePerfect(this.options.genre);
      this.performer.celebrate();
      this.confetti.explode(30, this.scale.width / 2, this.scale.height * 0.36);
    } else if (this.result.grades.some((grade) => grade === 'miss')) {
      this.drawCueBackdrop(compact ? 250 : 300, 62, COLORS.danger);
      this.cueText
        .setText('KEEP THE GROOVE')
        .setColor(colorHex(COLORS.danger));
      this.performer.miss();
      if (!prefersReducedMotion()) this.cameras.main.shake(100, 0.0028);
    } else {
      this.drawCueBackdrop(compact ? 230 : 280, 62, COLORS.highlight);
      this.cueText
        .setText('PHRASE CLEAR!')
        .setColor(colorHex(COLORS.highlight));
    }

    const runComplete =
      (isLifeMode && this.result.life <= 0) ||
      this.options.mode === 'demo' ||
      (this.options.mode === 'custom' &&
        this.phraseIndex + 1 >= CUSTOM_CHALLENGE_PHRASES) ||
      (this.options.mode === 'practice' &&
        this.phraseIndex + 1 >= PRACTICE_PHRASES);

    this.transitionTimer = this.time.delayedCall(
      prefersReducedMotion() ? 260 : 820,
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
    if (
      this.options.mode === 'daily' ||
      (this.options.mode === 'custom' && this.options.customRanked === true)
    ) {
      this.cueText.setText('SUBMITTING SCORE…').setAlpha(1);
      await appState.submitDaily(
        this.logs,
        result,
        this.options.genre,
        this.perfectPhrases
      );
    } else if (this.options.mode === 'ghost' && this.options.ghost) {
      appState.completeGhost(
        result,
        this.options.genre,
        this.options.ghost,
        this.perfectPhrases
      );
    } else if (this.options.mode === 'custom' && this.options.customGroove) {
      appState.completeCustomPlaytest(
        result,
        this.options.genre,
        this.options.customGroove,
        this.perfectPhrases
      );
    } else if (this.options.mode === 'practice') {
      appState.completePractice(result, this.options.genre, this.perfectPhrases);
    } else {
      appState.completeDemo(
        result,
        this.options.genre,
        this.options.demoIndex ?? 0,
        this.perfectPhrases
      );
    }
    endPlayJourney(result.score, appState.results?.submission?.accepted === true);
    this.scene.start('GameOver');
  }

  private createInterface(): void {
    const config = GENRES[this.options.genre];
    this.bgHandle = createReactiveStageBackground(
      this,
      this.scale.width,
      this.scale.height,
      config.accentColor
    );
    this.bgHandle.container.setDepth(-20);

    this.lowLifeBorder = this.add
      .rectangle(0, 0, 100, 100, COLORS.danger, 0)
      .setStrokeStyle(4, COLORS.danger, 0)
      .setDepth(40);

    this.stageFrame = this.add.graphics().setDepth(-5);
    this.eqGraphics = this.add.graphics().setDepth(2);

    this.scoreText = this.add
      .text(0, 0, '000000', {
        fontFamily: FONT_DISPLAY,
        fontSize: '44px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setDepth(20);

    this.rivalText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.highlight),
        resolution: TEXT_RESOLUTION,
      })
      .setDepth(20);

    this.accuracyText = this.add
      .text(0, 0, 'SYNC 100%', {
        fontFamily: FONT_MONO,
        fontSize: '11px',
        color: colorHex(COLORS.text),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0)
      .setDepth(20);

    this.phraseText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.muted),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0)
      .setDepth(20);

    this.comboText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_DISPLAY,
        fontSize: '46px',
        fontStyle: '600',
        color: colorHex(COLORS.cyan),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(24)
      .setVisible(false);

    this.flowBadge = this.add
      .text(0, 0, '', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: colorHex(COLORS.highlight),
        letterSpacing: 1.6,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(24)
      .setVisible(false);

    this.phaseBanner = this.add.graphics().setDepth(26);
    this.phaseText = this.add
      .text(0, 0, 'PREPARE', {
        fontFamily: FONT_MONO,
        fontSize: '11px',
        color: colorHex(config.accentColor),
        letterSpacing: 1.4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(27);

    this.cueBackdrop = this.add.graphics().setDepth(28);
    this.cueText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_DISPLAY,
        fontSize: '42px',
        fontStyle: '600',
        color: colorHex(COLORS.success),
        letterSpacing: 1.5,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(29);

    this.lifeGraphics = this.add.graphics().setDepth(20);
    this.lifeText = this.add
      .text(0, 0, 'LIFE // 70', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.success),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.helpText = this.add
      .text(0, 0, 'LOW: F / D / ←     •     HIGH: J / K / →     •     PAUSE: ESC', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.muted),
        letterSpacing: 0.8,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5)
      .setDepth(20);

    // Pause button chip
    this.pauseChip = this.add.container(0, 0).setDepth(32);
    const pauseBg = this.add.graphics();
    drawChamferedRect(pauseBg, 40, 34, COLORS.surface, COLORS.muted, 0.92, 6, 1.2, 0.65);
    const pauseLbl = this.add
      .text(0, 0, '❚❚', {
        fontFamily: FONT_MONO,
        fontSize: '12px',
        color: colorHex(COLORS.text),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.pauseChip.add([pauseBg, pauseLbl]);
    this.pauseChip.setSize(40, 34);
    this.pauseChip.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, 40, 34),
      Phaser.Geom.Rectangle.Contains
    );
    if (this.pauseChip.input) this.pauseChip.input.cursor = 'pointer';
    this.pauseChip.on('pointerup', () => this.togglePause());

    const placeholder = createPhrase(this.options.genre, 17, 0, 1, 1);
    this.track = new RhythmTrack(this, placeholder, config.accentColor);
    this.performer = new CrewPerformer(this, this.options.genre);

    // Ergonomic full-half touch zones beneath the pads so thumbs never miss!
    this.lowTouchZone = this.add
      .zone(0, 0, 100, 100)
      .setDepth(14)
      .setInteractive({ useHandCursor: true });
    this.highTouchZone = this.add
      .zone(0, 0, 100, 100)
      .setDepth(14)
      .setInteractive({ useHandCursor: true });

    this.lowTouchZone.on('pointerdown', () => {
      this.setPadPressed('low', true);
      this.triggerHit('low');
    });
    this.lowTouchZone.on('pointerup', () => this.setPadPressed('low', false));
    this.lowTouchZone.on('pointerout', () => this.setPadPressed('low', false));

    this.highTouchZone.on('pointerdown', () => {
      this.setPadPressed('high', true);
      this.triggerHit('high');
    });
    this.highTouchZone.on('pointerup', () => this.setPadPressed('high', false));
    this.highTouchZone.on('pointerout', () => this.setPadPressed('high', false));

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
          height: 44,
          fontSize: 11,
          accent: COLORS.highlight,
          secondary: true,
        }
      ).setDepth(32);
      this.helpText.setVisible(false);
    }

    this.lowParticles = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 170, max: 340 },
        speed: { min: 90, max: 210 },
        angle: { min: 195, max: 345 },
        scale: { start: 1.1, end: 0 },
        tint: [COLORS.cyan, COLORS.white],
        maxParticles: 48,
      })
      .setDepth(30)
      .stop();

    this.highParticles = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 170, max: 340 },
        speed: { min: 90, max: 210 },
        angle: { min: 195, max: 345 },
        scale: { start: 1.1, end: 0 },
        tint: [COLORS.magenta, COLORS.white],
        maxParticles: 48,
      })
      .setDepth(30)
      .stop();

    this.confetti = this.add
      .particles(0, 0, 'tempo-spark', {
        frequency: -1,
        lifespan: { min: 480, max: 880 },
        speed: { min: 120, max: 260 },
        angle: { min: 200, max: 340 },
        gravityY: 250,
        scale: { start: 1.4, end: 0.25 },
        tint: [COLORS.cyan, COLORS.magenta, COLORS.highlight, COLORS.success],
        maxParticles: 72,
      })
      .setDepth(35)
      .stop();
  }

  private createPools(): void {
    this.shockwavePool = [];
    this.calloutPool = [];
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const ring = this.add
        .circle(0, 0, 72, COLORS.white, 0)
        .setStrokeStyle(3, COLORS.cyan, 1)
        .setDepth(22)
        .setVisible(false);
      this.shockwavePool.push(ring);

      const callout = this.add
        .text(0, 0, '', {
          fontFamily: FONT_DISPLAY,
          fontSize: '28px',
          fontStyle: '600',
          color: colorHex(COLORS.success),
          letterSpacing: 1.2,
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5)
        .setDepth(31)
        .setVisible(false);
      this.calloutPool.push(callout);
    }
  }

  private createPad(voice: DrumVoice): PadView {
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    const config = GENRES[this.options.genre];
    const instrument =
      voice === 'low' ? config.lowInstrument : config.highInstrument;
    const container = this.add.container(0, 0).setDepth(16);
    const telegraphRing = this.add
      .circle(0, 0, 76, accent, 0)
      .setStrokeStyle(3, COLORS.white, 0.85)
      .setVisible(false);
    const outer = this.add
      .circle(0, 0, 74, COLORS.surface, 0.96)
      .setStrokeStyle(3, accent, 0.95);
    const inner = this.add
      .circle(0, 0, 56, accent, 0.12)
      .setStrokeStyle(1.5, accent, 0.55);
    const core = this.add.circle(0, 0, 32, accent, 0.18);
    const label = this.add
      .text(0, -4, `${voice.toUpperCase()}\n${instrument.toUpperCase()}`, {
        fontFamily: FONT_UI,
        fontSize: '14px',
        fontStyle: '600',
        align: 'center',
        color: colorHex(accent),
        lineSpacing: 4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    const keyBadge = this.add
      .text(0, 34, voice === 'low' ? 'F / ←' : 'J / →', {
        fontFamily: FONT_MONO,
        fontSize: '9px',
        color: colorHex(COLORS.muted),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    container.add([telegraphRing, outer, inner, core, label, keyBadge]);
    return { container, outer, inner, core, telegraphRing, label, keyBadge };
  }

  private configureInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const lowKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
    ];
    const highKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.J),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.K),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.L),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    ];
    const pauseKeys = [
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
      keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P),
    ];

    lowKeys.forEach((key) => {
      key.on('down', () => {
        if (this.lowPressed || this.paused) return;
        this.setPadPressed('low', true);
        this.triggerHit('low');
      });
      key.on('up', () => this.setPadPressed('low', false));
    });

    highKeys.forEach((key) => {
      key.on('down', () => {
        if (this.highPressed || this.paused) return;
        this.setPadPressed('high', true);
        this.triggerHit('high');
      });
      key.on('up', () => this.setPadPressed('high', false));
    });

    pauseKeys.forEach((key) => {
      key.on('down', () => this.togglePause());
    });
  }

  private setPadPressed(voice: DrumVoice, pressed: boolean): void {
    if (pressed && (this.phase !== 'respond' || this.paused)) return;
    if (voice === 'low') this.lowPressed = pressed;
    else this.highPressed = pressed;
    const pad = voice === 'low' ? this.lowPad : this.highPad;
    const accent = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    pad.container.setScale(pressed ? 0.93 : 1);
    pad.inner.setFillStyle(accent, pressed ? 0.34 : 0.12);
    pad.core.setFillStyle(
      pressed ? COLORS.white : accent,
      pressed ? 0.85 : 0.18
    );
  }

  private togglePause(): void {
    if (this.ending || this.phase === 'complete') return;
    if (this.paused) {
      this.resumeFromPause();
    } else {
      this.enterPause();
    }
  }

  private enterPause(): void {
    this.paused = true;
    this.timeline?.pause();
    this.transitionTimer?.remove(false);
    this.transitionTimer = null;
    this.audio.cancelScheduled();
    this.setPadsReady(false);
    this.renderPauseOverlay();
  }

  private resumeFromPause(): void {
    this.paused = false;
    this.calibrationOverlay?.destroy();
    this.calibrationOverlay = null;
    this.pauseOverlay?.destroy(true);
    this.pauseOverlay = null;
    this.timeline?.stop();
    this.time.delayedCall(120, () => {
      if (!this.paused && !this.ending) this.startPhrase();
    });
  }

  private renderPauseOverlay(): void {
    this.pauseOverlay?.destroy(true);
    const { width, height } = this.scale;
    const compact = width < 640;
    this.pauseOverlay = this.add.container(0, 0).setDepth(60);

    const dimmer = this.add
      .rectangle(width / 2, height / 2, width, height, COLORS.background, 0.84)
      .setInteractive();

    const panelW = Math.min(width - 36, 400);
    const panelH = 396;
    const panel = this.add.graphics().setPosition(width / 2, height / 2);
    drawChamferedRect(
      panel,
      panelW,
      panelH,
      COLORS.surface,
      COLORS.cyan,
      0.98,
      16,
      2,
      0.9
    );

    const title = this.add
      .text(width / 2, height / 2 - 154, 'PAUSED', {
        fontFamily: FONT_DISPLAY,
        fontSize: '44px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const btnW = panelW - 56;
    const resumeBtn = createArcadeButton(
      this,
      width / 2,
      height / 2 - 92,
      'Resume Phrase',
      () => this.resumeFromPause(),
      { width: btnW, height: 46, fontSize: 14, accent: COLORS.cyan }
    );

    const soundBtn = createArcadeButton(
      this,
      width / 2,
      height / 2 - 36,
      appState.settings.soundEnabled ? 'Sound: ON' : 'Sound: MUTED',
      () => {
        const enabled = appState.toggleSound();
        this.audio.setEnabled(enabled);
        this.renderPauseOverlay();
      },
      {
        width: btnW,
        height: 44,
        fontSize: 13,
        accent: COLORS.magenta,
        secondary: true,
      }
    );

    // Audio latency calibration row
    const offsetY = height / 2 + 18;
    const offsetLabel = this.add
      .text(
        width / 2,
        offsetY,
        `AUDIO OFFSET: ${formatOffsetMs(appState.settings.audioOffsetMs)}`,
        {
          fontFamily: FONT_MONO,
          fontSize: '11px',
          color: colorHex(COLORS.highlight),
          resolution: TEXT_RESOLUTION,
        }
      )
      .setOrigin(0.5);

    const minusBtn = createArcadeButton(
      this,
      width / 2 - btnW * 0.36,
      offsetY,
      '-10',
      () => {
        appState.adjustAudioOffset(-10);
        this.renderPauseOverlay();
      },
      { width: 58, height: 34, fontSize: 11, accent: COLORS.muted, secondary: true }
    );

    const plusBtn = createArcadeButton(
      this,
      width / 2 + btnW * 0.36,
      offsetY,
      '+10',
      () => {
        appState.adjustAudioOffset(10);
        this.renderPauseOverlay();
      },
      { width: 58, height: 34, fontSize: 11, accent: COLORS.muted, secondary: true }
    );

    const calibrateBtn = createArcadeButton(
      this,
      width / 2,
      height / 2 + 68,
      'Tap-to-Calibrate Sync',
      () => {
        this.calibrationOverlay?.destroy();
        this.calibrationOverlay = new CalibrationOverlay(this, this.audio, {
          onOffsetUpdated: () => {
            if (this.paused) this.renderPauseOverlay();
          },
          onClose: () => {
            this.calibrationOverlay = null;
            if (this.paused) this.renderPauseOverlay();
          },
        });
      },
      {
        width: btnW,
        height: 40,
        fontSize: 12,
        accent: COLORS.highlight,
        secondary: true,
      }
    );

    const restartBtn = createArcadeButton(
      this,
      width / 2 - (compact ? 64 : 74),
      height / 2 + 136,
      'Restart',
      () => {
        this.paused = false;
        this.scene.restart(this.options);
      },
      {
        width: btnW * 0.46,
        height: 44,
        fontSize: 12,
        accent: COLORS.highlight,
        secondary: true,
      }
    );

    const quitBtn = createArcadeButton(
      this,
      width / 2 + (compact ? 64 : 74),
      height / 2 + 136,
      'Quit',
      () => {
        this.paused = false;
        this.scene.start('MainMenu');
      },
      {
        width: btnW * 0.46,
        height: 44,
        fontSize: 12,
        accent: COLORS.danger,
        secondary: true,
      }
    );

    this.pauseOverlay.add([
      dimmer,
      panel,
      title,
      resumeBtn,
      soundBtn,
      offsetLabel,
      minusBtn,
      plusBtn,
      calibrateBtn,
      restartBtn,
      quitBtn,
    ]);
  }

  private kickEqualizer(energy: number): void {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < this.eqHeights.length; i += 1) {
      const centerWeight =
        1 - Math.abs(i - (EQ_BAR_COUNT - 1) / 2) / (EQ_BAR_COUNT * 0.65);
      const jitter = 0.55 + Math.random() * 0.45;
      const value = Math.min(1, energy * centerWeight * jitter);
      this.eqHeights[i] = Math.max(this.eqHeights[i] ?? 0.12, value);
    }
    this.drawEqualizer();
  }

  private drawEqualizer(): void {
    const { width, height } = this.scale;
    const compact = width < 700 || height < 640;
    const stageWidth = Math.min(width - 24, 820);
    const barAreaW = Math.min(stageWidth * 0.54, 340);
    const barGap = 6;
    const barW = (barAreaW - barGap * (EQ_BAR_COUNT - 1)) / EQ_BAR_COUNT;
    const maxH = compact ? 52 : 70;
    const baseY = this.performer.sprite.y - 6;
    const startX = width / 2 - barAreaW / 2;
    const accent = GENRES[this.options.genre].accentColor;

    this.eqGraphics.clear();
    for (let i = 0; i < EQ_BAR_COUNT; i += 1) {
      const h = (this.eqHeights[i] ?? 0.12) * maxH;
      const x = startX + i * (barW + barGap);
      const color =
        this.liveCombo >= 20
          ? i % 2 === 0
            ? COLORS.magenta
            : COLORS.highlight
          : this.liveCombo >= 10
            ? COLORS.cyan
            : accent;
      this.eqGraphics.fillStyle(color, 0.24);
      this.eqGraphics.fillRect(x, baseY - h, barW, h);
    }
  }

  private updateHud(): void {
    const result = this.result;
    const score = result?.score ?? 0;
    this.scoreText.setText(score.toString().padStart(6, '0'));

    const graded = result ? result.perfect + result.good + result.miss : 0;
    const accuracy =
      !result || graded === 0
        ? 100
        : Math.round(((result.perfect + result.good * 0.6) / graded) * 100);
    this.accuracyText.setText(`SYNC ${accuracy}%`);

    const modeLabel =
      this.options.mode === 'demo'
        ? `TOUR ${(this.options.demoIndex ?? 0) + 1}/${DEMO_CHALLENGES.length}`
        : this.options.mode === 'practice'
          ? `PRACTICE ${this.phraseIndex + 1}/${PRACTICE_PHRASES}`
          : this.options.mode === 'custom'
            ? `${this.options.customRanked ? 'CHALLENGE' : 'CUSTOM'} ${this.phraseIndex + 1}/${CUSTOM_CHALLENGE_PHRASES}`
            : this.options.mode === 'ghost'
              ? 'GHOST RACE'
              : 'DAILY JAM';
    this.phraseText.setText(
      `PHRASE ${(this.phraseIndex + 1).toString().padStart(2, '0')} // ${this.pattern?.bpm ?? GENRES[this.options.genre].baseBpm} BPM // ${modeLabel}`
    );

    // Rival / Ghost pace tracker
    const ghost = this.options.ghost;
    const rival = appState.bootstrap?.rival;
    if (this.options.mode === 'ghost' && ghost) {
      const ghostPace =
        ghost.phraseScores[
          Math.min(this.phraseIndex, Math.max(0, ghost.phraseScores.length - 1))
        ] ?? ghost.score;
      const diff = score - ghostPace;
      this.rivalText
        .setVisible(true)
        .setText(
          `GHOST u/${ghost.username}: ${diff >= 0 ? `+${diff.toLocaleString()} AHEAD` : `${diff.toLocaleString()} BEHIND`}`
        )
        .setColor(colorHex(diff >= 0 ? COLORS.success : COLORS.highlight));
    } else if (this.options.mode === 'daily' && rival) {
      const remaining = rival.score - score;
      if (remaining > 0) {
        this.rivalText
          .setVisible(true)
          .setText(`TARGET u/${rival.username}: -${remaining.toLocaleString()}`)
          .setColor(colorHex(COLORS.highlight));
      } else {
        this.rivalText
          .setVisible(true)
          .setText(`★ PASSED u/${rival.username}!`)
          .setColor(colorHex(COLORS.success));
      }
    } else {
      this.rivalText.setVisible(false);
    }

    this.targetLife = result?.life ?? 70;
    this.drawLifeBar(this.displayedLife);
  }

  private drawLifeBar(lifeValue: number): void {
    const { width, height } = this.scale;
    const compact = width < 700 || height < 640;
    const barWidth = Math.min(width * 0.34, 280);
    const y = compact ? 74 : 84;
    const isLifeMode =
      this.options.mode === 'daily' ||
      this.options.mode === 'ghost' ||
      (this.options.mode === 'custom' && this.options.customRanked === true);
    const lifeColor =
      !isLifeMode
        ? COLORS.cyan
        : lifeValue > 50
          ? COLORS.success
          : lifeValue >= 25
            ? COLORS.highlight
            : COLORS.danger;

    this.lifeGraphics.clear();
    this.lifeGraphics.setPosition(width / 2, y);
    drawChamferedRect(
      this.lifeGraphics,
      barWidth,
      12,
      COLORS.surface,
      lifeColor,
      0.95,
      4,
      1.2,
      0.75
    );
    const fillW = Math.max(0, (barWidth - 8) * (lifeValue / 100));
    this.lifeGraphics.fillStyle(lifeColor, 1);
    this.lifeGraphics.fillRect(-barWidth / 2 + 4, -2.5, fillW, 5);
    if (fillW > 4) {
      this.lifeGraphics.fillStyle(COLORS.white, 0.9);
      this.lifeGraphics.fillCircle(-barWidth / 2 + 4 + fillW, 0, 3);
    }

    this.lifeText
      .setPosition(width / 2, y - 14)
      .setText(
        !isLifeMode
          ? this.options.mode === 'demo'
            ? 'WORLD TOUR // NO-FAIL'
            : this.options.mode === 'custom'
              ? 'CUSTOM GROOVE // NO-FAIL'
              : 'PRACTICE // NO-FAIL'
          : `LIFE // ${Math.round(lifeValue)}`
      )
      .setColor(colorHex(lifeColor));

    // Lightweight low-life border pulse instead of WebGL vignette shader
    const dangerAlpha =
      isLifeMode && lifeValue < 28
        ? Math.min(0.55, (28 - lifeValue) / 40)
        : 0;
    this.lowLifeBorder
      .setPosition(width / 2, height / 2)
      .setSize(width - 4, height - 4)
      .setStrokeStyle(4, COLORS.danger, dangerAlpha);
  }

  private layout(): void {
    const { width, height } = this.scale;
    const compact = width < 700 || height < 640;
    this.cameras.resize(width, height);

    this.bgHandle.container.destroy(true);
    this.bgHandle = createReactiveStageBackground(
      this,
      width,
      height,
      GENRES[this.options.genre].accentColor
    );
    this.bgHandle.container.setDepth(-20);

    const safeX = compact ? 16 : 28;
    this.scoreText
      .setPosition(safeX, compact ? 14 : 18)
      .setFontSize(compact ? 32 : 44);
    this.rivalText.setPosition(safeX, compact ? 52 : 66);

    this.pauseChip.setPosition(width - safeX - 20, compact ? 30 : 34);
    this.accuracyText.setPosition(width - safeX - 50, compact ? 18 : 22);
    this.phraseText.setPosition(width - safeX - 50, compact ? 37 : 42);

    const phaseY = compact ? 104 : 118;
    const phaseBannerW = Math.min(width - 32, compact ? 310 : 380);
    this.phaseBanner.clear().setPosition(width / 2, phaseY);
    drawChamferedRect(
      this.phaseBanner,
      phaseBannerW,
      compact ? 28 : 30,
      COLORS.surface,
      GENRES[this.options.genre].accentColor,
      0.95,
      6,
      1.2,
      0.75
    );
    this.phaseText.setPosition(width / 2, phaseY);

    const stageW = Math.min(width - 24, 820);
    const trackTop = compact ? 128 : 144;
    const trackH = compact ? Math.min(118, height * 0.185) : 138;
    this.track.setArea(width / 2 - stageW / 2, trackTop, stageW, trackH);

    // Stage frame under track
    const lowerTop = trackTop + trackH + (compact ? 10 : 14);
    const lowerBottom = height - (compact ? 26 : 30);
    const lowerH = Math.max(160, lowerBottom - lowerTop);
    const lowerMidY = (lowerTop + lowerBottom) / 2;
    this.stageFrame.setPosition(width / 2, lowerMidY);
    drawChamferedRect(
      this.stageFrame,
      stageW,
      lowerH,
      COLORS.surface,
      COLORS.muted,
      0.58,
      16,
      1,
      0.32
    );

    // Performer + Combo centered between pads
    const performerSize = Math.min(
      compact ? 124 : 172,
      lowerH * 0.62,
      width * 0.24
    );
    const performerFootY = lowerMidY + lowerH * 0.14;
    this.performer.setPosition(width / 2, performerFootY);
    this.performer.setDisplaySize(performerSize);

    this.comboText.setPosition(width / 2, lowerTop + (compact ? 26 : 34));
    this.flowBadge.setPosition(width / 2, lowerTop + (compact ? 52 : 64));

    const cueY = Math.min(lowerBottom - 36, performerFootY + (compact ? 24 : 34));
    this.cueBackdrop.setPosition(width / 2, cueY);
    this.cueText.setPosition(width / 2, cueY);

    // Drum pads & full-half ergonomic touch zones
    const padRadius = Math.min(
      compact ? 58 : 74,
      width * 0.12,
      lowerH * 0.3
    );
    const padGap = Math.min(stageW * 0.33, 270);
    const padY = lowerMidY + lowerH * 0.12;
    this.layoutPad(this.lowPad, width / 2 - padGap, padY, padRadius);
    this.layoutPad(this.highPad, width / 2 + padGap, padY, padRadius);

    const touchH = Math.max(140, height - lowerTop);
    this.lowTouchZone
      .setPosition(width * 0.25, lowerTop + touchH / 2)
      .setSize(width * 0.5, touchH);
    this.highTouchZone
      .setPosition(width * 0.75, lowerTop + touchH / 2)
      .setSize(width * 0.5, touchH);

    this.helpText.setPosition(width / 2, height - 13);
    this.skipButton?.setPosition(width / 2, height - 28);
    this.drawLifeBar(this.displayedLife);
    this.drawEqualizer();
    if (this.paused) this.renderPauseOverlay();
    this.calibrationOverlay?.render();
  }

  private layoutPad(pad: PadView, x: number, y: number, radius: number): void {
    pad.container.setPosition(x, y);
    pad.telegraphRing.setRadius(radius);
    pad.outer.setRadius(radius);
    pad.inner.setRadius(radius * 0.76);
    pad.core.setRadius(radius * 0.44);
    pad.label.setFontSize(Math.max(10, Math.round(radius * 0.19)));
    pad.keyBadge.setPosition(0, radius * 0.52);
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
      if (this.phase === 'complete' || this.ending) return;
      this.visibilityInterrupted = true;
      this.transitionTimer?.remove(false);
      this.transitionTimer = null;
      this.timeline?.pause();
      this.audio.cancelScheduled();
      this.phaseText.setText('PAUSED // RETURN TO RESUME');
      this.setPadsReady(false);
      this.game.loop.setFPSLimit(15);
      return;
    }
    this.game.loop.setFPSLimit(0);
    if (!this.visibilityInterrupted || this.ending || this.paused) return;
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
    this.calibrationOverlay?.destroy();
    this.calibrationOverlay = null;
    this.track.destroy();
    this.performer.destroy();
    this.game.loop.setFPSLimit(30);
  }
}
