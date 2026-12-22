// Pure formatting and calculation helpers (tested in tests/ranking.test.mjs)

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

const hasTime = (value) => value != null && Number.isFinite(value);

/** Gap to the leader: 0 -> "—", 490 -> "+0,490 s", null/NaN -> "—" */
export function formatGap(ms) {
  if (!hasTime(ms) || Math.round(ms) === 0) return '—';
  return `+${decimal(Math.round(ms) / 1000, 3)} s`;
}

/** Signed round difference: 4 -> "+4", -2 -> "−2", missing -> "—" */
export function formatDiff(value) {
  if (!Number.isFinite(value)) return '—';
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}

/**
 * Adds gap_ms (distance to the leader's best lap) to each row.
 * Rows without a valid lap (best_ms null) get gap_ms = null and never become the "leader".
 */
export function withGapToLeader(rows) {
  const times = rows.map((r) => r.best_ms).filter(hasTime);
  const best = times.length ? Math.min(...times) : null;
  return rows.map((r) => ({ ...r, gap_ms: hasTime(r.best_ms) && best !== null ? r.best_ms - best : null }));
}

/** Case- and accent-insensitive: "robo" matches "Robô". */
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

/** Winning side of a match ("a", "b" or null for a draw or an incomplete score). */
export function winnerSide(match) {
  const a = match?.score_a;
  const b = match?.score_b;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return a > b ? 'a' : 'b';
}

/**
 * Robots shown on the podium: everyone in positions 1 to 3, so robots tied for
 * a place all appear (e.g. positions 1, 2, 3, 3 -> four cards).
 */
export function podiumRows(rows) {
  return rows.filter((r) => Number.isInteger(r.position) && r.position >= 1 && r.position <= 3);
}

/**
 * Matches sorted newest first by played_at. Matches with the same (or a missing)
 * timestamp keep the reverse of the API order, which is chronological.
 */
export function newestFirst(matches) {
  const time = (m) => {
    const t = Date.parse(m.played_at ?? '');
    return Number.isNaN(t) ? -Infinity : t;
  };
  return matches
    .map((match, index) => ({ match, index, t: time(match) }))
    .sort((x, y) => (y.t === x.t ? y.index - x.index : y.t > x.t ? 1 : -1))
    .map((x) => x.match);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-11-14" and "2026-11-15" -> "14 a 15/11/2026". Missing or malformed dates -> "". */
export function formatDateRange(start, end) {
  const s = ISO_DATE.exec(start ?? '');
  const e = ISO_DATE.exec(end ?? '') ?? s;
  if (!s) return '';
  const [, sy, sm, sd] = s;
  const [, ey, em, ed] = e;
  if (start === end || s === e) return `${sd}/${sm}/${sy}`;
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

/** Sortable columns per category mode, with the direction a first click uses. */
export const SORT_KEYS = {
  partidas: {
    position: 'asc', robot: 'asc', team: 'asc', points: 'desc', played: 'desc',
    wins: 'desc', draws: 'desc', losses: 'asc', round_diff: 'desc',
  },
  tempo: { position: 'asc', robot: 'asc', team: 'asc', best_ms: 'asc', average_ms: 'asc', valid_runs: 'desc', gap_ms: 'asc' },
};

/**
 * Stable sort by one column. Text compares accent-insensitively in pt-BR order;
 * missing values (null, NaN, "") always go last, whatever the direction.
 */
export function sortRows(rows, key, direction = 'asc') {
  const sign = direction === 'desc' ? -1 : 1;
  const missing = (v) => v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v));
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  return rows
    .map((row, index) => ({ row, index }))
    .sort((x, y) => {
      const a = x.row[key];
      const b = y.row[key];
      if (missing(a) || missing(b)) return missing(a) === missing(b) ? x.index - y.index : missing(a) ? 1 : -1;
      const diff = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
      return diff === 0 ? x.index - y.index : sign * diff;
    })
    .map((x) => x.row);
}

/** Next sort state when a column header is clicked: first click uses the column default, then toggles. */
export function nextSort(current, key, mode) {
  const defaults = SORT_KEYS[mode] ?? {};
  if (!(key in defaults)) return current;
  if (current?.key === key) return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  return { key, direction: defaults[key] };
}

/**
 * Escapes `text` and wraps the parts matching `term` (accent- and case-insensitive)
 * in <mark>. "Faísca" with term "fai" -> "<mark>Faí</mark>sca".
 */
export function highlight(text, term) {
  const original = String(text ?? '');
  const wanted = normalize(term);
  if (!wanted) return escapeHtml(original);

  // Normalized text plus, for each normalized char, the index of the original char it came from
  let folded = '';
  const origin = [];
  [...original].forEach((char, index) => {
    const n = char.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const c of n) {
      folded += c;
      origin.push(index);
    }
  });
  const chars = [...original];
  let html = '';
  let cursor = 0;
  let from = folded.indexOf(wanted);
  while (from !== -1 && wanted.length > 0) {
    const start = origin[from];
    const end = origin[from + wanted.length - 1] + 1;
    if (start >= cursor) {
      html += escapeHtml(chars.slice(cursor, start).join(''));
      html += `<mark>${escapeHtml(chars.slice(start, end).join(''))}</mark>`;
      cursor = end;
    }
    from = folded.indexOf(wanted, from + wanted.length);
  }
  return html + escapeHtml(chars.slice(cursor).join(''));
}
