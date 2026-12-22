// Integration tests: the real index.html and controller running in jsdom, fed by the
// demo data through a fake source. Covers the wiring the pure-function tests cannot see.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { JSDOM } from 'jsdom';

import { createApp } from '../js/controller.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const demo = (file) => JSON.parse(readFileSync(new URL(`../data/demo/${file}`, import.meta.url), 'utf8'));
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function demoSource(overrides = {}) {
  return {
    live: false,
    label: 'dados de demonstração',
    events: async () => demo('events.json'),
    event: async () => demo('event.json'),
    ranking: async (_id, category) => demo(`ranking-${category}.json`),
    matches: async (_id, category) => demo(`matches-${category}.json`),
    ...overrides,
  };
}

async function boot({ query = '', source = demoSource(), prefersDark = false } = {}) {
  const dom = new JSDOM(html, { url: `https://example.test/app/${query}`, pretendToBeVisual: true });
  const win = dom.window;
  win.matchMedia = () => ({ matches: prefersDark, addEventListener() {} });
  const downloads = [];
  const app = createApp(win, { source, download: (name, text) => downloads.push({ name, text }) });
  await app.start();
  const $ = (s) => win.document.querySelector(s);
  const $$ = (s) => [...win.document.querySelectorAll(s)];
  return { win, app, downloads, $, $$ };
}

const robotsInTable = ($$) => $$('#ranking-table tbody .robot-link').map((b) => b.textContent);

test('loads the demo event, the first category and every panel', async () => {
  const { win, $, $$ } = await boot();
  assert.equal($('#event-name').textContent, 'Copa Sorocaba de Robotica 2026');
  assert.match($('#event-info').textContent, /Sorocaba, SP · 14 a 15\/11\/2026/);
  assert.equal(win.document.title, 'Copa Sorocaba de Robotica 2026 · Ranking');
  assert.equal($$('#tabs [role="tab"]').length, 3);
  assert.equal($('#tabs [aria-selected="true"]').dataset.category, 'sumo_3kg');
  assert.equal($$('#podium .podium-card').length, 3);
  assert.deepEqual(robotsInTable($$), ['Muralha', 'Tornado', 'Rolo Compressor', 'Bigorna']);
  assert.equal($('#result-count').textContent, '4 robôs');
  assert.equal($('#source-badge').textContent, 'Demonstração');
  assert.equal($('#stats-section').hidden, false);
  assert.equal($$('#chart-main rect').length, 4);
  assert.equal($$('#chart-timeline polyline').length, 4);
  assert.equal($('#matches-section').hidden, false);
  assert.ok($$('#history .match').length > 0);
  assert.equal($('#error').hidden, true);
  assert.match($('#status').textContent, /4 robôs/);
  assert.equal(new URL(win.location.href).searchParams.get('categoria'), 'sumo_3kg');
});

test('sorting by a column, toggling and keeping it in the URL', async () => {
  const { win, $, $$ } = await boot();
  $('[data-sort="robot"]').click();
  assert.deepEqual(robotsInTable($$), ['Bigorna', 'Muralha', 'Rolo Compressor', 'Tornado']);
  assert.equal($('th[aria-sort]').getAttribute('aria-sort'), 'ascending');
  $('[data-sort="robot"]').click();
  assert.deepEqual(robotsInTable($$), ['Tornado', 'Rolo Compressor', 'Muralha', 'Bigorna']);
  assert.equal(new URL(win.location.href).searchParams.get('ordem'), 'robot:desc');
  assert.match($('#status').textContent, /ordenada por Robô, decrescente/);
});

test('sort and search are restored from a shared link', async () => {
  const { $, $$ } = await boot({ query: '?categoria=sumo_3kg&ordem=round_diff:asc&busca=equipe' });
  assert.deepEqual(robotsInTable($$), ['Bigorna', 'Tornado', 'Rolo Compressor', 'Muralha']);
  assert.equal($('#search').value, 'equipe');
});

test('search filters, highlights, counts and clears with Escape', async () => {
  const { win, $, $$ } = await boot();
  const search = $('#search');
  search.value = 'delta';
  search.dispatchEvent(new win.Event('input'));
  assert.deepEqual(robotsInTable($$), ['Muralha']);
  assert.equal($('#result-count').textContent, '1 de 4 robôs');
  assert.ok($('#ranking-table mark').textContent.toLowerCase() === 'delta');
  assert.equal(new URL(win.location.href).searchParams.get('busca'), 'delta');

  search.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(search.value, '');
  assert.equal(robotsInTable($$).length, 4);
  assert.equal(new URL(win.location.href).searchParams.has('busca'), false);
});

