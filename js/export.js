// CSV export of the ranking and matches (pure functions, tested in tests/export.test.mjs).

import { ROUND_LABELS } from './ranking.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * One CSV field. Numbers are written as-is (decimal comma when `decimalComma`), text is
 * quoted when needed and protected against formula injection: spreadsheet apps execute
 * cells starting with = + - @ (or tab/CR), so such text gets a leading apostrophe.
 */
export function csvField(value, { delimiter = ';', decimalComma = true } = {}) {
  if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return '';
  if (typeof value === 'number') return decimalComma ? String(value).replace('.', ',') : String(value);
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /["\n\r]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows (arrays) to CSV text with CRLF line endings, as spreadsheets expect. */
export function toCsv(rows, options = {}) {
  const delimiter = options.delimiter ?? ';';
  return rows.map((row) => row.map((v) => csvField(v, { ...options, delimiter })).join(delimiter)).join('\r\n') + '\r\n';
}

const seconds = (ms) => (finite(ms) ? Math.round(ms) / 1000 : null);

export function rankingCsv(rows, mode, options) {
  if (mode === 'tempo') {
    return toCsv(
      [
        ['Posição', 'Robô', 'Equipe', 'Melhor volta (s)', 'Média (s)', 'Voltas válidas', 'Dif. líder (s)'],
        ...rows.map((r) => [r.position, r.robot, r.team, seconds(r.best_ms), seconds(r.average_ms), r.valid_runs, seconds(r.gap_ms)]),
      ],
      options,
    );
  }
  return toCsv(
    [
      ['Posição', 'Robô', 'Equipe', 'Pontos', 'Jogos', 'Vitórias', 'Empates', 'Derrotas', 'Rounds pró', 'Rounds contra', 'Saldo'],
      ...rows.map((r) => [
        r.position, r.robot, r.team, r.points, r.played, r.wins, r.draws, r.losses, r.rounds_for, r.rounds_against, r.round_diff,
      ]),
    ],
    options,
  );
}

export function matchesCsv(matches, options) {
  return toCsv(
    [
      ['Fase', 'Robô A', 'Placar A', 'Placar B', 'Robô B', 'Data'],
      ...matches.map((m) => [ROUND_LABELS[m.round] ?? m.round, m.robot_a_name, m.score_a, m.score_b, m.robot_b_name, m.played_at ?? '']),
    ],
    options,
  );
}

/** "Copa Sorocaba de Robótica 2026" + "sumo_3kg" + "ranking" -> "copa-sorocaba-de-robotica-2026_sumo_3kg_ranking.csv" */
export function csvFileName(eventName, category, kind) {
  const slug = (text) =>
    String(text ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '-')
      .replace(/^-+|-+$/g, '');
  return [slug(eventName) || 'competicao', slug(category), slug(kind)].filter(Boolean).join('_') + '.csv';
}
