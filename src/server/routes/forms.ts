import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { applyStorm, effectiveNow, jumpToPhase } from '../colony';
import type { StormSeverity } from '../../shared/colony';

type ExampleFormValues = {
  message?: string;
};

type StormFormValues = {
  severity?: string;
};

type PhaseFormValues = {
  phase?: string;
};

export const forms = new Hono();

forms.post('/example-submit', async (c) => {
  const { message } = await c.req.json<ExampleFormValues>();
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';

  return c.json<UiResponse>(
    {
      showToast: trimmedMessage
        ? `Form says: ${trimmedMessage}`
        : 'Form submitted with no message',
    },
    200
  );
});

forms.post('/storm-submit', async (c) => {
  const { severity } = await c.req.json<StormFormValues>();
  const sev = (severity ?? '').trim().toLowerCase();
  const valid: StormSeverity[] = ['mild', 'strong', 'severe'];
  if (!valid.includes(sev as StormSeverity)) {
    return c.json<UiResponse>(
      { showToast: 'Pick severity: mild, strong or severe' },
      400
    );
  }
  try {
    const msg = await applyStorm(sev as StormSeverity, await effectiveNow());
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Storm submit error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Storm failed (see logs)' }, 400);
  }
});

forms.post('/phase-submit', async (c) => {
  const { phase } = await c.req.json<PhaseFormValues>();
  const p = (phase ?? '').trim().toLowerCase();
  const valid = ['morning', 'day', 'sunset', 'night'] as const;
  if (!valid.includes(p as (typeof valid)[number])) {
    return c.json<UiResponse>(
      { showToast: 'Pick phase: morning, day, sunset or night' },
      400
    );
  }
  try {
    const msg = await jumpToPhase(p as (typeof valid)[number]);
    return c.json<UiResponse>({ showToast: msg }, 200);
  } catch (error) {
    console.error(`Phase submit error: ${error}`);
    return c.json<UiResponse>({ showToast: 'Jump failed (see logs)' }, 400);
  }
});
