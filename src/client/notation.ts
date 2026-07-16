import {
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  Voice,
  VoiceMode,
} from 'vexflow';
import type { PatternDefinition } from '../shared/api';
import { cssColor, COLORS } from './theme';

function durationFor(pattern: PatternDefinition): string {
  if (pattern.subdivision === 1) return 'q';
  if (pattern.subdivision === 4) return '16';
  return '8';
}

export function renderNotation(
  pattern: PatternDefinition,
  width: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const height = 148;
  const renderer = new Renderer(canvas, Renderer.Backends.CANVAS);
  renderer.resize(width, height);
  const context = renderer.getContext();
  context.setFillStyle('#111426');
  context.fillRect(0, 0, width, height);
  context.setFillStyle('#f4f6ff');
  context.setStrokeStyle('#f4f6ff');

  const stave = new Stave(8, 18, width - 16);
  stave.setNumLines(3);
  stave.setContext(context).draw();
  const duration = durationFor(pattern);
  const totalSteps = pattern.beats * pattern.subdivision;
  const notes: StaveNote[] = [];
  for (let step = 0; step < totalSteps; step += 1) {
    const events = pattern.events.filter((event) => event.step === step);
    const hasLow = events.some((event) => event.voice === 'low');
    const hasHigh = events.some((event) => event.voice === 'high');
    const keys: string[] = [];
    if (hasLow) keys.push('c/4');
    if (hasHigh) keys.push('c/5');
    const note = new StaveNote({
      keys: keys.length > 0 ? keys : ['b/4'],
      duration: keys.length > 0 ? duration : `${duration}r`,
      stemDirection: 1,
    });
    if (hasLow)
      note.setKeyStyle(0, {
        fillStyle: cssColor(COLORS.warm),
        strokeStyle: cssColor(COLORS.warmDark),
      });
    if (hasHigh) {
      note.setKeyStyle(hasLow ? 1 : 0, {
        fillStyle: cssColor(COLORS.cool),
        strokeStyle: cssColor(COLORS.coolDark),
      });
    }
    notes.push(note);
  }

  const voice = new Voice({ numBeats: pattern.beats, beatValue: 4 }).setMode(
    VoiceMode.SOFT
  );
  voice.addTickables(notes);
  new Formatter().joinVoices([voice]).format([voice], width - 52);
  voice.draw(context, stave);

  context.setFont('bold 12px sans-serif');
  context.setFillStyle('#7f89a8');
  for (let beat = 0; beat < pattern.beats; beat += 1) {
    const label =
      pattern.subdivision === 4
        ? `${(beat % 4) + 1} e & a`
        : pattern.subdivision === 3
          ? `${(beat % 4) + 1} trip let`
          : pattern.subdivision === 2
            ? `${(beat % 4) + 1} &`
            : `${(beat % 4) + 1}`;
    const x = 28 + ((beat + 0.5) / pattern.beats) * (width - 50);
    context.fillText(label, x - context.measureText(label).width / 2, 136);
  }
  return canvas;
}
