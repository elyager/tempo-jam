import { Hono } from 'hono';
import type {
  OnAppInstallRequest,
  OnAppUpgradeRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import {
  LEGACY_DAILY_POSTS_KEY,
  LEGACY_JOINED_KEY,
  LEGACY_STREAKS_KEY,
  attemptsKey,
  dailyPostKey,
  leaderboardKey,
  namesKey,
  postMetadataKey,
} from '../core/keys';
import { createDailyPost, getPostMetadata } from '../core/post';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const post = await createDailyPost();

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Daily post ${post.created ? 'created' : 'reused'} in subreddit ${context.subredditName} with id ${post.postId} (trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create post',
      },
      400
    );
  }
});

triggers.post('/on-app-upgrade', async (c) => {
  const input = await c.req.json<OnAppUpgradeRequest>();
  const legacyDailyPosts = await redis.hGetAll(LEGACY_DAILY_POSTS_KEY);
  const legacyPostIds = Object.values(legacyDailyPosts).filter(
    (postId) => !postId.startsWith('creating:')
  );
  const legacyPostKeys = legacyPostIds.flatMap((postId) => [
    postMetadataKey(postId),
    leaderboardKey(postId),
    namesKey(postId),
    attemptsKey(postId),
  ]);
  if (legacyPostKeys.length > 0) await redis.del(...legacyPostKeys);
  await redis.del(
    LEGACY_DAILY_POSTS_KEY,
    LEGACY_STREAKS_KEY,
    LEGACY_JOINED_KEY
  );
  console.log(`Removed legacy TempoJam data on ${input.type}.`);
  return c.json<TriggerResponse>({});
});

triggers.post('/on-post-delete', async (c) => {
  const input = await c.req.json<OnPostDeleteRequest>();
  const metadata = await getPostMetadata(input.postId);
  await redis.del(
    postMetadataKey(input.postId),
    leaderboardKey(input.postId),
    namesKey(input.postId),
    attemptsKey(input.postId)
  );

  if (metadata) {
    const key = dailyPostKey(metadata.daily.dateKey);
    const mappedPostId = await redis.get(key);
    if (mappedPostId === input.postId) await redis.del(key);
  }

  console.log(`Removed TempoJam data for deleted post ${input.postId}.`);
  return c.json<TriggerResponse>({});
});
