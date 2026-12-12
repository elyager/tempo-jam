import { GameObjects, Scene } from 'phaser';
import { GENRE_ORDER, GENRES } from '../../shared/rhythm';
import { ALL_DRUM_SAMPLES } from '../audio/drumSamples';
import { appState } from '../state';
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  TEXT_RESOLUTION,
  colorHex,
  createStageBackground,
  drawChamferedRect,
  prefersReducedMotion,
} from '../theme';

const STATUS_STEPS = [
  'TUNING DRUM KIT',
  'LOADING WORLD GROOVES',
  'SYNCING AUDIO CLOCK',
  'READY TO JAM',
];

export class Preloader extends Scene {
  private layout: GameObjects.Container | null = null;
  private fillBar: GameObjects.Rectangle | null = null;
  private spark: GameObjects.Arc | null = null;
  private statusText: GameObjects.Text | null = null;
  private barWidth = 360;
  private barCenterX = 0;
  private progress = 0;

  constructor() {
    super('Preloader');
  }

  preload(): void {
    void appState.loadBootstrap();
    this.buildUi();
    this.scale.on('resize', this.buildUi, this);

    this.load.on('progress', (value: number) => {
      this.progress = value;
      this.updateProgressBar(value);
    });

    this.load.spritesheet('crew', 'assets/crew-atlas.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    ALL_DRUM_SAMPLES.forEach(({ key, sources }) => {
      this.load.audio(key, sources);
    });
  }

  create(): void {
    this.progress = 1;
    this.updateProgressBar(1);

    GENRE_ORDER.forEach((genre) => {
      const key = `crew-${genre}-idle`;
      if (this.anims.exists(key)) return;
      this.anims.create({
        key,
        frames: [{ key: 'crew', frame: GENRES[genre].mascotFrame }],
        frameRate: 1,
        repeat: -1,
      });
    });

    this.events.once('shutdown', () => {
      this.scale.off('resize', this.buildUi, this);
    });

    this.time.delayedCall(prefersReducedMotion() ? 60 : 180, () => {
      if (prefersReducedMotion()) {
        this.scene.start('MainMenu');
        return;
      }
      this.cameras.main.fadeOut(150, 7, 8, 18);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('MainMenu');
      });
    });
  }

  private buildUi(): void {
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);
    this.layout.add(createStageBackground(this, width, height, COLORS.cyan));

    const title = this.add
      .text(width / 2, height * 0.42, 'TEMPO JAM', {
        fontFamily: FONT_DISPLAY,
        fontSize: `${Math.max(54, Math.min(88, width * 0.11))}px`,
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    title.setShadow(4, 0, colorHex(COLORS.magenta), 0, true, false);

    this.statusText = this.add
      .text(width / 2, height * 0.53, STATUS_STEPS[0] ?? 'LOADING', {
        fontFamily: FONT_MONO,
        fontSize: '11px',
        color: colorHex(COLORS.cyan),
        letterSpacing: 2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    this.barWidth = Math.min(width * 0.68, 420);
    this.barCenterX = width / 2;
    const barY = height * 0.59;
    const track = this.add.graphics().setPosition(this.barCenterX, barY);
    drawChamferedRect(
      track,
      this.barWidth,
      14,
      COLORS.surface,
      COLORS.cyan,
      0.96,
      4
    );

    this.fillBar = this.add
      .rectangle(this.barCenterX - (this.barWidth - 8) / 2, barY, 0, 6, COLORS.cyan)
      .setOrigin(0, 0.5);
    this.spark = this.add.circle(
      this.barCenterX - (this.barWidth - 8) / 2,
      barY,
      4.5,
      COLORS.magenta
    );

    this.layout.add([title, this.statusText, track, this.fillBar, this.spark]);
    this.updateProgressBar(this.progress);
  }

  private updateProgressBar(value: number): void {
    if (!this.fillBar || !this.spark || !this.statusText) return;
    const clamped = Math.max(0.04, Math.min(1, value));
    const maxFill = this.barWidth - 8;
    const currentWidth = maxFill * clamped;
    this.fillBar.width = currentWidth;
    this.spark.x = this.barCenterX - maxFill / 2 + currentWidth;

    const stepIndex = Math.min(
      STATUS_STEPS.length - 1,
      Math.floor(clamped * STATUS_STEPS.length)
    );
    const label = STATUS_STEPS[stepIndex] ?? 'READY TO JAM';
    this.statusText.setText(`${label} // ${Math.round(clamped * 100)}%`);
  }
}
