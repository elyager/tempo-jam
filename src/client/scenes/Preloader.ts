import { GameObjects, Scene } from 'phaser';
import { GENRE_ORDER, GENRES } from '../../shared/rhythm';
import { ALL_DRUM_SAMPLES } from '../audio/drumSamples';
import {
  COLORS,
  FONT_DISPLAY,
  FONT_MONO,
  TEXT_RESOLUTION,
  colorHex,
  createStageBackground,
  drawChamferedRect,
} from '../theme';

export class Preloader extends Scene {
  private layout: GameObjects.Container | null = null;

  constructor() {
    super('Preloader');
  }

  preload(): void {
    this.load.spritesheet('crew', 'assets/crew-atlas.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    ALL_DRUM_SAMPLES.forEach(({ key, sources }) => {
      this.load.audio(key, sources);
    });
  }

  create(): void {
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
    this.render();
    this.scale.on('resize', this.render, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.render, this);
    });

    this.time.delayedCall(420, () => {
      this.cameras.main.fadeOut(180, 7, 8, 18);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('MainMenu');
      });
    });
  }

  private render(): void {
    this.layout?.destroy(true);
    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.layout = this.add.container(0, 0);
    this.layout.add(createStageBackground(this, width, height));

    const title = this.add
      .text(width / 2, height * 0.42, 'TEMPO JAM', {
        fontFamily: FONT_DISPLAY,
        fontSize: `${Math.max(54, Math.min(88, width * 0.1))}px`,
        fontStyle: '600',
        color: colorHex(COLORS.text),
        letterSpacing: 3,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    title.setShadow(5, 0, colorHex(COLORS.magenta), 0, true, false);

    const label = this.add
      .text(width / 2, height * 0.53, 'LOADING RHYTHMS // READY', {
        fontFamily: FONT_MONO,
        fontSize: '12px',
        color: colorHex(COLORS.cyan),
        letterSpacing: 2,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);

    const progressWidth = Math.min(width * 0.68, 440);
    const track = this.add.graphics().setPosition(width / 2, height * 0.59);
    drawChamferedRect(
      track,
      progressWidth,
      14,
      COLORS.surface,
      COLORS.cyan,
      0.96,
      4
    );
    const fill = this.add
      .rectangle(width / 2, height * 0.59, progressWidth - 8, 6, COLORS.cyan)
      .setOrigin(0.5);
    const spark = this.add.circle(
      width / 2 + progressWidth / 2 - 7,
      height * 0.59,
      4,
      COLORS.magenta
    );
    this.layout.add([title, label, track, fill, spark]);
  }
}
