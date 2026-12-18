// Funções puras de formatação e cálculo (testadas em tests/ranking.test.mjs)

export const ROUND_LABELS = {
  classificatoria: 'Classificatória',
  oitavas: 'Oitavas',
  quartas: 'Quartas',
  semifinal: 'Semifinal',
  final: 'Final',
};

const decimal = (value, digits) => value.toFixed(digits).replace('.', ',');

/**
 * 17620 -> "17,620 s"; 62345 -> "1:02,345"
 * Rounds to whole milliseconds first, so 59999.6 becomes "1:00,000" instead of "60,000 s".
 * Robots without a valid run (null/undefined) are shown as "—" instead of "0,000 s".
 */
export function formatLap(ms) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const total = Math.round(ms);
  if (total < 60_000) return `${decimal(total / 1000, 3)} s`;
  const minutes = Math.floor(total / 60_000);
  const seconds = decimal((total % 60_000) / 1000, 3).padStart(6, '0');
  return `${minutes}:${seconds}`;
}

/** Diferença para o líder: 0 -> "—", 490 -> "+0,490 s", null -> "—" */
export function formatGap(ms) {
  if (ms == null) return '—';
  return ms === 0 ? '—' : `+${decimal(ms / 1000, 3)} s`;
}

/** Saldo com sinal: 4 -> "+4", -2 -> "−2" */
export function formatDiff(value) {
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

const hasTime = (value) => value != null && Number.isFinite(value);

/**
 * Acrescenta gap_ms (distância para a melhor volta do líder) em cada linha.
 * Linhas sem volta válida (best_ms nulo) ficam com gap_ms = null e não viram o "líder".
 */
export function withGapToLeader(rows) {
  const times = rows.map((r) => r.best_ms).filter(hasTime);
  const best = times.length ? Math.min(...times) : null;
  return rows.map((r) => ({ ...r, gap_ms: hasTime(r.best_ms) && best !== null ? r.best_ms - best : null }));
}

/** Ignora maiúsculas e acentos: "robo" encontra "Robô". */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function filterRows(rows, term) {
  const wanted = normalize(term);
  if (!wanted) return rows;
  return rows.filter((r) => normalize(r.robot).includes(wanted) || normalize(r.team).includes(wanted));
}

/** Lado vencedor de uma partida ("a", "b" ou null para empate). */
export function winnerSide(match) {
  if (match.score_a === match.score_b) return null;
  return match.score_a > match.score_b ? 'a' : 'b';
}

/** "2026-11-14" e "2026-11-15" -> "14 a 15/11/2026" */
export function formatDateRange(start, end) {
  const [sy, sm, sd] = start.split('-');
  const [ey, em, ed] = end.split('-');
  if (start === end) return `${sd}/${sm}/${sy}`;
  if (sy === ey && sm === em) return `${sd} a ${ed}/${em}/${ey}`;
  if (sy === ey) return `${sd}/${sm} a ${ed}/${em}/${ey}`;
  return `${sd}/${sm}/${sy} a ${ed}/${em}/${ey}`;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}
