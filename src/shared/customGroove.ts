import { z } from 'zod';
import type {
  CustomGrooveSpec,
  DifficultyTier,
  DrumVoice,
  GenreId,
  PatternDefinition,
  PhraseLog,
  PhraseResult,
  Subdivision,
} from './api';
import {
  GENRE_ORDER,
  GENRES,
  type ReplayRunTrace,
  parseEvents,
  scorePhrase,
  summarizeRun,
} from './rhythm';

export const CUSTOM_GROOVE_MIN_BPM = 60;
export const CUSTOM_GROOVE_MAX_BPM = 160;
export const CUSTOM_GROOVE_MIN_TITLE_LENGTH = 2;
export const CUSTOM_GROOVE_MAX_TITLE_LENGTH = 40;
export const CUSTOM_CHALLENGE_PHRASES = 4;
export const CUSTOM_GROOVE_CODE_PREFIX = 'TJC1-';

function isValidSubdivision(value: number): value is Subdivision {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function tierForSubdivision(subdivision: Subdivision): DifficultyTier {
  return subdivision;
}

export const customGrooveSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(
        CUSTOM_GROOVE_MIN_TITLE_LENGTH,
        `Title must be at least ${CUSTOM_GROOVE_MIN_TITLE_LENGTH} characters.`
      )
      .max(
        CUSTOM_GROOVE_MAX_TITLE_LENGTH,
        `Title must be at most ${CUSTOM_GROOVE_MAX_TITLE_LENGTH} characters.`
      ),
    genre: z.enum(GENRE_ORDER),
    subdivision: z
      .number()
      .int()
      .refine(isValidSubdivision, 'Subdivision must be 1, 2, 3, or 4.'),
    bpm: z
      .number()
      .int()
      .min(CUSTOM_GROOVE_MIN_BPM, `BPM must be at least ${CUSTOM_GROOVE_MIN_BPM}.`)
      .max(CUSTOM_GROOVE_MAX_BPM, `BPM must be at most ${CUSTOM_GROOVE_MAX_BPM}.`),
    pattern: z
      .string()
      .trim()
      .regex(/^[-lhb]+$/, 'Pattern may only contain -, l, h, or b.'),
  })
  .superRefine((value, ctx) => {
    const expectedSteps = 4 * value.subdivision;
    if (value.pattern.length !== expectedSteps) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Pattern must have ${expectedSteps} steps for subdivision ${value.subdivision}.`,
        path: ['pattern'],
      });
    }
    if (!/[lhb]/.test(value.pattern)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Add at least one drum hit before sharing.',
        path: ['pattern'],
      });
    }
  });

export type CustomGrooveValidationResult =
  | { ok: true; value: CustomGrooveSpec }
  | { ok: false; error: string };

export function validateCustomGroove(
  input: unknown
): CustomGrooveValidationResult {
  const parsed = customGrooveSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      error: firstIssue?.message ?? 'Invalid custom groove.',
    };
  }
  return { ok: true, value: parsed.data };
}

export function createDefaultCustomGroove(genre: GenreId = 'bossa'): CustomGrooveSpec {
  return {
    title: `${GENRES[genre].name} Jam`,
    genre,
    subdivision: 2,
    bpm: Math.min(
      CUSTOM_GROOVE_MAX_BPM,
      Math.max(CUSTOM_GROOVE_MIN_BPM, GENRES[genre].baseBpm)
    ),
    pattern: 'l--hl-h-',
  };
}

export function resizeGroovePattern(
  pattern: string,
  subdivision: Subdivision
): string {
  const targetLen = 4 * subdivision;
  const normalized = pattern.replace(/[^-lhb]/g, '-');
  if (normalized.length === targetLen) return normalized;
  let result = '';
  for (let i = 0; i < targetLen; i += 1) {
    const char = i === 0 ? 'l' : '-';
    const sourceIndex = Math.round((i / targetLen) * normalized.length);
    result += normalized[sourceIndex] ?? char;
  }
  if (!/[lhb]/.test(result)) {
    return `l${result.slice(1)}`;
  }
  return result;
}

export function stepHasVoice(
  pattern: string,
  step: number,
  voice: DrumVoice
): boolean {
  const char = pattern[step];
  if (char === 'b') return true;
  return voice === 'low' ? char === 'l' : char === 'h';
}

export function togglePatternStep(
  pattern: string,
  step: number,
  voice: DrumVoice
): string {
  if (step < 0 || step >= pattern.length) return pattern;
  const hasLow = stepHasVoice(pattern, step, 'low');
  const hasHigh = stepHasVoice(pattern, step, 'high');
  const nextLow = voice === 'low' ? !hasLow : hasLow;
  const nextHigh = voice === 'high' ? !hasHigh : hasHigh;
  const nextChar =
    nextLow && nextHigh ? 'b' : nextLow ? 'l' : nextHigh ? 'h' : '-';
  return `${pattern.slice(0, step)}${nextChar}${pattern.slice(step + 1)}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${'='.repeat(padLength)}`);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeCustomGrooveCode(spec: CustomGrooveSpec): string {
  const validation = validateCustomGroove(spec);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const normalized = validation.value;
  const payload = JSON.stringify([
    1,
    normalized.genre,
    normalized.subdivision,
    normalized.bpm,
    normalized.pattern,
    normalized.title,
  ]);
  const bytes = new TextEncoder().encode(payload);
  return `${CUSTOM_GROOVE_CODE_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeCustomGrooveCode(
  rawCode: string
): CustomGrooveValidationResult {
  const match = rawCode.match(/TJC1-[A-Za-z0-9_-]+/);
  if (!match) {
    return { ok: false, error: 'Enter a valid TJC1- groove code.' };
  }
  const encoded = match[0].slice(CUSTOM_GROOVE_CODE_PREFIX.length);
  if (!encoded) {
    return { ok: false, error: 'Groove code is empty.' };
  }
  try {
    const bytes = base64UrlToBytes(encoded);
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed) || parsed.length !== 6 || parsed[0] !== 1) {
      return { ok: false, error: 'Unrecognized groove code format.' };
    }
    return validateCustomGroove({
      genre: parsed[1],
      subdivision: parsed[2],
      bpm: parsed[3],
      pattern: parsed[4],
      title: parsed[5],
    });
  } catch {
    return { ok: false, error: 'Groove code could not be decoded.' };
  }
}

export function customGrooveToPattern(
  spec: CustomGrooveSpec,
  id = 'custom-groove'
): PatternDefinition {
  return {
    id,
    genre: spec.genre,
    tier: tierForSubdivision(spec.subdivision),
    subdivision: spec.subdivision,
    beats: 4,
    bpm: spec.bpm,
    events: parseEvents(spec.pattern),
  };
}

export function replayCustomChallengeRun(
  spec: CustomGrooveSpec,
  logs: PhraseLog[],
  noFail = false
): ReplayRunTrace {
  let state: PhraseResult | undefined;
  let phrasesCleared = 0;
  const phraseScores: number[] = [];
  for (const log of logs) {
    if (log.phraseIndex !== phrasesCleared) break;
    if (phrasesCleared >= CUSTOM_CHALLENGE_PHRASES) break;
    const pattern = customGrooveToPattern(spec, `custom-${log.phraseIndex}`);
    state = scorePhrase(pattern, log.hits, state, noFail);
    phrasesCleared += 1;
    phraseScores.push(state.score);
    if (!noFail && state.life <= 0) break;
  }

  const finalState =
    state ??
    scorePhrase(customGrooveToPattern(spec, 'custom-empty'), [], undefined, noFail);
  return {
    result: summarizeRun(finalState, phrasesCleared),
    phraseScores,
  };
}
