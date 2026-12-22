// Consistency checks for the demo data, so the offline demo never shows a broken screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const load = (file) => JSON.parse(readFileSync(new URL(`../data/demo/${file}`, import.meta.url), 'utf8'));

const event = load('event.json');
const events = load('events.json');
const categories = load('categories.json');

test('the event listed in events.json is the one in event.json', () => {
  assert.ok(Array.isArray(events) && events.length > 0);
  assert.ok(events.some((e) => e.id === event.id));
  assert.match(event.start_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(event.end_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(event.start_date <= event.end_date);
});

test('every event category is known and uses a supported mode', () => {
  const known = new Map(categories.map((c) => [c.code, c]));
  for (const [code, info] of Object.entries(event.categories)) {
    assert.ok(known.has(code), `unknown category ${code}`);
    assert.ok(['tempo', 'partidas'].includes(info.mode), `${code}: mode ${info.mode}`);
    assert.equal(known.get(code).mode, info.mode);
  }
});

for (const [code, info] of Object.entries(event.categories)) {
  test(`ranking for ${code} is complete and ordered`, () => {
    const ranking = load(`ranking-${code}.json`);
    assert.equal(ranking.category.code, code);
    assert.equal(ranking.event.id, event.id);
    const positions = ranking.ranking.map((r) => r.position);
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    for (const row of ranking.ranking) {
      assert.ok(row.robot && row.team, 'robot and team are required');
      if (info.mode === 'tempo') {
        assert.ok(row.best_ms == null || row.best_ms <= row.average_ms, `${row.robot}: best lap above average`);
      } else {
        assert.equal(row.points, row.wins * 3 + row.draws, `${row.robot}: points`);
        assert.equal(row.played, row.wins + row.draws + row.losses, `${row.robot}: games played`);
        assert.equal(row.round_diff, row.rounds_for - row.rounds_against, `${row.robot}: round difference`);
      }
    }
  });

  if (info.mode === 'partidas') {
    test(`matches for ${code} reference robots from the ranking`, () => {
      const robots = new Set(load(`ranking-${code}.json`).ranking.map((r) => r.robot));
      for (const m of load(`matches-${code}.json`)) {
        assert.equal(m.category, code);
        assert.ok(robots.has(m.robot_a_name), m.robot_a_name);
        assert.ok(robots.has(m.robot_b_name), m.robot_b_name);
        assert.ok(Number.isInteger(m.score_a) && Number.isInteger(m.score_b));
      }
    });
  }
}
