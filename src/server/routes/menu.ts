import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { createPost } from '../core/post';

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

menu.post('/example-form', async (c) => {
  return c.json<UiResponse>(
    {
      showForm: {
        name: 'exampleForm',
        form: {
          title: 'Example form',
          fields: [{ name: 'message', label: 'Message', type: 'string' }],
        },
      },
    },
    200
  );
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
