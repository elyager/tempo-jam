import { describe, expect, it } from 'vitest';
import type { TempoServices, TempoStore } from './trpc';
import { createTempoRouter } from './trpc';

function createMemoryStore(): TempoStore {
  const values = new Map<string, string>();
  const sorted = new Map<string, Map<string, number>>();
  const hashes = new Map<string, Map<string, string>>();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => {
      values.set(key, value);
    },
    del: async (key) => {
      values.delete(key);
    },
    expire: async () => undefined,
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
    hGet: async (key, field) => hashes.get(key)?.get(field),
    hSetNX: async (key, field, value) => {
      const hash = hashes.get(key) ?? new Map<string, string>();
      if (hash.has(field)) return 0;
      hash.set(field, value);
      hashes.set(key, hash);
      return 1;
    },
  };
}

function createServices(userId: string | null): TempoServices {
  return {
    now: () => new Date('2026-07-15T12:00:00Z'),
    createRunId: () => '11111111-1111-4111-8111-111111111111',
    getUser: () => ({ id: userId, username: userId ? 'groover' : null }),
    store: createMemoryStore(),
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
});
