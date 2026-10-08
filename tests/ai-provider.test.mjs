import test from 'node:test';
import assert from 'node:assert/strict';

test('OrcaRouter shorthand routes both planning and note review through OrcaRouter', async (t) => {
  const previousModel = process.env.NEXT_PUBLIC_AI_MODEL;
  const previousUrl = process.env.NEXT_PUBLIC_AI_API_URL;
  t.after(() => {
    if (previousModel === undefined) delete process.env.NEXT_PUBLIC_AI_MODEL;
    else process.env.NEXT_PUBLIC_AI_MODEL = previousModel;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_AI_API_URL;
    else process.env.NEXT_PUBLIC_AI_API_URL = previousUrl;
  });
  process.env.NEXT_PUBLIC_AI_MODEL = ' orcarouter ';
  delete process.env.NEXT_PUBLIC_AI_API_URL;
  const { AI_PROVIDER, callPlanModel, callReviewModel } = await import('../src/lib/ai/provider.ts');

  const date = '2026-12-11';
  const task = {
    title: 'Read chapter one',
    detail: 'Read pages 1–10',
    date,
    durationMinutes: 20,
    startTime: null,
    category: 'Reading',
  };
  const card = { type: 'observation', text: 'The note is clear.' };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push({ url, model: body.model, authorization: init.headers.Authorization });
    const input = JSON.parse(body.messages[1].content);
    if (input.goal) {
      const content = JSON.stringify({ planTitle: 'Reading plan', tasks: [task] });
      const event = JSON.stringify({ choices: [{ delta: { content } }] });
      return new Response(`data: ${event}\n\ndata: [DONE]\n\n`, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    const content = JSON.stringify({ cards: [card] });
    return Response.json({ choices: [{ message: { content } }] });
  });

  const plan = await callPlanModel({
    goal: 'Read chapter one',
    todayDateKey: date,
    todayWeekday: 'Friday',
    maxTasks: 3,
    locale: 'en',
  }, 'test-key');
  const review = await callReviewModel({
    noteText: 'I read ten pages.',
    noteDateKey: date,
    linkedTask: null,
    locale: 'en',
  }, 'test-key');

  assert.equal(AI_PROVIDER.name, 'OrcaRouter');
  assert.equal(plan.tasks[0].title, task.title);
  assert.deepEqual(review.cards, [card]);
  const expectedRequest = {
    url: 'https://api.orcarouter.ai/v1/chat/completions',
    model: 'orcarouter/auto',
    authorization: 'Bearer test-key',
  };
  assert.deepEqual(requests, [expectedRequest, expectedRequest]);
});
