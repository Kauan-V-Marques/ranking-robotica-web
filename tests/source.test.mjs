import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WAKE_UP, createSource, getJson, isApiUrl, isRetryable, wakeUp } from '../js/source.js';

/** Fake fetch that records requested URLs and answers with the given status/body. */
function fakeFetch({ status = 200, body = {}, rawBody } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => (rawBody !== undefined ? JSON.parse(rawBody) : body),
    };
  };
  return { impl, calls };
}

test('live source builds API URLs and encodes path and query values', async () => {
  const { impl, calls } = fakeFetch({ body: [] });
  const source = createSource('http://localhost:8000///', { fetchImpl: impl });
  assert.equal(source.live, true);
  assert.equal(source.label, 'http://localhost:8000');

  await source.events();
  await source.event('abc/../x');
  await source.ranking('ev1', 'sumo 3kg&x=1');
  await source.matches('ev1', 'sumo_3kg');
  await source.categories();

  assert.deepEqual(
    calls.map((c) => c.url),
    [
      'http://localhost:8000/api/events',
      'http://localhost:8000/api/events/abc%2F..%2Fx',
      'http://localhost:8000/api/events/ev1/ranking?category=sumo%203kg%26x%3D1',
      'http://localhost:8000/api/events/ev1/matches?category=sumo_3kg',
      'http://localhost:8000/api/robots/categories',
    ],
  );
  assert.equal(calls[0].init.headers.Accept, 'application/json');
});

test('demo source reads the bundled JSON files', async () => {
  const { impl, calls } = fakeFetch({ body: [] });
  const source = createSource(null, { fetchImpl: impl });
  assert.equal(source.live, false);
  await source.events();
  await source.ranking('ignored', 'seguidor_de_linha');
  await source.matches('ignored', 'sumo_3kg');
  assert.deepEqual(
    calls.map((c) => c.url),
    ['data/demo/events.json', 'data/demo/ranking-seguidor_de_linha.json', 'data/demo/matches-sumo_3kg.json'],
  );
});

test('only http(s) API addresses are accepted', () => {
  assert.equal(isApiUrl('http://localhost:8000'), true);
  assert.equal(isApiUrl('https://api.example.com'), true);
  assert.equal(isApiUrl('javascript:alert(1)'), false);
  assert.equal(isApiUrl('localhost:8000'), false);
  assert.equal(isApiUrl(''), false);
  assert.equal(createSource('javascript:alert(1)', { fetchImpl: fakeFetch().impl }).live, false);
});

test('HTTP errors use the message from the API body when there is one', async () => {
  const withMessage = fakeFetch({ status: 404, body: { error: 'Competição não encontrada' } });
  await assert.rejects(getJson('/x', { fetchImpl: withMessage.impl }), /Competição não encontrada/);

  const withoutJson = fakeFetch({ status: 500, rawBody: '<html>' });
  await assert.rejects(getJson('/x', { fetchImpl: withoutJson.impl }), /HTTP 500/);
});

test('requests that hang are aborted after the timeout', async () => {
  const hanging = (_url, { signal }) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(getJson('/slow', { fetchImpl: hanging, timeoutMs: 20 }), /tempo esgotado/);
});

/** Fake fetch that answers the headers at once but whose body only ends when the request is aborted. */
const stalledBody = (status) => async (_url, { signal }) => ({
  ok: status < 300,
  status,
  json: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
});

test('a body that stalls after the headers is also cut by the timeout', { timeout: 2_000 }, async () => {
  await assert.rejects(getJson('/stalled', { fetchImpl: stalledBody(200), timeoutMs: 20 }), /tempo esgotado/);
});

test('a stalled error body still reports the HTTP status', { timeout: 2_000 }, async () => {
  await assert.rejects(
    getJson('/stalled', { fetchImpl: stalledBody(503), timeoutMs: 20 }),
    (error) => error.status === 503 && error.message === 'HTTP 503',
  );
});

test('network errors are passed through', async () => {
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(getJson('/x', { fetchImpl: offline }), /Failed to fetch/);
});

// ------------------------------------------------------------------ cold start (wakeUp)

/** Fake fetch that plays a script of answers: a number is an HTTP status, an Error is thrown. */
function scriptedFetch(script, body = { ok: true }) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const step = script[Math.min(calls.length - 1, script.length - 1)];
    if (step instanceof Error) throw step;
    return { ok: step >= 200 && step < 300, status: step, json: async () => (step < 300 ? body : {}) };
  };
  return { impl, calls };
}

