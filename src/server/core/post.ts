import { context, reddit, redis } from '@devvit/web/server';
import { z } from 'zod';
import type { DailyConfig } from '../../shared/api';
import { GENRES, GENRE_ORDER, getDailyConfig } from '../../shared/rhythm';
import {
  RETENTION_SECONDS,
  attemptsKey,
  dailyPostKey,
  ghostsKey,
  leaderboardKey,
  namesKey,
  postMetadataKey,
} from './keys';

const SCORE_THREAD_MARKER = 'TEMPOJAM DAILY SCORE THREAD';
const CREATION_LOCK_MS = 10 * 60 * 1000;

const dailyConfigSchema = z.object({
  dateKey: z.string(),
  genre: z.enum(GENRE_ORDER),
  seed: z.number(),
  patternVersion: z.string(),
});

const dailyPostMetadataSchema = z.object({
  kind: z.enum(['daily', 'custom']).default('daily'),
  postId: z.string(),
  daily: dailyConfigSchema,
  createdAt: z.number(),
  scoreCommentId: z.string().nullable(),
});

export type DailyPostMetadata = z.infer<typeof dailyPostMetadataSchema>;

export type DailyPostResult = {
  postId: string;
  created: boolean;
};

export async function getPostMetadata(
  postId: string
): Promise<DailyPostMetadata | null> {
  const stored = await redis.get(postMetadataKey(postId));
  if (!stored) return null;
  const parsed: unknown = JSON.parse(stored);
  return dailyPostMetadataSchema.parse(parsed);
}

export async function savePostMetadata(
  metadata: DailyPostMetadata
): Promise<void> {
  await redis.set(postMetadataKey(metadata.postId), JSON.stringify(metadata));
  await redis.expire(postMetadataKey(metadata.postId), RETENTION_SECONDS);
}

export async function ensureContextPostMetadata(
  now = new Date()
): Promise<DailyPostMetadata> {
  const postId = context.postId;
  if (!postId) {
    throw new Error('TempoJam must be opened from a Reddit post.');
  }
  const existing = await getPostMetadata(postId);
  if (existing) return existing;

  const metadata: DailyPostMetadata = {
    kind: 'daily',
    postId,
    daily: getDailyConfig(now),
    createdAt: now.getTime(),
    scoreCommentId: null,
  };
  await savePostMetadata(metadata);
  return metadata;
}

async function createScoreThread(postId: string): Promise<string | null> {
  if (!context.postId || context.postId !== postId) return null;
  try {
    const comment = await reddit.submitComment({
      id: context.postId,
      runAs: 'APP',
      text: `**${SCORE_THREAD_MARKER}**\n\nShared Daily Jam scores appear as replies here. Score sharing is always optional.`,
    });
    await comment.distinguish(true);
    return comment.id;
  } catch (error) {
    console.error('Failed to create the Daily Jam score thread:', error);
    return null;
  }
}

export async function findOrCreateContextScoreThread(): Promise<
  Awaited<ReturnType<typeof reddit.submitComment>>
> {
  if (!context.postId) {
    throw new Error('Score sharing is only available from a TempoJam post.');
  }
  const comments = await reddit
    .getComments({ postId: context.postId, limit: 100, sort: 'old' })
    .all();
  const existing = comments.find((comment) =>
    comment.body.includes(SCORE_THREAD_MARKER)
  );
  if (existing) return existing;

  const comment = await reddit.submitComment({
    id: context.postId,
    runAs: 'APP',
    text: `**${SCORE_THREAD_MARKER}**\n\nShared Daily Jam scores appear as replies here. Score sharing is always optional.`,
  });
  await comment.distinguish(true);

  const metadata = await ensureContextPostMetadata();
  await savePostMetadata({ ...metadata, scoreCommentId: comment.id });
  return comment;
}

