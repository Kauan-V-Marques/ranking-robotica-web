import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barChartSvg, lineChartSvg } from '../js/chart.js';

const XSS = '<script>alert(1)</script>';
const widths = (svg) => [...svg.matchAll(/<rect [^>]*width="([\d.]+)"/g)].map((m) => Number(m[1]));

test('bar chart scales bars to the largest value', () => {
  const svg = barChartSvg([
    { label: 'A', value: 10 },
    { label: 'B', value: 5 },
    { label: 'C', value: 0 },
  ], { title: 'Pontos', format: (v) => `${v} pts`, width: 560 });
  const w = widths(svg);
  assert.equal(w.length, 3);
  assert.equal(w[0], 560 - 150 - 90);
  assert.equal(w[1], w[0] / 2);
  assert.equal(w[2], 0);
  assert.ok(svg.includes('role="img"'));
  assert.ok(svg.includes('aria-label="Pontos"'));
  assert.ok(svg.includes('10 pts'));
});

test('bar chart shows a dash for missing values and handles empty data', () => {
  const svg = barChartSvg([{ label: 'A', value: null }, { label: 'B', value: Number.NaN }, { label: 'C', value: -3 }]);
  assert.deepEqual(widths(svg), [0, 0, 0]);
  assert.equal(svg.match(/>—</g).length, 3);
  assert.ok(barChartSvg([]).includes('Sem dados'));
  assert.ok(barChartSvg(undefined).includes('Sem dados'));
});

test('bar chart honours a fixed maximum', () => {
  const svg = barChartSvg([{ label: 'A', value: 5 }], { max: 10, width: 560 });
  assert.equal(widths(svg)[0], (560 - 240) / 2);
});

test('bar chart escapes labels, notes and titles', () => {
  const svg = barChartSvg([{ label: XSS, value: 1, note: XSS }], { title: XSS });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
});

test('bar chart cycles through six series colours', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ label: `R${i}`, value: i + 1 }));
  const svg = barChartSvg(items);
  assert.ok(svg.includes('series-6'));
  assert.equal(svg.match(/class="series-1"/g).length, 2);
});

test('line chart draws one polyline per robot over the timeline', () => {
  const svg = lineChartSvg(
    { labels: [1, 2], series: [{ robot: 'A', values: [0, 3, 6] }, { robot: 'B', values: [0, 0, 1] }] },
    { title: 'Evolução', width: 560, height: 240 },
  );
  const lines = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map((m) => m[1].split(' '));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].length, 3);
  // first point at the left edge on the zero line, last point of A at the top (max = 6)
  assert.deepEqual(lines[0][0], '40,210'); // plot height 240 - 12 - 30 = 198, zero at 12 + 198
  assert.deepEqual(lines[0][2], '544,12');
  assert.ok(svg.includes('2 partidas'));
  assert.equal(svg.match(/<li>/g).length, 2);
});

test('line chart survives empty or odd input and escapes names', () => {
  assert.ok(lineChartSvg({ labels: [], series: [] }).includes('0 partidas'));
  assert.ok(lineChartSvg(null).includes('<svg'));
  const svg = lineChartSvg({ labels: [1], series: [{ robot: XSS, values: [0, Number.NaN] }] });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('1 partida<'));
});
