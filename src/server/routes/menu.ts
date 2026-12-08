import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createPost } from '../core/post';
import { clearChat } from '../chat';
import {
  applyFlare,
  effectiveNow,
  landRocket,
  resetColony,
  seedDemo,
} from '../colony';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400
    );
  }
});

// Moderator demo actions (permanent game code, Build Plan §5). Post location,
// moderator only — wired in devvit.json.
menu.post('/demo-storm', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'stormForm',
        form: {
          title: 'Trigger solar storm',
          fields: [
            {
              name: 'severity',
              label: 'Severity (mild / strong / severe)',
              type: 'string',
            },
          ],
        },
      },
    },
    200
  );
});

menu.post('/demo-flare', async (c) => {
  try {
    const msg = await applyFlare(await effectiveNow());
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Demo flare error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Flare failed (see logs)' }, 400);
  }
});

menu.post('/demo-rocket', async (c) => {
  try {
    const msg = await landRocket(await effectiveNow());
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Demo rocket error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Rocket failed (see logs)' }, 400);
  }
});

menu.post('/demo-seed', async (c) => {
  try {
    const msg = await seedDemo(await effectiveNow());
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Demo seed error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Seed failed (see logs)' }, 400);
  }
});

menu.post('/demo-reset', async (c) => {
  try {
    const msg = await resetColony(await effectiveNow());
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Demo reset error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Reset failed (see logs)' }, 400);
  }
});

menu.post('/demo-phase', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'phaseForm',
        form: {
          title: 'Jump to time of day',
          fields: [
            {
              name: 'phase',
              label: 'Phase (morning / day / sunset / night)',
              type: 'string',
            },
          ],
        },
      },
    },
    200
  );
});

menu.post('/chat-clear', async (c) => {
  try {
    await clearChat();
    return c.json<UiResponse>({ showToast: 'Chat cleared' }, 200);
  } catch (error) {
    console.error(`Chat clear error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Chat clear failed (see logs)' }, 400);
  }
});

// RISK TEST 2 (temporary scaffolding, removed after Day-1 tests pass).
menu.post('/risk-ping', async (c) => {
  try {
    const at = new Date().toISOString();
    await redis.set('risk:menu-ping', at);
    return c.json<UiResponse>({ showToast: `Risk ping recorded at ${at}` }, 200);
  } catch (error) {
    console.error(`Risk ping error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Risk ping failed (see logs)' }, 400);
  }
});
