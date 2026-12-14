import { initTRPC, TRPCError } from '@trpc/server';
import { context, reddit, redis } from '@devvit/web/server';
import { z } from 'zod';
import type {
  BootstrapResponse,
  CreateCustomPostResponse,
  CustomChallengeConfig,
  CustomGrooveSpec,
  DailyConfig,
  DeletePlayerDataResponse,
  GhostRunSummary,
  LeaderboardEntry,
  PhraseLog,
  RivalState,
  ScoreCommentPreviewResponse,
  SocialActionResponse,
  StartRunResponse,
  StreakState,
  SubmitRunResponse,
  WeeklyLeaderboardSummary,
} from '../shared/api';
import {
  CUSTOM_CHALLENGE_PHRASES,
  customGrooveSchema,
  replayCustomChallengeRun,
} from '../shared/customGroove';
import {
  GENRES,
  GENRE_ORDER,
  PATTERN_VERSION,
  getDailyConfig,
  isoWeekKey,
  replayRunWithTrace,
} from '../shared/rhythm';
import {
  type PostMetadata,
  createCustomChallengePost,
  customChallengeSchema,
  findOrCreateContextScoreThread,
  parseCustomPostData,
  postMetadataSchema,
} from './core/post';
import {
  RETENTION_SECONDS,
  attemptsKey,
  customPostCooldownKey,
  ghostsKey,
  joinedKey,
  leaderboardKey,
  namesKey,
  playerPostsKey,
  playerWeeksKey,
  postMetadataKey,
  streakKey,
  weeklyLeaderboardKey,
  weeklyNamesKey,
  weeklyUserDaysKey,
} from './core/keys';

type UserIdentity = {
  id: string | null;
  username: string | null;
};

type SortedEntry = {
  member: string;
  score: number;
};

export type TempoStore = {
  get: (key: string) => Promise<string | undefined>;
  set: (key: string, value: string) => Promise<void>;
  del: (key: string) => Promise<void>;
  expire: (key: string, seconds: number) => Promise<void>;
  zAdd: (key: string, member: SortedEntry) => Promise<number>;
  zRem: (key: string, members: string[]) => Promise<number>;
  zScore: (key: string, member: string) => Promise<number | undefined>;
  zIncrBy?: (key: string, member: string, value: number) => Promise<number>;
  zRange: (
    key: string,
    start: number,
    stop: number,
    reverse: boolean
  ) => Promise<SortedEntry[]>;
  zCard: (key: string) => Promise<number>;
  zRank: (key: string, member: string) => Promise<number | undefined>;
  hSet: (key: string, values: Record<string, string>) => Promise<number>;
  hDel: (key: string, fields: string[]) => Promise<number>;
  hMGet: (key: string, fields: string[]) => Promise<(string | null)[]>;
  hGetAll?: (key: string) => Promise<Record<string, string>>;
  hGet?: (key: string, field: string) => Promise<string | undefined>;
  hSetNX?: (
    key: string,
    field: string,
    value: string
  ) => Promise<number>;
};

export type TempoServices = {
  now: () => Date;
  createRunId: () => string;
  getUser: () => UserIdentity;
  getPostId?: () => string | null;
  getPostData?: () => unknown;
  getSubredditName?: () => string;
  joinCommunity?: () => Promise<void>;
  shareScoreComment?: (text: string) => Promise<void>;
  createCustomPost?: (input: {
    creatorName: string;
    groove: CustomGrooveSpec;
  }) => Promise<CreateCustomPostResponse>;
  store: TempoStore;
};

type StoredRun =
  | {
      kind: 'daily';
      runId: string;
      userId: string;
      postId: string;
      startedAt: number;
      daily: DailyConfig;
    }
  | {
      kind: 'custom';
      runId: string;
      userId: string;
      postId: string;
      startedAt: number;
      custom: CustomChallengeConfig;
      daily: DailyConfig;
    };

type StoredStreak = {
  lastDateKey: string | null;
  current: number;
  longest: number;
  freezeWeekKey: string | null;
};

type CompetitionState = {
  playerRank: number | null;
  participantCount: number;
  nearbyLeaderboard: LeaderboardEntry[];
  rival: RivalState | null;
  percentile: number | null;
};

const t = initTRPC.create();
const publicProcedure = t.procedure;
const MAX_PLAYER_POSTS = 32;

const hitSchema = z.object({
  voice: z.enum(['low', 'high']),
  offsetMs: z.number().finite().min(-500).max(120_000),
});

const phraseLogSchema = z.object({
  phraseIndex: z.number().int().nonnegative().max(512),
  hits: z.array(hitSchema).max(128),
});

