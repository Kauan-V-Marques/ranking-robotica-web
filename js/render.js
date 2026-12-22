// Pure functions that turn API data into HTML strings (tested in tests/render.test.mjs).
// Every value that comes from the API goes through escapeHtml, numbers included:
// a misbehaving API must never be able to inject markup into the page.

import {
  ROUND_LABELS,
  escapeHtml as esc,
  formatDiff,
  formatGap,
  formatLap,
  highlight,
  newestFirst,
  podiumRows,
  winnerSide,
} from './ranking.js';
import { groupByRound } from './stats.js';

const MEDALS = { 1: 'ouro', 2: 'prata', 3: 'bronze' };
const RESULT_LABELS = { V: 'Vitória', E: 'Empate', D: 'Derrota' };

const position = (value) => (Number.isFinite(value) ? `${value}º` : '—');
const count = (value) => (Number.isFinite(value) ? String(value) : '—');
const percent = (value) => (Number.isFinite(value) ? `${Math.round(value * 100)}%` : '—');
const decimal = (value, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—');
const roundLabel = (round) => ROUND_LABELS[round] ?? round ?? '—';

/** Category tabs; only the selected tab is reachable with Tab (roving tabindex). */
export function tabsHtml(categories, selected) {
  return Object.entries(categories)
    .map(([code, info]) => {
      const active = code === selected;
      return `
        <button type="button" role="tab" aria-controls="ranking" id="tab-${esc(code)}" data-category="${esc(code)}"
                aria-selected="${active}" tabindex="${active ? 0 : -1}">
          ${esc(info?.name ?? code)}
        </button>`;
    })
    .join('');
}

/** Robot name as a button that opens the detail dialog (identified by its position in the list). */
const robotButton = (row, index, term) =>
  `<button type="button" class="robot-link" data-robot-index="${index}" aria-haspopup="dialog">${highlight(row.robot, term)}</button>`;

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

/**
 * Header cell. Sortable columns get a button and aria-sort on the active column.
 * columns: [key, label, { title, num }]
 */
function headerCell([key, label, { title, num } = {}], sort) {
  const active = sort?.key === key;
  const ariaSort = active ? ` aria-sort="${sort.direction === 'asc' ? 'ascending' : 'descending'}"` : '';
  const arrow = active ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : '';
  const titleAttr = title ? ` title="${esc(title)}"` : '';
  return `<th scope="col"${num ? ' class="num"' : ''}${ariaSort}><button type="button" class="sort" data-sort="${esc(key)}"${titleAttr}>${esc(label)}<span aria-hidden="true">${arrow}</span></button></th>`;
}

const TIME_COLUMNS = [
  ['position', 'Pos.'],
  ['robot', 'Robô'],
  ['team', 'Equipe'],
  ['best_ms', 'Melhor volta', { num: true }],
  ['average_ms', 'Média', { num: true }],
  ['valid_runs', 'Voltas válidas', { num: true }],
  ['gap_ms', 'Dif. líder', { num: true }],
];

const MATCH_COLUMNS = [
  ['position', 'Pos.'],
  ['robot', 'Robô'],
  ['team', 'Equipe'],
  ['points', 'P', { title: 'Pontos', num: true }],
  ['played', 'J', { title: 'Jogos', num: true }],
  ['wins', 'V', { title: 'Vitórias', num: true }],
  ['draws', 'E', { title: 'Empates', num: true }],
  ['losses', 'D', { title: 'Derrotas', num: true }],
  ['round_diff', 'Saldo', { title: 'Saldo de rounds', num: true }],
];

function timeTable(rows, { sort, term }) {
  const body = rows
    .map(
      (r, i) => `
      <tr>
        <td class="pos">${esc(position(r.position))}</td><td class="robot">${robotButton(r, i, term)}</td><td>${highlight(r.team, term)}</td>
        <td class="num strong">${esc(formatLap(r.best_ms))}</td><td class="num">${esc(formatLap(r.average_ms))}</td>
        <td class="num">${esc(count(r.valid_runs))}</td><td class="num muted">${esc(formatGap(r.gap_ms))}</td>
      </tr>`,
    )
    .join('');
  return `
    <caption class="visually-hidden">Classificação por tempo de volta. Clique no nome de uma coluna para ordenar.</caption>
    <thead><tr>${TIME_COLUMNS.map((c) => headerCell(c, sort)).join('')}</tr></thead>
    <tbody>${body || emptyRow(7)}</tbody>`;
}

function matchTable(rows, { sort, term }) {
  const diffClass = (d) => (d > 0 ? 'positive' : d < 0 ? 'negative' : '');
  const body = rows
    .map(
      (r, i) => `
      <tr>
        <td class="pos">${esc(position(r.position))}</td><td class="robot">${robotButton(r, i, term)}</td><td>${highlight(r.team, term)}</td>
        <td class="num strong">${esc(count(r.points))}</td><td class="num">${esc(count(r.played))}</td>
        <td class="num">${esc(count(r.wins))}</td><td class="num">${esc(count(r.draws))}</td>
        <td class="num">${esc(count(r.losses))}</td>
        <td class="num ${diffClass(r.round_diff)}">${esc(formatDiff(r.round_diff))}</td>
      </tr>`,
    )
    .join('');
  return `
    <caption class="visually-hidden">Classificação por pontos. Clique no nome de uma coluna para ordenar.</caption>
    <thead><tr>${MATCH_COLUMNS.map((c) => headerCell(c, sort)).join('')}</tr></thead>
    <tbody>${body || emptyRow(9)}</tbody>`;
}

const emptyRow = (columns) => `<tr><td colspan="${columns}" class="empty">Nenhum robô encontrado.</td></tr>`;

/**
 * Ranking table for a "tempo" (lap time) or "partidas" (matches) category.
 * options.sort = { key, direction } marks the sorted column; options.term highlights matches.
 */
export function tableHtml(rows, mode, options = {}) {
  return mode === 'tempo' ? timeTable(rows, options) : matchTable(rows, options);
}

function matchItem(m) {
  const side = winnerSide(m);
  return `
        <li class="match">
          <span class="round">${esc(roundLabel(m.round))}</span>
          <span class="side ${side === 'a' ? 'winner' : ''}">${esc(m.robot_a_name)}</span>
          <span class="score">${esc(count(m.score_a))} × ${esc(count(m.score_b))}</span>
          <span class="side right ${side === 'b' ? 'winner' : ''}">${esc(m.robot_b_name)}</span>
        </li>`;
}

/** Match results, newest first, with the winner highlighted. */
export function matchesHtml(matches) {
  return newestFirst(matches).map(matchItem).join('');
}

/** Match history grouped by round (tournament order), for the "Histórico" view. */
export function historyHtml(matches) {
  const groups = groupByRound(matches);
  if (groups.length === 0) return '<p class="empty">Nenhuma partida para os filtros escolhidos.</p>';
  return groups
    .map(
      ({ round, matches: list }) => `
      <section class="history-round">
        <h3>${esc(roundLabel(round))} <span class="muted">(${list.length})</span></h3>
        <ul class="matches">${list.map(matchItem).join('')}</ul>
      </section>`,
    )
    .join('');
}

/** <option> lists for the history filters. */
export function historyFiltersHtml(robots, rounds, selected = {}) {
  const option = (value, label, current) =>
    `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
  return {
    robots: option('', 'Todos os robôs', selected.robot ?? '') + robots.map((r) => option(r, r, selected.robot)).join(''),
    rounds: option('', 'Todas as fases', selected.round ?? '') + rounds.map((r) => option(r, roundLabel(r), selected.round)).join(''),
  };
}

const kpi = (label, value, hint = '') =>
  `<div class="kpi"><dt>${esc(label)}</dt><dd>${esc(value)}${hint ? `<small>${esc(hint)}</small>` : ''}</dd></div>`;

/** KPI cards of a category (see categorySummary). */
export function statsHtml(summary) {
  if (!summary) return '';
  if (summary.mode === 'tempo') {
    return `<dl class="kpis">
      ${kpi('Robôs', count(summary.robots), `${count(summary.withValidLap)} com volta válida`)}
      ${kpi('Volta mais rápida', formatLap(summary.fastestMs), summary.fastestRobot ?? '')}
      ${kpi('Mediana das melhores voltas', formatLap(summary.medianBestMs))}
      ${kpi('Diferença 1º ao último', formatLap(summary.spreadMs))}
      ${kpi('Voltas válidas', count(summary.totalRuns))}
    </dl>`;
  }
  return `<dl class="kpis">
    ${kpi('Robôs', count(summary.robots))}
    ${kpi('Partidas', count(summary.matches), `${count(summary.rounds)} rounds`)}
    ${kpi('Rounds por partida', decimal(summary.roundsPerMatch))}
    ${kpi('Empates', percent(summary.drawRate))}
    ${kpi('Melhor ataque', summary.bestAttack ?? '—', Number.isFinite(summary.bestAttackRounds) ? `${summary.bestAttackRounds} rounds` : '')}
  </dl>`;
}

/** Contents of the robot detail dialog (see robotSummary). */
export function robotDialogHtml(summary) {
  if (!summary) return '';
  const header = `
    <header class="dialog-header">
      <div>
        <p class="eyebrow-dark">${esc(position(summary.position))} lugar</p>
        <h2 id="robot-dialog-title">${esc(summary.robot)}</h2>
        <p class="muted">${esc(summary.team)}</p>
      </div>
      <button type="button" class="icon-button" data-close-dialog aria-label="Fechar">×</button>
    </header>`;

  if (summary.mode === 'tempo') {
    return `${header}
    <dl class="kpis">
      ${kpi('Melhor volta', formatLap(summary.best))}
      ${kpi('Média', formatLap(summary.average))}
      ${kpi('Voltas válidas', count(summary.validRuns))}
      ${kpi('Consistência', Number.isFinite(summary.consistencyMs) ? `+${decimal(summary.consistencyMs / 1000, 3)} s` : '—', 'média − melhor volta')}
      ${kpi('Dif. para o líder', formatGap(summary.gapMs))}
    </dl>`;
  }

  const form = summary.form.length
    ? summary.form.map((r) => `<span class="form form-${esc(r)}" title="${esc(RESULT_LABELS[r])}">${esc(r)}</span>`).join('')
    : '—';
  const results = summary.results.length
    ? summary.results
        .map(
          (r) => `
        <tr>
          <td>${esc(roundLabel(r.round))}</td><td>${esc(r.opponent)}</td>
          <td class="num">${esc(count(r.scoreFor))} × ${esc(count(r.scoreAgainst))}</td>
          <td><span class="form form-${esc(r.result ?? 'none')}">${esc(r.result ?? '—')}</span></td>
        </tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="empty">Nenhuma partida registrada.</td></tr>';

  return `${header}
    <dl class="kpis">
      ${kpi('Pontos', count(summary.points), `${decimal(summary.pointsPerGame)} por jogo`)}
      ${kpi('Aproveitamento', percent(summary.winRate), `${summary.wins}V ${summary.draws}E ${summary.losses}D`)}
      ${kpi('Rounds', `${summary.roundsFor} × ${summary.roundsAgainst}`, 'pró × contra')}
    </dl>
    <p class="form-line"><span class="muted">Últimos jogos:</span> ${form}</p>
    <table class="results">
      <caption class="visually-hidden">Partidas de ${esc(summary.robot)}</caption>
      <thead><tr><th scope="col">Fase</th><th scope="col">Adversário</th><th scope="col" class="num">Placar</th><th scope="col">Resultado</th></tr></thead>
      <tbody>${results}</tbody>
    </table>`;
}
