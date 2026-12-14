import type {
  BootstrapResponse,
  CreateCustomPostResponse,
  CustomGrooveSpec,
  DailyConfig,
  DifficultyTier,
  GenreId,
  GhostRunSummary,
  LeaderboardEntry,
  PhraseLog,
  RunResult,
  StartRunResponse,
  SubmitRunResponse,
} from '../shared/api';
import {
  createDefaultCustomGroove,
  validateCustomGroove,
} from '../shared/customGroove';
import {
  getDailyConfig,
  getDemoChallenge,
  isGenreId,
  isoWeekKey,
} from '../shared/rhythm';
import { clampAudioOffset } from './audioCalibration';
import { trpc } from './api';
import {
  recordNextDayReturn,
  recordSocialInteraction,
} from './telemetry';
import { gradeForAccuracy, type GradeRank } from './theme';

export type GameMode = 'daily' | 'practice' | 'demo' | 'ghost' | 'custom';

export type SessionOptions = {
  mode: GameMode;
  genre: GenreId;
  tier: DifficultyTier;
  tempoScale: number;
  demoIndex?: number;
  ghost?: GhostRunSummary;
  customGroove?: CustomGrooveSpec;
  customRanked?: boolean;
};

export type GenreBestRecord = {
  score: number;
  accuracy: number;
  grade: GradeRank;
};

export type DailyGoalStatus = {
  id: string;
  label: string;
  done: boolean;
  progressText: string;
};

export type ResultsState = {
  mode: GameMode;
  genre: GenreId;
  result: RunResult;
  submission: SubmitRunResponse | null;
  submissionError: string | null;
  demoIndex?: number;
  ghost?: GhostRunSummary;
  customGroove?: CustomGrooveSpec;
  customRanked?: boolean;
  perfectPhrases: number;
  isNewPersonalBest: boolean;
  newlyCompletedGoals: string[];
};

type LocalSettings = {
  tutorialComplete: boolean;
  soundEnabled: boolean;
  practiceGenre: GenreId;
  practiceTier: DifficultyTier;
  practiceTempo: number;
  audioOffsetMs: number;
  customDraft: CustomGrooveSpec;
};

type LocalProgress = {
  genreBests: Partial<Record<GenreId, GenreBestRecord>>;
  totalPhrases: number;
  bestCombo: number;
  dailyGoalsDateKey: string;
  dailyPhrasePerfects: number;
  dailyMaxCombo: number;
  dailyGenresPlayed: GenreId[];
};

type PendingDailySubmission = {
  logs: PhraseLog[];
  result: RunResult;
  genre: GenreId;
  perfectPhrases: number;
};

const SETTINGS_KEY = 'tempojam:settings:v1';
const PROGRESS_KEY = 'tempojam:progress:v1';
const LAST_DAILY_VISIT_KEY = 'tempojam:last-daily-visit:v1';

function defaultSettings(): LocalSettings {
  return {
    tutorialComplete: false,
    soundEnabled: true,
    practiceGenre: 'reggae',
    practiceTier: 1,
    practiceTempo: 1,
    audioOffsetMs: 0,
    customDraft: createDefaultCustomGroove('bossa'),
  };
}

function defaultProgress(dateKey: string): LocalProgress {
  return {
    genreBests: {},
    totalPhrases: 0,
    bestCombo: 0,
    dailyGoalsDateKey: dateKey,
    dailyPhrasePerfects: 0,
    dailyMaxCombo: 0,
    dailyGenresPlayed: [],
  };
}

function toDifficultyTier(value: number): DifficultyTier {
  if (value <= 1) return 1;
  if (value === 2) return 2;
  if (value === 3) return 3;
  return 4;
}

function isGradeRank(value: unknown): value is GradeRank {
  return (
    value === 'S+' ||
    value === 'S' ||
    value === 'A' ||
    value === 'B' ||
    value === 'C' ||
    value === 'D'
  );
}