const dailyConfigSchema = z.object({
  dateKey: z.string(),
  genre: z.enum(GENRE_ORDER),
  seed: z.number(),
  patternVersion: z.string(),
});

const storedDailyRunSchema = z.object({
  kind: z.literal('daily').default('daily'),
  runId: z.string(),
  userId: z.string(),
  postId: z.string(),
  startedAt: z.number(),
  daily: dailyConfigSchema,
});

const storedCustomRunSchema = z.object({
  kind: z.literal('custom'),
  runId: z.string(),
  userId: z.string(),
  postId: z.string(),
  startedAt: z.number(),
  custom: customChallengeSchema,
  daily: dailyConfigSchema,
});

const storedRunSchema = z.union([storedCustomRunSchema, storedDailyRunSchema]);

const ghostRunSchema = z.object({
  username: z.string(),
  score: z.number(),
  accuracy: z.number(),
  maxCombo: z.number(),
  phrasesCleared: z.number().int().nonnegative(),
  phraseScores: z.array(z.number()),
  logs: z.array(phraseLogSchema),
});

const storedStreakSchema = z.object({
  lastDateKey: z.string().nullable(),
  current: z.number().int().nonnegative(),
  longest: z.number().int().nonnegative(),
  freezeWeekKey: z.string().nullable(),
});

function runKey(runId: string): string {
  return `tempojam:run:${runId}`;
}

function parseStoredRun(value: string): StoredRun {
  const parsed: unknown = JSON.parse(value);
  return storedRunSchema.parse(parsed);
}

