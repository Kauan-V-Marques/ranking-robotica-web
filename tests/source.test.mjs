import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSource, getJson, isApiUrl } from '../js/source.js';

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

test('network errors are passed through', async () => {
  const offline = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(getJson('/x', { fetchImpl: offline }), /Failed to fetch/);
});
