// Rendering of the views added on top of the ranking: sortable headers, robot links,
// search highlight, KPIs, robot dialog and match history.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { historyFiltersHtml, historyHtml, robotDialogHtml, statsHtml, tableHtml } from '../js/render.js';
import { categorySummary, robotSummary } from '../js/stats.js';

const XSS = '<img src=x onerror=alert(1)>';
const sumoRow = { position: 1, robot: 'Muralha', team: 'Delta', points: 10, played: 4, wins: 3, draws: 1, losses: 0, round_diff: 4 };

test('sortable headers expose aria-sort only on the active column', () => {
  const html = tableHtml([sumoRow], 'partidas', { sort: { key: 'points', direction: 'desc' } });
  assert.equal(html.match(/data-sort=/g).length, 9);
  assert.equal(html.match(/aria-sort=/g).length, 1);
  assert.match(html, /aria-sort="descending"><button type="button" class="sort" data-sort="points"/);
  assert.ok(html.includes('▼'));
  const asc = tableHtml([{ position: 1, robot: 'Raio', team: 'D', best_ms: 1 }], 'tempo', { sort: { key: 'best_ms', direction: 'asc' } });
  assert.match(asc, /aria-sort="ascending"/);
  assert.equal(asc.match(/data-sort=/g).length, 7);
  assert.ok(!tableHtml([sumoRow], 'partidas').includes('aria-sort'));
});

test('robot names are dialog buttons indexed by their row and highlight the search', () => {
  const html = tableHtml([sumoRow, { ...sumoRow, robot: 'Tornado', position: 2 }], 'partidas', { term: 'mura' });
  assert.match(html, /data-robot-index="0" aria-haspopup="dialog"><mark>Mura<\/mark>lha<\/button>/);
  assert.match(html, /data-robot-index="1"/);
  assert.ok(html.includes('<caption'));
});

test('highlighted cells are still escaped', () => {
  const html = tableHtml([{ ...sumoRow, robot: XSS, team: XSS }], 'partidas', { term: 'img' });
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;<mark>img</mark>'));
});

test('KPI cards for both modes', () => {
  const sumo = statsHtml(categorySummary([sumoRow], [{ robot_a_name: 'Muralha', robot_b_name: 'X', score_a: 2, score_b: 0 }], 'partidas'));
  assert.ok(sumo.includes('Rounds por partida'));
  assert.ok(sumo.includes('>2,0<'));
  assert.ok(sumo.includes('Empates') && sumo.includes('0%'));
  const laps = statsHtml(categorySummary([{ robot: 'Raio', best_ms: 17620, valid_runs: 3 }], [], 'tempo'));
  assert.ok(laps.includes('17,620 s'));
  assert.ok(laps.includes('Raio'));
  assert.equal(statsHtml(null), '');
});

test('robot dialog for a sumo robot lists its matches and form', () => {
  const matches = [
    { robot_a_name: 'Muralha', robot_b_name: XSS, score_a: 2, score_b: 0, round: 'classificatoria' },
    { robot_a_name: 'Tornado', robot_b_name: 'Muralha', score_a: 1, score_b: 1, round: 'final' },
  ];
  const html = robotDialogHtml(robotSummary(sumoRow, matches, 'partidas'));
  assert.ok(html.includes('id="robot-dialog-title">Muralha<'));
  assert.ok(html.includes('data-close-dialog'));
  assert.equal(html.match(/<tr>/g).length, 3); // header + 2 matches
  assert.ok(html.includes('Final'));
  assert.ok(html.includes('class="form form-V"') && html.includes('class="form form-E"'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('2,5 por jogo'));
});

test('robot dialog without matches and in time mode', () => {
  const lonely = robotDialogHtml(robotSummary({ ...sumoRow, played: 0, points: 0 }, [], 'partidas'));
  assert.ok(lonely.includes('Nenhuma partida registrada'));
  const lap = robotDialogHtml(robotSummary({ position: 2, robot: 'Cometa', team: 'Alfa', best_ms: 18110, average_ms: 18271, valid_runs: 2 }, [], 'tempo', { best_ms: 17620 }));
  assert.ok(lap.includes('18,110 s'));
  assert.ok(lap.includes('+0,161 s'));
  assert.ok(lap.includes('+0,490 s'));
  assert.equal(robotDialogHtml(null), '');
});

test('history groups matches by round and handles empty filters', () => {
  const html = historyHtml([
    { robot_a_name: 'A', robot_b_name: 'B', score_a: 2, score_b: 1, round: 'final' },
    { robot_a_name: 'C', robot_b_name: 'D', score_a: 0, score_b: 2, round: 'classificatoria' },
  ]);
  assert.ok(html.indexOf('Classificatória') < html.indexOf('Final'));
  assert.equal(html.match(/class="history-round"/g).length, 2);
  assert.ok(historyHtml([]).includes('Nenhuma partida'));
});

test('history filter options keep the selection and escape names', () => {
  const { robots, rounds } = historyFiltersHtml(['A', XSS], ['final'], { robot: 'A', round: '' });
  assert.match(robots, /<option value="A" selected>A<\/option>/);
  assert.ok(!robots.includes('<img'));
  assert.match(rounds, /<option value="" selected>Todas as fases<\/option>/);
  assert.ok(rounds.includes('>Final<'));
});