function dateFromKey(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function emptyStoredStreak(): StoredStreak {
  return {
    lastDateKey: null,
    current: 0,
    longest: 0,
    freezeWeekKey: null,
  };
}

function publicStreak(stored: StoredStreak, now: Date): StreakState {
  const currentWeek = isoWeekKey(now);
  const freezeUsedThisWeek = stored.freezeWeekKey === currentWeek;
  return {
    current: stored.current,
    longest: stored.longest,
    freezeAvailable: !freezeUsedThisWeek,
    freezeUsedThisWeek,
  };
}

function advanceStreak(stored: StoredStreak, dateKey: string): StoredStreak {
  if (stored.lastDateKey === dateKey) return stored;
  const currentDate = dateFromKey(dateKey);
  if (!stored.lastDateKey) {
    return {
      lastDateKey: dateKey,
      current: 1,
      longest: Math.max(stored.longest, 1),
      freezeWeekKey: stored.freezeWeekKey,
    };
  }

  const previousDate = dateFromKey(stored.lastDateKey);
  const elapsedDays = Math.round(
    (currentDate.getTime() - previousDate.getTime()) / 86_400_000
  );
  let nextCurrent = 1;
  let freezeWeekKey = stored.freezeWeekKey;
  if (elapsedDays === 1) {
    nextCurrent = stored.current + 1;
  } else if (elapsedDays === 2) {
    const missedDate = new Date(previousDate);
    missedDate.setUTCDate(missedDate.getUTCDate() + 1);
    const missedWeek = isoWeekKey(missedDate);
    if (stored.freezeWeekKey !== missedWeek) {
      nextCurrent = stored.current + 1;
      freezeWeekKey = missedWeek;
    }
  }
  return {
    lastDateKey: dateKey,
    current: nextCurrent,
    longest: Math.max(stored.longest, nextCurrent),
    freezeWeekKey,
  };
}

async function getStoredStreak(
  store: TempoStore,
  userId: string | null
): Promise<StoredStreak> {
  if (!userId) return emptyStoredStreak();
  const stored = await store.get(streakKey(userId));
  if (!stored) return emptyStoredStreak();
  const parsed: unknown = JSON.parse(stored);
  return storedStreakSchema.parse(parsed);
}

async function recordStreak(
  store: TempoStore,
  userId: string,
  dateKey: string,
  now: Date
): Promise<StreakState> {
  const stored = await getStoredStreak(store, userId);
  const next = advanceStreak(stored, dateKey);
  await store.set(streakKey(userId), JSON.stringify(next));
  await store.expire(streakKey(userId), RETENTION_SECONDS);
  return publicStreak(next, now);
}

async function getPlayerPosts(
  store: TempoStore,
  userId: string
): Promise<string[]> {
  const stored = await store.get(playerPostsKey(userId));
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  return z.array(z.string()).max(MAX_PLAYER_POSTS).parse(parsed);
}

async function rememberPlayerPost(
  store: TempoStore,
  userId: string,
  postId: string
): Promise<void> {
  const existing = await getPlayerPosts(store, userId);
  const next = [...existing.filter((value) => value !== postId), postId].slice(
    -MAX_PLAYER_POSTS
  );
  await store.set(playerPostsKey(userId), JSON.stringify(next));
  await store.expire(playerPostsKey(userId), RETENTION_SECONDS);
}

async function getPlayerWeeks(
  store: TempoStore,
  userId: string
): Promise<string[]> {
  const stored = await store.get(playerWeeksKey(userId));
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  return z.array(z.string()).max(16).parse(parsed);
}

async function rememberPlayerWeek(
  store: TempoStore,
  userId: string,
  weekKey: string
): Promise<void> {
  const existing = await getPlayerWeeks(store, userId);
  const next = [...existing.filter((value) => value !== weekKey), weekKey].slice(
    -16
  );
  await store.set(playerWeeksKey(userId), JSON.stringify(next));
  await store.expire(playerWeeksKey(userId), RETENTION_SECONDS);
}

async function incrementSortedScore(
  store: TempoStore,
  key: string,
  member: string,
  delta: number
): Promise<void> {
  if (store.zIncrBy) {
    await store.zIncrBy(key, member, delta);
    return;
  }
  const previous = (await store.zScore(key, member)) ?? 0;
  await store.zAdd(key, { member, score: previous + delta });
}

async function claimWeeklyDay(
  store: TempoStore,
  weekKey: string,
  userId: string,
  dateKey: string,
  score: number
): Promise<boolean> {
  const key = weeklyUserDaysKey(weekKey, userId);
  if (store.hSetNX) {
    return (await store.hSetNX(key, dateKey, score.toString())) === 1;
  }
  if (store.hGet) {
    const existing = await store.hGet(key, dateKey);
    if (existing !== undefined) return false;
  } else {
    const values = await store.hMGet(key, [dateKey]);
    if (values[0] !== null && values[0] !== undefined) return false;
  }
  await store.hSet(key, { [dateKey]: score.toString() });
  return true;
}

async function recordWeeklyScore(
  store: TempoStore,
  userId: string,
  username: string,
  dateKey: string,
  score: number
): Promise<void> {
  const weekKey = isoWeekKey(dateFromKey(dateKey));
  const claimed = await claimWeeklyDay(store, weekKey, userId, dateKey, score);
  if (!claimed) return;

  const boardKey = weeklyLeaderboardKey(weekKey);
  const namesHashKey = weeklyNamesKey(weekKey);
  const daysKey = weeklyUserDaysKey(weekKey, userId);
  await Promise.all([
    incrementSortedScore(store, boardKey, userId, score),
    store.hSet(namesHashKey, { [userId]: username }),
  ]);
  await Promise.all([
    store.expire(boardKey, RETENTION_SECONDS),
    store.expire(namesHashKey, RETENTION_SECONDS),
    store.expire(daysKey, RETENTION_SECONDS),
    rememberPlayerWeek(store, userId, weekKey),
  ]);
}

async function getWeeklyLeaderboardSummary(
  store: TempoStore,
  weekKey: string,
  userId: string | null
): Promise<WeeklyLeaderboardSummary> {
  const boardKey = weeklyLeaderboardKey(weekKey);
  const namesHashKey = weeklyNamesKey(weekKey);
  const [participantCount, entries, playerScore, ascendingRank] =
    await Promise.all([
      store.zCard(boardKey),
      store.zRange(boardKey, 0, 9, true),
      userId ? store.zScore(boardKey, userId) : Promise.resolve(undefined),
      userId ? store.zRank(boardKey, userId) : Promise.resolve(undefined),
    ]);
  const names =
    entries.length > 0
      ? await store.hMGet(
          namesHashKey,
          entries.map((entry) => entry.member)
        )
      : [];
  const leaderboard: LeaderboardEntry[] = entries.map((entry, index) => ({
    rank: index + 1,
    username: names[index] ?? 'drummer',
    score: entry.score,
    isCurrentUser: entry.member === userId,
  }));
  const playerRank =
    ascendingRank !== undefined ? participantCount - ascendingRank : null;
  return {
    weekKey,
    leaderboard,
    playerScore: playerScore ?? 0,
    playerRank,
    participantCount,
  };
}

function syntheticDailyForCustom(
  custom: CustomChallengeConfig,
  now: Date
): DailyConfig {
  return {
    dateKey: now.toISOString().slice(0, 10),
    genre: custom.genre,
    seed: 0,
    patternVersion: PATTERN_VERSION,
  };
}

async function getPostContextMetadata(
  services: TempoServices,
  postId: string
): Promise<PostMetadata> {
  const stored = await services.store.get(postMetadataKey(postId));
  if (stored) {
    const parsed: unknown = JSON.parse(stored);
    return postMetadataSchema.parse(parsed);
  }
  const customFromPostData = parseCustomPostData(services.getPostData?.());
  const metadata: PostMetadata = customFromPostData
    ? {
        kind: 'custom',
        postId,
        custom: customFromPostData,
        createdAt: services.now().getTime(),
        scoreCommentId: null,
      }
    : {
        kind: 'daily',
        postId,
        daily: getDailyConfig(services.now()),
        createdAt: services.now().getTime(),
        scoreCommentId: null,
      };
  await services.store.set(
    postMetadataKey(postId),
    JSON.stringify(metadata)
  );
  await services.store.expire(postMetadataKey(postId), RETENTION_SECONDS);
  return metadata;
}

function dailyFromMetadata(metadata: PostMetadata, now: Date): DailyConfig {
  return metadata.kind === 'custom'
    ? syntheticDailyForCustom(metadata.custom, now)
    : metadata.daily;
}

async function hasRanked(
  store: TempoStore,
  postId: string,
  userId: string | null
): Promise<boolean> {
  if (!userId) return false;
  if (store.hGet) {
    return (await store.hGet(attemptsKey(postId), userId)) !== undefined;
  }
  return (await store.zScore(leaderboardKey(postId), userId)) !== undefined;
}

async function claimFirstScore(
  store: TempoStore,
  postId: string,
  userId: string,
  score: number
): Promise<boolean> {
  if (store.hSetNX) {
    return (
      (await store.hSetNX(
        attemptsKey(postId),
        userId,
        score.toString()
      )) === 1
    );
  }
  if (await hasRanked(store, postId, userId)) return false;
  await store.hSet(attemptsKey(postId), { [userId]: score.toString() });
  return true;
}

async function leaderboardEntries(
  store: TempoStore,
  postId: string,
  currentUserId: string | null,
  start: number,
  stop: number
): Promise<LeaderboardEntry[]> {
  if (stop < start) return [];
  const entries = await store.zRange(
    leaderboardKey(postId),
    start,
    stop,
    true
  );
  if (entries.length === 0) return [];
  const members = entries.map((entry) => entry.member);
  const [names, ghostEntries] = await Promise.all([
    store.hMGet(namesKey(postId), members),
    store.hMGet(ghostsKey(postId), members),
  ]);
  return entries.map((entry, index) => ({
    rank: start + index + 1,
    username: names[index] ?? 'drummer',
    score: entry.score,
    isCurrentUser: entry.member === currentUserId,
    hasGhost: ghostEntries[index] !== null && ghostEntries[index] !== undefined,
  }));
}

async function resolveGhostRun(
  store: TempoStore,
  postId: string,
  currentUserId: string | null,
  requestedUsername?: string
): Promise<GhostRunSummary | null> {
  const ghostHashKey = ghostsKey(postId);
  const normalizedTarget = requestedUsername
    ? requestedUsername.replace(/^u\//i, '').trim().toLowerCase()
    : '';

  if (normalizedTarget.length > 0) {
    let targetUserId: string | null = null;
    if (store.hGetAll) {
      const allNames = await store.hGetAll(namesKey(postId));
      const matched = Object.entries(allNames).find(
        ([_memberId, name]) => name.toLowerCase() === normalizedTarget
      );
      if (matched) targetUserId = matched[0];
    } else {
      const topEntries = await store.zRange(leaderboardKey(postId), 0, 49, true);
      const members = topEntries.map((entry) => entry.member);
      const names =
        members.length > 0 ? await store.hMGet(namesKey(postId), members) : [];
      const idx = names.findIndex(
        (name) => name?.toLowerCase() === normalizedTarget
      );
      if (idx >= 0) targetUserId = members[idx] ?? null;
    }
    if (!targetUserId) return null;
    const raw = store.hGet
      ? await store.hGet(ghostHashKey, targetUserId)
      : (await store.hMGet(ghostHashKey, [targetUserId]))[0];
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return ghostRunSchema.parse(parsed);
  }

  // Auto-pick rival or highest-ranked player with a stored ghost run
  const candidates: string[] = [];
  if (currentUserId) {
    const comp = await competitionState(store, postId, currentUserId);
    if (comp.playerRank !== null && comp.playerRank > 1) {
      const rivalEntry = await store.zRange(
        leaderboardKey(postId),
        comp.playerRank - 2,
        comp.playerRank - 2,
        true
      );
      if (rivalEntry[0]) candidates.push(rivalEntry[0].member);
    }
  }
  const topEntries = await store.zRange(leaderboardKey(postId), 0, 19, true);
  topEntries.forEach((entry) => {
    if (entry.member !== currentUserId && !candidates.includes(entry.member)) {
      candidates.push(entry.member);
    }
  });
  if (currentUserId && !candidates.includes(currentUserId)) {
    candidates.push(currentUserId);
  }
  if (candidates.length === 0) return null;

  const ghostPayloads = await store.hMGet(ghostHashKey, candidates);
  const firstRaw = ghostPayloads.find(
    (item): item is string => typeof item === 'string' && item.length > 0
  );
  if (!firstRaw) return null;
  const parsed: unknown = JSON.parse(firstRaw);
  return ghostRunSchema.parse(parsed);
}

async function competitionState(
  store: TempoStore,
  postId: string,
  userId: string | null
): Promise<CompetitionState> {
  const participantCount = await store.zCard(leaderboardKey(postId));
  if (!userId) {
    return {
      playerRank: null,
      participantCount,
      nearbyLeaderboard: [],
      rival: null,
      percentile: null,
    };
  }
  const ascendingRank = await store.zRank(leaderboardKey(postId), userId);
  if (ascendingRank === undefined) {
    return {
      playerRank: null,
      participantCount,
      nearbyLeaderboard: [],
      rival: null,
      percentile: null,
    };
  }
  const playerRank = participantCount - ascendingRank;
  const start = Math.max(0, playerRank - 3);
  const stop = Math.min(participantCount - 1, playerRank + 1);
  const nearbyLeaderboard = await leaderboardEntries(
    store,
    postId,
    userId,
    start,
    stop
  );
  const player = nearbyLeaderboard.find((entry) => entry.isCurrentUser);
  const rivalEntry = nearbyLeaderboard.find(
    (entry) => entry.rank === playerRank - 1
  );
  const rival =
    player && rivalEntry
      ? {
          username: rivalEntry.username,
          score: rivalEntry.score,
          rank: rivalEntry.rank,
          gap: Math.max(0, rivalEntry.score - player.score),
        }
      : null;
  const percentile =
    participantCount <= 1
      ? 1
      : Math.max(1, Math.ceil((playerRank / participantCount) * 100));
  return {
    playerRank,
    participantCount,
    nearbyLeaderboard,
    rival,
    percentile,
  };
}

function currentPostId(services: TempoServices): string {
  return services.getPostId?.() ?? 'tempojam-test-post';
}

async function scoreCommentText(
  services: TempoServices,
  postId: string,
  userId: string
): Promise<string> {
  const metadata = await getPostContextMetadata(services, postId);
  const score = await services.store.zScore(leaderboardKey(postId), userId);
  const state = await competitionState(services.store, postId, userId);
  const streak = publicStreak(
    await getStoredStreak(services.store, userId),
    services.now()
  );
  if (score === undefined || state.playerRank === null) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Complete your ranked run before sharing a score.',
    });
  }
  if (metadata.kind === 'custom') {
    const custom = metadata.custom;
    return `TempoJam Groove "${custom.title}" (${GENRES[custom.genre].name}): ${score.toLocaleString()} points • Rank #${state.playerRank} of ${state.participantCount}`;
  }
  const streakText =
    streak.current > 1 ? ` • ${streak.current}-day streak` : '';
  return `TempoJam Daily — ${GENRES[metadata.daily.genre].name}: ${score.toLocaleString()} points • Rank #${state.playerRank} of ${state.participantCount}${streakText}`;
}

