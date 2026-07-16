import * as Phaser from 'phaser';
import type { DrumVoice, GenreId, HitGrade } from '../shared/api';
import { GENRES } from '../shared/rhythm';
import { prefersReducedMotion } from './theme';

export class CrewPerformer {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly scene: Phaser.Scene;
  private genre: GenreId;
  private idleTween: Phaser.Tweens.Tween | null = null;
  private baseScale = 1;

  constructor(scene: Phaser.Scene, genre: GenreId) {
    this.scene = scene;
    this.genre = genre;
    this.sprite = scene.add.sprite(0, 0, 'crew', GENRES[genre].mascotFrame);
    this.sprite.setOrigin(0.5, 1);
    this.playIdle();
  }

  setGenre(genre: GenreId): void {
    this.genre = genre;
    this.sprite.setFrame(GENRES[genre].mascotFrame);
    this.applyFrameCrop();
    this.playIdle();
  }

  setDisplaySize(size: number): void {
    this.baseScale = size / 512;
    this.sprite.setScale(this.baseScale);
  }

  demonstrate(voice: DrumVoice): void {
    this.react(voice === 'low' ? -5 : 5, 1.06, 120);
  }

  hit(voice: DrumVoice, grade: HitGrade): void {
    if (grade === 'miss') {
      this.miss();
      return;
    }
    const strength = grade === 'perfect' ? 1.1 : 1.05;
    this.react(voice === 'low' ? -4 : 4, strength, 95);
  }

  miss(): void {
    if (prefersReducedMotion()) return;
    this.stopMotion();
    this.scene.tweens.add({
      targets: this.sprite,
      angle: { from: -4, to: 4 },
      alpha: { from: 0.55, to: 1 },
      duration: 75,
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
      y: baseY - 24,
      scaleX: this.baseScale * 1.08,
      scaleY: this.baseScale * 1.08,
      duration: 150,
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
    this.sprite.destroy();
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
      scaleY: this.baseScale * (1.015 + (frame % 3) * 0.006),
      scaleX: this.baseScale * 0.99,
      duration: 520 + frame * 35,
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
    if (this.genre === 'funk') this.sprite.setCrop(0, 0, 480, 512);
    else this.sprite.setCrop();
  }
}
