import assert from 'node:assert/strict';
import { test } from 'node:test';

import { csvField, csvFileName, matchesCsv, rankingCsv, toCsv } from '../js/export.js';

test('csv fields: quoting, numbers and empty values', () => {
  assert.equal(csvField('Equipe Alfa'), 'Equipe Alfa');
  assert.equal(csvField('a;b'), '"a;b"');
  assert.equal(csvField('diz "oi"'), '"diz ""oi"""');
  assert.equal(csvField('linha\nnova'), '"linha\nnova"');
  assert.equal(csvField(17.62), '17,62');
  assert.equal(csvField(17.62, { decimalComma: false }), '17.62');
  assert.equal(csvField(-6), '-6');
  assert.equal(csvField(null), '');
  assert.equal(csvField(undefined), '');
  assert.equal(csvField(Number.NaN), '');
  assert.equal(csvField('a,b', { delimiter: ',' }), '"a,b"');
});

test('text that a spreadsheet would run as a formula is neutralised', () => {
  for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd']) {
    assert.ok(csvField(evil).replace(/^"/, '').startsWith("'"), evil);
  }
  assert.equal(csvField('Robô'), 'Robô');
});

test('toCsv joins with semicolons and CRLF', () => {
  assert.equal(toCsv([['a', 1], ['b', 2.5]]), 'a;1\r\nb;2,5\r\n');
  assert.equal(toCsv([['a', 'b']], { delimiter: ',' }), 'a,b\r\n');
});

test('ranking export for matches categories', () => {
  const csv = rankingCsv(
    [{ position: 1, robot: 'Muralha', team: 'Equipe Delta', points: 10, played: 4, wins: 3, draws: 1, losses: 0, rounds_for: 7, rounds_against: 3, round_diff: 4 }],
    'partidas',
  );
  const [header, row] = csv.trim().split('\r\n');
  assert.equal(header.split(';').length, 11);
  assert.equal(row, '1;Muralha;Equipe Delta;10;4;3;1;0;7;3;4');
});

test('ranking export for lap-time categories uses seconds with decimal comma', () => {
  const csv = rankingCsv([{ position: 1, robot: 'Raio', team: 'Delta', best_ms: 17620, average_ms: 18398.4, valid_runs: 3, gap_ms: 0 }], 'tempo');
  assert.equal(csv.trim().split('\r\n')[1], '1;Raio;Delta;17,62;18,398;3;0');
  const missing = rankingCsv([{ position: 4, robot: 'Lento', team: 'X', best_ms: null, average_ms: null, valid_runs: 0, gap_ms: null }], 'tempo');
  assert.equal(missing.trim().split('\r\n')[1], '4;Lento;X;;;0;');
});

test('matches export uses round labels', () => {
  const csv = matchesCsv([{ round: 'semifinal', robot_a_name: 'A', score_a: 2, score_b: 1, robot_b_name: 'B', played_at: '2026-11-14T10:00:00Z' }]);
  assert.equal(csv.trim().split('\r\n')[1], 'Semifinal;A;2;1;B;2026-11-14T10:00:00Z');
});

test('file names are slugged and accent-free', () => {
  assert.equal(csvFileName('Copa Sorocaba de Robótica 2026', 'sumo_3kg', 'ranking'), 'copa-sorocaba-de-robotica-2026_sumo_3kg_ranking.csv');
  assert.equal(csvFileName('', null, 'partidas'), 'competicao_partidas.csv');
  assert.equal(csvFileName('../../etc', 'x/y', ''), 'etc_x-y.csv');
});
