import assert from 'node:assert/strict';
import { test } from 'node:test';

import { matchesHtml, podiumHtml, tableHtml, tabsHtml } from '../js/render.js';

const XSS = '<img src=x onerror=alert(1)>';

test('tabs mark only the selected category and use a roving tabindex', () => {
  const html = tabsHtml({ a: { name: 'Sumô' }, b: { name: 'Seguidor' } }, 'b');
  assert.match(html, /data-category="a"\s+aria-selected="false" tabindex="-1"/);
  assert.match(html, /data-category="b"\s+aria-selected="true" tabindex="0"/);
  assert.ok(html.includes('Seguidor'));
});

test('tabs escape category codes and names', () => {
  const html = tabsHtml({ '"x': { name: XSS } }, null);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&quot;x'));
});

test('podium keeps every robot tied for a podium place', () => {
  const rows = [
    { position: 1, robot: 'A', team: 'T', points: 9 },
    { position: 2, robot: 'B', team: 'T', points: 6 },
    { position: 3, robot: 'C', team: 'T', points: 3 },
    { position: 3, robot: 'D', team: 'T', points: 3 },
    { position: 5, robot: 'E', team: 'T', points: 0 },
  ];
  const html = podiumHtml(rows, 'partidas');
  assert.equal(html.match(/podium-card/g).length, 4);
  assert.equal(html.match(/podium-card bronze/g).length, 2);
  assert.ok(!html.includes('>E<'));
  assert.ok(html.includes('9 pts'));
});

test('podium shows the best lap in time mode', () => {
  const html = podiumHtml([{ position: 1, robot: 'Raio', team: 'Delta', best_ms: 17620 }], 'tempo');
  assert.ok(html.includes('17,620 s'));
});

test('match table escapes every API field, numbers included', () => {
  const html = tableHtml(
    [{ position: XSS, robot: XSS, team: XSS, points: XSS, played: XSS, wins: 1, draws: 0, losses: 0, round_diff: XSS }],
    'partidas',
  );
  assert.ok(!html.includes('<img'), html);
  // non-numeric values in numeric columns are shown as a dash instead
  assert.ok(html.includes('<td class="pos">—</td>'));
});

test('match table formats the round difference with sign and colour class', () => {
  const html = tableHtml([{ position: 1, robot: 'A', team: 'T', points: 3, played: 1, wins: 1, draws: 0, losses: 0, round_diff: 2 }], 'partidas');
  assert.ok(html.includes('class="num positive">+2</td>'));
  assert.equal(html.match(/<th /g).length, 9);
});

test('time table shows laps, gap and a dash for robots without a valid lap', () => {
  const html = tableHtml(
    [
      { position: 1, robot: 'Raio', team: 'Delta', best_ms: 17620, average_ms: 18398, valid_runs: 3, gap_ms: 0 },
      { position: 2, robot: 'Lento', team: 'Beta', best_ms: null, average_ms: null, valid_runs: 0, gap_ms: null },
    ],
    'tempo',
  );
  assert.equal(html.match(/<th /g).length, 7);
  assert.ok(html.includes('17,620 s'));
  assert.ok(html.includes('18,398 s'));
  assert.ok(!html.includes('0,000 s'));
});

test('empty tables show a message spanning every column', () => {
  assert.ok(tableHtml([], 'tempo').includes('colspan="7"'));
  assert.ok(tableHtml([], 'partidas').includes('colspan="9"'));
  assert.ok(tableHtml([], 'partidas').includes('Nenhum robô encontrado.'));
});

test('matches are listed newest first with the winner highlighted', () => {
  const html = matchesHtml([
    { round: 'classificatoria', robot_a_name: 'Antigo', robot_b_name: 'X', score_a: 2, score_b: 0, played_at: '2026-11-14T10:00:00Z' },
    { round: 'final', robot_a_name: 'Y', robot_b_name: 'Campeão', score_a: 1, score_b: 2, played_at: '2026-11-15T16:00:00Z' },
  ]);
  assert.ok(html.indexOf('Campeão') < html.indexOf('Antigo'));
  assert.ok(html.includes('<span class="side right winner">Campeão</span>'));
  assert.ok(html.includes('Final'));
  assert.ok(html.includes('Classificatória'));
});

test('matches escape names, unknown rounds and scores', () => {
  const html = matchesHtml([{ round: XSS, robot_a_name: XSS, robot_b_name: 'B', score_a: XSS, score_b: 1 }]);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('— × 1'));
});
