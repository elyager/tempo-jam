import { describe, expect, it } from 'vitest';
import type { PatternDefinition } from '../shared/api';
import { GOOD_WINDOW_MS, PERFECT_WINDOW_MS } from '../shared/rhythm';
import { previewHitGrade } from './rhythmFeedback';

const pattern: PatternDefinition = {
  id: 'feedback-test',
  genre: 'funk',
  tier: 1,
  subdivision: 1,
  beats: 4,
  bpm: 60,
  events: [
    { step: 0, voice: 'low' },
    { step: 0, voice: 'high' },
  ],
};

describe('live hit feedback', () => {
  it('uses the exact scoring boundaries', () => {
    expect(
      previewHitGrade(pattern, {
        voice: 'low',
        offsetMs: PERFECT_WINDOW_MS,
      })
    ).toBe('perfect');
    expect(
      previewHitGrade(pattern, {
        voice: 'low',
        offsetMs: PERFECT_WINDOW_MS + 1,
      })
    ).toBe('good');
    expect(
      previewHitGrade(pattern, {
        voice: 'low',
        offsetMs: GOOD_WINDOW_MS + 1,
      })
    ).toBe('miss');
  });

  it('grades simultaneous low and high voices independently', () => {
    expect(previewHitGrade(pattern, { voice: 'low', offsetMs: 0 })).toBe(
      'perfect'
    );
    expect(previewHitGrade(pattern, { voice: 'high', offsetMs: 12 })).toBe(
      'perfect'
    );
  });
});
