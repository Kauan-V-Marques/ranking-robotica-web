// Per-robot and per-category statistics derived from the ranking and match list
// (pure functions, tested in tests/stats.test.mjs).

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** Does this match involve the robot? Prefers ids and falls back to the name. */
export function involves(match, robot) {
  if (robot.robot_id != null && (match.robot_a != null || match.robot_b != null)) {
    return match.robot_a === robot.robot_id || match.robot_b === robot.robot_id;
  }
  return match.robot_a_name === robot.robot || match.robot_b_name === robot.robot;
}

/** The match from the robot's point of view: opponent, scores and V/E/D (win/draw/loss). */
export function resultFor(match, robot) {
  const isA = robot.robot_id != null && match.robot_a != null
    ? match.robot_a === robot.robot_id
    : match.robot_a_name === robot.robot;
  const scoreFor = isA ? match.score_a : match.score_b;
  const scoreAgainst = isA ? match.score_b : match.score_a;
  let result = null;
  if (finite(scoreFor) && finite(scoreAgainst)) result = scoreFor > scoreAgainst ? 'V' : scoreFor < scoreAgainst ? 'D' : 'E';
  return {
    round: match.round,
    opponent: isA ? match.robot_b_name : match.robot_a_name,
    scoreFor,
    scoreAgainst,
    result,
    playedAt: match.played_at ?? null,
  };
}

/** The robot's matches in chronological order (the API lists them chronologically). */
export function robotResults(matches, robot) {
  return (Array.isArray(matches) ? matches : []).filter((m) => involves(m, robot)).map((m) => resultFor(m, robot));
}

const ratio = (a, b) => (b > 0 ? a / b : null);

/** Summary shown in the robot detail dialog. */
export function robotSummary(row, matches, mode, leaderRow = null) {
  if (mode === 'tempo') {
    const best = finite(row.best_ms) ? row.best_ms : null;
    const average = finite(row.average_ms) ? row.average_ms : null;
    return {
      mode,
      robot: row.robot,
      team: row.team,
      position: row.position,
      best,
      average,
      validRuns: finite(row.valid_runs) ? row.valid_runs : 0,
      // how much slower the average lap is than the best one: lower = more consistent
      consistencyMs: best !== null && average !== null ? average - best : null,
      gapMs: best !== null && leaderRow && finite(leaderRow.best_ms) ? best - leaderRow.best_ms : null,
    };
  }
  const results = robotResults(matches, row);
  const decided = results.filter((r) => r.result !== null);
  const roundsFor = decided.reduce((s, r) => s + r.scoreFor, 0);
  const roundsAgainst = decided.reduce((s, r) => s + r.scoreAgainst, 0);
  const wins = decided.filter((r) => r.result === 'V').length;
  return {
    mode,
    robot: row.robot,
    team: row.team,
    position: row.position,
    points: finite(row.points) ? row.points : null,
    played: decided.length,
    wins,
    draws: decided.filter((r) => r.result === 'E').length,
    losses: decided.filter((r) => r.result === 'D').length,
    winRate: ratio(wins, decided.length),
    pointsPerGame: finite(row.points) && finite(row.played) ? ratio(row.points, row.played) : null,
    roundsFor,
    roundsAgainst,
    form: decided.slice(-5).map((r) => r.result),
    results,
  };
}

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Headline numbers of a category (KPI cards). */
export function categorySummary(rows, matches, mode) {
  const list = Array.isArray(rows) ? rows : [];
  if (mode === 'tempo') {
    const bests = list.map((r) => r.best_ms).filter(finite);
    const fastest = list.find((r) => finite(r.best_ms) && r.best_ms === Math.min(...bests)) ?? null;
    return {
      mode,
      robots: list.length,
      withValidLap: bests.length,
      fastestMs: fastest ? fastest.best_ms : null,
      fastestRobot: fastest ? fastest.robot : null,
      medianBestMs: median(bests),
      spreadMs: bests.length > 1 ? Math.max(...bests) - Math.min(...bests) : null,
      totalRuns: list.reduce((s, r) => s + (finite(r.valid_runs) ? r.valid_runs : 0), 0),
    };
  }
  const played = (Array.isArray(matches) ? matches : []).filter((m) => finite(m.score_a) && finite(m.score_b));
  const rounds = played.reduce((s, m) => s + m.score_a + m.score_b, 0);
  const draws = played.filter((m) => m.score_a === m.score_b).length;
  const leader = list.find((r) => r.position === 1) ?? null;
  const attack = [...list].filter((r) => finite(r.rounds_for)).sort((a, b) => b.rounds_for - a.rounds_for)[0] ?? null;
  return {
    mode,
    robots: list.length,
    matches: played.length,
    rounds,
    roundsPerMatch: ratio(rounds, played.length),
    drawRate: ratio(draws, played.length),
    leader: leader ? leader.robot : null,
    bestAttack: attack ? attack.robot : null,
    bestAttackRounds: attack ? attack.rounds_for : null,
  };
}

/**
 * Cumulative points of every robot after each match (3 per win, 1 per draw), in the
 * order the matches were played. Robots are listed in ranking order.
 */
export function pointsTimeline(matches, rows) {
  const robots = (Array.isArray(rows) ? rows : []).map((r) => r.robot);
  const totals = new Map(robots.map((name) => [name, 0]));
  const played = (Array.isArray(matches) ? matches : []).filter((m) => finite(m.score_a) && finite(m.score_b));
  const series = robots.map((robot) => ({ robot, values: [0] }));

  for (const m of played) {
    const award = (name, own, other) => {
      if (!totals.has(name)) return;
      totals.set(name, totals.get(name) + (own > other ? 3 : own === other ? 1 : 0));
    };
    award(m.robot_a_name, m.score_a, m.score_b);
    award(m.robot_b_name, m.score_b, m.score_a);
    for (const s of series) s.values.push(totals.get(s.robot));
  }
  return { labels: played.map((_, i) => i + 1), series };
}

/** Matches grouped by round, in the usual tournament order; unknown rounds go last. */
export const ROUND_ORDER = ['classificatoria', 'oitavas', 'quartas', 'semifinal', 'final'];

export function groupByRound(matches) {
  const groups = new Map();
  for (const m of Array.isArray(matches) ? matches : []) {
    const key = m.round ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const rank = (r) => (ROUND_ORDER.includes(r) ? ROUND_ORDER.indexOf(r) : ROUND_ORDER.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || String(a).localeCompare(String(b)))
    .map(([round, list]) => ({ round, matches: list }));
}

/** Filters matches by robot name (either side) and round; empty filters keep everything. */
export function filterMatches(matches, { robot = '', round = '' } = {}) {
  return (Array.isArray(matches) ? matches : []).filter(
    (m) => (!robot || m.robot_a_name === robot || m.robot_b_name === robot) && (!round || m.round === round),
  );
}
