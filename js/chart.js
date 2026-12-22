// Dependency-free SVG charts (pure functions returning markup, tested in tests/chart.test.mjs).
// Colours come from CSS custom properties, so the charts follow the light/dark theme.

import { escapeHtml as esc } from './ranking.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const round1 = (v) => Math.round(v * 10) / 10;
export const SERIES_COLORS = 6;

/**
 * Horizontal bar chart.
 * items: [{ label, value, note? }] — value must be >= 0; invalid values draw no bar.
 * options: { title, format(value) -> text, width, barHeight, max }
 */
export function barChartSvg(items, { title = '', format = String, width = 860, barHeight = 26, max } = {}) {
  const list = Array.isArray(items) ? items : [];
  const labelWidth = 150;
  const valueWidth = 90;
  const plot = width - labelWidth - valueWidth;
  const gap = 8;
  const height = Math.max(list.length, 1) * (barHeight + gap) + gap;
  const top = Math.max(max ?? 0, ...list.map((i) => (finite(i.value) && i.value > 0 ? i.value : 0)));

  const bars = list
    .map((item, index) => {
      const y = gap + index * (barHeight + gap);
      const valid = finite(item.value) && item.value >= 0;
      const w = valid && top > 0 ? round1((item.value / top) * plot) : 0;
      const text = valid ? format(item.value) : '—';
      return `
    <g class="bar">
      <text class="chart-label" x="${labelWidth - 8}" y="${y + barHeight / 2}" text-anchor="end" dominant-baseline="middle">${esc(item.label)}</text>
      <rect x="${labelWidth}" y="${y}" width="${w}" height="${barHeight}" rx="4" class="series-${(index % SERIES_COLORS) + 1}"><title>${esc(item.label)}: ${esc(text)}</title></rect>
      <text class="chart-value" x="${labelWidth + w + 6}" y="${y + barHeight / 2}" dominant-baseline="middle">${esc(text)}${item.note ? ` <tspan class="chart-note">${esc(item.note)}</tspan>` : ''}</text>
    </g>`;
    })
    .join('');

  const empty = list.length === 0 ? `<text class="chart-note" x="${width / 2}" y="${height / 2}" text-anchor="middle">Sem dados</text>` : '';
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMinYMin meet">
    <title>${esc(title)}</title>${bars}${empty}
  </svg>`;
}

/**
 * Multi-series line chart for a timeline { labels: [...], series: [{ robot, values }] },
 * where values[0] is the starting point (before the first label).
 */
export function lineChartSvg(timeline, { title = '', width = 860, height = 300, yLabel = '' } = {}) {
  const series = Array.isArray(timeline?.series) ? timeline.series : [];
  const steps = Math.max(0, ...series.map((s) => (Array.isArray(s.values) ? s.values.length - 1 : 0)));
  const pad = { left: 40, right: 16, top: 12, bottom: 30 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const values = series.flatMap((s) => (s.values ?? []).filter(finite));
  const top = Math.max(1, ...values);
  const x = (i) => round1(pad.left + (steps > 0 ? (i / steps) * plotW : 0));
  const y = (v) => round1(pad.top + plotH - (v / top) * plotH);

  const ticks = [0, Math.round(top / 2), top]
    .filter((v, i, all) => all.indexOf(v) === i)
    .map((v) => `
    <line class="chart-grid" x1="${pad.left}" x2="${width - pad.right}" y1="${y(v)}" y2="${y(v)}"/>
    <text class="chart-axis" x="${pad.left - 6}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${v}</text>`)
    .join('');

  const lines = series
    .map((s, index) => {
      const points = (s.values ?? []).map((v, i) => (finite(v) ? `${x(i)},${y(v)}` : null)).filter(Boolean);
      if (points.length === 0) return '';
      const last = points[points.length - 1].split(',');
      return `
    <g class="line series-${(index % SERIES_COLORS) + 1}">
      <polyline points="${points.join(' ')}" fill="none"><title>${esc(s.robot)}</title></polyline>
      <circle cx="${last[0]}" cy="${last[1]}" r="3.5"/>
    </g>`;
    })
    .join('');

  const legend = series
    .map((s, index) => `<li><span class="swatch series-${(index % SERIES_COLORS) + 1}"></span>${esc(s.robot)}</li>`)
    .join('');

  return `<figure class="chart-figure">
  <svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
    <title>${esc(title)}</title>${ticks}
    <text class="chart-axis" x="${pad.left}" y="${height - 8}">${esc(yLabel)}</text>
    <text class="chart-axis" x="${width - pad.right}" y="${height - 8}" text-anchor="end">${steps} partida${steps === 1 ? '' : 's'}</text>${lines}
  </svg>
  <ul class="chart-legend">${legend}</ul>
</figure>`;
}