function loadSettings(): LocalSettings {
  const defaults = defaultSettings();
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (!stored) return defaults;
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object') return defaults;
    return {
      tutorialComplete:
        'tutorialComplete' in value && value.tutorialComplete === true,
      soundEnabled: !('soundEnabled' in value) || value.soundEnabled !== false,
      practiceGenre:
        'practiceGenre' in value &&
        typeof value.practiceGenre === 'string' &&
        isGenreId(value.practiceGenre)
          ? value.practiceGenre
          : defaults.practiceGenre,
      practiceTier:
        'practiceTier' in value &&
        typeof value.practiceTier === 'number' &&
        [1, 2, 3, 4].includes(value.practiceTier)
          ? toDifficultyTier(value.practiceTier)
          : defaults.practiceTier,
      practiceTempo:
        'practiceTempo' in value &&
        typeof value.practiceTempo === 'number' &&
        value.practiceTempo >= 0.7 &&
        value.practiceTempo <= 1.2
          ? value.practiceTempo
          : defaults.practiceTempo,
      audioOffsetMs:
        'audioOffsetMs' in value && typeof value.audioOffsetMs === 'number'
          ? clampAudioOffset(value.audioOffsetMs)
          : defaults.audioOffsetMs,
      customDraft: (() => {
        if (!('customDraft' in value)) return defaults.customDraft;
        const checked = validateCustomGroove(value.customDraft);
        return checked.ok ? checked.value : defaults.customDraft;
      })(),
    };
  } catch {
    return defaults;
  }
}

function loadProgress(): LocalProgress {
  const todayKey = getDailyConfig().dateKey;
  const defaults = defaultProgress(todayKey);
  try {
    const stored = localStorage.getItem(PROGRESS_KEY);
    if (!stored) return defaults;
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== 'object') return defaults;

    const genreBests: Partial<Record<GenreId, GenreBestRecord>> = {};
    if (
      'genreBests' in value &&
      value.genreBests &&
      typeof value.genreBests === 'object'
    ) {
      for (const [key, record] of Object.entries(value.genreBests)) {
        if (!isGenreId(key) || !record || typeof record !== 'object') continue;
        const score =
          'score' in record && typeof record.score === 'number'
            ? record.score
            : 0;
        const accuracy =
          'accuracy' in record && typeof record.accuracy === 'number'
            ? record.accuracy
            : 0;
        const grade =
          'grade' in record && isGradeRank(record.grade) ? record.grade : 'D';
        genreBests[key] = { score, accuracy, grade };
      }
    }

    const savedDateKey =
      'dailyGoalsDateKey' in value && typeof value.dailyGoalsDateKey === 'string'
        ? value.dailyGoalsDateKey
        : todayKey;
    const sameDay = savedDateKey === todayKey;

    const rawGenres =
      sameDay &&
      'dailyGenresPlayed' in value &&
      Array.isArray(value.dailyGenresPlayed)
        ? value.dailyGenresPlayed.filter(
            (item): item is GenreId =>
              typeof item === 'string' && isGenreId(item)
          )
        : [];

    return {
      genreBests,
      totalPhrases:
        'totalPhrases' in value && typeof value.totalPhrases === 'number'
          ? value.totalPhrases
          : 0,
      bestCombo:
        'bestCombo' in value && typeof value.bestCombo === 'number'
          ? value.bestCombo
          : 0,
      dailyGoalsDateKey: todayKey,
      dailyPhrasePerfects:
        sameDay &&
        'dailyPhrasePerfects' in value &&
        typeof value.dailyPhrasePerfects === 'number'
          ? value.dailyPhrasePerfects
          : 0,
      dailyMaxCombo:
        sameDay &&
        'dailyMaxCombo' in value &&
        typeof value.dailyMaxCombo === 'number'
          ? value.dailyMaxCombo
          : 0,
      dailyGenresPlayed: rawGenres,
    };
  } catch {
    return defaults;
  }
}

class AppState {
  bootstrap: BootstrapResponse | null = null;
  bootstrapError: string | null = null;
  startRun: StartRunResponse | null = null;
  currentSession: SessionOptions | null = null;
  results: ResultsState | null = null;
  leaderboard: LeaderboardEntry[] = [];
  settings: LocalSettings = loadSettings();
  progress: LocalProgress = loadProgress();
  private pendingDailySubmission: PendingDailySubmission | null = null;

