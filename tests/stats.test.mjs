import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  categorySummary,
  filterMatches,
  groupByRound,
  involves,
  pointsTimeline,
  resultFor,
  robotResults,
  robotSummary,
} from '../js/stats.js';

const load = (file) => JSON.parse(readFileSync(new URL(`../data/demo/${file}`, import.meta.url), 'utf8'));
const sumoRanking = load('ranking-sumo_3kg.json').ranking;
const sumoMatches = load('matches-sumo_3kg.json');
const lapRanking = load('ranking-seguidor_de_linha.json').ranking;

const match = (a, b, sa, sb, round = 'classificatoria') => ({
  robot_a_name: a, robot_b_name: b, score_a: sa, score_b: sb, round,
});

test('involves and resultFor work with ids and fall back to names', () => {
  const byId = { robot_a: 'id1', robot_b: 'id2', robot_a_name: 'A', robot_b_name: 'B', score_a: 2, score_b: 1 };
  assert.equal(involves(byId, { robot_id: 'id2', robot: 'whatever' }), true);
  assert.equal(involves(byId, { robot_id: 'id3', robot: 'B' }), false);
  assert.deepEqual(
    { ...resultFor(byId, { robot_id: 'id2' }), playedAt: undefined },
    { round: undefined, opponent: 'A', scoreFor: 1, scoreAgainst: 2, result: 'D', playedAt: undefined },
  );
  const byName = match('A', 'B', 1, 1);
  assert.equal(involves(byName, { robot: 'A' }), true);
  assert.equal(resultFor(byName, { robot: 'B' }).result, 'E');
  assert.equal(resultFor(match('A', 'B', null, 1), { robot: 'A' }).result, null);
});

test('robot summary of the demo leader matches the ranking table', () => {
  const leader = sumoRanking[0];
  const s = robotSummary(leader, sumoMatches, 'partidas');
  assert.equal(s.robot, 'Muralha');
  assert.equal(s.played, leader.played);
  assert.equal(s.wins, leader.wins);
  assert.equal(s.draws, leader.draws);
  assert.equal(s.losses, leader.losses);
  assert.equal(s.roundsFor, leader.rounds_for);
  assert.equal(s.roundsAgainst, leader.rounds_against);
  assert.equal(s.winRate, 0.75);
  assert.equal(s.pointsPerGame, 2.5);
  assert.ok(s.form.length <= 5 && s.form.every((r) => ['V', 'E', 'D'].includes(r)));
});

test('every demo robot summary is consistent with its ranking row', () => {
  for (const row of sumoRanking) {
    const s = robotSummary(row, sumoMatches, 'partidas');
    assert.equal(s.wins * 3 + s.draws, row.points, row.robot);
    assert.equal(s.roundsFor - s.roundsAgainst, row.round_diff, row.robot);
  }
});

test('form keeps the last five results in order', () => {
  const games = ['V', 'D', 'E', 'V', 'V', 'D'].map((r, i) =>
    match('X', `O${i}`, r === 'V' ? 2 : r === 'E' ? 1 : 0, r === 'D' ? 2 : 1 - (r === 'V' ? 1 : 0)),
  );
  const s = robotSummary({ robot: 'X', points: 10, played: 6 }, games, 'partidas');
  assert.deepEqual(s.form, ['D', 'E', 'V', 'V', 'D']);
  assert.equal(robotResults(games, { robot: 'X' }).length, 6);
  assert.equal(robotResults(null, { robot: 'X' }).length, 0);
});

test('time-mode summary: consistency and gap to the leader', () => {
  const s = robotSummary(lapRanking[1], [], 'tempo', lapRanking[0]);
  assert.equal(s.best, 18110);
  assert.equal(s.consistencyMs, 18271 - 18110);
  assert.equal(s.gapMs, 18110 - 17620);
  const noLap = robotSummary({ robot: 'Z', best_ms: null, average_ms: null }, [], 'tempo', lapRanking[0]);
  assert.equal(noLap.consistencyMs, null);
  assert.equal(noLap.gapMs, null);
  assert.equal(noLap.validRuns, 0);
});

