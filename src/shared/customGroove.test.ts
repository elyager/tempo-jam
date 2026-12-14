import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CHALLENGE_PHRASES,
  createDefaultCustomGroove,
  customGrooveToPattern,
  decodeCustomGrooveCode,
  encodeCustomGrooveCode,
  replayCustomChallengeRun,
  resizeGroovePattern,
  togglePatternStep,
  validateCustomGroove,
} from './customGroove';
import { expectedOffsetMs } from './rhythm';

describe('custom groove validation and codec', () => {
  it('validates patterns, lengths, bpm, and non-empty hits', () => {
    const valid = validateCustomGroove({
      title: 'Bossa Pocket',
      genre: 'bossa',
      subdivision: 2,
      bpm: 118,
      pattern: 'l--hl-h-',
    });
    expect(valid.ok).toBe(true);

    const empty = validateCustomGroove({
      title: 'Silent',
      genre: 'reggae',
      subdivision: 1,
      bpm: 80,
      pattern: '----',
    });
    expect(empty.ok).toBe(false);

    const wrongLength = validateCustomGroove({
      title: 'Mismatch',
      genre: 'jazz',
      subdivision: 3,
      bpm: 120,
      pattern: 'l-hl',
    });
    expect(wrongLength.ok).toBe(false);

    const outOfRangeBpm = validateCustomGroove({
      title: 'Too Fast',
      genre: 'funk',
      subdivision: 2,
      bpm: 220,
      pattern: 'l-h-l-h-',
    });
    expect(outOfRangeBpm.ok).toBe(false);
  });

  it('round-trips custom grooves through shareable codes even inside comment text', () => {
    const groove = createDefaultCustomGroove('flamenco');
    groove.title = 'Sevilla Compás ✦';
    groove.subdivision = 3;
    groove.pattern = 'l-hh-ll-hh-l';

    const code = encodeCustomGrooveCode(groove);
    expect(code.startsWith('TJC1-')).toBe(true);

    const decoded = decodeCustomGrooveCode(
      `Check out my groove: ${code} on r/tempo_jam!`
    );
    expect(decoded).toEqual({ ok: true, value: groove });
  });

  it('toggles steps between rest, low, high, and both', () => {
    let pattern = '----';
    pattern = togglePatternStep(pattern, 0, 'low');
    expect(pattern).toBe('l---');
    pattern = togglePatternStep(pattern, 0, 'high');
    expect(pattern).toBe('b---');
    pattern = togglePatternStep(pattern, 0, 'low');
    expect(pattern).toBe('h---');
    pattern = togglePatternStep(pattern, 0, 'high');
    expect(pattern).toBe('----');
    expect(resizeGroovePattern('----', 2)).toBe('l-------');
  });

  it('replays custom challenge runs up to CUSTOM_CHALLENGE_PHRASES', () => {
    const groove = createDefaultCustomGroove('reggaeton');
    const pattern = customGrooveToPattern(groove);
    const perfectHits = pattern.events.map((event) => ({
      voice: event.voice,
      offsetMs: expectedOffsetMs(pattern, event),
    }));
    const logs = Array.from(
      { length: CUSTOM_CHALLENGE_PHRASES + 2 },
      (_value, phraseIndex) => ({ phraseIndex, hits: perfectHits })
    );
    const trace = replayCustomChallengeRun(groove, logs);
    expect(trace.result.phrasesCleared).toBe(CUSTOM_CHALLENGE_PHRASES);
    expect(trace.result.accuracy).toBe(100);
    expect(trace.phraseScores).toHaveLength(CUSTOM_CHALLENGE_PHRASES);
  });
});