  async loadBootstrap(): Promise<BootstrapResponse> {
    try {
      const response = await trpc.game.bootstrap.query();
      this.bootstrap = response;
      const previousVisit = localStorage.getItem(LAST_DAILY_VISIT_KEY);
      if (previousVisit && previousVisit !== response.daily.dateKey) {
        const previousDate = new Date(`${previousVisit}T00:00:00.000Z`);
        const currentDate = new Date(`${response.daily.dateKey}T00:00:00.000Z`);
        if (currentDate.getTime() - previousDate.getTime() === 86_400_000) {
          recordNextDayReturn();
        }
      }
      localStorage.setItem(LAST_DAILY_VISIT_KEY, response.daily.dateKey);
      this.syncDailyGoalDate(response.daily.dateKey);
      this.bootstrapError = null;
      this.leaderboard = response.leaderboard;
      return response;
    } catch (error) {
      const daily = getDailyConfig();
      const fallback: BootstrapResponse = {
        postId: '',
        subredditName: 'tempo_jam',
        username: null,
        postKind: 'daily',
        customChallenge: null,
        ranked: false,
        daily,
        hasRanked: false,
        playerBest: 0,
        playerRank: null,
        participantCount: 0,
        leaderboard: [],
        nearbyLeaderboard: [],
        rival: null,
        percentile: null,
        streak: {
          current: 0,
          longest: 0,
          freezeAvailable: true,
          freezeUsedThisWeek: false,
        },
        joined: false,
        weekly: {
          weekKey: isoWeekKey(),
          leaderboard: [],
          playerScore: 0,
          playerRank: null,
          participantCount: 0,
        },
      };
      this.bootstrap = fallback;
      this.bootstrapError =
        error instanceof Error ? error.message : 'Leaderboard unavailable';
      return fallback;
    }
  }

  getDailyGoals(): DailyGoalStatus[] {
    return [
      {
        id: 'perfect-phrase',
        label: 'Land a Phrase Perfect',
        done: this.progress.dailyPhrasePerfects >= 1,
        progressText: `${Math.min(1, this.progress.dailyPhrasePerfects)}/1`,
      },
      {
        id: 'combo-12',
        label: 'Hit a 12x Combo',
        done: this.progress.dailyMaxCombo >= 12,
        progressText: `${Math.min(12, this.progress.dailyMaxCombo)}/12`,
      },
      {
        id: 'two-genres',
        label: 'Groove in 2 Genres',
        done: this.progress.dailyGenresPlayed.length >= 2,
        progressText: `${Math.min(2, this.progress.dailyGenresPlayed.length)}/2`,
      },
    ];
  }

  getGenreBest(genre: GenreId): GenreBestRecord | null {
    return this.progress.genreBests[genre] ?? null;
  }

  private syncDailyGoalDate(dateKey: string): void {
    if (this.progress.dailyGoalsDateKey === dateKey) return;
    this.progress.dailyGoalsDateKey = dateKey;
    this.progress.dailyPhrasePerfects = 0;
    this.progress.dailyMaxCombo = 0;
    this.progress.dailyGenresPlayed = [];
    this.saveProgress();
  }

  private recordProgress(
    genre: GenreId,
    result: RunResult,
    perfectPhrases: number
  ): { isNewPersonalBest: boolean; newlyCompletedGoals: string[] } {
    const dateKey = this.bootstrap?.daily.dateKey ?? getDailyConfig().dateKey;
    this.syncDailyGoalDate(dateKey);

    const beforeDone = new Set(
      this.getDailyGoals()
        .filter((goal) => goal.done)
        .map((goal) => goal.id)
    );

    const previousBest = this.progress.genreBests[genre];
    const isNewPersonalBest =
      result.score > 0 && (!previousBest || result.score > previousBest.score);
    const grade = gradeForAccuracy(result.accuracy, perfectPhrases);
    if (isNewPersonalBest) {
      this.progress.genreBests[genre] = {
        score: result.score,
        accuracy: result.accuracy,
        grade,
      };
    }

    this.progress.totalPhrases += result.phrasesCleared;
    this.progress.bestCombo = Math.max(this.progress.bestCombo, result.maxCombo);
    this.progress.dailyPhrasePerfects += perfectPhrases;
    this.progress.dailyMaxCombo = Math.max(
      this.progress.dailyMaxCombo,
      result.maxCombo
    );
    if (!this.progress.dailyGenresPlayed.includes(genre)) {
      this.progress.dailyGenresPlayed.push(genre);
    }

    const newlyCompletedGoals = this.getDailyGoals()
      .filter((goal) => goal.done && !beforeDone.has(goal.id))
      .map((goal) => goal.label);

    this.saveProgress();
    return { isNewPersonalBest, newlyCompletedGoals };
  }

