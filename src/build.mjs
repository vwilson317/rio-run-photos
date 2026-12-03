// Build the static site: HTML pages, JSON API files and llms.txt.

import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadDirectory, resolveDirectory, validateDirectory } from './directory.mjs';
import {
  renderFind,
  renderIndex,
  renderLlmsTxt,
  renderPlatform,
  renderRobots,
  renderSitemap,
  renderSpot,
} from './render.mjs';

const todayIso = () => new Date().toISOString().slice(0, 10);

export async function build({ outDir, siteUrl = '', today = todayIso(), dataDir } = {}) {
  if (!outDir) throw new Error('build() needs an outDir');
  const source = await loadDirectory(dataDir);
  const { errors, warnings } = validateDirectory(source);
  if (errors.length) {
    throw new Error(`Invalid directory data:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  }

  const dir = resolveDirectory(source, { generated: today });
  const base = siteUrl.replace(/\/+$/, '');
  const files = [];
  const pagePaths = [];

  const write = async (rel, content) => {
    const file = path.join(outDir, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, String(content));
    files.push(rel);
  };
  const page = async (urlPath, depth, render) => {
    const root = depth === 0 ? './' : '../'.repeat(depth);
    await write(path.join(urlPath, 'index.html'), render({ dir, root, siteUrl: base }));
    pagePaths.push(`/${urlPath ? `${urlPath}/` : ''}`);
  };

  await rm(outDir, { recursive: true, force: true });

  await page('', 0, (ctx) => renderIndex(ctx));
  await page('find', 1, (ctx) => renderFind(ctx));
  for (const spot of dir.spots) await page(`spots/${spot.id}`, 2, (ctx) => renderSpot(ctx, spot));
  for (const platform of dir.platforms) await page(`platforms/${platform.id}`, 2, (ctx) => renderPlatform(ctx, platform));

  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  await write('api/directory.json', json(dir));
  for (const spot of dir.spots) {
    const nearbyIds = new Set(spot.nearby ?? []);
    await write(
      `api/spots/${spot.id}.json`,
      json({
        spot,
        entries: dir.entries.filter((e) => e.spots.includes(spot.id)),
        nearby: dir.entries.filter((e) => !e.spots.includes(spot.id) && e.spots.some((id) => nearbyIds.has(id))),
        generated: dir.generated,
      }),
    );
  }

  const ctx = { dir, root: '/', siteUrl: base };
  await write('llms.txt', renderLlmsTxt(ctx));
  await write('robots.txt', renderRobots(ctx));
  if (base) await write('sitemap.xml', renderSitemap(ctx, pagePaths));

  await mkdir(path.join(outDir, 'assets'), { recursive: true });
  for (const [from, to] of [
    ['assets/style.css', 'assets/style.css'],
    ['assets/app.mjs', 'assets/app.mjs'],
    ['src/match.mjs', 'assets/match.mjs'],
  ]) {
    await copyFile(path.join(ROOT, from), path.join(outDir, to));
    files.push(to);
  }

  return { dir, files, warnings };
}
