import * as Phaser from 'phaser';
import type { DrumVoice, HitGrade, PatternDefinition } from '../shared/api';
import {
  COLORS,
  FONT_MONO,
  TEXT_RESOLUTION,
  colorHex,
  drawChamferedRect,
  prefersReducedMotion,
} from './theme';

export type TrackMode = 'idle' | 'listen' | 'play';

export class RhythmTrack {
  private readonly container: Phaser.GameObjects.Container;
  private readonly frameGraphics: Phaser.GameObjects.Graphics;
  private readonly gridGraphics: Phaser.GameObjects.Graphics;
  private readonly dynamicGraphics: Phaser.GameObjects.Graphics;
  private readonly beatLabels: Phaser.GameObjects.Text[];
  private readonly highLaneLabel: Phaser.GameObjects.Text;
  private readonly lowLaneLabel: Phaser.GameObjects.Text;
  private readonly barBadge: Phaser.GameObjects.Text;
  private pattern: PatternDefinition;
  private area = new Phaser.Geom.Rectangle(0, 0, 680, 140);
  private progress = 0;
  private mode: TrackMode = 'idle';
  private activeBar = 0;
  private accentColor: number = COLORS.cyan;
  private readonly nodeGrades = new Map<string, HitGrade>();

  constructor(
    scene: Phaser.Scene,
    pattern: PatternDefinition,
    accentColor: number = COLORS.cyan
  ) {
    this.pattern = pattern;
    this.accentColor = accentColor;
    this.container = scene.add.container(0, 0).setDepth(12);
    this.frameGraphics = scene.add.graphics();
    this.gridGraphics = scene.add.graphics();
    this.dynamicGraphics = scene.add.graphics();

    this.beatLabels = [0, 1, 2, 3].map((beat) =>
      scene.add
        .text(0, 0, `${beat + 1}`, {
          fontFamily: FONT_MONO,
          fontSize: '11px',
          color: colorHex(COLORS.muted),
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5)
    );

    this.highLaneLabel = scene.add
      .text(0, 0, 'HI', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: colorHex(COLORS.magenta),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.lowLaneLabel = scene.add
      .text(0, 0, 'LO', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        fontStyle: 'bold',
        color: colorHex(COLORS.cyan),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.barBadge = scene.add
      .text(0, 0, '', {
        fontFamily: FONT_MONO,
        fontSize: '10px',
        color: colorHex(COLORS.highlight),
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0.5);

    this.container.add([
      this.frameGraphics,
      this.gridGraphics,
      this.dynamicGraphics,
      ...this.beatLabels,
      this.highLaneLabel,
      this.lowLaneLabel,
      this.barBadge,
    ]);

    this.redrawStatic();
    this.redrawDynamic();
  }

  setAccent(color: number): void {
    this.accentColor = color;
    this.redrawStatic();
  }

  setPattern(pattern: PatternDefinition): void {
    this.pattern = pattern;
    this.progress = 0;
    this.activeBar = 0;
    this.nodeGrades.clear();
    this.redrawStatic();
    this.redrawDynamic();
  }

  setMode(mode: TrackMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'play') {
      this.nodeGrades.clear();
    }
    this.redrawStatic();
    this.redrawDynamic();
  }

  setArea(x: number, y: number, width: number, height: number): void {
    this.area.setTo(x, y, width, height);
    this.redrawStatic();
    this.redrawDynamic();
  }

  markNodeGrade(step: number, voice: DrumVoice, grade: HitGrade): void {
    this.nodeGrades.set(`${step}:${voice}`, grade);
  }

  setProgress(progress: number): void {
    const clamped = Math.max(0, Math.min(1, progress));
    const totalBars = Math.max(1, Math.round(this.pattern.beats / 4));
    const nextBar = Math.min(totalBars - 1, Math.floor(clamped * totalBars));
    this.progress = clamped;
    if (nextBar !== this.activeBar) {
      this.activeBar = nextBar;
      this.redrawStatic();
    }
    this.redrawDynamic();
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  destroy(): void {
    this.container.destroy(true);
  }

  private getTrackBounds(): {
    left: number;
    right: number;
    width: number;
    highY: number;
    lowY: number;
    top: number;
    bottom: number;
  } {
    const padLeft = Math.max(34, Math.min(48, this.area.width * 0.08));
    const padRight = Math.max(18, Math.min(28, this.area.width * 0.045));
    const left = this.area.x + padLeft;
    const right = this.area.x + this.area.width - padRight;
    const top = this.area.y + 18;
    const bottom = this.area.y + this.area.height - 20;
    const midY = (top + bottom) / 2;
    const laneOffset = Math.max(17, (bottom - top) * 0.25);
    return {
      left,
      right,
      width: Math.max(40, right - left),
      highY: midY - laneOffset,
      lowY: midY + laneOffset,
      top,
      bottom,
    };
  }

  private redrawStatic(): void {
    const { x, y, width, height } = this.area;
    const borderColor =
      this.mode === 'play'
        ? COLORS.success
        : this.mode === 'listen'
          ? COLORS.highlight
          : this.accentColor;

    this.frameGraphics.setPosition(x + width / 2, y + height / 2);
    drawChamferedRect(
      this.frameGraphics,
      width,
      height,
      COLORS.surface,
      borderColor,
      0.94,
      14,
      this.mode === 'play' ? 2 : 1.5,
      this.mode === 'idle' ? 0.55 : 0.9
    );

    const bounds = this.getTrackBounds();
    const stepsPerBar = 4 * this.pattern.subdivision;
    const totalBars = Math.max(1, Math.round(this.pattern.beats / 4));

    this.gridGraphics.clear();

    // Subtle lane rails
    this.gridGraphics.lineStyle(2, COLORS.magenta, 0.22);
    this.gridGraphics.lineBetween(
      bounds.left,
      bounds.highY,
      bounds.right,
      bounds.highY
    );
    this.gridGraphics.lineStyle(2, COLORS.cyan, 0.22);
    this.gridGraphics.lineBetween(
      bounds.left,
      bounds.lowY,
      bounds.right,
      bounds.lowY
    );

    // Beat and subdivision vertical ticks
    for (let step = 0; step <= stepsPerBar; step += 1) {
      const ratio = step / stepsPerBar;
      const sx = bounds.left + ratio * bounds.width;
      const isBeat = step % this.pattern.subdivision === 0;
      this.gridGraphics.lineStyle(
        isBeat ? 1.5 : 1,
        isBeat ? COLORS.white : COLORS.muted,
        isBeat ? 0.24 : 0.1
      );
      this.gridGraphics.lineBetween(
        sx,
        bounds.top + (isBeat ? 0 : 8),
        sx,
        bounds.bottom - (isBeat ? 0 : 8)
      );
    }

    // Lane labels
    this.highLaneLabel.setPosition(
      this.area.x + (bounds.left - this.area.x) * 0.52,
      bounds.highY
    );
    this.lowLaneLabel.setPosition(
      this.area.x + (bounds.left - this.area.x) * 0.52,
      bounds.lowY
    );

    // Beat number labels
    for (let beat = 0; beat < 4; beat += 1) {
      const bx = bounds.left + (beat / 4) * bounds.width;
      const label = this.beatLabels[beat];
      if (label) {
        label.setPosition(bx, bounds.bottom + 10);
        label.setText(`${beat + 1}`);
      }
    }

    // Bar badge for 2-bar phrases
    if (totalBars > 1) {
      this.barBadge
        .setVisible(true)
        .setPosition(this.area.x + this.area.width - 14, this.area.y + 11)
        .setText(`BAR ${this.activeBar + 1}/${totalBars}`);
    } else {
      this.barBadge.setVisible(false);
    }
  }

  private redrawDynamic(): void {
    this.dynamicGraphics.clear();
    const bounds = this.getTrackBounds();
    const stepsPerBar = 4 * this.pattern.subdivision;
    const totalBars = Math.max(1, Math.round(this.pattern.beats / 4));
    const barProgress = Math.max(
      0,
      Math.min(1, this.progress * totalBars - this.activeBar)
    );
    const currentStepInBar = barProgress * stepsPerBar;
    const baseStep = this.activeBar * stepsPerBar;

    // Group events by step in active bar so simultaneous low+high chords link cleanly
    const stepMap = new Map<number, { low: boolean; high: boolean }>();
    for (const event of this.pattern.events) {
      const stepInBar = event.step - baseStep;
      if (stepInBar < 0 || stepInBar >= stepsPerBar) continue;
      const entry = stepMap.get(stepInBar) ?? { low: false, high: false };
      if (event.voice === 'low') entry.low = true;
      else entry.high = true;
      stepMap.set(stepInBar, entry);
    }

    const nodeRadius = Math.max(
      8,
      Math.min(14, (bounds.bottom - bounds.top) * 0.16, bounds.width / (stepsPerBar * 2.2))
    );

    // Sweeping playhead trail & laser line (drawn underneath nodes for crisp readability)
    if (this.mode !== 'idle') {
      const headX = bounds.left + barProgress * bounds.width;
      const headColor =
        this.mode === 'play' ? COLORS.success : COLORS.highlight;
      const trailWidth = Math.min(44, bounds.width * 0.08);
      const trailLeft = Math.max(bounds.left, headX - trailWidth);
      this.dynamicGraphics.fillStyle(headColor, 0.12);
      this.dynamicGraphics.fillRect(
        trailLeft,
        bounds.top,
        headX - trailLeft,
        bounds.bottom - bounds.top
      );
      this.dynamicGraphics.lineStyle(2.5, headColor, 0.95);
      this.dynamicGraphics.lineBetween(headX, bounds.top - 4, headX, bounds.bottom + 4);
      this.dynamicGraphics.fillStyle(COLORS.white, 1);
      this.dynamicGraphics.fillCircle(headX, bounds.top - 4, 3);
      this.dynamicGraphics.fillCircle(headX, bounds.bottom + 4, 3);
    }

    // Highlight active beat label
    const activeBeat = Math.floor(barProgress * 4);
    this.beatLabels.forEach((label, idx) => {
      const isActive = this.mode !== 'idle' && idx === activeBeat;
      label.setColor(
        colorHex(
          isActive
            ? this.mode === 'play'
              ? COLORS.success
              : COLORS.highlight
            : COLORS.muted
        )
      );
    });

    // Draw note nodes
    stepMap.forEach((voices, stepInBar) => {
      const absoluteStep = baseStep + stepInBar;
      const nx = bounds.left + (stepInBar / stepsPerBar) * bounds.width;
      const distanceSteps = stepInBar - currentStepInBar;
      const isApproaching =
        this.mode !== 'idle' && distanceSteps >= -0.22 && distanceSteps <= 0.65;
      const isCurrent =
        this.mode !== 'idle' && Math.abs(distanceSteps) <= 0.25;
      const pulseScale =
        !prefersReducedMotion() && isCurrent
          ? 1.24
          : !prefersReducedMotion() && isApproaching
            ? 1.1
            : 1;

      // Chord connector for simultaneous LOW + HIGH
      if (voices.low && voices.high) {
        this.dynamicGraphics.lineStyle(
          isCurrent ? 4 : 2.5,
          isCurrent ? COLORS.white : COLORS.highlight,
          isCurrent ? 0.95 : 0.72
        );
        this.dynamicGraphics.lineBetween(nx, bounds.highY, nx, bounds.lowY);
      }

      if (voices.high) {
        this.drawNode(
          nx,
          bounds.highY,
          nodeRadius * pulseScale,
          'high',
          absoluteStep,
          isApproaching,
          isCurrent,
          voices.low
        );
      }
      if (voices.low) {
        this.drawNode(
          nx,
          bounds.lowY,
          nodeRadius * pulseScale,
          'low',
          absoluteStep,
          isApproaching,
          isCurrent,
          voices.high
        );
      }
    });
  }

  private drawNode(
    x: number,
    y: number,
    radius: number,
    voice: DrumVoice,
    absoluteStep: number,
    isApproaching: boolean,
    isCurrent: boolean,
    isChord: boolean
  ): void {
    const baseColor = voice === 'low' ? COLORS.cyan : COLORS.magenta;
    const grade = this.nodeGrades.get(`${absoluteStep}:${voice}`);

    // Outer anticipation or grade halo
    if (grade) {
      const gradeTint =
        grade === 'perfect'
          ? COLORS.success
          : grade === 'good'
            ? COLORS.highlight
            : COLORS.danger;
      this.dynamicGraphics.lineStyle(2.5, gradeTint, 0.95);
      this.dynamicGraphics.strokeCircle(x, y, radius + 5);
    } else if (isApproaching) {
      this.dynamicGraphics.fillStyle(baseColor, isCurrent ? 0.34 : 0.16);
      this.dynamicGraphics.fillCircle(x, y, radius + (isCurrent ? 7 : 4));
    }

    // Shape: Diamond for HIGH, Circle for LOW (color-blind accessible!)
    const fillColor =
      grade === 'miss'
        ? COLORS.danger
        : isCurrent
          ? COLORS.white
          : baseColor;
    const strokeColor = isChord ? COLORS.highlight : COLORS.white;

    this.dynamicGraphics.fillStyle(fillColor, grade === 'miss' ? 0.55 : 0.96);
    this.dynamicGraphics.lineStyle(isChord ? 2 : 1.5, strokeColor, 0.9);

    if (voice === 'high') {
      this.dynamicGraphics.beginPath();
      this.dynamicGraphics.moveTo(x, y - radius);
      this.dynamicGraphics.lineTo(x + radius, y);
      this.dynamicGraphics.lineTo(x, y + radius);
      this.dynamicGraphics.lineTo(x - radius, y);
      this.dynamicGraphics.closePath();
      this.dynamicGraphics.fillPath();
      this.dynamicGraphics.strokePath();
    } else {
      this.dynamicGraphics.fillCircle(x, y, radius);
      this.dynamicGraphics.strokeCircle(x, y, radius);
    }

    // Crisp inner core
    this.dynamicGraphics.fillStyle(
      isCurrent ? baseColor : COLORS.background,
      0.75
    );
    this.dynamicGraphics.fillCircle(x, y, Math.max(2.5, radius * 0.32));
  }
}
