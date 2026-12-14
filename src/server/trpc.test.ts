import { describe, expect, it } from 'vitest';
import { createPhrase, expectedOffsetMs } from '../shared/rhythm';
import {
  CUSTOM_CHALLENGE_PHRASES,
  createDefaultCustomGroove,
  customGrooveToPattern,
  encodeCustomGrooveCode,
} from '../shared/customGroove';
import {
  RETENTION_SECONDS,
  customPostCooldownKey,
  dailyPostKey,
  ghostsKey,
  leaderboardKey,
  playerWeeksKey,
  postMetadataKey,
  weeklyLeaderboardKey,
  weeklyNamesKey,
  weeklyUserDaysKey,
} from './core/keys';
import { cleanupDeletedPost } from './core/post';
import type { TempoServices, TempoStore } from './trpc';
import { createTempoRouter } from './trpc';

type MemoryStoreWithTracking = {
  store: TempoStore;
  expirations: Map<string, number>;
};

function createMemoryStore(): MemoryStoreWithTracking {
  const values = new Map<string, string>();
  const sorted = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Map<string, string>>();
  const expirations = new Map<string, number>();
  const store: TempoStore = {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value);
    },
    del: async (key) => {
      values.delete(key);
      sorted.delete(key);
      hashes.delete(key);
      expirations.delete(key);
    },
    expire: async (key, seconds) => {
      expirations.set(key, seconds);
    },
    zAdd: async (key, member) => {
      const set = sorted.get(key) ?? new Map<string, number>();
      const isNew = !set.has(member.member);
      set.set(member.member, member.score);
      sorted.set(key, set);
      return isNew ? 1 : 0;
    },
    zRem: async (key, members) => {
      const set = sorted.get(key);
      if (!set) return 0;
      return members.reduce(
        (removed, member) => removed + (set.delete(member) ? 1 : 0),
        0
      );
    },
    zScore: async (key, member) => sorted.get(key)?.get(member),
    zIncrBy: async (key, member, value) => {
      const set = sorted.get(key) ?? new Map<string, number>();
      const next = (set.get(member) ?? 0) + value;
      set.set(member, next);
      sorted.set(key, set);
      return next;
    },
    zRange: async (key, start, stop, reverse) => {
      const entries = [...(sorted.get(key)?.entries() ?? [])]
        .map(([member, score]) => ({ member, score }))
        .sort((a, b) => (reverse ? b.score - a.score : a.score - b.score));
      return entries.slice(start, stop + 1);
    },
    zCard: async (key) => sorted.get(key)?.size ?? 0,
    zRank: async (key, member) => {
      const entries = [...(sorted.get(key)?.entries() ?? [])].sort(
        (a, b) => a[1] - b[1]
      );
      const rank = entries.findIndex((entry) => entry[0] === member);
      return rank < 0 ? undefined : rank;
    },
    hSet: async (key, fields) => {
      const hash = hashes.get(key) ?? new Map<string, string>();
      let added = 0;
      Object.entries(fields).forEach(([field, value]) => {
        if (!hash.has(field)) added += 1;
        hash.set(field, value);
      });
      hashes.set(key, hash);
      return added;
    },
    hDel: async (key, fields) => {
      const hash = hashes.get(key);
      if (!hash) return 0;
      return fields.reduce(
        (removed, field) => removed + (hash.delete(field) ? 1 : 0),
        0
      );
    },
    hMGet: async (key, fields) => {
      const hash = hashes.get(key);
      return fields.map((field) => hash?.get(field) ?? null);
    },
    hGetAll: async (key) => {
      const hash = hashes.get(key);
      if (!hash) return {};
      const record: Record<string, string> = {};
      hash.forEach((value, field) => {
        record[field] = value;
      });
      return record;
    },
    hGet: async (key, field) => hashes.get(key)?.get(field),
    hSetNX: async (key, field, value) => {
      const hash = hashes.get(key) ?? new Map<string, string>();
      if (hash.has(field)) return 0;
      hash.set(field, value);
      hashes.set(key, hash);
      return 1;
    },
  };
  return { store, expirations };
}

function createServices(userId: string | null): TempoServices {
  return {
    now: () => new Date('2026-07-15T12:00:00Z'),
    createRunId: () => '11111111-1111-4111-8111-111111111111',
    getUser: () => ({ id: userId, username: userId ? 'groover' : null }),
    store: createMemoryStore().store,
  };
}

