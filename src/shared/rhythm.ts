import type {
  DailyConfig,
  DemoChallenge,
  DifficultyTier,
  DrumVoice,
  GenreConfig,
  GenreId,
  HitEvent,
  HitGrade,
  PatternDefinition,
  PatternEvent,
  PhraseLog,
  PhraseResult,
  RunResult,
  Subdivision,
} from './api';

export const PATTERN_VERSION = 'tempojam-v1';
export const PERFECT_WINDOW_MS = 55;
export const GOOD_WINDOW_MS = 110;
export const STARTING_LIFE = 70;
export const MAX_LIFE = 100;

export const GENRE_ORDER: [GenreId, ...GenreId[]] = [
  'reggae',
  'salsa',
  'samba',
  'cumbia',
  'funk',
  'afrobeat',
  'bossa',
  'flamenco',
  'reggaeton',
  'jazz',
];

export const CREW_ATLAS_FRAME_COUNT = 6;

export function mascotFrameNeedsCrop(frame: number): boolean {
  return frame === 4;
}

const FIRST_DEMO_CHALLENGE: DemoChallenge = {
  id: 'reggae-one-drop',
  name: 'One-Drop Foundation',
  genre: 'reggae',
  tier: 1,
  tempoScale: 0.9,
  seed: 101,
};

export const DEMO_CHALLENGES: DemoChallenge[] = [
  FIRST_DEMO_CHALLENGE,
  {
    id: 'salsa-clave-lock',
    name: 'Clave Lock',
    genre: 'salsa',
    tier: 2,
    tempoScale: 0.95,
    seed: 211,
  },
  {
    id: 'samba-carnival-drive',
    name: 'Carnival Drive',
    genre: 'samba',
    tier: 3,
    tempoScale: 0.9,
    seed: 307,
  },
  {
    id: 'cumbia-syncopation',
    name: 'Cumbia Syncopation',
    genre: 'cumbia',
    tier: 4,
    tempoScale: 0.85,
    seed: 419,
  },
  {
    id: 'funk-pocket',
    name: 'Deep Funk Pocket',
    genre: 'funk',
    tier: 3,
    tempoScale: 1.05,
    seed: 503,
  },
  {
    id: 'afrobeat-independence',
    name: 'Afrobeat Independence',
    genre: 'afrobeat',
    tier: 4,
    tempoScale: 1,
    seed: 601,
  },
  {
    id: 'bossa-velvet-clave',
    name: 'Velvet Bossa',
    genre: 'bossa',
    tier: 2,
    tempoScale: 0.95,
    seed: 709,
  },
  {
    id: 'flamenco-compas',
    name: 'Flamenco Compás',
    genre: 'flamenco',
    tier: 3,
    tempoScale: 0.9,
    seed: 811,
  },
  {
    id: 'reggaeton-dembow',
    name: 'Dembow Pulse',
    genre: 'reggaeton',
    tier: 2,
    tempoScale: 1,
    seed: 907,
  },
  {
    id: 'jazz-swing-ride',
    name: 'Midnight Swing',
    genre: 'jazz',
    tier: 4,
    tempoScale: 0.95,
    seed: 1009,
  },
];

export function getDemoChallenge(index: number): DemoChallenge {
  return DEMO_CHALLENGES[index] ?? FIRST_DEMO_CHALLENGE;
}

