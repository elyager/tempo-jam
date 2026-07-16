import * as Phaser from 'phaser';
import type { PatternDefinition } from '../../shared/api';
import { createPhrase, GENRES } from '../../shared/rhythm';
import { BeatWheels } from '../BeatWheels';
import { appState, type SessionOptions } from '../state';
import { addBackdrop, addButton, type Button } from '../ui';
import {
  COLORS,
  DISPLAY_FONT,
  FONT_FAMILY,
  TEXT_RESOLUTION,
  prefersReducedMotion,
} from '../theme';

export class Tutorial extends Phaser.Scene {
  private options: SessionOptions;
  private page = 0;
  private heading: Phaser.GameObjects.Text;
  private copy: Phaser.GameObjects.Text;
  private progress: Phaser.GameObjects.Text;
  private wheels: BeatWheels;
  private nextButton: Button;
  private lowPad: Phaser.GameObjects.Rectangle;
  private highPad: Phaser.GameObjects.Rectangle;
  private lowLabel: Phaser.GameObjects.Text;
  private highLabel: Phaser.GameObjects.Text;
  private resizeHandler: () => void;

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
    addBackdrop(this);
    const pattern: PatternDefinition = createPhrase(
      this.options.genre,
      17,
      0,
      1,
      0.8
    );
    this.wheels = new BeatWheels(this, pattern);
    this.heading = this.add
      .text(0, 0, '', {
        fontFamily: DISPLAY_FONT,
        fontSize: '34px',
        color: '#f4f6ff',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.copy = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        color: '#7f89a8',
        align: 'center',
        lineSpacing: 8,
        wordWrap: { width: 620 },
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.progress = this.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontStyle: 'bold',
        fontSize: '14px',
        color: '#7f89a8',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.lowPad = this.add
      .rectangle(0, 0, 240, 120, COLORS.warm)
      .setStrokeStyle(4, COLORS.ink)
      .setInteractive({ useHandCursor: true });
    this.highPad = this.add
      .rectangle(0, 0, 240, 120, COLORS.cool)
      .setStrokeStyle(4, COLORS.ink)
      .setInteractive({ useHandCursor: true });
    const config = GENRES[this.options.genre];
    this.lowLabel = this.add
      .text(0, 0, `LOW\n${config.lowInstrument}`, {
        fontFamily: DISPLAY_FONT,
        fontSize: '19px',
        color: '#070812',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.highLabel = this.add
      .text(0, 0, `HIGH\n${config.highInstrument}`, {
        fontFamily: DISPLAY_FONT,
        fontSize: '19px',
        color: '#070812',
        align: 'center',
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0.5);
    this.lowPad.on('pointerdown', () => this.flashPad(this.lowPad));
    this.highPad.on('pointerdown', () => this.flashPad(this.highPad));
    this.nextButton = addButton(this, 'NEXT', COLORS.yellow, () =>
      this.advance()
    );
    this.resizeHandler = () => this.layout();
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.resizeHandler);
      this.wheels.destroy();
    });
    this.renderPage();
    this.layout();
  }

  private advance(): void {
    if (this.page < 2) {
      this.page += 1;
      this.renderPage();
      return;
    }
    appState.completeTutorial();
    this.scene.start('Game', this.options);
  }

  private renderPage(): void {
    const pages = [
      {
        heading: '1. HEAR IT',
        copy: 'The drum crew plays a short phrase first.\nWatch the yellow playhead sweep through every beat.',
      },
      {
        heading: '2. READ IT',
        copy: 'Each circle is one beat. Its slices show eighths, triplets, or sixteenths.\nWarm slices are LOW. Blue slices are HIGH.',
      },
      {
        heading: '3. PLAY IT BACK',
        copy: 'Tap the two pads when the playhead reaches their colored slices.\nPerfect and Good hits build life; misses drain it in Daily Jam.',
      },
    ];
    const page = pages[this.page] ?? pages[0];
    if (!page) return;
    this.heading.setText(page.heading);
    this.copy.setText(page.copy);
    this.progress.setText(`${this.page + 1} / 3`);
    this.nextButton.label.setText(this.page === 2 ? 'START JAMMING' : 'NEXT');
    this.wheels.setProgress(
      this.page === 0 ? 0.3 : this.page === 1 ? 0.55 : 0.78
    );
  }

  private flashPad(pad: Phaser.GameObjects.Rectangle): void {
    if (prefersReducedMotion()) return;
    this.tweens.add({
      targets: pad,
      scaleX: 0.94,
      scaleY: 0.94,
      yoyo: true,
      duration: 85,
    });
  }

  private layout(): void {
    const { width, height } = this.scale;
    const portrait = height >= width * 0.9;
    this.progress.setPosition(width / 2, 34);
    this.heading.setPosition(
      width / 2,
      portrait ? height * 0.11 : height * 0.12
    );
    this.copy.setWordWrapWidth(Math.min(width - 50, 680));
    this.copy.setPosition(width / 2, portrait ? height * 0.23 : height * 0.25);
    this.wheels.setArea(
      portrait ? width * 0.12 : width * 0.23,
      portrait ? height * 0.32 : height * 0.36,
      portrait ? width * 0.76 : width * 0.54,
      portrait ? height * 0.29 : height * 0.24
    );
    const padY = portrait ? height * 0.72 : height * 0.73;
    const padWidth = Math.min(portrait ? width * 0.38 : width * 0.26, 280);
    const padHeight = Math.min(120, height * 0.16);
    this.lowPad
      .setPosition(width / 2 - padWidth * 0.58, padY)
      .setSize(padWidth, padHeight);
    this.highPad
      .setPosition(width / 2 + padWidth * 0.58, padY)
      .setSize(padWidth, padHeight);
    this.lowLabel.setPosition(this.lowPad.x, this.lowPad.y);
    this.highLabel.setPosition(this.highPad.x, this.highPad.y);
    this.nextButton.setPosition(
      width / 2,
      portrait ? height * 0.91 : height * 0.91
    );
    this.nextButton.setSize(Math.min(330, width - 60), 58);
  }
}
