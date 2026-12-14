import { describe, expect, it } from 'vitest';
import type { DailyConfig, HitEvent, PhraseLog } from './api';
import {
  CREW_ATLAS_FRAME_COUNT,
  DEMO_CHALLENGES,
  GENRE_ORDER,
  GENRES,
  GOOD_WINDOW_MS,
  MAX_LIFE,
  PATTERN_VERSION,
  PERFECT_WINDOW_MS,
  createPhrase,
  getDailyConfig,
  getDemoChallenge,
  getPatternCatalog,
  isoWeekKey,
  mascotFrameNeedsCrop,
  replayRun,
  replayRunWithTrace,
  scorePhrase,
} from './rhythm';

describe('rhythm content', () => {
  it('provides a deterministic ten-style demo tour across all tiers', () => {
    expect(DEMO_CHALLENGES).toHaveLength(10);
    expect(GENRE_ORDER).toHaveLength(10);
    expect(new Set(DEMO_CHALLENGES.map((challenge) => challenge.genre))).toEqual(
      new Set(GENRE_ORDER)
    );
    expect(
      new Set(DEMO_CHALLENGES.map((challenge) => challenge.tier))
    ).toEqual(new Set([1, 2, 3, 4]));
    DEMO_CHALLENGES.forEach((challenge, index) => {
      expect(getDemoChallenge(index)).toEqual(challenge);
      expect(
        createPhrase(
          challenge.genre,
          challenge.seed,
          0,
          challenge.tier,
          challenge.tempoScale
        )
      ).toEqual(
        createPhrase(
          challenge.genre,
          challenge.seed,
          0,
          challenge.tier,
          challenge.tempoScale
        )
      );
    });
  });

  it('provides sixteen non-empty curated patterns and valid mascot frames for every genre', () => {
    GENRE_ORDER.forEach((genre) => {
      const config = GENRES[genre];
      expect(config.mascotFrame).toBeGreaterThanOrEqual(0);
      expect(config.mascotFrame).toBeLessThan(CREW_ATLAS_FRAME_COUNT);
      expect(mascotFrameNeedsCrop(config.mascotFrame)).toBe(
        config.mascotFrame === 4
      );
      const catalog = getPatternCatalog(genre);
      expect(catalog).toHaveLength(16);
      catalog.forEach((pattern) => {
        expect(pattern.events.length).toBeGreaterThan(0);
        expect(
          pattern.events.every(
            (event) => event.step < pattern.beats * pattern.subdivision
          )
        ).toBe(true);
      });
    });
  });

  it('creates the same daily challenge for the same UTC date', () => {
    const first = getDailyConfig(new Date('2026-07-15T00:01:00Z'));
    const second = getDailyConfig(new Date('2026-07-15T23:59:00Z'));
    expect(first).toEqual(second);
    expect(first.patternVersion).toBe(PATTERN_VERSION);
  });

  it('rotates the featured style on the next UTC day', () => {
    const first = getDailyConfig(new Date('2026-07-15T23:59:59Z'));
    const second = getDailyConfig(new Date('2026-07-16T00:00:00Z'));
    expect(first.dateKey).not.toBe(second.dateKey);
    expect(first.genre).not.toBe(second.genre);
  });

  it('advances tiers and combines later phrases into two bars', () => {
    const seed = 42;
    expect(createPhrase('funk', seed, 0).tier).toBe(1);
    expect(createPhrase('funk', seed, 4).tier).toBe(2);
    expect(createPhrase('funk', seed, 8).beats).toBe(8);
    expect(createPhrase('funk', seed, 20).tier).toBe(4);
  });
});

describe('scoring', () => {
  const pattern = {
    id: 'test',
    genre: 'funk',
    tier: 1,
    subdivision: 1,
    beats: 4,
    bpm: 60,
    events: [
      { step: 0, voice: 'low' },
      { step: 1, voice: 'high' },
    ],
  } satisfies Parameters<typeof scorePhrase>[0];

  it('grades timing boundaries', () => {
    const hits: HitEvent[] = [
      { voice: 'low', offsetMs: PERFECT_WINDOW_MS },
      { voice: 'high', offsetMs: 1000 + GOOD_WINDOW_MS },
    ];
    const result = scorePhrase(pattern, hits);
    expect(result.perfect).toBe(1);
    expect(result.good).toBe(1);
    expect(result.miss).toBe(0);
  });

  it('supports simultaneous low and high hits', () => {
    const chordPattern = {
      ...pattern,
      events: [
        { step: 0, voice: 'low' },
        { step: 0, voice: 'high' },
      ],
    } satisfies Parameters<typeof scorePhrase>[0];
    const result = scorePhrase(chordPattern, [
      { voice: 'low', offsetMs: 0 },
      { voice: 'high', offsetMs: 12 },
    ]);
    expect(result.perfect).toBe(2);
    expect(result.phrasePerfect).toBe(true);
    expect(result.score).toBeGreaterThan(400);
  });

  it('penalizes a wrong pad once and clamps life', () => {
    const result = scorePhrase(pattern, [
      { voice: 'high', offsetMs: 0 },
      { voice: 'low', offsetMs: 1000 },
      { voice: 'low', offsetMs: 3000 },
    ]);
    expect(result.miss).toBe(3);
    expect(result.life).toBeGreaterThanOrEqual(0);
    expect(result.life).toBeLessThanOrEqual(MAX_LIFE);
  });

  it('does not deplete life in practice mode', () => {
    const result = scorePhrase(pattern, [], undefined, true);
    expect(result.life).toBe(70);
    expect(result.miss).toBe(2);
  });

  it('replays only sequential phrase logs and stops at game over', () => {
    const daily: DailyConfig = {
      dateKey: '2026-07-15',
      genre: 'reggae',
      seed: 7,
      patternVersion: PATTERN_VERSION,
    };
    const logs: PhraseLog[] = [];
    for (let phraseIndex = 0; phraseIndex < 20; phraseIndex += 1) {
      logs.push({ phraseIndex, hits: [] });
    }
    const result = replayRun(daily, logs);
    expect(result.life).toBe(0);
    expect(result.phrasesCleared).toBeLessThan(20);

    const trace = replayRunWithTrace(daily, logs);
    expect(trace.result).toEqual(result);
    expect(trace.phraseScores).toHaveLength(result.phrasesCleared);
    expect(trace.phraseScores.at(-1)).toBe(result.score);
  });

  it('computes consistent ISO week keys', () => {
    expect(isoWeekKey(new Date('2026-07-15T12:00:00Z'))).toBe('2026-W29');
    expect(isoWeekKey(new Date('2026-07-19T23:59:59Z'))).toBe('2026-W29');
    expect(isoWeekKey(new Date('2026-07-20T00:00:00Z'))).toBe('2026-W30');
  });
});
