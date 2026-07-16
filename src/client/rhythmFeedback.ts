import type {
  DrumVoice,
  HitEvent,
  HitGrade,
  PatternDefinition,
} from '../shared/api';
import {
  GOOD_WINDOW_MS,
  PERFECT_WINDOW_MS,
  expectedOffsetMs,
} from '../shared/rhythm';

export type PhrasePhase =
  'countIn' | 'demonstrate' | 'respond' | 'judging' | 'complete';

export type HitFeedback = {
  voice: DrumVoice;
  grade: HitGrade;
  x: number;
  y: number;
  combo: number;
};

export function previewHitGrade(
  pattern: PatternDefinition,
  hit: HitEvent
): HitGrade {
  let nearestDistance = Number.POSITIVE_INFINITY;
  pattern.events.forEach((event) => {
    if (event.voice !== hit.voice) return;
    nearestDistance = Math.min(
      nearestDistance,
      Math.abs(expectedOffsetMs(pattern, event) - hit.offsetMs)
    );
  });
  if (nearestDistance <= PERFECT_WINDOW_MS) return 'perfect';
  if (nearestDistance <= GOOD_WINDOW_MS) return 'good';
  return 'miss';
}
