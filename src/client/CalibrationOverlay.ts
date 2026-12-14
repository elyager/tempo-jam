import { GameObjects, Input, Scene, Time } from 'phaser';
import { showToast } from '@devvit/web/client';
import { RhythmAudio } from './audio/RhythmAudio';
import {
  CALIBRATION_BPM,
  CALIBRATION_CAPTURE_WINDOW_MS,
  CALIBRATION_COUNT_IN_BEATS,
  CALIBRATION_TEST_BEATS,
  formatOffsetMs,
  matchCalibrationTap,
  summarizeCalibrationDeltas,
} from './audioCalibration';
import { appState } from './state';
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  FONT_UI,
  TEXT_RESOLUTION,
  colorHex,
  createArcadeButton,
  drawChamferedRect,
  prefersReducedMotion,
} from './theme';

type CalibrationPhase = 'idle' | 'countIn' | 'tap' | 'done';

type CalibrationOverlayOptions = {
  onOffsetUpdated: (offsetMs: number) => void;
  onClose: () => void;
};

export class CalibrationOverlay {
  private readonly scene: Scene;
  private readonly audio: RhythmAudio;
  private readonly options: CalibrationOverlayOptions;
  private readonly container: GameObjects.Container;
  private readonly keyListeners: Array<{
    key: Input.Keyboard.Key;
    handler: () => void;
  }> = [];
  private timers: Time.TimerEvent[] = [];

  private phase: CalibrationPhase = 'idle';
  private activeBeat = -1;
  private scheduledTapBeatsMs: number[] = [];
  private readonly matchedBeats = new Set<number>();
  private readonly beatDeltas = new Map<number, number>();
  private deltasMs: number[] = [];
  private statusMessage =
    'LISTEN FOR 4 COUNT-IN BEATS, THEN TAP ON THE NEXT 4 BEATS.';

  private padCircle: GameObjects.Arc | null = null;
  private padInner: GameObjects.Arc | null = null;
  private padLabel: GameObjects.Text | null = null;
  private statusText: GameObjects.Text | null = null;
  private offsetReadout: GameObjects.Text | null = null;
  private beatDots: GameObjects.Arc[] = [];
  private beatNums: GameObjects.Text[] = [];
  private beatDeltaLabels: GameObjects.Text[] = [];

  constructor(
    scene: Scene,
    audio: RhythmAudio,
    options: CalibrationOverlayOptions
  ) {
    this.scene = scene;
    this.audio = audio;
    this.options = options;
    this.container = scene.add.container(0, 0).setDepth(85);
    this.attachKeys();
    this.render();
  }

  destroy(): void {
    this.clearTimers();
    this.detachKeys();
    this.audio.cancelScheduled();
    this.container.destroy(true);
  }

