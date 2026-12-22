import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  escapeHtml,
  filterRows,
  formatDateRange,
  formatDiff,
  formatGap,
  formatLap,
  newestFirst,
  normalize,
  podiumRows,
  winnerSide,
  withGapToLeader,
} from '../js/ranking.js';

test('formata voltas abaixo e acima de um minuto', () => {
  assert.equal(formatLap(17620), '17,620 s');
  assert.equal(formatLap(62345), '1:02,345');
  assert.equal(formatLap(120000), '2:00,000');
});

test('arredonda milissegundos fracionados sem gerar 60 segundos', () => {
  assert.equal(formatLap(59999.6), '1:00,000');
  assert.equal(formatLap(119999.7), '2:00,000');
  assert.equal(formatLap(17620.4), '17,620 s');
});

test('diferença para o líder', () => {
  const rows = withGapToLeader([{ best_ms: 17620 }, { best_ms: 18110 }]);
  assert.deepEqual(rows.map((r) => r.gap_ms), [0, 490]);
  assert.equal(formatGap(0), '—');
  assert.equal(formatGap(490), '+0,490 s');
  assert.deepEqual(withGapToLeader([]), []);
});

test('robôs sem volta válida não quebram o tempo nem a diferença', () => {
  assert.equal(formatLap(null), '—');
  assert.equal(formatLap(undefined), '—');
  assert.equal(formatGap(null), '—');
  const rows = withGapToLeader([{ best_ms: 18110 }, { best_ms: null }, { best_ms: 17620 }]);
  assert.deepEqual(rows.map((r) => r.gap_ms), [490, null, 0]);
  assert.deepEqual(withGapToLeader([{ best_ms: null }]).map((r) => r.gap_ms), [null]);
});

test('saldo de rounds com sinal', () => {
  assert.equal(formatDiff(4), '+4');
  assert.equal(formatDiff(-2), '−2');
  assert.equal(formatDiff(0), '0');
});

test('filtro ignora maiúsculas e acentos e procura em robô e equipe', () => {
  const rows = [
    { robot: 'Faísca', team: 'Equipe Alfa' },
    { robot: 'Tornado', team: 'Equipe Beta' },
  ];
  assert.deepEqual(filterRows(rows, 'faisca').map((r) => r.robot), ['Faísca']);
  assert.deepEqual(filterRows(rows, 'BETA').map((r) => r.robot), ['Tornado']);
  assert.equal(filterRows(rows, '  ').length, 2);
});

test('lado vencedor da partida', () => {
  assert.equal(winnerSide({ score_a: 2, score_b: 1 }), 'a');
  assert.equal(winnerSide({ score_a: 0, score_b: 2 }), 'b');
  assert.equal(winnerSide({ score_a: 1, score_b: 1 }), null);
});

test('intervalo de datas', () => {
  assert.equal(formatDateRange('2026-11-14', '2026-11-15'), '14 a 15/11/2026');
  assert.equal(formatDateRange('2026-11-30', '2026-12-01'), '30/11 a 01/12/2026');
  assert.equal(formatDateRange('2026-11-14', '2026-11-14'), '14/11/2026');
});

test('escapa HTML vindo da API', () => {
  assert.equal(escapeHtml('<b>"Robô" & cia</b>'), '&lt;b&gt;&quot;Robô&quot; &amp; cia&lt;/b&gt;');
});

test('invalid numbers never print NaN', () => {
  assert.equal(formatLap(Number.NaN), '—');
  assert.equal(formatGap(Number.NaN), '—');
  assert.equal(formatGap(undefined), '—');
  assert.equal(formatDiff(undefined), '—');
  assert.equal(formatDiff(Number.NaN), '—');
});

test('gap is rounded to whole milliseconds like the lap time', () => {
  assert.equal(formatGap(489.6), '+0,490 s');
  assert.equal(formatGap(0.3), '—');
  assert.equal(formatGap(61_000), '+61,000 s');
});

test('incomplete scores have no winner', () => {
  assert.equal(winnerSide({ score_a: null, score_b: 1 }), null);
  assert.equal(winnerSide({}), null);
  assert.equal(winnerSide(undefined), null);
});

test('podium includes ties and skips rows without a valid position', () => {
  const rows = [1, 2, 3, 3, 5, null, 0].map((position, i) => ({ position, robot: `R${i}` }));
  assert.deepEqual(podiumRows(rows).map((r) => r.robot), ['R0', 'R1', 'R2', 'R3']);
  assert.deepEqual(podiumRows([]), []);
});

test('matches are sorted newest first, keeping reverse API order on ties', () => {
  const m = (id, played_at) => ({ id, played_at });
  const sorted = newestFirst([
    m('a', '2026-11-14T10:00:00Z'),
    m('b', '2026-11-15T09:00:00Z'),
    m('c', '2026-11-14T10:00:00Z'),
    m('d', undefined),
  ]);
  assert.deepEqual(sorted.map((x) => x.id), ['b', 'c', 'a', 'd']);
  const sameTime = [m('1', 'x'), m('2', 'x'), m('3', 'x')];
  assert.deepEqual(newestFirst(sameTime).map((x) => x.id), ['3', '2', '1']);
  assert.deepEqual(sameTime.map((x) => x.id), ['1', '2', '3'], 'input is not mutated');
});

test('date range across years and with missing or malformed dates', () => {
  assert.equal(formatDateRange('2026-12-30', '2027-01-02'), '30/12/2026 a 02/01/2027');
  assert.equal(formatDateRange('2026-11-14', null), '14/11/2026');
  assert.equal(formatDateRange(undefined, undefined), '');
  assert.equal(formatDateRange('14/11/2026', '15/11/2026'), '');
});

test('normalize handles missing values and surrounding spaces', () => {
  assert.equal(normalize(null), '');
  assert.equal(normalize('  ÁGUIA  '), 'aguia');
  assert.equal(normalize(42), '42');
});
