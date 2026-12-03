#!/usr/bin/env node
// Usage: node scripts/build.mjs [outDir]
// SITE_URL (or Netlify's URL) sets absolute links for llms.txt and the sitemap.

import path from 'node:path';
import { build } from '../src/build.mjs';

const outDir = path.resolve(process.argv[2] ?? 'public');
const siteUrl = process.env.SITE_URL ?? process.env.URL ?? '';

try {
  const { dir, files, warnings } = await build({ outDir, siteUrl });
  console.log(
    `Built ${files.length} files into ${path.relative(process.cwd(), outDir) || '.'}: ` +
      `${dir.entries.length} listings, ${dir.spots.length} spots, ${dir.platforms.length} platforms.`,
  );
  if (!siteUrl) console.log('No SITE_URL set: llms.txt uses relative links and no sitemap was written.');
  if (warnings.length) {
    console.log(`\n${warnings.length} data gaps to fill:`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
