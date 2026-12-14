export type GenreId =
  | 'reggae'
  | 'salsa'
  | 'samba'
  | 'cumbia'
  | 'funk'
  | 'afrobeat'
  | 'bossa'
  | 'flamenco'
  | 'reggaeton'
  | 'jazz';

export type DrumVoice = 'low' | 'high';

export type DifficultyTier = 1 | 2 | 3 | 4;

export type DemoChallenge = {
  id: string;
  name: string;
  genre: GenreId;
  tier: DifficultyTier;
  tempoScale: number;
  seed: number;
};

export type Subdivision = 1 | 2 | 3 | 4;

export type PatternEvent = {
  step: number;
  voice: DrumVoice;
};

export type PatternDefinition = {
  id: string;
  genre: GenreId;
  tier: DifficultyTier;
  subdivision: Subdivision;
  beats: number;
  bpm: number;
  events: PatternEvent[];
};

export type HitEvent = {
  voice: DrumVoice;
  offsetMs: number;
};

export type PhraseLog = {
  phraseIndex: number;
  hits: HitEvent[];
};

export type HitGrade = 'perfect' | 'good' | 'miss';

export type PhraseResult = {
  score: number;
  life: number;
  combo: number;
  maxCombo: number;
  perfect: number;
  good: number;
  miss: number;
  phrasePerfect: boolean;
  grades: HitGrade[];
};

export type RunResult = PhraseResult & {
  phrasesCleared: number;
  accuracy: number;
};

export type GenreConfig = {
  id: GenreId;
  name: string;
  origin: string;
  lowInstrument: string;
  highInstrument: string;
  description: string;
  baseBpm: number;
  accentColor: number;
  mascotFrame: number;
};

export type DailyConfig = {
  dateKey: string;
  genre: GenreId;
  seed: number;
  patternVersion: string;
};

export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
  isCurrentUser: boolean;
  hasGhost?: boolean;
};

export type WeeklyLeaderboardSummary = {
  weekKey: string;
  leaderboard: LeaderboardEntry[];
  playerScore: number;
  playerRank: number | null;
  participantCount: number;
};

export type CustomGrooveSpec = {
  title: string;
  genre: GenreId;
  subdivision: Subdivision;
  bpm: number;
  pattern: string;
};

export type CustomChallengeConfig = CustomGrooveSpec & {
  id: string;
  creatorName: string;
  code: string;
};

export type CreateCustomPostResponse = {
  postId: string;
  url: string;
  code: string;
  challenge: CustomChallengeConfig;
};

export type RivalState = {
  username: string;
  score: number;
  rank: number;
  gap: number;
};

export type StreakState = {
  current: number;
  longest: number;
  freezeAvailable: boolean;
  freezeUsedThisWeek: boolean;
};

export type GhostRunSummary = {
  username: string;
  score: number;
  accuracy: number;
  maxCombo: number;
  phrasesCleared: number;
  phraseScores: number[];
  logs: PhraseLog[];
};

export type BootstrapResponse = {
  postId: string;
  subredditName: string;
  username: string | null;
  postKind: 'daily' | 'custom';
  customChallenge: CustomChallengeConfig | null;
  ranked: boolean;
  daily: DailyConfig;
  hasRanked: boolean;
  playerBest: number;
  playerRank: number | null;
  participantCount: number;
  leaderboard: LeaderboardEntry[];
  nearbyLeaderboard: LeaderboardEntry[];
  rival: RivalState | null;
  percentile: number | null;
  streak: StreakState;
  joined: boolean;
  weekly: WeeklyLeaderboardSummary;
};

export type StartRunResponse = {
  runId: string | null;
  ranked: boolean;
  hasRanked: boolean;
  postId: string;
  postKind: 'daily' | 'custom';
  customChallenge: CustomChallengeConfig | null;
  daily: DailyConfig;
};

export type SubmitRunResponse = {
  accepted: boolean;
  alreadyRanked: boolean;
  bestScore: number;
  playerRank: number | null;
  participantCount: number;
  nearbyLeaderboard: LeaderboardEntry[];
  rival: RivalState | null;
  percentile: number | null;
  enteredAtRank: number | null;
  streak: StreakState;
  result: RunResult;
  weekly: WeeklyLeaderboardSummary;
};

export type ScoreCommentPreviewResponse = {
  text: string;
};

export type SocialActionResponse = {
  success: boolean;
  message: string;
};

export type DeletePlayerDataResponse = {
  success: boolean;
  removedScoreCount: number;
  message: string;
};
