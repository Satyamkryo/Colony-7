import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { api } from './routes/api';
import { cron } from './routes/cron';
import { forms } from './routes/forms';
import { menu } from './routes/menu';
import { risk } from './routes/risk';
import { triggers } from './routes/triggers';

const app = new Hono();
const internal = new Hono();

internal.route('/cron', cron);
internal.route('/menu', menu);
internal.route('/form', forms);
internal.route('/triggers', triggers);

app.route('/api', api);
app.route('/api/risk', risk);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
