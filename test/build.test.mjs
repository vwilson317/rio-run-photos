import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';

let out;
let result;
const read = (rel) => readFile(path.join(out, rel), 'utf8');

before(async () => {
  out = await mkdtemp(path.join(os.tmpdir(), 'rio-run-photos-'));
  result = await build({ outDir: out, siteUrl: 'https://example.test/', today: '2026-12-03' });
});
after(() => rm(out, { recursive: true, force: true }));

test('writes a page per spot and platform, plus the API and llms.txt', () => {
  const { dir, files } = result;
  for (const f of ['index.html', 'find/index.html', 'api/directory.json', 'llms.txt', 'robots.txt', 'sitemap.xml', 'assets/match.mjs', 'assets/app.mjs']) {
    assert.ok(files.includes(f), `missing ${f}`);
  }
  for (const s of dir.spots) {
    assert.ok(files.includes(path.join('spots', s.id, 'index.html')));
    assert.ok(files.includes(`api/spots/${s.id}.json`));
  }
  for (const p of dir.platforms) assert.ok(files.includes(path.join('platforms', p.id, 'index.html')));
});

test('listings are in the HTML itself, readable without JavaScript', async () => {
  const index = await read('index.html');
  for (const e of result.dir.entries) assert.ok(index.includes(`<strong>${e.name}</strong>`), `index lacks ${e.name}`);

  const lagoa = await read('spots/lagoa/index.html');
  assert.match(lagoa, /<h1>Running photos at Lagoa Rodrigo de Freitas<\/h1>/);
  assert.match(lagoa, /augustocbfotografia/);
  assert.match(lagoa, /href="\.\.\/\.\.\/assets\/style\.css"/, 'relative links work under any base path');
});

test('the spot API separates listings at the spot from nearby ones', async () => {
  const ipanema = JSON.parse(await read('api/spots/ipanema.json'));
  assert.equal(ipanema.spot.id, 'ipanema');
  assert.ok(ipanema.entries.every((e) => e.spots.includes('ipanema')));
  assert.ok(ipanema.nearby.length > 0);
  assert.ok(ipanema.nearby.every((e) => !e.spots.includes('ipanema')));
});

test('directory.json round-trips and matches the source counts', async () => {
  const dir = JSON.parse(await read('api/directory.json'));
  assert.equal(dir.version, 1);
  assert.equal(dir.generated, '2026-12-03');
  assert.equal(dir.entries.length, result.dir.entries.length);
  assert.ok(dir.entries.every((e) => e.platformName && Array.isArray(e.search) && e.gallery));
});

test('llms.txt uses absolute links and covers every spot', async () => {
  const llms = await read('llms.txt');
  assert.ok(llms.startsWith('# Rio Run Photos\n\n> '));
  assert.match(llms, /https:\/\/example\.test\/api\/spots\/\{spot\}\.json/);
  for (const s of result.dir.spots) assert.ok(llms.includes(`spot id \`${s.id}\``));
  assert.match(llms, /LGPD/);
});

test('sitemap and robots point at the site URL', async () => {
  assert.match(await read('robots.txt'), /Sitemap: https:\/\/example\.test\/sitemap\.xml/);
  const sitemap = await read('sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/example\.test\/spots\/ipanema\/<\/loc>/);
});

test('without a site URL, no sitemap is written', async () => {
  const bare = await mkdtemp(path.join(os.tmpdir(), 'rio-run-photos-bare-'));
  try {
    const { files } = await build({ outDir: bare, today: '2026-12-03' });
    assert.ok(!files.includes('sitemap.xml'));
  } finally {
    await rm(bare, { recursive: true, force: true });
  }
});