export const GENRES: Record<GenreId, GenreConfig> = {
  reggae: {
    id: 'reggae',
    name: 'Reggae',
    origin: 'Jamaica',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Leave space, then land the one-drop together.',
    baseBpm: 76,
    accentColor: 0x58d68d,
    mascotFrame: 0,
  },
  salsa: {
    id: 'salsa',
    name: 'Salsa',
    origin: 'Caribbean & New York',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Lock open tones and slaps around the clave.',
    baseBpm: 92,
    accentColor: 0xff8f5c,
    mascotFrame: 1,
  },
  samba: {
    id: 'samba',
    name: 'Samba',
    origin: 'Brazil',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Ground the pulse while the caixa dances above it.',
    baseBpm: 104,
    accentColor: 0xf8d85a,
    mascotFrame: 2,
  },
  cumbia: {
    id: 'cumbia',
    name: 'Cumbia',
    origin: 'Colombia',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Answer the deep tambora with a bright alegre call.',
    baseBpm: 88,
    accentColor: 0xa37cf0,
    mascotFrame: 3,
  },
  funk: {
    id: 'funk',
    name: 'Funk',
    origin: 'United States',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Own the backbeat, then thread kicks between it.',
    baseBpm: 96,
    accentColor: 0x46c8e5,
    mascotFrame: 4,
  },
  afrobeat: {
    id: 'afrobeat',
    name: 'Afrobeat',
    origin: 'Nigeria & Ghana',
    lowInstrument: 'Kick',
    highInstrument: 'Snare',
    description: 'Hold a deep cycle against bells and shakers.',
    baseBpm: 106,
    accentColor: 0xff6f91,
    mascotFrame: 5,
  },
  bossa: {
    id: 'bossa',
    name: 'Bossa Nova',
    origin: 'Brazil',
    lowInstrument: 'Surdo',
    highInstrument: 'Rimstick',
    description: 'Float crisp rim clicks above a gentle surdo sway.',
    baseBpm: 118,
    accentColor: 0x38e8b0,
    mascotFrame: 2,
  },
  flamenco: {
    id: 'flamenco',
    name: 'Flamenco',
    origin: 'Andalusia, Spain',
    lowInstrument: 'Cajón',
    highInstrument: 'Palmas',
    description: 'Snap dry palmas accents over resonant cajón bass.',
    baseBpm: 108,
    accentColor: 0xff5a5f,
    mascotFrame: 1,
  },
  reggaeton: {
    id: 'reggaeton',
    name: 'Reggaeton',
    origin: 'Puerto Rico & Panama',
    lowInstrument: 'Sub Kick',
    highInstrument: 'Dembow',
    description: 'Drive the unmistakable dembow boom-ch-boom-chick.',
    baseBpm: 94,
    accentColor: 0xffb830,
    mascotFrame: 3,
  },
  jazz: {
    id: 'jazz',
    name: 'Jazz Swing',
    origin: 'New Orleans & New York',
    lowInstrument: 'Feather',
    highInstrument: 'Ride',
    description: 'Ride the triplet swing pulse with feathered kick drops.',
    baseBpm: 124,
    accentColor: 0x7aa2ff,
    mascotFrame: 4,
  },
};

type TierMotifs = {
  subdivision: Subdivision;
  patterns: string[];
};

type GenreMotifs = [TierMotifs, TierMotifs, TierMotifs, TierMotifs];

