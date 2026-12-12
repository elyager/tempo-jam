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
  shadow: 0x000000,
  // Compatibility aliases
  warm: 0x00e5ff,
  warmDark: 0x008c9c,
  cool: 0xff2ba6,
  coolDark: 0xa71670,
  paper: 0x1b2037,
  ink: 0xf4f6ff,
  yellow: 0xffe85c,
  cream: 0x070812,
  mint: 0x00e5ff,
} as const;

export const FONT_DISPLAY = 'Teko';
export const FONT_UI = 'Space Grotesk';
export const FONT_MONO = 'IBM Plex Mono';
export const FONT_FAMILY = FONT_UI;
export const DISPLAY_FONT = FONT_DISPLAY;
export const TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 2);

export type ArcadeButtonOptions = {
  accent?: number;
  width?: number;
  height?: number;
  fontSize?: number;
  secondary?: boolean;
  disabled?: boolean;
};

export type StageBackgroundHandle = {
  container: GameObjects.Container;
  pulse: (intensity?: number) => void;
};

export type GradeRank = 'S+' | 'S' | 'A' | 'B' | 'C' | 'D';

export function colorHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export const cssColor = colorHex;

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function gradeForAccuracy(accuracy: number, perfectPhrases = 0): GradeRank {
  if (accuracy >= 98 && perfectPhrases >= 1) return 'S+';
  if (accuracy >= 94) return 'S';
  if (accuracy >= 84) return 'A';
  if (accuracy >= 70) return 'B';
  if (accuracy >= 55) return 'C';
  return 'D';
}

export function gradeColor(grade: GradeRank): number {
  if (grade === 'S+' || grade === 'S') return COLORS.highlight;
  if (grade === 'A') return COLORS.success;
  if (grade === 'B') return COLORS.cyan;
  if (grade === 'C') return COLORS.magenta;
  return COLORS.muted;
}

export function formatUtcCountdown(now = new Date()): string {
  const nextJam = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 5)
  );
  if (nextJam.getTime() <= now.getTime()) {
    nextJam.setUTCDate(nextJam.getUTCDate() + 1);
  }
  const remainingSeconds = Math.max(
    0,
    Math.floor((nextJam.getTime() - now.getTime()) / 1000)
  );
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  return `${hours.toString().padStart(2, '0')}H ${minutes.toString().padStart(2, '0')}M`;
}

export function drawChamferedRect(
  graphics: GameObjects.Graphics,
  width: number,
  height: number,
  fill: number,
  border: number,
  alpha = 1,
  cut = 12,
  lineWidth = 1.5,
  borderAlpha = 0.72
): void {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const clampedCut = Math.min(cut, halfWidth * 0.45, halfHeight * 0.45);
  graphics.clear();
  graphics.fillStyle(fill, alpha);
  graphics.lineStyle(lineWidth, border, borderAlpha);
  graphics.beginPath();
  graphics.moveTo(-halfWidth + clampedCut, -halfHeight);
  graphics.lineTo(halfWidth - clampedCut, -halfHeight);
  graphics.lineTo(halfWidth, -halfHeight + clampedCut);
  graphics.lineTo(halfWidth, halfHeight - clampedCut);
  graphics.lineTo(halfWidth - clampedCut, halfHeight);
  graphics.lineTo(-halfWidth + clampedCut, halfHeight);
  graphics.lineTo(-halfWidth, halfHeight - clampedCut);
  graphics.lineTo(-halfWidth, -halfHeight + clampedCut);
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
  return createReactiveStageBackground(scene, width, height, accent).container;
}

