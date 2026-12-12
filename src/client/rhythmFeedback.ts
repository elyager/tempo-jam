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

export type TimingHint = 'EARLY' | 'LATE' | '';

export type LiveHitEvaluation = {
  grade: HitGrade;
  deltaMs: number;
  matchedIndex: number;
  step: number;
  timingHint: TimingHint;
};

export type HitFeedback = {
  voice: DrumVoice;
  grade: HitGrade;
  x: number;
  y: number;
  combo: number;
  timingHint?: TimingHint;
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

export function evaluateLiveHit(
  pattern: PatternDefinition,
  hit: HitEvent,
  matchedIndices: Set<number>
): LiveHitEvaluation {
  let bestIndex = -1;
  let bestAbs = Number.POSITIVE_INFINITY;
  let bestSigned = 0;

  pattern.events.forEach((event, index) => {
    if (matchedIndices.has(index)) return;
    if (event.voice !== hit.voice) return;
    const expected = expectedOffsetMs(pattern, event);
    const signed = hit.offsetMs - expected;
    const abs = Math.abs(signed);
    if (abs <= GOOD_WINDOW_MS && abs < bestAbs) {
      bestAbs = abs;
      bestSigned = signed;
      bestIndex = index;
    }
  });

  if (bestIndex < 0) {
    return {
      grade: 'miss',
      deltaMs: 0,
      matchedIndex: -1,
      step: -1,
      timingHint: '',
    };
  }

  const matchedEvent = pattern.events[bestIndex];
  const grade: HitGrade = bestAbs <= PERFECT_WINDOW_MS ? 'perfect' : 'good';
  const timingHint: TimingHint =
    grade === 'good' && bestAbs > 24
      ? bestSigned < 0
        ? 'EARLY'
        : 'LATE'
      : '';

  return {
    grade,
    deltaMs: bestSigned,
    matchedIndex: bestIndex,
    step: matchedEvent ? matchedEvent.step : -1,
    timingHint,
  };
}