const MOTIFS: Record<GenreId, GenreMotifs> = {
  reggae: [
    { subdivision: 1, patterns: ['--b-', '--lh', 'l-h-', '-h-b'] },
    {
      subdivision: 2,
      patterns: ['-h-h-b-h', '-h-lb-h-', '---h-b-h', '-h-h-lbh'],
    },
    {
      subdivision: 3,
      patterns: [
        '--h--h--b--h',
        '-h--h---b-h-',
        '--h-lh--b--h',
        '-h-h--l-b-h-',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        '--h---h-b-h---h-',
        '-h--h---b--h-h--',
        '---h-lh-b-h--h--',
        '-h-h---lb--h--hh',
      ],
    },
  ],
  salsa: [
    { subdivision: 1, patterns: ['l-hl', '-hlh', 'lhl-', '-h-l'] },
    {
      subdivision: 2,
      patterns: ['l--h--bh', '--lh--bh', 'l-h--hlh', '-hl---bh'],
    },
    {
      subdivision: 3,
      patterns: [
        'l--h-l--h-lh',
        '--lh--l-h-lh',
        'l-h--hl---bh',
        '-hl--l--h-lh',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l---h-l---h-l-hb',
        '--lh---l-h--l-hb',
        'l-h---hl--l---bh',
        '-hl--l---h-l--bh',
      ],
    },
  ],
  samba: [
    { subdivision: 1, patterns: ['lhlh', 'lblh', 'lhbl', 'lhlb'] },
    {
      subdivision: 2,
      patterns: ['l-h-l-hb', 'l-hbl-h-', 'lh--l-hb', 'l-h-lh-b'],
    },
    {
      subdivision: 3,
      patterns: [
        'l-hl-hl-hl-h',
        'l--hl-l-hl-h',
        'lh-l--lh-l-h',
        'l-hl-h--hl-b',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l-h-lh--l-h-lh-b',
        'l--hl-h-l--hl-h-',
        'lh--l-h-lh--l-hb',
        'l-hl--h-l-h--lhb',
      ],
    },
  ],
  cumbia: [
    { subdivision: 1, patterns: ['l-h-', 'l-hh', 'lh-l', 'l--h'] },
    {
      subdivision: 2,
      patterns: ['l--h-l-h', 'l-h--h-l', 'lh---l-h', 'l--hl--h'],
    },
    {
      subdivision: 3,
      patterns: [
        'l--h-l--h-l-',
        'l-h--hl--h--',
        'lh---l-h--lh',
        'l--hl--h-l-h',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l---h-l---h-l-h-',
        'l-h---hl--h---l-',
        'lh--l---h-l---hh',
        'l---hl--h-l-h---',
      ],
    },
  ],
  funk: [
    { subdivision: 1, patterns: ['lhlh', 'lh-h', 'l-hl', 'llhl'] },
    {
      subdivision: 2,
      patterns: ['l-h-l-h-', 'l-hll-h-', 'l-h--hl-', 'llh-l-h-'],
    },
    {
      subdivision: 3,
      patterns: [
        'l--h-l--h-l-',
        'l-h--ll-h--h',
        'l--hl--h-l--',
        'll-h--l-h--h',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l---h-l-l--hl---',
        'l--lh---l-h--l--',
        'l-h---ll--h-l---',
        'll--h-l---hl--l-',
      ],
    },
  ],
  afrobeat: [
    { subdivision: 1, patterns: ['l-hl', 'lh-l', 'lhl-', 'llhh'] },
    {
      subdivision: 2,
      patterns: ['l-h--hl-', 'lh-l--h-', 'l--hl-h-', 'llh---hb'],
    },
    {
      subdivision: 3,
      patterns: [
        'l-h--hl-h--l',
        'lh--l--h-l--',
        'l--hl-h--hl-',
        'll-h--h-l--h',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l-h---l-h--hl---',
        'lh--l---h-l---h-',
        'l--hl-h---l-h--l',
        'll--h---l-h--hl-',
      ],
    },
  ],
  bossa: [
    { subdivision: 1, patterns: ['l-hl', 'lh-l', 'l-hb', 'lbl-'] },
    {
      subdivision: 2,
      patterns: ['l--hl-h-', 'lh-l--hl', 'l-h-l--h', 'l--hl-b-'],
    },
    {
      subdivision: 3,
      patterns: [
        'l--h--l-h--l',
        'l-h---l--h-l',
        'lh----l-h--b',
        'l--hl--h-l--',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l--h--l---h--l-h',
        'l-h---l--h--l-h-',
        'lh----l--h-l--bh',
        'l--hl---h--l-h--',
      ],
    },
  ],
  flamenco: [
    { subdivision: 1, patterns: ['lhh-', 'lhbh', 'l-hh', 'lb-h'] },
    {
      subdivision: 2,
      patterns: ['l-hh-lh-', 'l-hbl-hh', 'lh-hl-bh', 'l--hlhh-'],
    },
    {
      subdivision: 3,
      patterns: [
        'l-hh-ll-hh-l',
        'l--hhl--hhl-',
        'lh-h-bl-hh--',
        'l-bh-hl-hh-b',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l--h-h-l--h-hl-h',
        'l-hh---ll-hh--bh',
        'lh--h-bl--hh-l-h',
        'l--bh-h-l--hh-b-',
      ],
    },
  ],
  reggaeton: [
    { subdivision: 1, patterns: ['lhlh', 'lhbh', 'lblh', 'l-lh'] },
    {
      subdivision: 2,
      patterns: ['l--hl-h-', 'l--hlhh-', 'l-bhl-h-', 'l--hllh-'],
    },
    {
      subdivision: 3,
      patterns: [
        'l-hl--l-hl--',
        'l-h--hl-h-l-',
        'l--hl-l-bh--',
        'l-hl-hl--hl-',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'l--hl-h-l--hl-h-',
        'l--hl-h-l--hl-hh',
        'l-bhl-h-l--hllh-',
        'l--hl--hl--hl-bh',
      ],
    },
  ],
  jazz: [
    { subdivision: 1, patterns: ['h-h-', 'lh-h', 'hbh-', 'lhh-'] },
    {
      subdivision: 2,
      patterns: ['h-hh-hh-', 'lh-hh-bh', 'h-lh-hh-', 'l-hh-lh-'],
    },
    {
      subdivision: 3,
      patterns: [
        'h--h-hh--h-h',
        'l--h-hh--h-b',
        'h--h-lh--h-h',
        'l-hh-bh--h-h',
      ],
    },
    {
      subdivision: 4,
      patterns: [
        'h--hh--bh--hh--h',
        'l--hh--hh-lhh--b',
        'h--hl--hh--hh-lh',
        'l-hh---bh--hh-l-',
      ],
    },
  ],
};