describe('TempoJam tRPC router', () => {
  it('returns an unranked bootstrap and run for guests', async () => {
    const caller = createTempoRouter(createServices(null)).createCaller({});
    const bootstrap = await caller.game.bootstrap();
    const run = await caller.daily.start();
    expect(bootstrap.ranked).toBe(false);
    expect(run.ranked).toBe(false);
    expect(run.runId).toBeNull();
  });

  it('issues one-use ranked run identifiers', async () => {
    const caller = createTempoRouter(createServices('user-1')).createCaller({});
    const run = await caller.daily.start();
    expect(run.ranked).toBe(true);
    expect(run.runId).toBe('11111111-1111-4111-8111-111111111111');
    await expect(
      caller.daily.submit({
        runId: run.runId ?? '',
        logs: [{ phraseIndex: 0, hits: [] }],
      })
    ).rejects.toThrow('Only completed Daily Jams');
    await expect(
      caller.daily.submit({
        runId: run.runId ?? '',
        logs: [{ phraseIndex: 0, hits: [] }],
      })
    ).rejects.toThrow('expired or was already submitted');
  });

  it('validates submissions and expires runs after one hour', async () => {
    const services = createServices('user-1');
    let now = new Date('2026-07-15T12:00:00Z');
    services.now = () => now;
    const caller = createTempoRouter(services).createCaller({});
    await expect(
      caller.daily.submit({
        runId: 'not-a-run-id',
        logs: [{ phraseIndex: 0, hits: [] }],
      })
    ).rejects.toThrow();

    const run = await caller.daily.start();
    now = new Date('2026-07-15T13:00:00Z');
    await expect(
      caller.daily.submit({
        runId: run.runId ?? '',
        logs: [{ phraseIndex: 0, hits: [] }],
      })
    ).rejects.toThrow('no longer valid');
  });

  it('replays a completed run and exposes the saved leaderboard best', async () => {
    const services = createServices('user-1');
    const caller = createTempoRouter(services).createCaller({});
    const run = await caller.daily.start();
    const logs = Array.from({ length: 20 }, (_value, phraseIndex) => ({
      phraseIndex,
      hits: [],
    }));
    const submission = await caller.daily.submit({
      runId: run.runId ?? '',
      logs,
    });
    expect(submission.accepted).toBe(true);
    expect(submission.alreadyRanked).toBe(false);
    expect(submission.result.life).toBe(0);

    const bootstrap = await caller.game.bootstrap();
    expect(bootstrap.playerBest).toBe(submission.result.score);
    expect(bootstrap.playerRank).toBe(1);
    expect(bootstrap.leaderboard[0]?.username).toBe('groover');
  });

  it('tracks cumulative weekly leaderboards, stores ghosts with retention, and cleans up on delete', async () => {
    const { store, expirations } = createMemoryStore();
    let now = new Date('2026-07-15T12:00:00Z');
    let postId = 'post-day-1';
    let currentUser = { id: 'user-1', username: 'alice' };
    let runSeq = 0;

    const services: TempoServices = {
      now: () => now,
      createRunId: () => {
        runSeq += 1;
        return `11111111-1111-4111-8111-11111111111${runSeq}`;
      },
      getUser: () => currentUser,
      getPostId: () => postId,
      store,
    };

    const caller = createTempoRouter(services).createCaller({});

    // Day 1 run with 1 perfect phrase followed by misses
    const run1 = await caller.daily.start();
    const firstPhrase = createPhrase(run1.daily.genre, run1.daily.seed, 0);
    const logsDay1 = [
      {
        phraseIndex: 0,
        hits: firstPhrase.events.map((event) => ({
          voice: event.voice,
          offsetMs: expectedOffsetMs(firstPhrase, event),
        })),
      },
      ...Array.from({ length: 19 }, (_value, idx) => ({
        phraseIndex: idx + 1,
        hits: [],
      })),
    ];
    const sub1 = await caller.daily.submit({
      runId: run1.runId ?? '',
      logs: logsDay1,
    });
    expect(sub1.accepted).toBe(true);
    expect(sub1.result.score).toBeGreaterThan(0);
    expect(sub1.weekly.weekKey).toBe('2026-W29');
    expect(sub1.weekly.playerScore).toBe(sub1.result.score);
    expect(sub1.weekly.playerRank).toBe(1);

    // Check RETENTION_SECONDS on new Redis keys
    expect(expirations.get(ghostsKey(postId))).toBe(RETENTION_SECONDS);
    expect(expirations.get(weeklyLeaderboardKey('2026-W29'))).toBe(
      RETENTION_SECONDS
    );
    expect(expirations.get(weeklyNamesKey('2026-W29'))).toBe(
      RETENTION_SECONDS
    );
    expect(expirations.get(weeklyUserDaysKey('2026-W29', 'user-1'))).toBe(
      RETENTION_SECONDS
    );
    expect(expirations.get(playerWeeksKey('user-1'))).toBe(RETENTION_SECONDS);

    // Day 2 in the same ISO week accumulates weekly score
    now = new Date('2026-07-16T12:00:00Z');
    postId = 'post-day-2';
    const run2 = await caller.daily.start();
    const secondPhrase = createPhrase(run2.daily.genre, run2.daily.seed, 0);
    const logsDay2 = [
      {
        phraseIndex: 0,
        hits: secondPhrase.events.map((event) => ({
          voice: event.voice,
          offsetMs: expectedOffsetMs(secondPhrase, event),
        })),
      },
      ...Array.from({ length: 19 }, (_value, idx) => ({
        phraseIndex: idx + 1,
        hits: [],
      })),
    ];
    const sub2 = await caller.daily.submit({
      runId: run2.runId ?? '',
      logs: logsDay2,
    });
    expect(sub2.weekly.playerScore).toBe(sub1.result.score + sub2.result.score);

    // Rival user-2 queries Alice's ghost run on post-day-2
    currentUser = { id: 'user-2', username: 'bob' };
    const ghostLookup = await caller.daily.getGhost({ username: 'ALICE' });
    expect(ghostLookup.ghost).not.toBeNull();
    expect(ghostLookup.ghost?.username).toBe('alice');
    expect(ghostLookup.ghost?.score).toBe(sub2.result.score);
    expect(ghostLookup.ghost?.phraseScores.length).toBeGreaterThan(0);

    // Alice deletes all her data — removes post scores, ghost runs, and weekly entries
    currentUser = { id: 'user-1', username: 'alice' };
    const deleted = await caller.privacy.deleteMyData();
    expect(deleted.success).toBe(true);
    expect(deleted.removedScoreCount).toBe(2);

    const ghostAfterDelete = await caller.daily.getGhost({ username: 'alice' });
    expect(ghostAfterDelete.ghost).toBeNull();
    const weeklyAfterDelete = await caller.daily.weeklyLeaderboard();
    expect(weeklyAfterDelete.participantCount).toBe(0);
    expect(await store.get(playerWeeksKey('user-1'))).toBeUndefined();
    expect(
      await store.hGet?.(weeklyUserDaysKey('2026-W29', 'user-1'), '2026-07-15')
    ).toBeUndefined();
  });

  it('cleans up post keys on delete and never clears dailyPostKey for custom posts', async () => {
    const { store } = createMemoryStore();
    await store.set(dailyPostKey('2026-07-15'), 'daily-post-1');
    await store.set(
      postMetadataKey('custom-post-99'),
      JSON.stringify({
        kind: 'custom',
        postId: 'custom-post-99',
        daily: {
          dateKey: '2026-07-15',
          genre: 'bossa',
          seed: 1,
          patternVersion: 'tempojam-v1',
        },
        createdAt: 1000,
        scoreCommentId: null,
      })
    );
    await store.zAdd(leaderboardKey('custom-post-99'), {
      member: 'user-1',
      score: 500,
    });
    await store.hSet(ghostsKey('custom-post-99'), { 'user-1': '{}' });

    await cleanupDeletedPost(store, 'custom-post-99');

    expect(await store.get(postMetadataKey('custom-post-99'))).toBeUndefined();
    expect(await store.zCard(leaderboardKey('custom-post-99'))).toBe(0);
    expect(await store.hGetAll?.(ghostsKey('custom-post-99'))).toEqual({});
    // dailyPostKey must NOT be cleared when deleting a custom post
    expect(await store.get(dailyPostKey('2026-07-15'))).toBe('daily-post-1');

    // Deleting the actual daily post DOES clear dailyPostKey
    await store.set(
      postMetadataKey('daily-post-1'),
      JSON.stringify({
        kind: 'daily',
        postId: 'daily-post-1',
        daily: {
          dateKey: '2026-07-15',
          genre: 'reggae',
          seed: 2,
          patternVersion: 'tempojam-v1',
        },
        createdAt: 1000,
        scoreCommentId: null,
      })
    );
    await cleanupDeletedPost(store, 'daily-post-1');
    expect(await store.get(dailyPostKey('2026-07-15'))).toBeUndefined();
  });

  it('creates, validates, plays, and cleans up custom community challenge posts without touching dailyPostKey', async () => {
    const { store, expirations } = createMemoryStore();
    const groove = createDefaultCustomGroove('bossa');
    groove.title = 'Rio Sunset';
    const expectedCode = encodeCustomGrooveCode(groove);
    await store.set(dailyPostKey('2026-07-15'), 'daily-post-1');

    let postDataPayload: unknown = undefined;
    let activePostId = 'daily-post-1';
    let currentUser: { id: string | null; username: string | null } = {
      id: 'creator-1',
      username: 'composer',
    };

    const services: TempoServices = {
      now: () => new Date('2026-07-15T14:00:00Z'),
      createRunId: () => '22222222-2222-4222-8222-222222222222',
      getUser: () => currentUser,
      getPostId: () => activePostId,
      getPostData: () => postDataPayload,
      createCustomPost: async ({ creatorName, groove: validGroove }) => {
        const challenge = {
          ...validGroove,
          id: expectedCode,
          creatorName,
          code: expectedCode,
        };
        const createdPostId = 'custom-post-42';
        await store.set(
          postMetadataKey(createdPostId),
          JSON.stringify({
            kind: 'custom',
            postId: createdPostId,
            custom: challenge,
            createdAt: Date.now(),
            scoreCommentId: null,
          })
        );
        await store.expire(postMetadataKey(createdPostId), RETENTION_SECONDS);
        return {
          postId: createdPostId,
          url: `https://reddit.com/r/tempo_jam/comments/${createdPostId}`,
          code: expectedCode,
          challenge,
        };
      },
      store,
    };

    const caller = createTempoRouter(services).createCaller({});
    const created = await caller.custom.createPost(groove);
    expect(created.postId).toBe('custom-post-42');
    expect(created.code).toBe(expectedCode);
    expect(expirations.get(postMetadataKey('custom-post-42'))).toBe(
      RETENTION_SECONDS
    );

    // Rate-limit blocks immediate second post
    await expect(caller.custom.createPost(groove)).rejects.toThrow(
      'wait a minute'
    );

    // Switch context to the new custom challenge post as a second player
    activePostId = 'custom-post-42';
    currentUser = { id: 'player-2', username: 'challenger' };
    const boot = await caller.game.bootstrap();
    expect(boot.postKind).toBe('custom');
    expect(boot.customChallenge?.title).toBe('Rio Sunset');
    expect(boot.ranked).toBe(true);

    const run = await caller.daily.start();
    expect(run.ranked).toBe(true);
    expect(run.postKind).toBe('custom');

    const pattern = customGrooveToPattern(groove);
    const perfectHits = pattern.events.map((event) => ({
      voice: event.voice,
      offsetMs: expectedOffsetMs(pattern, event),
    }));
    const logs = Array.from(
      { length: CUSTOM_CHALLENGE_PHRASES },
      (_value, phraseIndex) => ({ phraseIndex, hits: perfectHits })
    );
    const submit = await caller.daily.submit({
      runId: run.runId ?? '',
      logs,
    });
    expect(submit.accepted).toBe(true);
    expect(submit.result.phrasesCleared).toBe(CUSTOM_CHALLENGE_PHRASES);
    expect(submit.result.accuracy).toBe(100);
    // Custom challenges do not inflate Daily Weekly cumulative ranking
    expect(submit.weekly.participantCount).toBe(0);
    expect(expirations.get(leaderboardKey('custom-post-42'))).toBe(
      RETENTION_SECONDS
    );
    expect(expirations.get(ghostsKey('custom-post-42'))).toBe(
      RETENTION_SECONDS
    );

    // Fallback reconstruction via postData when Redis metadata was removed
    await store.del(postMetadataKey('custom-post-42'));
    postDataPayload = { kind: 'custom', custom: created.challenge };
    const bootFromPostData = await caller.game.bootstrap();
    expect(bootFromPostData.postKind).toBe('custom');
    expect(bootFromPostData.customChallenge?.code).toBe(expectedCode);
    // dailyPostKey remains untouched
    expect(await store.get(dailyPostKey('2026-07-15'))).toBe('daily-post-1');

    // Creator data deletion removes cooldown key
    currentUser = { id: 'creator-1', username: 'composer' };
    await caller.privacy.deleteMyData();
    expect(await store.get(customPostCooldownKey('creator-1'))).toBeUndefined();
  });
});