test('"/" focuses the search box unless the user is typing', async () => {
  const { win, $ } = await boot();
  $('#theme-toggle').focus();
  win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: '/', bubbles: true }));
  assert.equal(win.document.activeElement, $('#search'));
});

test('clicking a robot opens its detail dialog, which closes again', async () => {
  const { $ } = await boot();
  $('[data-robot-index="0"]').click();
  const dialog = $('#robot-dialog');
  assert.ok(dialog.open || dialog.hasAttribute('open'));
  assert.equal($('#robot-dialog-title').textContent, 'Muralha');
  assert.ok($('#robot-dialog-body .results tbody').children.length >= 4);
  $('[data-close-dialog]').click();
  assert.ok(!dialog.open && !dialog.hasAttribute('open'));
});

test('the dialog follows the sorted and filtered view, not the original order', async () => {
  const { win, $ } = await boot();
  $('[data-sort="robot"]').click(); // Bigorna first
  $('[data-robot-index="0"]').click();
  assert.equal($('#robot-dialog-title').textContent, 'Bigorna');
  $('[data-close-dialog]').click();
  const search = $('#search');
  search.value = 'tornado';
  search.dispatchEvent(new win.Event('input'));
  $('[data-robot-index="0"]').click();
  assert.equal($('#robot-dialog-title').textContent, 'Tornado');
});

test('switching to the line follower shows lap times and hides match-only panels', async () => {
  const { app, $ } = await boot();
  $('[data-sort="points"]').click();
  await app.loadCategory('seguidor_de_linha');
  assert.equal($('#tabs [aria-selected="true"]').dataset.category, 'seguidor_de_linha');
  assert.ok($('#ranking-table').textContent.includes('Melhor volta'));
  assert.equal($('#matches-section').hidden, true);
  assert.equal($('#chart-timeline').hidden, true);
  assert.equal(app.state.sort, null); // "points" does not exist for lap times
  assert.ok($('#kpis').textContent.includes('Volta mais rápida'));
});

test('tab keyboard navigation moves the selection', async () => {
  const { win, $ } = await boot();
  $('#tabs').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await flush();
  await flush();
  assert.equal($('#tabs [aria-selected="true"]').dataset.category, 'seguidor_de_linha');
  assert.equal(win.document.activeElement.dataset.category, 'seguidor_de_linha');
});

test('history filters narrow the match list', async () => {
  const { win, $, $$ } = await boot();
  const all = $$('#history .match').length;
  const select = $('#history-robot');
  select.value = 'Bigorna';
  select.dispatchEvent(new win.Event('change'));
  const filtered = $$('#history .match');
  assert.ok(filtered.length > 0 && filtered.length < all);
  assert.ok(filtered.every((m) => m.textContent.includes('Bigorna')));
});

test('CSV exports use the current view and a descriptive file name', async () => {
  const { win, $, downloads } = await boot();
  const search = $('#search');
  search.value = 'muralha';
  search.dispatchEvent(new win.Event('input'));
  $('#export-ranking').click();
  $('#export-matches').click();
  assert.equal(downloads[0].name, 'copa-sorocaba-de-robotica-2026_sumo_3kg_ranking.csv');
  assert.equal(downloads[0].text.trim().split('\r\n').length, 2); // header + Muralha
  assert.ok(downloads[0].text.includes('Muralha;Equipe Delta;10'));
  assert.equal(downloads[1].name, 'copa-sorocaba-de-robotica-2026_sumo_3kg_partidas.csv');
  assert.ok(downloads[1].text.startsWith('Fase;Robô A'));
});

test('theme toggle cycles and remembers the choice', async () => {
  const { win, $ } = await boot();
  const root = win.document.documentElement;
  assert.equal(root.hasAttribute('data-theme'), false);
  $('#theme-toggle').click();
  assert.equal(root.getAttribute('data-theme'), 'light');
  $('#theme-toggle').click();
  assert.equal(root.getAttribute('data-theme'), 'dark');
  assert.equal(win.localStorage.getItem('ranking-theme'), 'dark');
  assert.match($('#theme-toggle').getAttribute('aria-label'), /Tema escuro/);
  $('#theme-toggle').click();
  assert.equal(root.hasAttribute('data-theme'), false);
  assert.equal(win.localStorage.getItem('ranking-theme'), null);
});

test('a saved dark theme is applied on start', async () => {
  const dom = new JSDOM(html, { url: 'https://example.test/app/' });
  dom.window.localStorage.setItem('ranking-theme', 'dark');
  dom.window.matchMedia = () => ({ matches: false });
  await createApp(dom.window, { source: demoSource(), download() {} }).start();
  assert.equal(dom.window.document.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(dom.window.document.documentElement.dataset.resolvedTheme, 'dark');
});

test('offline notice follows the browser connection events', async () => {
  const { win, $ } = await boot();
  assert.equal($('#offline').hidden, true);
  Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => false });
  win.dispatchEvent(new win.Event('offline'));
  assert.equal($('#offline').hidden, false);
  Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => true });
  win.dispatchEvent(new win.Event('online'));
  assert.equal($('#offline').hidden, true);
});

