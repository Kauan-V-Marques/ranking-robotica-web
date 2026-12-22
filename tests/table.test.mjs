import assert from 'node:assert/strict';
import { test } from 'node:test';

import { highlight, nextSort, sortRows } from '../js/ranking.js';

const rows = [
  { robot: 'Bigorna', points: 0, best_ms: null },
  { robot: 'Álamo', points: 6, best_ms: 18000 },
  { robot: 'muralha', points: 10, best_ms: 17000 },
  { robot: 'Tornado', points: 6, best_ms: Number.NaN },
];

test('numeric sort in both directions keeps ties in their original order', () => {
  assert.deepEqual(sortRows(rows, 'points', 'desc').map((r) => r.robot), ['muralha', 'Álamo', 'Tornado', 'Bigorna']);
  assert.deepEqual(sortRows(rows, 'points', 'asc').map((r) => r.robot), ['Bigorna', 'Álamo', 'Tornado', 'muralha']);
});

test('text sort ignores accents and case', () => {
  assert.deepEqual(sortRows(rows, 'robot').map((r) => r.robot), ['Álamo', 'Bigorna', 'muralha', 'Tornado']);
});

test('missing values go last in both directions', () => {
  assert.deepEqual(sortRows(rows, 'best_ms', 'asc').map((r) => r.robot), ['muralha', 'Álamo', 'Bigorna', 'Tornado']);
  assert.deepEqual(sortRows(rows, 'best_ms', 'desc').map((r) => r.robot), ['Álamo', 'muralha', 'Bigorna', 'Tornado']);
});

test('sorting does not mutate the input', () => {
  const copy = [...rows];
  sortRows(rows, 'points', 'desc');
  assert.deepEqual(rows, copy);
});

test('next sort: column default first, then toggle; unknown columns are ignored', () => {
  let s = nextSort(null, 'points', 'partidas');
  assert.deepEqual(s, { key: 'points', direction: 'desc' });
  s = nextSort(s, 'points', 'partidas');
  assert.deepEqual(s, { key: 'points', direction: 'asc' });
  assert.deepEqual(nextSort(s, 'best_ms', 'tempo'), { key: 'best_ms', direction: 'asc' });
  assert.equal(nextSort(s, 'best_ms', 'partidas'), s);
  assert.equal(nextSort(null, 'robot', 'unknown-mode'), null);
});

test('highlight marks accent-insensitive matches and escapes everything', () => {
  assert.equal(highlight('Faísca', 'fai'), '<mark>Faí</mark>sca');
  assert.equal(highlight('Equipe Alfa', 'ALFA'), 'Equipe <mark>Alfa</mark>');
  assert.equal(highlight('Robô Robô', 'robo'), '<mark>Robô</mark> <mark>Robô</mark>');
  assert.equal(highlight('<b>x</b>', 'x'), '&lt;b&gt;<mark>x</mark>&lt;/b&gt;');
  assert.equal(highlight('<b>', ''), '&lt;b&gt;');
  assert.equal(highlight(null, 'a'), '');
  assert.equal(highlight('abc', 'zzz'), 'abc');
});