export function createTempoRouter(services: TempoServices) {
  return t.router({
    game: t.router({
      bootstrap: publicProcedure.query(async (): Promise<BootstrapResponse> => {
        const postId = currentPostId(services);
        const metadata = await getPostContextMetadata(services, postId);
        const daily = dailyFromMetadata(metadata, services.now());
        const user = services.getUser();
        const [
          playerBest,
          playerHasRanked,
          top,
          competition,
          storedStreak,
          joined,
          weekly,
        ] = await Promise.all([
          user.id
            ? services.store.zScore(leaderboardKey(postId), user.id)
            : Promise.resolve(undefined),
          hasRanked(services.store, postId, user.id),
          leaderboardEntries(services.store, postId, user.id, 0, 9),
          competitionState(services.store, postId, user.id),
          getStoredStreak(services.store, user.id),
          user.id
            ? services.store.get(joinedKey(user.id))
            : Promise.resolve(undefined),
          getWeeklyLeaderboardSummary(
            services.store,
            isoWeekKey(services.now()),
            user.id
          ),
        ]);
        return {
          postId,
          subredditName: services.getSubredditName?.() ?? 'tempo_jam',
          username: user.username,
          postKind: metadata.kind,
          customChallenge:
            metadata.kind === 'custom' ? metadata.custom : null,
          ranked:
            user.id !== null &&
            (metadata.kind === 'custom' ||
              daily.dateKey === getDailyConfig(services.now()).dateKey),
          daily,
          hasRanked: playerHasRanked,
          playerBest: playerBest ?? 0,
          playerRank: competition.playerRank,
          participantCount: competition.participantCount,
          leaderboard: top,
          nearbyLeaderboard: competition.nearbyLeaderboard,
          rival: competition.rival,
          percentile: competition.percentile,
          streak: publicStreak(storedStreak, services.now()),
          joined: joined === '1',
          weekly,
        };
      }),
    }),
    daily: t.router({
      start: publicProcedure.mutation(async (): Promise<StartRunResponse> => {
        const postId = currentPostId(services);
        const metadata = await getPostContextMetadata(services, postId);
        const daily = dailyFromMetadata(metadata, services.now());
        const currentDaily = getDailyConfig(services.now());
        const user = services.getUser();
        const playerHasRanked = await hasRanked(
          services.store,
          postId,
          user.id
        );
        const canRank =
          user.id !== null &&
          !playerHasRanked &&
          (metadata.kind === 'custom' || daily.dateKey === currentDaily.dateKey);
        if (!canRank || !user.id) {
          return {
            runId: null,
            ranked: false,
            hasRanked: playerHasRanked,
            postId,
            postKind: metadata.kind,
            customChallenge:
              metadata.kind === 'custom' ? metadata.custom : null,
            daily,
          };
        }

        const runId = services.createRunId();
        const storedRun: StoredRun =
          metadata.kind === 'custom'
            ? {
                kind: 'custom',
                runId,
                userId: user.id,
                postId,
                startedAt: services.now().getTime(),
                custom: metadata.custom,
                daily,
              }
            : {
                kind: 'daily',
                runId,
                userId: user.id,
                postId,
                startedAt: services.now().getTime(),
                daily,
              };
        await services.store.set(runKey(runId), JSON.stringify(storedRun));
        await services.store.expire(runKey(runId), 3600);
        return {
          runId,
          ranked: true,
          hasRanked: false,
          postId,
          postKind: metadata.kind,
          customChallenge:
            metadata.kind === 'custom' ? metadata.custom : null,
          daily,
        };
      }),
      submit: publicProcedure
        .input(
          z.object({
            runId: z.string().uuid(),
            logs: z.array(phraseLogSchema).min(1).max(512),
          })
        )
        .mutation(async ({ input }): Promise<SubmitRunResponse> => {
          const user = services.getUser();
          if (!user.id) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to submit a score.',
            });
          }
          const storedValue = await services.store.get(runKey(input.runId));
          if (!storedValue) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'This run expired or was already submitted.',
            });
          }
          await services.store.del(runKey(input.runId));
          const storedRun = parseStoredRun(storedValue);
          const currentDaily = getDailyConfig(services.now());
          const isExpired =
            services.now().getTime() - storedRun.startedAt >= 60 * 60 * 1000;
          if (
            storedRun.userId !== user.id ||
            storedRun.postId !== currentPostId(services) ||
            (storedRun.kind === 'daily' &&
              storedRun.daily.dateKey !== currentDaily.dateKey) ||
            isExpired
          ) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'This run is no longer valid.',
            });
          }

          const logs: PhraseLog[] = input.logs;
          const { result, phraseScores } =
            storedRun.kind === 'custom'
              ? replayCustomChallengeRun(storedRun.custom, logs)
              : replayRunWithTrace(storedRun.daily, logs);
          const isCompleted =
            storedRun.kind === 'custom'
              ? result.life <= 0 ||
                result.phrasesCleared >= CUSTOM_CHALLENGE_PHRASES
              : result.life <= 0;
          if (!isCompleted) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message:
                storedRun.kind === 'custom'
                  ? 'Only completed challenge runs can be submitted.'
                  : 'Only completed Daily Jams can be submitted.',
            });
          }

          const accepted = await claimFirstScore(
            services.store,
            storedRun.postId,
            user.id,
            result.score
          );
          if (accepted) {
            const username = user.username ?? 'drummer';
            const ghostRun: GhostRunSummary = {
              username,
              score: result.score,
              accuracy: result.accuracy,
              maxCombo: result.maxCombo,
              phrasesCleared: result.phrasesCleared,
              phraseScores,
              logs,
            };
            await Promise.all([
              services.store.zAdd(leaderboardKey(storedRun.postId), {
                member: user.id,
                score: result.score,
              }),
              services.store.hSet(namesKey(storedRun.postId), {
                [user.id]: username,
              }),
              services.store.hSet(ghostsKey(storedRun.postId), {
                [user.id]: JSON.stringify(ghostRun),
              }),
            ]);
            const followUpExpiries: Promise<void>[] = [
              services.store.expire(
                leaderboardKey(storedRun.postId),
                RETENTION_SECONDS
              ),
              services.store.expire(
                namesKey(storedRun.postId),
                RETENTION_SECONDS
              ),
              services.store.expire(
                attemptsKey(storedRun.postId),
                RETENTION_SECONDS
              ),
              services.store.expire(
                ghostsKey(storedRun.postId),
                RETENTION_SECONDS
              ),
              rememberPlayerPost(
                services.store,
                user.id,
                storedRun.postId
              ),
            ];
            if (storedRun.kind === 'daily') {
              followUpExpiries.push(
                recordWeeklyScore(
                  services.store,
                  user.id,
                  username,
                  storedRun.daily.dateKey,
                  result.score
                )
              );
            }
            await Promise.all(followUpExpiries);
          }

          const [competition, streak, savedScore, weekly] = await Promise.all([
            competitionState(services.store, storedRun.postId, user.id),
            accepted && storedRun.kind === 'daily'
              ? recordStreak(
                  services.store,
                  user.id,
                  storedRun.daily.dateKey,
                  services.now()
                )
              : getStoredStreak(services.store, user.id).then((stored) =>
                  publicStreak(stored, services.now())
                ),
            services.store.zScore(leaderboardKey(storedRun.postId), user.id),
            getWeeklyLeaderboardSummary(
              services.store,
              storedRun.kind === 'daily'
                ? isoWeekKey(dateFromKey(storedRun.daily.dateKey))
                : isoWeekKey(services.now()),
              user.id
            ),
          ]);
          return {
            accepted,
            alreadyRanked: !accepted,
            bestScore: savedScore ?? result.score,
            playerRank: competition.playerRank,
            participantCount: competition.participantCount,
            nearbyLeaderboard: competition.nearbyLeaderboard,
            rival: competition.rival,
            percentile: competition.percentile,
            enteredAtRank: accepted ? competition.playerRank : null,
            streak,
            result,
            weekly,
          };
        }),
      leaderboard: publicProcedure.query(async () => {
        const postId = currentPostId(services);
        const user = services.getUser();
        const metadata = await getPostContextMetadata(services, postId);
        const daily = dailyFromMetadata(metadata, services.now());
        const [competition, leaderboard, weekly] = await Promise.all([
          competitionState(services.store, postId, user.id),
          leaderboardEntries(services.store, postId, user.id, 0, 9),
          getWeeklyLeaderboardSummary(
            services.store,
            isoWeekKey(services.now()),
            user.id
          ),
        ]);
        return {
          postKind: metadata.kind,
          customChallenge:
            metadata.kind === 'custom' ? metadata.custom : null,
          daily,
          leaderboard,
          weekly,
          ...competition,
        };
      }),
      weeklyLeaderboard: publicProcedure.query(
        async (): Promise<WeeklyLeaderboardSummary> => {
          const user = services.getUser();
          return getWeeklyLeaderboardSummary(
            services.store,
            isoWeekKey(services.now()),
            user.id
          );
        }
      ),
      getGhost: publicProcedure
        .input(
          z
            .object({
              username: z.string().trim().max(64).optional(),
            })
            .optional()
        )
        .query(
          async ({ input }): Promise<{ ghost: GhostRunSummary | null }> => {
            const postId = currentPostId(services);
            const user = services.getUser();
            const ghost = await resolveGhostRun(
              services.store,
              postId,
              user.id,
              input?.username
            );
            return { ghost };
          }
        ),
    }),
    custom: t.router({
      createPost: publicProcedure
        .input(customGrooveSchema)
        .mutation(async ({ input }): Promise<CreateCustomPostResponse> => {
          const user = services.getUser();
          if (!user.id || !user.username) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to publish a community groove challenge.',
            });
          }
          if (!services.createCustomPost) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Community challenge posting is unavailable.',
            });
          }
          const cooldownKey = customPostCooldownKey(user.id);
          const coolingDown = await services.store.get(cooldownKey);
          if (coolingDown) {
            throw new TRPCError({
              code: 'TOO_MANY_REQUESTS',
              message: 'Please wait a minute before publishing another challenge.',
            });
          }
          const created = await services.createCustomPost({
            creatorName: user.username,
            groove: input,
          });
          await services.store.set(cooldownKey, '1');
          await services.store.expire(cooldownKey, 60);
          return created;
        }),
    }),
    social: t.router({
      scoreCommentPreview: publicProcedure.query(
        async (): Promise<ScoreCommentPreviewResponse> => {
          const user = services.getUser();
          if (!user.id) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to share your score.',
            });
          }
          return {
            text: await scoreCommentText(
              services,
              currentPostId(services),
              user.id
            ),
          };
        }
      ),
      shareScoreComment: publicProcedure.mutation(
        async (): Promise<SocialActionResponse> => {
          const user = services.getUser();
          if (!user.id) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to share your score.',
            });
          }
          if (!services.shareScoreComment) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Score sharing is unavailable.',
            });
          }
          const text = await scoreCommentText(
            services,
            currentPostId(services),
            user.id
          );
          await services.shareScoreComment(text);
          return {
            success: true,
            message: 'Your score was added beneath the Daily Score thread.',
          };
        }
      ),
      joinCommunity: publicProcedure.mutation(
        async (): Promise<SocialActionResponse> => {
          const user = services.getUser();
          if (!user.id) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to join this community.',
            });
          }
          if (!services.joinCommunity) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Community joining is unavailable.',
            });
          }
          await services.joinCommunity();
          await services.store.set(joinedKey(user.id), '1');
          await services.store.expire(
            joinedKey(user.id),
            RETENTION_SECONDS
          );
          return {
            success: true,
            message: 'Joined! Tomorrow’s Daily Jam can now find you in your feed.',
          };
        }
      ),
    }),
    privacy: t.router({
      deleteMyData: publicProcedure.mutation(
        async (): Promise<DeletePlayerDataResponse> => {
          const user = services.getUser();
          if (!user.id) {
            throw new TRPCError({
              code: 'UNAUTHORIZED',
              message: 'Sign in to delete your TempoJam data.',
            });
          }
          const userId = user.id;

          const [indexedPosts, indexedWeeks] = await Promise.all([
            getPlayerPosts(services.store, userId),
            getPlayerWeeks(services.store, userId),
          ]);
          const postIds = [
            ...new Set([...indexedPosts, currentPostId(services)]),
          ];
          const weekKeys = [
            ...new Set([...indexedWeeks, isoWeekKey(services.now())]),
          ];
          const removed = await Promise.all(
            postIds.map(async (postId) => {
              const removedScores = await services.store.zRem(
                leaderboardKey(postId),
                [userId]
              );
              await Promise.all([
                services.store.hDel(namesKey(postId), [userId]),
                services.store.hDel(attemptsKey(postId), [userId]),
                services.store.hDel(ghostsKey(postId), [userId]),
              ]);
              return removedScores;
            })
          );
          await Promise.all([
            ...weekKeys.flatMap((weekKey) => [
              services.store.zRem(weeklyLeaderboardKey(weekKey), [userId]),
              services.store.hDel(weeklyNamesKey(weekKey), [userId]),
              services.store.del(weeklyUserDaysKey(weekKey, userId)),
            ]),
            services.store.del(streakKey(userId)),
            services.store.del(joinedKey(userId)),
            services.store.del(playerPostsKey(userId)),
            services.store.del(playerWeeksKey(userId)),
            services.store.del(customPostCooldownKey(userId)),
          ]);

          return {
            success: true,
            removedScoreCount: removed.reduce(
              (total, count) => total + count,
              0
            ),
            message: 'Your TempoJam scores and player data were deleted.',
          };
        }
      ),
    }),
  });
}

