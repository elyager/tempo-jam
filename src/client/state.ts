import type {
  BootstrapResponse,
  DailyConfig,
  DifficultyTier,
  GenreId,
  LeaderboardEntry,
  PhraseLog,
  RunResult,
  StartRunResponse,
  SubmitRunResponse,
} from '../shared/api';
import {
  getDailyConfig,
  getDemoChallenge,
  isGenreId,
} from '../shared/rhythm';
import { trpc } from './api';
import {
  recordNextDayReturn,
  recordSocialInteraction,
} from './telemetry';

export type GameMode = 'daily' | 'practice' | 'demo';

export type SessionOptions = {
  mode: GameMode;
  genre: GenreId;
  tier: DifficultyTier;
  tempoScale: number;
  demoIndex?: number;
};

export type ResultsState = {
  mode: GameMode;
  genre: GenreId;
  result: RunResult;
  submission: SubmitRunResponse | null;
  submissionError: string | null;
  demoIndex?: number;
};

type LocalSettings = {
  tutorialComplete: boolean;
  soundEnabled: boolean;
  practiceGenre: GenreId;
  practiceTier: DifficultyTier;
  practiceTempo: number;
};

type PendingDailySubmission = {
  logs: PhraseLog[];
  result: RunResult;
  genre: GenreId;
};

const SETTINGS_KEY = 'tempojam:settings:v1';
const LAST_DAILY_VISIT_KEY = 'tempojam:last-daily-visit:v1';

function defaultSettings(): LocalSettings {
  return {
    tutorialComplete: false,
    soundEnabled: true,
    practiceGenre: 'reggae',
    practiceTier: 1,
    practiceTempo: 1,
  };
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
    };
  } catch {
    return defaults;
  }
}

function toDifficultyTier(value: number): DifficultyTier {
  if (value <= 1) return 1;
  if (value === 2) return 2;
  if (value === 3) return 3;
  return 4;
}

class AppState {
  bootstrap: BootstrapResponse | null = null;
  bootstrapError: string | null = null;
  startRun: StartRunResponse | null = null;
  currentSession: SessionOptions | null = null;
  results: ResultsState | null = null;
  leaderboard: LeaderboardEntry[] = [];
  settings: LocalSettings = loadSettings();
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
      this.bootstrapError = null;
      this.leaderboard = response.leaderboard;
      return response;
    } catch (error) {
      const daily = getDailyConfig();
      const fallback: BootstrapResponse = {
        postId: '',
        subredditName: 'tempo_jam',
        username: null,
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
      };
      this.bootstrap = fallback;
      this.bootstrapError =
        error instanceof Error ? error.message : 'Leaderboard unavailable';
      return fallback;
    }
  }

  async beginSession(
    options: SessionOptions
  ): Promise<StartRunResponse | null> {
    this.currentSession = options;
    this.results = null;
    if (options.mode !== 'daily') {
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
        daily,
      };
      return this.startRun;
    }
  }

  async submitDaily(
    logs: PhraseLog[],
    result: RunResult,
    genre: GenreId
  ): Promise<ResultsState> {
    this.pendingDailySubmission = { logs, result, genre };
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
    this.results = {
      mode: 'daily',
      genre,
      result: submission?.result ?? result,
      submission,
      submissionError,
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
    return this.submitDaily(pending.logs, pending.result, pending.genre);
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
    localStorage.removeItem(LAST_DAILY_VISIT_KEY);
    this.settings = defaultSettings();
    await this.loadBootstrap();
    this.startRun = null;
    this.results = null;
    this.pendingDailySubmission = null;
    return response.message;
  }

  completePractice(result: RunResult, genre: GenreId): ResultsState {
    this.results = {
      mode: 'practice',
      genre,
      result,
      submission: null,
      submissionError: null,
    };
    return this.results;
  }

  completeDemo(
    result: RunResult,
    genre: GenreId,
    demoIndex: number
  ): ResultsState {
    this.results = {
      mode: 'demo',
      genre,
      result,
      submission: null,
      submissionError: null,
      demoIndex,
    };
    return this.results;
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
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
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
