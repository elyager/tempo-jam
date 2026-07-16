import * as Phaser from 'phaser';
import type { PatternDefinition } from '../shared/api';
import { COLORS, FONT_FAMILY, TEXT_RESOLUTION } from './theme';

export class BeatWheels {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[];
  private pattern: PatternDefinition;
  private progress = 0;
  private area = new Phaser.Geom.Rectangle(0, 0, 600, 220);

  constructor(scene: Phaser.Scene, pattern: PatternDefinition) {
    this.pattern = pattern;
    this.graphics = scene.add.graphics();
    this.graphics.setDepth(10);
    this.labels = [0, 1, 2, 3].map((beat) =>
      scene.add
        .text(0, 0, `${beat + 1}`, {
          fontFamily: FONT_FAMILY,
          fontStyle: 'bold',
          fontSize: '14px',
          color: '#7f89a8',
          resolution: TEXT_RESOLUTION,
        })
        .setOrigin(0.5)
        .setDepth(10)
    );
    this.draw();
  }

  setPattern(pattern: PatternDefinition): void {
    this.pattern = pattern;
    this.progress = 0;
    this.draw();
  }

  setArea(x: number, y: number, width: number, height: number): void {
    this.area.setTo(x, y, width, height);
    this.draw();
  }

  setProgress(progress: number): void {
    const normalized = Math.max(0, Math.min(0.9999, progress));
    const previousStep = Math.floor(
      this.progress * this.pattern.beats * this.pattern.subdivision
    );
    const nextStep = Math.floor(
      normalized * this.pattern.beats * this.pattern.subdivision
    );
    this.progress = normalized;
    if (previousStep !== nextStep) this.draw();
  }

  setVisible(visible: boolean): void {
    this.graphics.setVisible(visible);
    this.labels.forEach((label) => label.setVisible(visible));
  }

  destroy(): void {
    this.graphics.destroy();
    this.labels.forEach((label) => label.destroy());
  }

  private draw(): void {
    const portrait = this.area.height > this.area.width * 0.42;
    const columns = portrait ? 2 : 4;
    const rows = portrait ? 2 : 1;
    const gap = Math.min(18, this.area.width * 0.025);
    const cellWidth = (this.area.width - gap * (columns - 1)) / columns;
    const cellHeight = (this.area.height - gap * (rows - 1)) / rows;
    const radius = Math.max(30, Math.min(cellWidth, cellHeight) * 0.39);
    const totalSteps = this.pattern.beats * this.pattern.subdivision;
    const activeAbsoluteStep = Math.floor(this.progress * totalSteps);
    const activeBar = Math.min(
      Math.floor(activeAbsoluteStep / (4 * this.pattern.subdivision)),
      Math.max(0, this.pattern.beats / 4 - 1)
    );
    const activeStepInBar =
      activeAbsoluteStep - activeBar * 4 * this.pattern.subdivision;

    this.graphics.clear();
    for (let beat = 0; beat < 4; beat += 1) {
      const column = beat % columns;
      const row = Math.floor(beat / columns);
      const x = this.area.x + column * (cellWidth + gap) + cellWidth / 2;
      const y = this.area.y + row * (cellHeight + gap) + cellHeight / 2;
      this.drawWheel(x, y, radius, beat, activeBar, activeStepInBar);
      this.labels[beat]?.setPosition(x, y + radius + 13);
    }
  }

  private drawWheel(
    x: number,
    y: number,
    radius: number,
    beat: number,
    activeBar: number,
    activeStepInBar: number
  ): void {
    const subdivision = this.pattern.subdivision;
    for (let segment = 0; segment < subdivision; segment += 1) {
      const absoluteStep =
        activeBar * 4 * subdivision + beat * subdivision + segment;
      const events = this.pattern.events.filter(
        (event) => event.step === absoluteStep
      );
      const low = events.some((event) => event.voice === 'low');
      const high = events.some((event) => event.voice === 'high');
      const start = -Math.PI / 2 + (segment / subdivision) * Math.PI * 2;
      const end = -Math.PI / 2 + ((segment + 1) / subdivision) * Math.PI * 2;
      const fill = low ? COLORS.warm : high ? COLORS.cool : COLORS.paper;
      this.graphics.fillStyle(fill, low || high ? 1 : 0.88);
      this.graphics.beginPath();
      this.graphics.moveTo(x, y);
      this.graphics.arc(x, y, radius, start, end, false);
      this.graphics.closePath();
      this.graphics.fillPath();
      this.graphics.lineStyle(2, COLORS.ink, 0.72);
      this.graphics.strokePath();
      if (low && high) {
        this.graphics.fillStyle(COLORS.cool, 1);
        this.graphics.beginPath();
        this.graphics.moveTo(x, y);
        this.graphics.arc(x, y, radius * 0.55, start, end, false);
        this.graphics.closePath();
        this.graphics.fillPath();
      }
      const active = beat * subdivision + segment === activeStepInBar;
      if (active) {
        this.graphics.lineStyle(5, COLORS.yellow, 1);
        this.graphics.beginPath();
        this.graphics.arc(x, y, radius + 5, start + 0.02, end - 0.02, false);
        this.graphics.strokePath();
      }
    }
    this.graphics.fillStyle(COLORS.ink, 0.12);
    this.graphics.fillCircle(x, y, Math.max(4, radius * 0.09));
    if (subdivision === 3) {
      this.graphics.fillStyle(COLORS.ink, 0.85);
      this.graphics.fillCircle(x, y - radius - 9, 8);
    }
  }
}