  render(): void {
    this.container.removeAll(true);
    this.beatDots = [];
    this.beatNums = [];
    this.beatDeltaLabels = [];

    const { width, height } = this.scene.scale;
    const compact = width < 640 || height < 620;

    const dimmer = this.scene.add
      .rectangle(width / 2, height / 2, width, height, COLORS.background, 0.88)
      .setInteractive();

    const panelW = Math.min(width - 28, 460);
    const panelH = compact ? Math.min(height - 32, 430) : 450;
    const cx = width / 2;
    const cy = height / 2;
    const top = cy - panelH / 2;

    const panel = this.scene.add.graphics().setPosition(cx, cy);
    drawChamferedRect(
      panel,
      panelW,
      panelH,
      COLORS.surface,
      COLORS.highlight,
      0.98,
      16,
      2,
      0.92
    );

    const title = this.scene.add
      .text(cx, top + (compact ? 32 : 36), 'AUDIO SYNC WIZARD', {
        fontFamily: FONT_DISPLAY,
        fontSize: compact ? '34px' : '42px',
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 2.2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.offsetReadout = this.scene.add
      .text(cx, top + (compact ? 62 : 70), '', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '11px' : '12px',
        color: colorHex(COLORS.cyan),
        letterSpacing: 1.2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.statusText = this.scene.add
      .text(cx, top + (compact ? 94 : 104), this.statusMessage, {
        fontFamily: FONT_UI,
        fontSize: compact ? '12px' : '13px',
        color: colorHex(COLORS.text),
        align: 'center',
        wordWrap: { width: panelW - 44 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.container.add([
      dimmer,
      panel,
      title,
      this.offsetReadout,
      this.statusText,
    ]);

    // 4 Beat Dots
    const dotsY = top + (compact ? 138 : 152);
    const dotGap = Math.min(78, (panelW - 80) / 3);
    for (let i = 0; i < CALIBRATION_TEST_BEATS; i += 1) {
      const dx = cx - ((CALIBRATION_TEST_BEATS - 1) * dotGap) / 2 + i * dotGap;
      const dot = this.scene.add.circle(dx, dotsY, 15, COLORS.surfaceRaised, 0.7);
      const num = this.scene.add
        .text(dx, dotsY, `${i + 1}`, {
          fontFamily: FONT_MONO,
          fontSize: '11px',
          fontStyle: 'bold',
          color: colorHex(COLORS.muted),
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5);
      const deltaLbl = this.scene.add
        .text(dx, dotsY + 24, '—', {
          fontFamily: FONT_MONO,
          fontSize: '9px',
          color: colorHex(COLORS.muted),
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5);
      this.beatDots.push(dot);
      this.beatNums.push(num);
      this.beatDeltaLabels.push(deltaLbl);
      this.container.add([dot, num, deltaLbl]);
    }

    // Tap Pad
    const padY = top + (compact ? 256 : 276);
    const padRadius = compact ? 58 : 66;
    const padOuter = this.scene.add.circle(
      cx,
      padY,
      padRadius,
      COLORS.surfaceRaised,
      0.96
    );
    const padInner = this.scene.add.circle(
      cx,
      padY,
      padRadius * 0.74,
      COLORS.cyan,
      0.1
    );
    this.padLabel = this.scene.add
      .text(cx, padY, '', {
        fontFamily: FONT_MONO,
        fontSize: compact ? '10px' : '11px',
        fontStyle: 'bold',
        color: colorHex(COLORS.cyan),
        align: 'center',
        lineSpacing: 4,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const padZone = this.scene.add
      .zone(cx, padY, padRadius * 2.2, padRadius * 2.2)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.handleTap());

    this.padCircle = padOuter;
    this.padInner = padInner;
    this.container.add([padOuter, padInner, this.padLabel, padZone]);

    // Bottom Buttons
    const btnY1 = top + panelH - (compact ? 74 : 80);
    const btnW = Math.min(200, (panelW - 44) / 2);
    const running = this.phase === 'countIn' || this.phase === 'tap';
    const startBtn = createArcadeButton(
      this.scene,
      cx - btnW * 0.53,
      btnY1,
      running
        ? 'Testing…'
        : this.phase === 'done'
          ? 'Retry Test'
          : 'Start 4-Beat Test',
      () => {
        if (!running) void this.startTest();
      },
      {
        width: btnW,
        height: 44,
        fontSize: compact ? 11 : 12,
        accent: COLORS.success,
        disabled: running,
      }
    );

    const resetBtn = createArcadeButton(
      this.scene,
      cx + btnW * 0.53,
      btnY1,
      'Reset 0ms',
      () => {
        const next = appState.setAudioOffset(0);
        this.options.onOffsetUpdated(next);
        showToast('Audio offset reset to 0ms.');
        this.syncVisualState();
      },
      {
        width: btnW,
        height: 44,
        fontSize: compact ? 11 : 12,
        accent: COLORS.muted,
        secondary: true,
        disabled: running,
      }
    );

    const closeBtn = createArcadeButton(
      this.scene,
      cx,
      top + panelH - (compact ? 26 : 28),
      'Done',
      () => {
        this.destroy();
        this.options.onClose();
      },
      {
        width: Math.min(220, panelW - 64),
        height: 40,
        fontSize: 12,
        accent: COLORS.cyan,
        secondary: true,
      }
    );

    this.container.add([startBtn, resetBtn, closeBtn]);
    this.syncVisualState();
  }

  private syncVisualState(): void {
    this.offsetReadout?.setText(
      `CURRENT OFFSET: ${formatOffsetMs(appState.settings.audioOffsetMs)}`
    );
    this.statusText
      ?.setText(this.statusMessage)
      .setColor(
        colorHex(
          this.phase === 'tap'
            ? COLORS.success
            : this.phase === 'countIn'
              ? COLORS.highlight
              : COLORS.text
        )
      );

    for (let i = 0; i < CALIBRATION_TEST_BEATS; i += 1) {
      const recordedDelta = this.beatDeltas.get(i);
      const isLit =
        recordedDelta !== undefined ||
        (this.phase === 'tap' && this.activeBeat === i) ||
        (this.phase === 'countIn' && this.activeBeat === i);
      const dotColor =
        recordedDelta !== undefined
          ? COLORS.success
          : this.phase === 'tap' && this.activeBeat === i
            ? COLORS.cyan
            : this.phase === 'countIn' && this.activeBeat === i
              ? COLORS.highlight
              : COLORS.muted;

      this.beatDots[i]
        ?.setFillStyle(isLit ? dotColor : COLORS.surfaceRaised, isLit ? 0.92 : 0.7)
        .setStrokeStyle(2, dotColor, isLit ? 1 : 0.45);
      this.beatNums[i]?.setColor(
        colorHex(isLit ? COLORS.background : COLORS.muted)
      );
      this.beatDeltaLabels[i]
        ?.setText(
          recordedDelta !== undefined ? formatOffsetMs(recordedDelta) : '—'
        )
        .setColor(
          colorHex(recordedDelta !== undefined ? COLORS.success : COLORS.muted)
        );
    }

    const padActive = this.phase === 'countIn' || this.phase === 'tap';
    const padAccent =
      this.phase === 'tap'
        ? COLORS.success
        : this.phase === 'countIn'
          ? COLORS.highlight
          : COLORS.cyan;
    this.padCircle?.setStrokeStyle(3, padAccent, padActive ? 1 : 0.65);
    this.padInner
      ?.setFillStyle(padAccent, padActive ? 0.2 : 0.1)
      .setStrokeStyle(1.5, padAccent, 0.55);
    this.padLabel
      ?.setText(
        this.phase === 'tap'
          ? 'TAP NOW!\nSPACE / CLICK'
          : this.phase === 'countIn'
            ? 'LISTEN…\nGET READY'
            : 'TAP PAD\nSPACE / CLICK'
      )
      .setColor(colorHex(padAccent));
  }

  private attachKeys(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    [
      Input.Keyboard.KeyCodes.SPACE,
      Input.Keyboard.KeyCodes.F,
      Input.Keyboard.KeyCodes.J,
      Input.Keyboard.KeyCodes.ENTER,
    ].forEach((code) => {
      const key = kb.addKey(code, false);
      const handler = (): void => {
        if (this.phase === 'tap' || this.phase === 'countIn') {
          this.handleTap();
        }
      };
      key.on('down', handler);
      this.keyListeners.push({ key, handler });
    });
  }

  private detachKeys(): void {
    this.keyListeners.forEach(({ key, handler }) => {
      key.off('down', handler);
    });
    this.keyListeners.length = 0;
  }

  private clearTimers(): void {
    this.timers.forEach((timer) => timer.remove(false));
    this.timers = [];
  }

  private async startTest(): Promise<void> {
    this.clearTimers();
    this.audio.cancelScheduled();
    await this.audio.unlock();
    if (!appState.settings.soundEnabled) {
      appState.toggleSound();
      this.audio.setEnabled(true);
      showToast('Sound enabled for audio calibration.');
    }

    this.phase = 'countIn';
    this.activeBeat = 0;
    this.scheduledTapBeatsMs = [];
    this.matchedBeats.clear();
    this.beatDeltas.clear();
    this.deltasMs = [];

    const beatSec = 60 / CALIBRATION_BPM;
    const beatMs = beatSec * 1000;
    const leadSec = 0.14;
    const startSec = this.audio.now + leadSec;

    for (let i = 0; i < CALIBRATION_COUNT_IN_BEATS; i += 1) {
      const beatTimeSec = startSec + i * beatSec;
      this.audio.playTick(i === 0, beatTimeSec);
      const timer = this.scene.time.delayedCall(
        leadSec * 1000 + i * beatMs,
        () => {
          this.phase = 'countIn';
          this.activeBeat = i;
          this.statusMessage = `LISTEN TO THE PULSE… (${i + 1}/${CALIBRATION_COUNT_IN_BEATS})`;
          this.syncVisualState();
        }
      );
      this.timers.push(timer);
    }

    for (let i = 0; i < CALIBRATION_TEST_BEATS; i += 1) {
      const beatOffset = CALIBRATION_COUNT_IN_BEATS + i;
      const beatTimeSec = startSec + beatOffset * beatSec;
      this.scheduledTapBeatsMs.push(beatTimeSec * 1000);
      this.audio.playTick(true, beatTimeSec);
      const timer = this.scene.time.delayedCall(
        leadSec * 1000 + beatOffset * beatMs,
        () => {
          this.phase = 'tap';
          this.activeBeat = i;
          this.statusMessage = `TAP ALONG WITH EACH BEAT! (${i + 1}/${CALIBRATION_TEST_BEATS})`;
          this.syncVisualState();
        }
      );
      this.timers.push(timer);
    }

    const totalMs =
      leadSec * 1000 +
      (CALIBRATION_COUNT_IN_BEATS + CALIBRATION_TEST_BEATS) * beatMs +
      CALIBRATION_CAPTURE_WINDOW_MS;
    const finishTimer = this.scene.time.delayedCall(totalMs, () => {
      this.finishTest();
    });
    this.timers.push(finishTimer);
    this.render();
  }

  private handleTap(): void {
    if (this.phase !== 'countIn' && this.phase !== 'tap') return;
    const tapAudioTimeMs = this.audio.now * 1000;

    if (!prefersReducedMotion() && this.padCircle) {
      this.scene.tweens.killTweensOf(this.padCircle);
      this.padCircle.setScale(0.92);
      this.scene.tweens.add({
        targets: this.padCircle,
        scale: 1,
        duration: 95,
        ease: 'Back.Out',
      });
    }

    const match = matchCalibrationTap(
      tapAudioTimeMs,
      this.scheduledTapBeatsMs,
      this.matchedBeats
    );
    if (!match) return;

    this.matchedBeats.add(match.beatIndex);
    this.beatDeltas.set(match.beatIndex, match.deltaMs);
    this.deltasMs.push(match.deltaMs);
    this.syncVisualState();
  }

  private finishTest(): void {
    this.clearTimers();
    this.phase = 'done';
    this.activeBeat = -1;
    const summary = summarizeCalibrationDeltas(this.deltasMs);
    if (!summary.valid) {
      this.statusMessage = `CAPTURED ${summary.sampleCount} TAP${summary.sampleCount === 1 ? '' : 'S'} — TAP RETRY AND TAP ON ALL 4 BEATS.`;
      showToast('Need at least 2 steady taps. Tap Retry to try again.');
      this.render();
      return;
    }

    const applied = appState.setAudioOffset(summary.offsetMs);
    this.statusMessage =
      summary.rawAverageMs !== applied
        ? `MEASURED ${formatOffsetMs(summary.rawAverageMs)} • CLAMPED TO ${formatOffsetMs(applied)} (${summary.sampleCount} TAPS)`
        : `CALIBRATED TO ${formatOffsetMs(applied)} (${summary.sampleCount} TAPS)`;
    this.options.onOffsetUpdated(applied);
    showToast(`Audio offset set to ${formatOffsetMs(applied)}`);
    this.render();
  }
}
