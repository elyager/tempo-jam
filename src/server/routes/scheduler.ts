import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { z } from 'zod';
import { createDailyPost } from '../core/post';

const taskSchema = z.object({
  name: z.literal('daily-post'),
  data: z.unknown().optional(),
});

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/daily-post', async (c) => {
  const body: unknown = await c.req.json();
  const input = taskSchema.parse(body);
  const result = await createDailyPost();
  console.log(
    `${input.name}: ${result.created ? 'created' : 'reused'} ${result.postId}`
  );
  return c.json<TaskResponse>({});
});
