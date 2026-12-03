import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDirectory, resolveDirectory, validateDirectory } from '../src/directory.mjs';

test('the checked-in data is valid', async () => {
  const { errors } = validateDirectory(await loadDirectory());
  assert.deepEqual(errors, []);
});

test('every listing is either linked or flagged as a gap', async () => {
  const source = await loadDirectory();
  const { warnings } = validateDirectory(source);
  const unlinked = source.entries.filter((e) => e.url === null).map((e) => `entry ${e.id}: no link yet`);
  assert.deepEqual(warnings, unlinked);
});

function sample() {
  return {
    platforms: [{ id: 'p', name: 'P', kind: 'platform', url: 'https://p.example/', search: ['selfie'], gallery: 'open', turnaround: '1 day' }],
    spots: [{ id: 'a', name: 'A', center: { lat: -22.9, lng: -43.2 }, nearby: [] }],
    entries: [{ id: 'e', name: 'E', platform: 'p', url: 'https://p.example/e', spots: ['a'], schedule: [], verified: '2026-12-01' }],
  };
}

test('validation catches broken references and bad values', () => {
  const data = sample();
  data.entries.push({ ...data.entries[0] });
  data.entries[0].platform = 'missing';
  data.entries[0].spots = ['nowhere'];
  data.entries[0].schedule = [{ days: ['saturday'], from: '09:00', to: '07:00' }];
  data.entries[0].url = 'http://insecure.example';
  data.spots[0].nearby = ['a'];

  const messages = validateDirectory(data).errors.join('\n');
  for (const expected of [
    'entry e: duplicate id',
    'entry e: unknown platform missing',
    'entry e: unknown spot nowhere',
    'days must list values',
    'from must be before to',
    'url must be https or null',
    'spot a: cannot be nearby itself',
  ]) {
    assert.ok(messages.includes(expected), `expected "${expected}" in:\n${messages}`);
  }
});

test('resolveDirectory fills platform defaults and counts listings per spot', () => {
  const data = sample();
  data.entries.push({ ...data.entries[0], id: 'own', gallery: 'selfie-only' });
  const dir = resolveDirectory(data, { generated: '2026-12-03' });
  assert.equal(dir.entries[0].platformName, 'P');
  assert.deepEqual(dir.entries[0].search, ['selfie']);
  assert.equal(dir.entries[0].gallery, 'open');
  assert.equal(dir.entries[1].gallery, 'selfie-only', 'an entry can override its platform');
  assert.equal(dir.spots[0].entryCount, 2);
  assert.equal(dir.generated, '2026-12-03');
});
