import * as Phaser from 'phaser';
import type { DrumVoice, GenreId, HitGrade } from '../shared/api';
import { GENRES, mascotFrameNeedsCrop } from '../shared/rhythm';
import { COLORS, prefersReducedMotion } from './theme';

export class CrewPerformer {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly aura: Phaser.GameObjects.Graphics;
  private readonly scene: Phaser.Scene;
  private genre: GenreId;
  private idleTween: Phaser.Tweens.Tween | null = null;
  private baseScale = 1;
  private displaySize = 160;
  private flowTier = 0;

  constructor(scene: Phaser.Scene, genre: GenreId) {
    this.scene = scene;
    this.genre = genre;
    this.aura = scene.add.graphics().setDepth(4);
    this.sprite = scene.add
      .sprite(0, 0, 'crew', GENRES[genre].mascotFrame)
      .setDepth(5);
    this.sprite.setOrigin(0.5, 1);
    this.playIdle();
  }

  setGenre(genre: GenreId): void {
    this.genre = genre;
    this.sprite.setFrame(GENRES[genre].mascotFrame);
    this.applyFrameCrop();
    this.redrawAura();
    this.playIdle();
  }

  setPosition(x: number, y: number): void {
    this.sprite.setPosition(x, y);
    this.aura.setPosition(x, y - this.displaySize * 0.44);
  }

  setDisplaySize(size: number): void {
    this.displaySize = size;
    this.baseScale = size / 512;
    this.sprite.setScale(this.baseScale);
    this.aura.setPosition(this.sprite.x, this.sprite.y - size * 0.44);
    this.redrawAura();
  }

  setFlowTier(tier: number): void {
    if (this.flowTier === tier) return;
    this.flowTier = tier;
    this.redrawAura();
  }

  pulseBeat(accent = false): void {
    if (prefersReducedMotion()) return;
    const boost = accent ? 1.045 : 1.022;
    this.scene.tweens.add({
      targets: this.aura,
      scaleX: boost + this.flowTier * 0.03,
      scaleY: boost + this.flowTier * 0.03,
      duration: 120,
      ease: 'Quad.Out',
      yoyo: true,
    });
  }

  demonstrate(voice: DrumVoice): void {
    this.react(voice === 'low' ? -5.5 : 5.5, 1.07, 115);
  }

  hit(voice: DrumVoice, grade: HitGrade): void {
    if (grade === 'miss') {
      this.miss();
      return;
    }
    const strength = grade === 'perfect' ? 1.11 : 1.055;
    this.react(voice === 'low' ? -4.5 : 4.5, strength, 95);
  }

  miss(): void {
    if (prefersReducedMotion()) return;
    this.stopMotion();
    this.scene.tweens.add({
      targets: this.sprite,
      angle: { from: -5, to: 5 },
      alpha: { from: 0.58, to: 1 },
      duration: 70,
      yoyo: true,
      repeat: 2,
      onComplete: () => this.playIdle(),
    });
  }

  celebrate(): void {
    if (prefersReducedMotion()) return;
    this.stopMotion();
    const baseY = this.sprite.y;
    this.scene.tweens.add({
      targets: this.sprite,
      y: baseY - 22,
      scaleX: this.baseScale * 1.1,
      scaleY: this.baseScale * 1.1,
      duration: 140,
      ease: 'Quad.Out',
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        this.sprite.setPosition(this.sprite.x, baseY).setScale(this.baseScale);
        this.playIdle();
      },
    });
  }

  destroy(): void {
    this.stopMotion();
    this.aura.destroy();
    this.sprite.destroy();
  }

  private redrawAura(): void {
    this.aura.clear();
    const radius = this.displaySize * 0.44;
    const genreColor = GENRES[this.genre].accentColor;
    // Base stage spotlight halo
    this.aura.fillStyle(genreColor, 0.09 + this.flowTier * 0.05);
    this.aura.fillCircle(0, 0, radius);

    if (this.flowTier >= 1) {
      this.aura.lineStyle(2, COLORS.cyan, 0.55);
      this.aura.strokeCircle(0, 0, radius * 1.06);
    }
    if (this.flowTier >= 2) {
      this.aura.lineStyle(2.5, COLORS.highlight, 0.8);
      this.aura.strokeCircle(0, 0, radius * 1.18);
    }
  }

  private react(angle: number, scale: number, duration: number): void {
    if (prefersReducedMotion()) return;
    this.stopMotion();
    this.scene.tweens.add({
      targets: this.sprite,
      angle,
      scaleX: this.baseScale * scale,
      scaleY: this.baseScale * scale,
      duration,
      ease: 'Quad.Out',
      yoyo: true,
      onComplete: () => {
        this.sprite.setAngle(0).setScale(this.baseScale);
        this.playIdle();
      },
    });
  }

  private playIdle(): void {
    this.stopMotion();
    this.sprite
      .setFrame(GENRES[this.genre].mascotFrame)
      .setAngle(0)
      .setAlpha(1)
      .setScale(this.baseScale);
    this.applyFrameCrop();
    if (prefersReducedMotion()) return;
    const frame = GENRES[this.genre].mascotFrame;
    this.idleTween = this.scene.tweens.add({
      targets: this.sprite,
      scaleY: this.baseScale * (1.018 + (frame % 3) * 0.006),
      scaleX: this.baseScale * 0.988,
      duration: 480 + frame * 30,
      ease: 'Sine.InOut',
      yoyo: true,
      repeat: -1,
    });
  }

  private stopMotion(): void {
    this.idleTween?.stop();
    this.idleTween = null;
    this.scene.tweens.killTweensOf(this.sprite);
  }

  private applyFrameCrop(): void {
    if (mascotFrameNeedsCrop(GENRES[this.genre].mascotFrame)) {
      this.sprite.setCrop(0, 0, 480, 512);
    } else {
      this.sprite.setCrop();
    }
  }
}