/** Virtual clock: sleeping advances it instantly, so retry tests take no real time. */
function virtualClock() {
  let time = 0;
  const sleeps = [];
  return {
    now: () => time,
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
    sleeps,
  };
}

test('HTTP errors carry the status code', async () => {
  const { impl } = fakeFetch({ status: 503, body: { error: 'indisponível' } });
  await assert.rejects(getJson('/x', { fetchImpl: impl }), (error) => error.status === 503);
});

test('only network errors, timeouts and gateway errors are retryable', () => {
  assert.equal(isRetryable(new TypeError('Failed to fetch')), true);
  assert.equal(isRetryable(new Error('tempo esgotado após 60 s')), true);
  for (const status of [502, 503, 504]) assert.equal(isRetryable(Object.assign(new Error(), { status })), true);
  for (const status of [400, 404, 500]) assert.equal(isRetryable(Object.assign(new Error(), { status })), false);
});

test('an awake server answers on the first try without the waking message', async () => {
  const { impl, calls } = scriptedFetch([200], ['sumo_3kg']);
  let slow = 0;
  const result = await wakeUp('/api/robots/categories', { fetchImpl: impl, onSlow: () => (slow += 1) });
  assert.deepEqual(result, ['sumo_3kg']);
  assert.equal(calls.length, 1);
  assert.equal(slow, 0);
});

test('a waking server is retried through gateway and network errors until it answers', async () => {
  const clock = virtualClock();
  const { impl, calls } = scriptedFetch([502, new TypeError('Failed to fetch'), 503, 200]);
  let slow = 0;
  const result = await wakeUp('/x', { fetchImpl: impl, onSlow: () => (slow += 1), ...clock });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 4);
  assert.equal(slow, 1, 'the waking message is shown once');
  assert.deepEqual(clock.sleeps, [WAKE_UP.retryDelayMs, WAKE_UP.retryDelayMs, WAKE_UP.retryDelayMs]);
});

test('gives up with a clear message when the server never wakes up', async () => {
  const clock = virtualClock();
  const { impl, calls } = scriptedFetch([new TypeError('Failed to fetch')]);
  await assert.rejects(wakeUp('/x', { fetchImpl: impl, ...clock }), /não respondeu em 90 s: Failed to fetch/);
  assert.ok(clock.now() <= WAKE_UP.deadlineMs);
  assert.equal(calls.length, Math.floor(WAKE_UP.deadlineMs / WAKE_UP.retryDelayMs));
});

test('errors that waiting cannot fix are not retried', async () => {
  const clock = virtualClock();
  const { impl, calls } = scriptedFetch([404]);
  await assert.rejects(wakeUp('/x', { fetchImpl: impl, ...clock }), /HTTP 404/);
  assert.equal(calls.length, 1);
  assert.deepEqual(clock.sleeps, []);
});

test('a single slow request shows the waking message while it is still pending', async () => {
  let slow = false;
  let seenWhilePending = false;
  const slowFetch = async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    seenWhilePending = slow;
    return { ok: true, status: 200, json: async () => [] };
  };
  await wakeUp('/x', { fetchImpl: slowFetch, slowAfterMs: 5, onSlow: () => (slow = true) });
  assert.equal(seenWhilePending, true);
});

test('each attempt is cut at the time left before the deadline', async () => {
  const hanging = (_url, { signal }) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const started = Date.now();
  await assert.rejects(
    wakeUp('/x', { fetchImpl: hanging, deadlineMs: 60, attemptTimeoutMs: 10_000, retryDelayMs: 5, slowAfterMs: 1 }),
    /não respondeu em \d+ s: tempo esgotado/,
  );
  assert.ok(Date.now() - started < 1_000);
});

test('the live source wakes the API on a CORS-enabled route; the demo source needs no wake-up', async () => {
  const { impl, calls } = scriptedFetch([200]);
  const live = createSource('https://robotica.onrender.com/', { fetchImpl: impl });
  await live.wake();
  assert.deepEqual(calls, ['https://robotica.onrender.com/api/robots/categories']);
  assert.equal(createSource(null, { fetchImpl: impl }).wake, undefined);
});