const liveStore: TempoStore = {
  get: (key) => redis.get(key),
  set: async (key, value) => {
    await redis.set(key, value);
  },
  del: (key) => redis.del(key),
  expire: (key, seconds) => redis.expire(key, seconds),
  zAdd: (key, member) => redis.zAdd(key, member),
  zRem: (key, members) => redis.zRem(key, members),
  zScore: (key, member) => redis.zScore(key, member),
  zIncrBy: (key, member, value) => redis.zIncrBy(key, member, value),
  zRange: (key, start, stop, reverse) =>
    redis.zRange(key, start, stop, { by: 'rank', reverse }),
  zCard: (key) => redis.zCard(key),
  zRank: (key, member) => redis.zRank(key, member),
  hSet: (key, values) => redis.hSet(key, values),
  hDel: (key, fields) => redis.hDel(key, fields),
  hMGet: (key, fields) => redis.hMGet(key, fields),
  hGetAll: (key) => redis.hGetAll(key),
  hGet: (key, field) => redis.hGet(key, field),
  hSetNX: (key, field, value) => redis.hSetNX(key, field, value),
};

export const appRouter = createTempoRouter({
  now: () => new Date(),
  createRunId: () => crypto.randomUUID(),
  getUser: () => ({
    id: context.userId ? String(context.userId) : null,
    username: context.username ?? null,
  }),
  getPostId: () => context.postId ?? null,
  getPostData: () => context.postData,
  getSubredditName: () => context.subredditName,
  joinCommunity: () => reddit.subscribeToCurrentSubreddit(),
  shareScoreComment: async (text) => {
    const scoreThread = await findOrCreateContextScoreThread();
    await scoreThread.reply({ text, runAs: 'USER' });
  },
  createCustomPost: (input) => createCustomChallengePost(input),
  store: liveStore,
});

export type AppRouter = typeof appRouter;