test('a slow response for an old tab never overwrites the current one', async () => {
  let releaseSumo;
  const source = demoSource({
    ranking: (_id, category) =>
      category === 'sumo_500g'
        ? new Promise((resolve) => (releaseSumo = () => resolve(demo('ranking-sumo_500g.json'))))
        : Promise.resolve(demo(`ranking-${category}.json`)),
  });
  const { app, $ } = await boot({ source });
  const slow = app.loadCategory('sumo_500g');
  await app.loadCategory('seguidor_de_linha');
  releaseSumo();
  await slow;
  assert.equal($('#tabs [aria-selected="true"]').dataset.category, 'seguidor_de_linha');
  assert.ok($('#ranking-table').textContent.includes('Raio'));
});

test('API failures show a readable error', async () => {
  const { $ } = await boot({
    source: demoSource({ live: true, label: 'http://localhost:8000', events: async () => { throw new Error('Failed to fetch'); } }),
  });
  assert.equal($('#error').hidden, false);
  assert.match($('#error').textContent, /Failed to fetch.*http:\/\/localhost:8000/);
  assert.equal($('#source-badge').textContent, 'Ao vivo');
  assert.equal($('#auto-refresh').closest('label').hidden, false);
});

test('a sleeping API shows the waking message until it answers, then loads normally', async () => {
  let release;
  const woke = new Promise((resolve) => (release = resolve));
  const source = demoSource({
    live: true,
    label: 'https://robotica.onrender.com',
    wake: async ({ onSlow }) => {
      onSlow();
      await woke;
    },
  });
  const dom = new JSDOM(html, { url: 'https://example.test/app/', pretendToBeVisual: true });
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
  const app = createApp(dom.window, { source, download: () => {} });
  const $ = (s) => dom.window.document.querySelector(s);

  const started = app.start();
  await flush();
  assert.equal($('#waking').hidden, false);
  assert.match($('#waking').textContent, /Acordando o servidor/);
  assert.match($('#status').textContent, /Acordando o servidor/);
  assert.equal($('#error').hidden, true);

  release();
  await started;
  assert.equal($('#waking').hidden, true);
  assert.equal($('#event-name').textContent, 'Copa Sorocaba de Robotica 2026');
  assert.equal($('#source-badge').textContent, 'Ao vivo');
});

test('an API that never wakes up hides the waking message and points to the demo data', async () => {
  const { $ } = await boot({
    source: demoSource({
      live: true,
      label: 'https://robotica.onrender.com',
      wake: async ({ onSlow }) => {
        onSlow();
        throw new Error('o servidor não respondeu em 90 s: Failed to fetch');
      },
    }),
  });
  assert.equal($('#waking').hidden, true);
  assert.equal($('#error').hidden, false);
  assert.match($('#error').textContent, /não respondeu em 90 s.*robotica\.onrender\.com.*sem \?api=.*demonstração/);
});

test('a cached older index.html without the waking notice still loads from a live API', async () => {
  const oldHtml = html.replace(/<p id="waking"[^]*?<\/p>/, '');
  assert.ok(!oldHtml.includes('id="waking"'));
  const dom = new JSDOM(oldHtml, { url: 'https://example.test/app/', pretendToBeVisual: true });
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {} });
  const source = demoSource({ live: true, label: 'https://robotica.onrender.com', wake: async ({ onSlow }) => onSlow() });
  await createApp(dom.window, { source, download: () => {} }).start();
  assert.equal(dom.window.document.querySelector('#event-name').textContent, 'Copa Sorocaba de Robotica 2026');
  assert.equal(dom.window.document.querySelector('#error').hidden, true);
});

test('the demo data never shows the waking message', async () => {
  const { $ } = await boot();
  assert.equal($('#waking').hidden, true);
});

test('a broken category response keeps the page usable', async () => {
  const { app, $ } = await boot({
    source: demoSource({ ranking: async (_id, c) => (c === 'sumo_500g' ? Promise.reject(new Error('HTTP 500')) : demo(`ranking-${c}.json`)) }),
  });
  await app.loadCategory('sumo_500g');
  assert.match($('#error').textContent, /HTTP 500/);
  assert.equal($('.table-wrap').hasAttribute('aria-busy'), false);
  await app.loadCategory('sumo_3kg');
  assert.equal($('#error').hidden, true);
});
