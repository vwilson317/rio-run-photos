import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysBetween, findPhotographers, joinAnd, scheduleFit, weekdayOf } from '../src/match.mjs';

const dir = {
  spots: [
    { id: 'ipanema', name: 'Ipanema', nearby: ['leblon'] },
    { id: 'leblon', name: 'Leblon', nearby: ['ipanema'] },
    { id: 'lagoa', name: 'Lagoa', nearby: [] },
  ],
  platforms: [
    { id: 'p', name: 'PhotoCo', kind: 'platform', warning: 'PhotoCo albums close.' },
    { id: 'q', name: 'Quiet', kind: 'platform' },
    { id: 'agg', name: 'Aggregator', kind: 'aggregator', covers: ['p', 'q'], windowDays: 30 },
  ],
  entries: [
    { id: 'sat', name: 'Saturday Shooter', platform: 'p', spots: ['ipanema'], schedule: [{ days: ['sat'], from: '06:00', to: '09:00' }] },
    { id: 'tbd', name: 'Unknown Days', platform: 'q', spots: ['ipanema'], schedule: [] },
    { id: 'wed', name: 'Wednesday Only', platform: 'q', spots: ['ipanema'], schedule: [{ days: ['wed'], from: '06:00', to: '08:00' }] },
    { id: 'near', name: 'Leblon Person', platform: 'q', spots: ['leblon'], schedule: [] },
    { id: 'far', name: 'Lagoa Person', platform: 'p', spots: ['lagoa'], schedule: [] },
  ],
};

test('weekdayOf ignores the local time zone', () => {
  assert.equal(weekdayOf('2026-11-21'), 'sat');
  assert.equal(weekdayOf('2026-11-22'), 'sun');
  assert.throws(() => weekdayOf('2026-02-30'));
  assert.throws(() => weekdayOf('21/11/2026'));
});

test('daysBetween counts calendar days', () => {
  assert.equal(daysBetween('2026-11-21', '2026-12-03'), 12);
  assert.equal(daysBetween('2026-12-03', '2026-11-21'), -12);
});

test('joinAnd', () => {
  assert.equal(joinAnd([]), '');
  assert.equal(joinAnd(['A']), 'A');
  assert.equal(joinAnd(['A', 'B']), 'A and B');
  assert.equal(joinAnd(['A', 'B', 'C']), 'A, B and C');
});

test('scheduleFit', () => {
  const slots = [{ days: ['sat'], from: '06:00', to: '09:00' }];
  assert.equal(scheduleFit(slots, null), null);
  assert.equal(scheduleFit([], 'sat'), 'unknown');
  assert.equal(scheduleFit(slots, 'sat'), 'match');
  assert.equal(scheduleFit(slots, 'sun'), 'off');
  assert.equal(scheduleFit(slots, 'sat', '09:20'), 'match', 'within the 30 minute margin');
  assert.equal(scheduleFit(slots, 'sat', '10:00'), 'off');
});

test('findPhotographers ranks spot over nearby, then schedule fit', () => {
  const { day, results } = findPhotographers(dir, { spot: 'ipanema', date: '2026-11-21' });
  assert.equal(day, 'sat');
  assert.deepEqual(
    results.map((r) => [r.entry.id, r.where, r.fit]),
    [
      ['sat', 'spot', 'match'],
      ['tbd', 'spot', 'unknown'],
      ['wed', 'spot', 'off'],
      ['near', 'nearby', 'unknown'],
    ],
  );
});

test('findPhotographers without a date leaves fit empty', () => {
  const { results } = findPhotographers(dir, { spot: 'lagoa' });
  assert.deepEqual(results.map((r) => [r.entry.id, r.fit]), [['far', null]]);
});

test('tips depend on how long ago the run was', () => {
  const recent = findPhotographers(dir, { spot: 'ipanema', date: '2026-11-21' }, { today: '2026-12-03' });
  assert.match(recent.tips[0], /12 days ago, so Aggregator's free selfie search across PhotoCo and Quiet still covers it/);
  assert.ok(recent.tips.includes('PhotoCo albums close.'));

  const old = findPhotographers(dir, { spot: 'ipanema', date: '2026-09-01' }, { today: '2026-12-03' });
  assert.match(old.tips[0], /only covers the last 30 days/);

  const future = findPhotographers(dir, { spot: 'ipanema', date: '2026-12-10' }, { today: '2026-12-03' });
  assert.equal(future.tips[0], 'That date is in the future.');
});

test('findPhotographers rejects bad input', () => {
  assert.throws(() => findPhotographers(dir, { spot: 'nowhere' }), /Unknown spot/);
  assert.throws(() => findPhotographers(dir, { spot: 'ipanema', date: 'saturday' }), /YYYY-MM-DD/);
  assert.throws(() => findPhotographers(dir, { spot: 'ipanema', time: '7am' }), /HH:MM/);
});