  async beginSession(
    options: SessionOptions
  ): Promise<StartRunResponse | null> {
    this.currentSession = options;
    this.results = null;
    const isRankedPostSession =
      options.mode === 'daily' ||
      (options.mode === 'custom' && options.customRanked === true);
    if (!isRankedPostSession) {
      this.startRun = null;
      return null;
    }
    try {
      this.startRun = await trpc.daily.start.mutate();
      return this.startRun;
    } catch {
      const daily: DailyConfig = this.bootstrap?.daily ?? getDailyConfig();
      this.startRun = {
        runId: null,
        ranked: false,
        hasRanked: this.bootstrap?.hasRanked ?? false,
        postId: this.bootstrap?.postId ?? '',
        postKind: this.bootstrap?.postKind ?? 'daily',
        customChallenge: this.bootstrap?.customChallenge ?? null,
        daily,
      };
      return this.startRun;
    }
  }

  async submitDaily(
    logs: PhraseLog[],
    result: RunResult,
    genre: GenreId,
    perfectPhrases = 0
  ): Promise<ResultsState> {
    this.pendingDailySubmission = { logs, result, genre, perfectPhrases };
    const runId = this.startRun?.runId;
    let submission: SubmitRunResponse | null = null;
    let submissionError: string | null = null;
    if (runId) {
      try {
        submission = await trpc.daily.submit.mutate({ runId, logs });
        this.pendingDailySubmission = null;
        if (this.bootstrap) {
          this.bootstrap.hasRanked = true;
          this.bootstrap.playerBest = submission.bestScore;
          this.bootstrap.playerRank = submission.playerRank;
          this.bootstrap.participantCount = submission.participantCount;
          this.bootstrap.nearbyLeaderboard = submission.nearbyLeaderboard;
          this.bootstrap.rival = submission.rival;
          this.bootstrap.percentile = submission.percentile;
          this.bootstrap.streak = submission.streak;
          this.bootstrap.weekly = submission.weekly;
        }
      } catch (error) {
        submissionError =
          error instanceof Error ? error.message : 'Score submission failed';
      }
    } else if (
      this.startRun?.ranked === false &&
      !this.startRun.hasRanked
    ) {
      submissionError = 'Unranked run — sign in or reconnect to submit scores.';
    }

    const finalResult = submission?.result ?? result;
    const progressUpdate = this.recordProgress(
      genre,
      finalResult,
      perfectPhrases
    );
    const isCustom = this.currentSession?.mode === 'custom';
    this.results = {
      mode: isCustom ? 'custom' : 'daily',
      genre,
      result: finalResult,
      submission,
      submissionError,
      perfectPhrases,
      ...(isCustom && this.currentSession?.customGroove
        ? {
            customGroove: this.currentSession.customGroove,
            customRanked: true,
          }
        : {}),
      ...progressUpdate,
    };
    return this.results;
  }

  canRetryDailySubmission(): boolean {
    return (
      this.startRun?.runId !== null &&
      this.startRun?.runId !== undefined &&
      this.pendingDailySubmission !== null &&
      this.results?.submissionError !== null
    );
  }

  async retryDailySubmission(): Promise<ResultsState | null> {
    const pending = this.pendingDailySubmission;
    if (!pending) return this.results;
    return this.submitDaily(
      pending.logs,
      pending.result,
      pending.genre,
      pending.perfectPhrases
    );
  }

  async getScoreCommentPreview(): Promise<string> {
    const response = await trpc.social.scoreCommentPreview.query();
    return response.text;
  }

  async shareScoreComment(): Promise<string> {
    const response = await trpc.social.shareScoreComment.mutate();
    recordSocialInteraction('score_share');
    return response.message;
  }

  async joinCommunity(): Promise<string> {
    const response = await trpc.social.joinCommunity.mutate();
    if (this.bootstrap) this.bootstrap.joined = true;
    recordSocialInteraction('community_join');
    return response.message;
  }

