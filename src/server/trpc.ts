import { initTRPC, TRPCError } from '@trpc/server';
import { context, reddit, redis } from '@devvit/web/server';
import { z } from 'zod';
import type {
  BootstrapResponse,
  DailyConfig,
  DeletePlayerDataResponse,
  LeaderboardEntry,
  PhraseLog,
  RivalState,
  ScoreCommentPreviewResponse,
  SocialActionResponse,
  StartRunResponse,
  StreakState,
  SubmitRunResponse,
} from '../shared/api';
import { GENRES, getDailyConfig, replayRun } from '../shared/rhythm';
import { findOrCreateContextScoreThread } from './core/post';
import {
  RETENTION_SECONDS,
  attemptsKey,
  joinedKey,
  leaderboardKey,
  namesKey,
  playerPostsKey,
  postMetadataKey,
  streakKey,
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
  getSubredditName?: () => string;
  joinCommunity?: () => Promise<void>;
  shareScoreComment?: (text: string) => Promise<void>;
  store: TempoStore;
};

type StoredRun = {
  runId: string;
  userId: string;
  postId: string;
  startedAt: number;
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
  genre: z.enum(['reggae', 'salsa', 'samba', 'cumbia', 'funk', 'afrobeat']),
  seed: z.number(),
  patternVersion: z.string(),
});

const storedRunSchema = z.object({
  runId: z.string(),
  userId: z.string(),
  postId: z.string(),
  startedAt: z.number(),
  daily: dailyConfigSchema,
});

const storedPostSchema = z.object({
  postId: z.string(),
  daily: dailyConfigSchema,
  createdAt: z.number(),
  scoreCommentId: z.string().nullable(),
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

function isoWeekKey(date: Date): string {
  const day = date.getUTCDay() || 7;
  const thursday = new Date(date);
  thursday.setUTCDate(thursday.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${thursday.getUTCFullYear()}-W${week.toString().padStart(2, '0')}`;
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

async function getDailyForPost(
  services: TempoServices,
  postId: string
): Promise<DailyConfig> {
  const stored = await services.store.get(postMetadataKey(postId));
  if (stored) {
    const parsed: unknown = JSON.parse(stored);
    return storedPostSchema.parse(parsed).daily;
  }
  const daily = getDailyConfig(services.now());
  await services.store.set(
    postMetadataKey(postId),
    JSON.stringify({
      postId,
      daily,
      createdAt: services.now().getTime(),
      scoreCommentId: null,
    })
  );
  await services.store.expire(postMetadataKey(postId), RETENTION_SECONDS);
  return daily;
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
  const names = await store.hMGet(
    namesKey(postId),
    entries.map((entry) => entry.member)
  );
  return entries.map((entry, index) => ({
    rank: start + index + 1,
    username: names[index] ?? 'drummer',
    score: entry.score,
    isCurrentUser: entry.member === currentUserId,
  }));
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
  const daily = await getDailyForPost(services, postId);
  const score = await services.store.zScore(leaderboardKey(postId), userId);
  const state = await competitionState(services.store, postId, userId);
  const streak = publicStreak(
    await getStoredStreak(services.store, userId),
    services.now()
  );
  if (score === undefined || state.playerRank === null) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Complete your ranked Daily Jam before sharing a score.',
    });
  }
  const streakText =
    streak.current > 1 ? ` • ${streak.current}-day streak` : '';
  return `TempoJam Daily — ${GENRES[daily.genre].name}: ${score.toLocaleString()} points • Rank #${state.playerRank} of ${state.participantCount}${streakText}`;
}

export function createTempoRouter(services: TempoServices) {
  return t.router({
    game: t.router({
      bootstrap: publicProcedure.query(async (): Promise<BootstrapResponse> => {
        const postId = currentPostId(services);
        const daily = await getDailyForPost(services, postId);
        const user = services.getUser();
        const [playerBest, playerHasRanked, top, competition, storedStreak, joined] =
          await Promise.all([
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
          ]);
        return {
          postId,
          subredditName: services.getSubredditName?.() ?? 'tempo_jam',
          username: user.username,
          ranked: user.id !== null && daily.dateKey === getDailyConfig(services.now()).dateKey,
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
        };
      }),
    }),
    daily: t.router({
      start: publicProcedure.mutation(async (): Promise<StartRunResponse> => {
        const postId = currentPostId(services);
        const daily = await getDailyForPost(services, postId);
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
          daily.dateKey === currentDaily.dateKey;
        if (!canRank || !user.id) {
          return {
            runId: null,
            ranked: false,
            hasRanked: playerHasRanked,
            postId,
            daily,
          };
        }

        const runId = services.createRunId();
        const storedRun: StoredRun = {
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
            storedRun.daily.dateKey !== currentDaily.dateKey ||
            isExpired
          ) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'This run is no longer valid.',
            });
          }

          const logs: PhraseLog[] = input.logs;
          const result = replayRun(storedRun.daily, logs);
          if (result.life > 0) {
            throw new TRPCError({
              code: 'BAD_REQUEST',
              message: 'Only completed Daily Jams can be submitted.',
            });
          }

          const accepted = await claimFirstScore(
            services.store,
            storedRun.postId,
            user.id,
            result.score
          );
          if (accepted) {
            await Promise.all([
              services.store.zAdd(leaderboardKey(storedRun.postId), {
                member: user.id,
                score: result.score,
              }),
              services.store.hSet(namesKey(storedRun.postId), {
                [user.id]: user.username ?? 'drummer',
              }),
            ]);
            await Promise.all([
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
              rememberPlayerPost(
                services.store,
                user.id,
                storedRun.postId
              ),
            ]);
          }

          const [competition, streak, savedScore] = await Promise.all([
            competitionState(services.store, storedRun.postId, user.id),
            accepted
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
          };
        }),
      leaderboard: publicProcedure.query(async () => {
        const postId = currentPostId(services);
        const user = services.getUser();
        const daily = await getDailyForPost(services, postId);
        const [competition, leaderboard] = await Promise.all([
          competitionState(services.store, postId, user.id),
          leaderboardEntries(services.store, postId, user.id, 0, 9),
        ]);
        return { daily, leaderboard, ...competition };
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

          const indexedPosts = await getPlayerPosts(services.store, userId);
          const postIds = [
            ...new Set([...indexedPosts, currentPostId(services)]),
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
              ]);
              return removedScores;
            })
          );
          await Promise.all([
            services.store.del(streakKey(userId)),
            services.store.del(joinedKey(userId)),
            services.store.del(playerPostsKey(userId)),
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
  zRange: (key, start, stop, reverse) =>
    redis.zRange(key, start, stop, { by: 'rank', reverse }),
  zCard: (key) => redis.zCard(key),
  zRank: (key, member) => redis.zRank(key, member),
  hSet: (key, values) => redis.hSet(key, values),
  hDel: (key, fields) => redis.hDel(key, fields),
  hMGet: (key, fields) => redis.hMGet(key, fields),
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
  getSubredditName: () => context.subredditName,
  joinCommunity: () => reddit.subscribeToCurrentSubreddit(),
  shareScoreComment: async (text) => {
    const scoreThread = await findOrCreateContextScoreThread();
    await scoreThread.reply({ text, runAs: 'USER' });
  },
  store: liveStore,
});

export type AppRouter = typeof appRouter;
