// The service worker runs in a sandbox with fake caches and fetch.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://kauan-v-marques.github.io';

function sandbox({ online = true } = {}) {
  const stores = new Map();
  const listeners = {};
  const fetched = [];
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    const key = (r) => (typeof r === 'string' ? new URL(r, `${ORIGIN}/app/`).href : r.url);
    return {
      addAll: async (urls) => urls.forEach((u) => store.set(key(u), new Response(`cached ${u}`))),
      put: async (req, res) => store.set(key(req), res),
      match: async (req, opts = {}) => {
        const k = key(req);
        const found = store.get(k) ?? (opts.ignoreSearch ? store.get(k.split('?')[0]) : undefined);
        return found ? found.clone() : undefined;
      },
    };
  };
  const context = {
    URL,
    Response,
    JSON,
    Promise,
    console,
    caches: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
    },
    fetch: async (request) => {
      fetched.push(request.url ?? request);
      if (!online) throw new TypeError('Failed to fetch');
      return new Response(`fresh ${request.url}`, { status: 200 });
    },
    self: {
      location: new URL(`${ORIGIN}/app/sw.js`),
      addEventListener: (type, fn) => (listeners[type] = fn),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
  };
  vm.createContext(context);
  vm.runInContext(code, context);

  const dispatch = async (type, extra = {}) => {
    const waits = [];
    let response;
    listeners[type]({
      waitUntil: (p) => waits.push(p),
      respondWith: (p) => (response = p),
      ...extra,
    });
    await Promise.all(waits);
    return response ? await response : undefined;
  };
  return { context, stores, fetched, dispatch, setOnline: (v) => (online = v) };
}

const request = (url, method = 'GET') => ({ url, method });

test('every app file and demo data file is precached', () => {
  const { context } = sandbox();
  const shell = vm.runInContext('SHELL', context);
  const files = [
    ...readdirSync(new URL('../js/', import.meta.url)).map((f) => `js/${f}`),
    ...readdirSync(new URL('../data/demo/', import.meta.url)).map((f) => `data/demo/${f}`),
    'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg',
  ];
  for (const f of files) assert.ok(shell.includes(f), `${f} missing from SHELL in sw.js`);
});

test('install precaches the shell and activate drops old caches', async () => {
  const { stores, dispatch } = sandbox();
  stores.set('ranking-v1', new Map());
  await dispatch('install');
  assert.ok(stores.get('ranking-v2').has(`${ORIGIN}/app/index.html`));
  await dispatch('activate');
  assert.deepEqual([...stores.keys()], ['ranking-v2']);
});

test('same-origin files are served from the cache and refreshed in the background', async () => {
  const sw = sandbox();
  await sw.dispatch('install');
  const response = await sw.dispatch('fetch', { request: request(`${ORIGIN}/app/js/app.js`) });
  assert.equal(await response.text(), 'cached js/app.js');
  assert.ok(sw.fetched.includes(`${ORIGIN}/app/js/app.js`));
});

test('query strings still hit the cached page (shareable links work offline)', async () => {
  const sw = sandbox({ online: false });
  await sw.dispatch('install');
  const page = await sw.dispatch('fetch', { request: request(`${ORIGIN}/app/index.html?categoria=sumo_3kg`) });
  assert.equal(await page.text(), 'cached index.html');
});

test('API calls go to the network first and fall back to the last saved response', async () => {
  const sw = sandbox();
  const api = 'http://localhost:8000/api/events';
  const live = await sw.dispatch('fetch', { request: request(api) });
  assert.equal(await live.text(), `fresh ${api}`);

  sw.setOnline(false);
  const offline = await sw.dispatch('fetch', { request: request(api) });
  assert.equal(await offline.text(), `fresh ${api}`);

  const never = await sw.dispatch('fetch', { request: request('http://localhost:8000/api/events/x') });
  assert.equal(never.status, 503);
  assert.match((await never.json()).error, /sem conexão/);
});

test('non-GET requests and third-party assets are left alone', async () => {
  const sw = sandbox();
  assert.equal(await sw.dispatch('fetch', { request: request('http://localhost:8000/api/events', 'POST') }), undefined);
  assert.equal(await sw.dispatch('fetch', { request: request('https://fonts.googleapis.com/css2?family=Inter') }), undefined);
});

test('a same-origin file that is neither cached nor reachable gets a 503', async () => {
  const sw = sandbox({ online: false });
  const response = await sw.dispatch('fetch', { request: request(`${ORIGIN}/app/nao-existe.json`) });
  assert.equal(response.status, 503);
});
