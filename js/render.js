// Pure functions that turn API data into HTML strings (tested in tests/render.test.mjs).
// Every value that comes from the API goes through escapeHtml, numbers included:
// a misbehaving API must never be able to inject markup into the page.

import {
  ROUND_LABELS,
  escapeHtml as esc,
  formatDiff,
  formatGap,
  formatLap,
  newestFirst,
  podiumRows,
  winnerSide,
} from './ranking.js';

const MEDALS = { 1: 'ouro', 2: 'prata', 3: 'bronze' };

const position = (value) => (Number.isFinite(value) ? `${value}º` : '—');
const count = (value) => (Number.isFinite(value) ? String(value) : '—');

/** Category tabs; only the selected tab is reachable with Tab (roving tabindex). */
export function tabsHtml(categories, selected) {
  return Object.entries(categories)
    .map(([code, info]) => {
      const active = code === selected;
      return `
        <button type="button" role="tab" id="tab-${esc(code)}" data-category="${esc(code)}"
                aria-selected="${active}" tabindex="${active ? 0 : -1}">
          ${esc(info?.name ?? code)}
        </button>`;
    })
    .join('');
}

export function podiumHtml(rows, mode) {
  return podiumRows(rows)
    .map((r) => {
      const detail = mode === 'tempo' ? formatLap(r.best_ms) : `${count(r.points)} pts`;
      return `
        <li class="podium-card ${MEDALS[r.position]}">
          <span class="podium-position">${position(r.position)}</span>
          <strong class="podium-robot">${esc(r.robot)}</strong>
          <span class="podium-team">${esc(r.team)}</span>
          <span class="podium-detail">${esc(detail)}</span>
        </li>`;
    })
    .join('');
}

function timeTable(rows) {
  const body = rows
    .map(
      (r) => `
      <tr>
        <td class="pos">${esc(position(r.position))}</td><td class="robot">${esc(r.robot)}</td><td>${esc(r.team)}</td>
        <td class="num strong">${esc(formatLap(r.best_ms))}</td><td class="num">${esc(formatLap(r.average_ms))}</td>
        <td class="num">${esc(count(r.valid_runs))}</td><td class="num muted">${esc(formatGap(r.gap_ms))}</td>
      </tr>`,
    )
    .join('');
  return `
    <thead><tr>
      <th scope="col">Pos.</th><th scope="col">Robô</th><th scope="col">Equipe</th>
      <th scope="col" class="num">Melhor volta</th><th scope="col" class="num">Média</th>
      <th scope="col" class="num">Voltas válidas</th><th scope="col" class="num">Dif. líder</th>
    </tr></thead>
    <tbody>${body || emptyRow(7)}</tbody>`;
}

function matchTable(rows) {
  const diffClass = (d) => (d > 0 ? 'positive' : d < 0 ? 'negative' : '');
  const body = rows
    .map(
      (r) => `
      <tr>
        <td class="pos">${esc(position(r.position))}</td><td class="robot">${esc(r.robot)}</td><td>${esc(r.team)}</td>
        <td class="num strong">${esc(count(r.points))}</td><td class="num">${esc(count(r.played))}</td>
        <td class="num">${esc(count(r.wins))}</td><td class="num">${esc(count(r.draws))}</td>
        <td class="num">${esc(count(r.losses))}</td>
        <td class="num ${diffClass(r.round_diff)}">${esc(formatDiff(r.round_diff))}</td>
      </tr>`,
    )
    .join('');
  return `
    <thead><tr>
      <th scope="col">Pos.</th><th scope="col">Robô</th><th scope="col">Equipe</th>
      <th scope="col" class="num" title="Pontos">P</th><th scope="col" class="num" title="Jogos">J</th>
      <th scope="col" class="num" title="Vitórias">V</th><th scope="col" class="num" title="Empates">E</th>
      <th scope="col" class="num" title="Derrotas">D</th><th scope="col" class="num" title="Saldo de rounds">Saldo</th>
    </tr></thead>
    <tbody>${body || emptyRow(9)}</tbody>`;
}

const emptyRow = (columns) => `<tr><td colspan="${columns}" class="empty">Nenhum robô encontrado.</td></tr>`;

/** Ranking table for a "tempo" (lap time) or "partidas" (matches) category. */
export function tableHtml(rows, mode) {
  return mode === 'tempo' ? timeTable(rows) : matchTable(rows);
}

/** Match results, newest first, with the winner highlighted. */
export function matchesHtml(matches) {
  return newestFirst(matches)
    .map((m) => {
      const side = winnerSide(m);
      return `
        <li class="match">
          <span class="round">${esc(ROUND_LABELS[m.round] ?? m.round)}</span>
          <span class="side ${side === 'a' ? 'winner' : ''}">${esc(m.robot_a_name)}</span>
          <span class="score">${esc(count(m.score_a))} × ${esc(count(m.score_b))}</span>
          <span class="side right ${side === 'b' ? 'winner' : ''}">${esc(m.robot_b_name)}</span>
        </li>`;
    })
    .join('');
}