export function createReactiveStageBackground(
  scene: Scene,
  width: number,
  height: number,
  accent: number = COLORS.cyan
): StageBackgroundHandle {
  const container = scene.add.container(0, 0);
  const background = scene.add.rectangle(
    width / 2,
    height / 2,
    width,
    height,
    COLORS.background
  );
  container.add(background);

  const glowRadius = Math.max(width, height) * 0.36;
  const leftGlow = scene.add.circle(
    width * 0.16,
    height * 0.14,
    glowRadius,
    accent,
    0.08
  );
  const rightGlow = scene.add.circle(
    width * 0.86,
    height * 0.86,
    glowRadius * 0.86,
    COLORS.magenta,
    0.06
  );
  container.add([leftGlow, rightGlow]);

  const grid = scene.add.graphics();
  grid.lineStyle(1, COLORS.white, 0.032);
  const gridSize = Math.max(48, Math.min(72, Math.round(width / 13)));
  for (let x = 0; x <= width; x += gridSize) {
    grid.lineBetween(x, 0, x, height);
  }
  for (let y = 0; y <= height; y += gridSize) {
    grid.lineBetween(0, y, width, y);
  }
  grid.lineStyle(1, accent, 0.045);
  for (let x = -height; x < width + height; x += gridSize * 2) {
    grid.lineBetween(x, 0, x + height * 0.65, height);
  }
  container.add(grid);

  const edge = scene.add.graphics();
  edge.lineStyle(2, accent, 0.52);
  edge.lineBetween(16, 16, Math.min(width * 0.2, 200), 16);
  edge.lineBetween(16, 16, 16, 56);
  edge.lineStyle(2, COLORS.magenta, 0.45);
  edge.lineBetween(
    width - 16,
    height - 16,
    width - Math.min(width * 0.2, 200),
    height - 16
  );
  edge.lineBetween(width - 16, height - 16, width - 16, height - 56);
  container.add(edge);

  const pulse = (intensity = 1): void => {
    if (prefersReducedMotion()) return;
    scene.tweens.killTweensOf([leftGlow, rightGlow]);
    leftGlow.setAlpha(0.08 + 0.055 * intensity);
    rightGlow.setAlpha(0.06 + 0.04 * intensity);
    scene.tweens.add({
      targets: leftGlow,
      alpha: 0.08,
      duration: 240,
      ease: 'Quad.Out',
    });
    scene.tweens.add({
      targets: rightGlow,
      alpha: 0.06,
      duration: 240,
      ease: 'Quad.Out',
    });
  };

  return { container, pulse };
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
  const height = Math.max(44, options.height ?? 54);
  const accent = options.accent ?? COLORS.cyan;
  const disabled = options.disabled ?? false;
  const container = scene.add.container(x, y);
  const panel = scene.add.graphics();
  const accentBar = scene.add.graphics();
  const labelText = scene.add
    .text(0, 0, label.toUpperCase(), {
      fontFamily: FONT_UI,
      fontSize: `${options.fontSize ?? 16}px`,
      fontStyle: '600',
      color: colorHex(options.secondary ? COLORS.text : COLORS.background),
      letterSpacing: 1.4,
      resolution: TEXT_RESOLUTION,
    })
    .setOrigin(0.5);

  const draw = (hovered: boolean, pressed: boolean): void => {
    const fill = options.secondary
      ? hovered
        ? COLORS.surfaceRaised
        : COLORS.surface
      : accent;
    drawChamferedRect(
      panel,
      width,
      height,
      fill,
      accent,
      pressed ? 0.86 : 1,
      10,
      hovered ? 2 : 1.5,
      hovered ? 0.96 : 0.72
    );
    accentBar.clear();
    if (options.secondary) {
      accentBar.fillStyle(accent, hovered ? 1 : 0.75);
      accentBar.fillRect(-width / 2 + 12, height / 2 - 3, width - 24, 2.5);
    }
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
  container.add([panel, accentBar, labelText]);
  container.setSize(width, height);

  if (disabled) {
    container.setAlpha(0.42);
    return container;
  }

  container.setInteractive(
    new Geom.Rectangle(0, 0, width, height),
    Geom.Rectangle.Contains
  );
  if (container.input) container.input.cursor = 'pointer';
  let isDown = false;
  container
    .on('pointerover', () => {
      draw(true, isDown);
      if (!prefersReducedMotion()) {
        scene.tweens.add({
          targets: container,
          scale: 1.015,
          duration: 100,
          ease: 'Quad.Out',
        });
      }
    })
    .on('pointerout', () => {
      isDown = false;
      draw(false, false);
      container.setScale(1);
    })
    .on('pointerdown', () => {
      isDown = true;
      draw(true, true);
      if (!prefersReducedMotion()) {
        container.setScale(0.975);
      }
    })
    .on('pointerup', () => {
      if (!isDown) return;
      isDown = false;
      draw(true, false);
      container.setScale(1);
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
  const marker = scene.add.rectangle(0, 0, 6, 15, accent).setOrigin(0, 0.5);
  const text = scene.add
    .text(14, 0, label.toUpperCase(), {
      fontFamily: FONT_MONO,
      fontSize: '11px',
      color: colorHex(accent),
      letterSpacing: 1.6,
      resolution: TEXT_RESOLUTION,
    })
    .setOrigin(0, 0.5);
  container.add([marker, text]);
  return container;
}

export function drawDifficultyDiamonds(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  tier: number,
  accent: number,
  size = 5,
  spacing = 14
): void {
  for (let i = 0; i < 4; i += 1) {
    const cx = x + i * spacing;
    const active = i < tier;
    graphics.fillStyle(active ? accent : COLORS.surfaceRaised, active ? 1 : 0.9);
    graphics.lineStyle(1, active ? COLORS.white : COLORS.muted, active ? 0.8 : 0.45);
    graphics.beginPath();
    graphics.moveTo(cx, y - size);
    graphics.lineTo(cx + size, y);
    graphics.lineTo(cx, y + size);
    graphics.lineTo(cx - size, y);
    graphics.closePath();
    graphics.fillPath();
    graphics.strokePath();
  }
}
