import { Hono } from 'hono';
import express from 'express';
import { getRequestListener } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { createTelemetryRouter } from '@devvit/analytics/server/reddit';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { forms } from './routes/forms';
import { menu } from './routes/menu';
import { schedulerRoutes } from './routes/scheduler';
import { triggers } from './routes/triggers';
import { appRouter } from './trpc';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/form', forms);
internal.route('/triggers', triggers);
internal.route('/scheduler', schedulerRoutes);

app.all('/api/trpc/*', (c) =>
  fetchRequestHandler({
    endpoint: '/api/trpc',
    req: c.req.raw,
    router: appRouter,
    createContext: () => ({}),
  })
);
app.route('/internal', internal);

const server = express();
// The telemetry router installs its own JSON body parser. Keep it scoped to
// telemetry requests so it does not consume tRPC mutation bodies before Hono
// can read them.
server.use(
  '/api/telemetry',
  createTelemetryRouter({ basePath: '' })
);
const honoListener = getRequestListener(app.fetch);
server.use((request, response, next) => {
  void honoListener(request, response).catch(next);
});

createServer(server).listen(getServerPort());