function isVoiceCharacter(character: string): character is 'l' | 'h' | 'b' {
  return character === 'l' || character === 'h' || character === 'b';
}

export function parseEvents(pattern: string): PatternEvent[] {
  const events: PatternEvent[] = [];
  for (let step = 0; step < pattern.length; step += 1) {
    const character = pattern[step];
    if (!character || !isVoiceCharacter(character)) continue;
    if (character === 'l' || character === 'b') {
      events.push({ step, voice: 'low' });
    }
    if (character === 'h' || character === 'b') {
      events.push({ step, voice: 'high' });
    }
  }
  return events;
}

function tierFromNumber(value: number): DifficultyTier {
  if (value <= 1) return 1;
  if (value === 2) return 2;
  if (value === 3) return 3;
  return 4;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededIndex(
  seed: number,
  phraseIndex: number,
  length: number
): number {
  const mixed = hashString(`${seed}:${phraseIndex}:${PATTERN_VERSION}`);
  return mixed % length;
}

function createBarPattern(
  genre: GenreId,
  tier: DifficultyTier,
  motifIndex: number,
  bpm: number
): PatternDefinition {
  const motifs = MOTIFS[genre];
  const tierMotif =
    tier === 1
      ? motifs[0]
      : tier === 2
        ? motifs[1]
        : tier === 3
          ? motifs[2]
          : motifs[3];
  const pattern = tierMotif.patterns[motifIndex] ?? tierMotif.patterns[0] ?? '';
  return {
    id: `${genre}-${tier}-${motifIndex}`,
    genre,
    tier,
    subdivision: tierMotif.subdivision,
    beats: 4,
    bpm,
    events: parseEvents(pattern),
  };
}

export function createPhrase(
  genre: GenreId,
  seed: number,
  phraseIndex: number,
  practiceTier?: DifficultyTier,
  tempoScale = 1
): PatternDefinition {
  const tier = practiceTier ?? tierFromNumber(Math.floor(phraseIndex / 4) + 1);
  const config = GENRES[genre];
  const dailyTempoScale = practiceTier
    ? tempoScale
    : Math.min(1.25, 1 + Math.floor(phraseIndex / 8) * 0.03);
  const bpm = Math.round(config.baseBpm * dailyTempoScale);
  const firstIndex = seededIndex(seed, phraseIndex * 2, 4);
  const first = createBarPattern(genre, tier, firstIndex, bpm);
  if (tier < 3) return first;

  const secondIndex = seededIndex(seed, phraseIndex * 2 + 1, 4);
  const second = createBarPattern(genre, tier, secondIndex, bpm);
  const stepOffset = first.beats * first.subdivision;
  const secondEvents = second.events.map((event) => ({
    step: event.step + stepOffset,
    voice: event.voice,
  }));
  return {
    ...first,
    id: `${first.id}+${second.id}`,
    beats: 8,
    events: [...first.events, ...secondEvents],
  };
}

export function getPatternCatalog(genre: GenreId): PatternDefinition[] {
  const catalog: PatternDefinition[] = [];
  for (let tierValue = 1; tierValue <= 4; tierValue += 1) {
    const tier = tierFromNumber(tierValue);
    for (let motifIndex = 0; motifIndex < 4; motifIndex += 1) {
      catalog.push(
        createBarPattern(genre, tier, motifIndex, GENRES[genre].baseBpm)
      );
    }
  }
  return catalog;
}

export function expectedOffsetMs(
  pattern: PatternDefinition,
  event: PatternEvent
): number {
  const beatMs = 60_000 / pattern.bpm;
  return (event.step / pattern.subdivision) * beatMs;
}

export function phraseDurationMs(pattern: PatternDefinition): number {
  return pattern.beats * (60_000 / pattern.bpm);
}

type Match = {
  expectedIndex: number;
  grade: HitGrade;
};

function gradeDistance(distance: number): HitGrade {
  return distance <= PERFECT_WINDOW_MS ? 'perfect' : 'good';
}

function findBestMatch(
  pattern: PatternDefinition,
  hit: HitEvent,
  matchedExpected: Set<number>,
  sameVoiceOnly: boolean
): Match | null {
  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  pattern.events.forEach((event, expectedIndex) => {
    if (matchedExpected.has(expectedIndex)) return;
    if (sameVoiceOnly && event.voice !== hit.voice) return;
    const distance = Math.abs(expectedOffsetMs(pattern, event) - hit.offsetMs);
    if (distance <= GOOD_WINDOW_MS && distance < bestDistance) {
      bestDistance = distance;
      bestIndex = expectedIndex;
    }
  });
  if (bestIndex < 0) return null;
  return { expectedIndex: bestIndex, grade: gradeDistance(bestDistance) };
}

function applyGrade(
  state: PhraseResult,
  grade: HitGrade,
  noFail: boolean
): void {
  state.grades.push(grade);
  if (grade === 'miss') {
    state.miss += 1;
    state.combo = 0;
    if (!noFail) state.life = Math.max(0, state.life - 8);
    return;
  }

  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  const multiplier = 1 + Math.min(5, Math.floor(state.combo / 10)) * 0.1;
  if (grade === 'perfect') {
    state.perfect += 1;
    state.score += Math.round(100 * multiplier);
    if (!noFail) state.life = Math.min(MAX_LIFE, state.life + 2);
  } else {
    state.good += 1;
    state.score += Math.round(60 * multiplier);
    if (!noFail) state.life = Math.min(MAX_LIFE, state.life + 1);
  }
}

export function scorePhrase(
  pattern: PatternDefinition,
  hits: HitEvent[],
  previous?: PhraseResult,
  noFail = false
): PhraseResult {
  const state: PhraseResult = previous
    ? {
        ...previous,
        grades: [],
        phrasePerfect: false,
      }
    : {
        score: 0,
        life: STARTING_LIFE,
        combo: 0,
        maxCombo: 0,
        perfect: 0,
        good: 0,
        miss: 0,
        phrasePerfect: false,
        grades: [],
      };
  const matchedExpected = new Set<number>();
  let phraseMisses = 0;
  let phraseGoods = 0;

  const orderedHits = [...hits].sort((a, b) => a.offsetMs - b.offsetMs);
  orderedHits.forEach((hit) => {
    const voiceMatch = findBestMatch(pattern, hit, matchedExpected, true);
    if (voiceMatch) {
      matchedExpected.add(voiceMatch.expectedIndex);
      applyGrade(state, voiceMatch.grade, noFail);
      if (voiceMatch.grade === 'good') phraseGoods += 1;
      return;
    }

    const wrongVoiceMatch = findBestMatch(pattern, hit, matchedExpected, false);
    if (wrongVoiceMatch) matchedExpected.add(wrongVoiceMatch.expectedIndex);
    applyGrade(state, 'miss', noFail);
    phraseMisses += 1;
  });

  pattern.events.forEach((_event, expectedIndex) => {
    if (matchedExpected.has(expectedIndex)) return;
    applyGrade(state, 'miss', noFail);
    phraseMisses += 1;
  });

  state.phrasePerfect = phraseMisses === 0 && phraseGoods === 0;
  if (state.phrasePerfect) state.score += 250;
  return state;
}

export type ReplayRunTrace = {
  result: RunResult;
  phraseScores: number[];
};

export function replayRunWithTrace(
  daily: DailyConfig,
  logs: PhraseLog[],
  noFail = false
): ReplayRunTrace {
  let state: PhraseResult | undefined;
  let phrasesCleared = 0;
  const phraseScores: number[] = [];
  for (const log of logs) {
    if (log.phraseIndex !== phrasesCleared) break;
    const pattern = createPhrase(daily.genre, daily.seed, log.phraseIndex);
    state = scorePhrase(pattern, log.hits, state, noFail);
    phrasesCleared += 1;
    phraseScores.push(state.score);
    if (!noFail && state.life <= 0) break;
  }

  const finalState =
    state ??
    scorePhrase(
      {
        id: 'empty',
        genre: daily.genre,
        tier: 1,
        subdivision: 1,
        beats: 4,
        bpm: 80,
        events: [],
      },
      [],
      undefined,
      noFail
    );
  return {
    result: summarizeRun(finalState, phrasesCleared),
    phraseScores,
  };
}

export function replayRun(
  daily: DailyConfig,
  logs: PhraseLog[],
  noFail = false
): RunResult {
  return replayRunWithTrace(daily, logs, noFail).result;
}

export function summarizeRun(
  state: PhraseResult,
  phrasesCleared: number
): RunResult {
  const gradedHits = state.perfect + state.good + state.miss;
  const accuracy =
    gradedHits === 0
      ? 0
      : Math.round(((state.perfect + state.good * 0.6) / gradedHits) * 100);
  return { ...state, phrasesCleared, accuracy };
}

export function isoWeekKey(date = new Date()): string {
  const day = date.getUTCDay() || 7;
  const thursday = new Date(date);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${thursday.getUTCFullYear()}-W${week.toString().padStart(2, '0')}`;
}

export function getDailyConfig(date = new Date()): DailyConfig {
  const dateKey = date.toISOString().slice(0, 10);
  const dayNumber = Math.floor(date.getTime() / 86_400_000);
  const genre = GENRE_ORDER[dayNumber % GENRE_ORDER.length] ?? 'reggae';
  return {
    dateKey,
    genre,
    seed: hashString(`${dateKey}:${PATTERN_VERSION}`),
    patternVersion: PATTERN_VERSION,
  };
}

export function isGenreId(value: string): value is GenreId {
  return GENRE_ORDER.some((genre) => genre === value);
}

export function voiceLabel(voice: DrumVoice, genre: GenreId): string {
  return voice === 'low'
    ? GENRES[genre].lowInstrument
    : GENRES[genre].highInstrument;
}