export async function createDailyPost(
  now = new Date()
): Promise<DailyPostResult> {
  const daily = getDailyConfig(now);
  const key = dailyPostKey(daily.dateKey);
  const existing = await redis.get(key);
  if (existing) {
    if (!existing.startsWith('creating:')) {
      return { postId: existing, created: false };
    }
    const lockStartedAt = Number(existing.slice('creating:'.length));
    if (
      Number.isFinite(lockStartedAt) &&
      now.getTime() - lockStartedAt < CREATION_LOCK_MS
    ) {
      throw new Error('Daily Jam creation is already in progress.');
    }
    await redis.del(key);
  }

  const lockValue = `creating:${now.getTime()}`;
  const claimed = await redis.set(key, lockValue, {
    nx: true,
    expiration: new Date(Date.now() + CREATION_LOCK_MS),
  });
  if (!claimed) {
    const winner = await redis.get(key);
    if (winner && !winner.startsWith('creating:')) {
      return { postId: winner, created: false };
    }
    throw new Error('Daily Jam creation is already in progress.');
  }

  try {
    const genre = GENRES[daily.genre];
    const post = await reddit.submitCustomPost({
      title: `TempoJam Daily: ${genre.name} — ${daily.dateKey}`,
      entry: 'default',
      postData: {
        dateKey: daily.dateKey,
        genre: daily.genre,
        seed: daily.seed,
        patternVersion: daily.patternVersion,
      },
      textFallback: {
        text: `Play today's ${genre.name} rhythm challenge in TempoJam.`,
      },
    });

    // Persist the external post ID before optional setup so retries never
    // create a duplicate post after Reddit has accepted the first one.
    await redis.set(key, post.id);
    await redis.expire(key, RETENTION_SECONDS);
    let scoreCommentId: string | null = null;
    try {
      const scoreThread = await reddit.submitComment({
        id: post.id,
        runAs: 'APP',
        text: `**${SCORE_THREAD_MARKER}**\n\nShared Daily Jam scores appear as replies here. Score sharing is always optional.`,
      });
      await scoreThread.distinguish(true);
      scoreCommentId = scoreThread.id;
    } catch (error) {
      console.error('Failed to initialize the Daily Jam score thread:', error);
    }

    const metadata: DailyPostMetadata = {
      kind: 'daily',
      postId: post.id,
      daily,
      createdAt: post.createdAt.getTime(),
      scoreCommentId,
    };
    await savePostMetadata(metadata);
    return { postId: post.id, created: true };
  } catch (error) {
    const state = await redis.get(key);
    if (state === lockValue) {
      await redis.del(key);
    }
    throw error;
  }
}

export async function initializeCurrentPostScoreThread(): Promise<void> {
  if (!context.postId) return;
  const metadata = await ensureContextPostMetadata();
  if (metadata.scoreCommentId) return;
  const scoreCommentId = await createScoreThread(metadata.postId);
  if (!scoreCommentId) return;
  await savePostMetadata({ ...metadata, scoreCommentId });
}

export function dailyPostConfig(metadata: DailyPostMetadata): DailyConfig {
  return metadata.daily;
}

type PostDeleteStore = {
  get: (key: string) => Promise<string | undefined>;
  del: (key: string) => Promise<void>;
};

export async function cleanupDeletedPost(
  store: PostDeleteStore,
  postId: string
): Promise<void> {
  const stored = await store.get(postMetadataKey(postId));
  let metadata: DailyPostMetadata | null = null;
  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      metadata = dailyPostMetadataSchema.parse(parsed);
    } catch {
      metadata = null;
    }
  }

  await Promise.all([
    store.del(postMetadataKey(postId)),
    store.del(leaderboardKey(postId)),
    store.del(namesKey(postId)),
    store.del(attemptsKey(postId)),
    store.del(ghostsKey(postId)),
  ]);

  if (metadata && metadata.kind === 'daily') {
    const key = dailyPostKey(metadata.daily.dateKey);
    const mappedPostId = await store.get(key);
    if (mappedPostId === postId) {
      await store.del(key);
    }
  }
}
