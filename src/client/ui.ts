import * as Phaser from 'phaser';
import {
  COLORS,
  DISPLAY_FONT,
  FONT_FAMILY,
  TEXT_RESOLUTION,
} from './theme';

export type Button = {
  container: Phaser.GameObjects.Container;
  background: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  setPosition: (x: number, y: number) => void;
  setSize: (width: number, height: number) => void;
  setEnabled: (enabled: boolean) => void;
};

export function addBackdrop(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const container = scene.add.container(0, 0);
  const base = scene.add.rectangle(0, 0, 1, 1, COLORS.cream).setOrigin(0);
  const topGlow = scene.add.circle(0, 0, 300, COLORS.mint, 0.08);
  const rightGlow = scene.add.circle(0, 0, 240, COLORS.cool, 0.06);
  const dots = scene.add.graphics();
  container.add([base, topGlow, rightGlow, dots]);

  const layout = (): void => {
    const { width, height } = scene.scale;
    base.setSize(width, height);
    topGlow.setPosition(width * 0.13, height * 0.08);
    rightGlow.setPosition(width * 0.93, height * 0.24);
    dots.clear();
    dots.fillStyle(COLORS.ink, 0.055);
    for (let x = 20; x < width; x += 36) {
      for (let y = 20; y < height; y += 36) dots.fillCircle(x, y, 2);
    }
  };
  layout();
  scene.scale.on('resize', layout);
  scene.events.once('shutdown', () => scene.scale.off('resize', layout));
  return container;
}

export function addButton(
  scene: Phaser.Scene,
  labelText: string,
  color: number,
  onPress: () => void
): Button {
  const background = scene.add
    .rectangle(0, 0, 260, 64, color, 1)
    .setStrokeStyle(2, COLORS.text, 0.58)
    .setInteractive({ useHandCursor: true });
  const shadow = scene.add.rectangle(4, 6, 260, 64, COLORS.shadow, 0.32);
  const label = scene.add
    .text(0, 0, labelText, {
      fontFamily: DISPLAY_FONT,
      fontSize: '22px',
      color: '#070812',
      align: 'center',
      resolution: TEXT_RESOLUTION,
    })
    .setOrigin(0.5);
  const container = scene.add.container(0, 0, [shadow, background, label]);
  let enabled = true;
  background.on('pointerdown', () => {
    if (!enabled) return;
    container.setScale(0.97);
  });
  background.on('pointerup', () => {
    container.setScale(1);
    if (enabled) onPress();
  });
  background.on('pointerout', () => container.setScale(1));
  return {
    container,
    background,
    label,
    setPosition: (x, y) => container.setPosition(x, y),
    setSize: (width, height) => {
      background.setSize(width, height);
      shadow.setSize(width, height).setPosition(5, 7);
    },
    setEnabled: (value) => {
      enabled = value;
      container.setAlpha(value ? 1 : 0.45);
      if (value) background.setInteractive({ useHandCursor: true });
      else background.disableInteractive();
    },
  };
}

export function addPill(
  scene: Phaser.Scene,
  text: string,
  color = COLORS.paper
): Phaser.GameObjects.Text {
  return scene.add.text(0, 0, text, {
    fontFamily: FONT_FAMILY,
    fontStyle: 'bold',
    fontSize: '15px',
    color: '#f4f6ff',
    backgroundColor: `#${color.toString(16).padStart(6, '0')}`,
    padding: { x: 12, y: 7 },
    resolution: TEXT_RESOLUTION,
  });
}

export function textStyle(
  size: number,
  color = '#f4f6ff'
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: FONT_FAMILY,
    fontSize: `${size}px`,
    color,
    resolution: TEXT_RESOLUTION,
  };
}
