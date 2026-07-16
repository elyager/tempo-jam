import { GameObjects, Geom, Scene } from 'phaser';

export const COLORS = {
  background: 0x070812,
  surface: 0x111426,
  surfaceRaised: 0x1b2037,
  cyan: 0x00e5ff,
  magenta: 0xff2ba6,
  highlight: 0xffe85c,
  success: 0x61ffb5,
  danger: 0xff4365,
  text: 0xf4f6ff,
  muted: 0x7f89a8,
  white: 0xffffff,
  // Compatibility aliases used by the rhythm notation and tutorial systems.
  warm: 0x00e5ff,
  warmDark: 0x008c9c,
  cool: 0xff2ba6,
  coolDark: 0xa71670,
  paper: 0x1b2037,
  ink: 0xf4f6ff,
  yellow: 0xffe85c,
  cream: 0x070812,
  mint: 0x00e5ff,
  shadow: 0x000000,
} as const;

export const FONT_DISPLAY = 'Teko';
export const FONT_UI = 'Space Grotesk';
export const FONT_MONO = 'IBM Plex Mono';
export const FONT_FAMILY = FONT_UI;
export const DISPLAY_FONT = FONT_DISPLAY;
export const TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 3);

export type ArcadeButtonOptions = {
  accent?: number;
  width?: number;
  height?: number;
  fontSize?: number;
  secondary?: boolean;
};

export function colorHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export const cssColor = colorHex;

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function drawChamferedRect(
  graphics: GameObjects.Graphics,
  width: number,
  height: number,
  fill: number,
  border: number,
  alpha = 1,
  cut = 12
): void {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  graphics.clear();
  graphics.fillStyle(fill, alpha);
  graphics.lineStyle(1.5, border, 0.72);
  graphics.beginPath();
  graphics.moveTo(-halfWidth + cut, -halfHeight);
  graphics.lineTo(halfWidth - cut, -halfHeight);
  graphics.lineTo(halfWidth, -halfHeight + cut);
  graphics.lineTo(halfWidth, halfHeight - cut);
  graphics.lineTo(halfWidth - cut, halfHeight);
  graphics.lineTo(-halfWidth + cut, halfHeight);
  graphics.lineTo(-halfWidth, halfHeight - cut);
  graphics.lineTo(-halfWidth, -halfHeight + cut);
  graphics.closePath();
  graphics.fillPath();
  graphics.strokePath();
}

export function createStageBackground(
  scene: Scene,
  width: number,
  height: number,
  accent: number = COLORS.cyan
): GameObjects.Container {
  const container = scene.add.container(0, 0);
  const background = scene.add.rectangle(
    width / 2,
    height / 2,
    width,
    height,
    COLORS.background
  );
  container.add(background);

  const glow = scene.add.graphics();
  glow.fillStyle(accent, 0.07);
  glow.fillCircle(width * 0.2, height * 0.18, Math.max(width, height) * 0.34);
  glow.fillStyle(COLORS.magenta, 0.055);
  glow.fillCircle(width * 0.86, height * 0.82, Math.max(width, height) * 0.3);
  container.add(glow);

  const grid = scene.add.graphics();
  grid.lineStyle(1, COLORS.white, 0.035);
  const gridSize = Math.max(48, Math.min(76, width / 12));
  for (let x = -height; x < width + height; x += gridSize) {
    grid.lineBetween(x, 0, x + height, height);
  }
  for (let y = 0; y <= height; y += gridSize) {
    grid.lineBetween(0, y, width, y);
  }
  container.add(grid);

  const edge = scene.add.graphics();
  edge.lineStyle(2, COLORS.cyan, 0.45);
  edge.lineBetween(18, 18, Math.min(width * 0.22, 230), 18);
  edge.lineBetween(18, 18, 18, 66);
  edge.lineStyle(2, COLORS.magenta, 0.42);
  edge.lineBetween(
    width - 18,
    height - 18,
    width - Math.min(width * 0.22, 230),
    height - 18
  );
  edge.lineBetween(width - 18, height - 18, width - 18, height - 66);
  container.add(edge);

  return container;
}

export function createArcadeButton(
  scene: Scene,
  x: number,
  y: number,
  label: string,
  onActivate: () => void,
  options: ArcadeButtonOptions = {}
): GameObjects.Container {
  const width = options.width ?? 260;
  const height = options.height ?? 58;
  const accent = options.accent ?? COLORS.cyan;
  const container = scene.add.container(x, y);
  const panel = scene.add.graphics();
  const labelText = scene.add
    .text(0, 1, label.toUpperCase(), {
      fontFamily: FONT_UI,
      fontSize: `${options.fontSize ?? 18}px`,
      fontStyle: '600',
      color: colorHex(options.secondary ? COLORS.text : COLORS.background),
      letterSpacing: 1.5,
      resolution: TEXT_RESOLUTION,
    })
    .setOrigin(0.5);

  const draw = (hovered: boolean, pressed: boolean): void => {
    const fill = options.secondary
      ? hovered
        ? COLORS.surfaceRaised
        : COLORS.surface
      : accent;
    drawChamferedRect(panel, width, height, fill, accent, 1, 10);
    panel.setAlpha(pressed ? 0.82 : 1);
    labelText.setColor(
      colorHex(
        options.secondary
          ? hovered
            ? COLORS.white
            : COLORS.text
          : COLORS.background
      )
    );
  };

  draw(false, false);
  container.add([panel, labelText]);
  container.setSize(width, height);
  container.setInteractive(
    new Geom.Rectangle(0, 0, width, height),
    Geom.Rectangle.Contains
  );
  container.input!.cursor = 'pointer';
  container
    .on('pointerover', () => draw(true, false))
    .on('pointerout', () => {
      draw(false, false);
    })
    .on('pointerdown', () => {
      draw(true, true);
    })
    .on('pointerup', () => {
      draw(true, false);
      onActivate();
    });
  return container;
}

export function createSectionLabel(
  scene: Scene,
  x: number,
  y: number,
  label: string,
  accent: number = COLORS.cyan
): GameObjects.Container {
  const container = scene.add.container(x, y);
  const marker = scene.add.rectangle(0, 0, 8, 18, accent).setOrigin(0, 0.5);
  const text = scene.add
    .text(18, 0, label.toUpperCase(), {
      fontFamily: FONT_MONO,
      fontSize: '12px',
      color: colorHex(accent),
      letterSpacing: 1.6,
      resolution: TEXT_RESOLUTION,
    })
    .setOrigin(0, 0.5);
  container.add([marker, text]);
  return container;
}