test('robot without matches has empty stats instead of NaN', () => {
  const s = robotSummary({ robot: 'Novo', points: 0, played: 0 }, sumoMatches, 'partidas');
  assert.equal(s.played, 0);
  assert.equal(s.winRate, null);
  assert.equal(s.pointsPerGame, null);
  assert.deepEqual(s.form, []);
});

test('category summary for matches', () => {
  const s = categorySummary(sumoRanking, sumoMatches, 'partidas');
  assert.equal(s.robots, 4);
  assert.equal(s.matches, sumoMatches.length);
  assert.equal(s.rounds, sumoMatches.reduce((t, m) => t + m.score_a + m.score_b, 0));
  assert.equal(s.leader, 'Muralha');
  assert.equal(s.bestAttack, 'Muralha');
  assert.equal(s.bestAttackRounds, 7);
  assert.ok(s.drawRate >= 0 && s.drawRate <= 1);
  assert.equal(categorySummary([], [], 'partidas').roundsPerMatch, null);
});

test('category summary for lap times', () => {
  const s = categorySummary(lapRanking, [], 'tempo');
  assert.equal(s.fastestRobot, 'Raio');
  assert.equal(s.fastestMs, 17620);
  const bests = lapRanking.map((r) => r.best_ms).filter(Number.isFinite);
  assert.equal(s.withValidLap, bests.length);
  assert.equal(s.spreadMs, Math.max(...bests) - Math.min(...bests));
  assert.equal(categorySummary([], [], 'tempo').medianBestMs, null);
  assert.equal(categorySummary([{ best_ms: 1000 }, { best_ms: 3000 }], [], 'tempo').medianBestMs, 2000);
});

test('points timeline accumulates 3 per win and 1 per draw', () => {
  const rows = [{ robot: 'A' }, { robot: 'B' }, { robot: 'C' }];
  const games = [match('A', 'B', 2, 0), match('B', 'C', 1, 1), match('C', 'A', 2, 1), match('A', 'X', 2, 0)];
  const t = pointsTimeline(games, rows);
  assert.deepEqual(t.labels, [1, 2, 3, 4]);
  assert.deepEqual(t.series[0], { robot: 'A', values: [0, 3, 3, 3, 6] });
  assert.deepEqual(t.series[1], { robot: 'B', values: [0, 0, 1, 1, 1] });
  assert.deepEqual(t.series[2], { robot: 'C', values: [0, 0, 1, 4, 4] });

  // the final totals agree with the demo ranking
  const demo = pointsTimeline(sumoMatches, sumoRanking);
  for (const s of demo.series) assert.equal(s.values.at(-1), sumoRanking.find((r) => r.robot === s.robot).points);
});

test('matches grouped by round in tournament order', () => {
  const groups = groupByRound([
    match('A', 'B', 1, 0, 'final'),
    match('A', 'C', 1, 0, 'classificatoria'),
    match('B', 'C', 1, 0, 'extra'),
    match('A', 'D', 1, 0, 'semifinal'),
    match('C', 'D', 1, 0, 'classificatoria'),
  ]);
  assert.deepEqual(groups.map((g) => g.round), ['classificatoria', 'semifinal', 'final', 'extra']);
  assert.equal(groups[0].matches.length, 2);
  assert.deepEqual(groupByRound(undefined), []);
});

test('match filters by robot and round', () => {
  const games = [match('A', 'B', 1, 0, 'final'), match('C', 'A', 1, 0, 'semifinal'), match('B', 'C', 1, 0, 'final')];
  assert.equal(filterMatches(games, { robot: 'A' }).length, 2);
  assert.equal(filterMatches(games, { round: 'final' }).length, 2);
  assert.equal(filterMatches(games, { robot: 'A', round: 'final' }).length, 1);
  assert.equal(filterMatches(games).length, 3);
  assert.equal(filterMatches(null, { robot: 'A' }).length, 0);
});