  async deleteMyData(): Promise<string> {
    const response = await trpc.privacy.deleteMyData.mutate();
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(PROGRESS_KEY);
    localStorage.removeItem(LAST_DAILY_VISIT_KEY);
    this.settings = defaultSettings();
    this.progress = defaultProgress(getDailyConfig().dateKey);
    await this.loadBootstrap();
    this.startRun = null;
    this.results = null;
    this.pendingDailySubmission = null;
    return response.message;
  }

  async loadGhost(username?: string): Promise<GhostRunSummary | null> {
    const response = await trpc.daily.getGhost.query(
      username ? { username } : undefined
    );
    return response.ghost;
  }

  completePractice(
    result: RunResult,
    genre: GenreId,
    perfectPhrases = 0
  ): ResultsState {
    const progressUpdate = this.recordProgress(genre, result, perfectPhrases);
    this.results = {
      mode: 'practice',
      genre,
      result,
      submission: null,
      submissionError: null,
      perfectPhrases,
      ...progressUpdate,
    };
    return this.results;
  }

  completeDemo(
    result: RunResult,
    genre: GenreId,
    demoIndex: number,
    perfectPhrases = 0
  ): ResultsState {
    const progressUpdate = this.recordProgress(genre, result, perfectPhrases);
    this.results = {
      mode: 'demo',
      genre,
      result,
      submission: null,
      submissionError: null,
      demoIndex,
      perfectPhrases,
      ...progressUpdate,
    };
    return this.results;
  }

  completeGhost(
    result: RunResult,
    genre: GenreId,
    ghost: GhostRunSummary,
    perfectPhrases = 0
  ): ResultsState {
    const progressUpdate = this.recordProgress(genre, result, perfectPhrases);
    this.results = {
      mode: 'ghost',
      genre,
      result,
      submission: null,
      submissionError: null,
      ghost,
      perfectPhrases,
      ...progressUpdate,
    };
    return this.results;
  }

  completeCustomPlaytest(
    result: RunResult,
    genre: GenreId,
    customGroove: CustomGrooveSpec,
    perfectPhrases = 0
  ): ResultsState {
    const progressUpdate = this.recordProgress(genre, result, perfectPhrases);
    this.results = {
      mode: 'custom',
      genre,
      result,
      submission: null,
      submissionError: null,
      customGroove,
      customRanked: false,
      perfectPhrases,
      ...progressUpdate,
    };
    return this.results;
  }

  setCustomDraft(groove: CustomGrooveSpec): void {
    this.settings.customDraft = groove;
    this.saveSettings();
  }

  async createCustomPost(
    groove: CustomGrooveSpec
  ): Promise<CreateCustomPostResponse> {
    return trpc.custom.createPost.mutate(groove);
  }

  setPracticeSettings(
    genre: GenreId,
    tier: DifficultyTier,
    tempo: number
  ): void {
    this.settings.practiceGenre = genre;
    this.settings.practiceTier = tier;
    this.settings.practiceTempo = tempo;
    this.saveSettings();
  }

  adjustAudioOffset(deltaMs: number): number {
    this.settings.audioOffsetMs = clampAudioOffset(
      this.settings.audioOffsetMs + deltaMs
    );
    this.saveSettings();
    return this.settings.audioOffsetMs;
  }

  setAudioOffset(offsetMs: number): number {
    this.settings.audioOffsetMs = clampAudioOffset(offsetMs);
    this.saveSettings();
    return this.settings.audioOffsetMs;
  }

  completeTutorial(): void {
    this.settings.tutorialComplete = true;
    this.saveSettings();
  }

  toggleSound(): boolean {
    this.settings.soundEnabled = !this.settings.soundEnabled;
    this.saveSettings();
    return this.settings.soundEnabled;
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  private saveProgress(): void {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(this.progress));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}

export const appState = new AppState();

export function createDemoSession(index: number): SessionOptions {
  const challenge = getDemoChallenge(index);
  return {
    mode: 'demo',
    genre: challenge.genre,
    tier: challenge.tier,
    tempoScale: challenge.tempoScale,
    demoIndex: index,
  };
}
