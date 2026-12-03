// Load, validate and resolve the directory data in data/*.json.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DAYS, isIsoDate, isTime, toMinutes } from './match.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');

export const PLATFORM_KINDS = ['platform', 'storefront', 'aggregator', 'own-site'];
export const SEARCH_METHODS = ['selfie', 'bib', 'name'];
export const GALLERY_ACCESS = ['open', 'selfie-only', 'varies', 'unknown'];

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export async function loadDirectory(dataDir = DATA_DIR) {
  const read = async (name) => JSON.parse(await readFile(path.join(dataDir, `${name}.json`), 'utf8'));
  const [platforms, spots, entries] = await Promise.all([read('platforms'), read('spots'), read('entries')]);
  return { platforms, spots, entries };
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

// Returns { errors, warnings }. Errors stop the build; warnings are gaps in
// the data worth filling (for example an entry with no link yet).
export function validateDirectory({ platforms, spots, entries }) {
  const errors = [];
  const warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);

  const checkIds = (items, label) => {
    const seen = new Set();
    for (const item of items) {
      if (!ID.test(item.id ?? '')) err(`${label} ${JSON.stringify(item.id)}`, 'id must be lowercase words joined by hyphens');
      if (seen.has(item.id)) err(`${label} ${item.id}`, 'duplicate id');
      seen.add(item.id);
      if (!item.name) err(`${label} ${item.id}`, 'missing name');
    }
    return seen;
  };
  const platformIds = checkIds(platforms, 'platform');
  const spotIds = checkIds(spots, 'spot');
  checkIds(entries, 'entry');

  for (const p of platforms) {
    const at = `platform ${p.id}`;
    if (!PLATFORM_KINDS.includes(p.kind)) err(at, `kind must be one of ${PLATFORM_KINDS.join(', ')}`);
    if (p.url !== null && !isHttpsUrl(p.url)) err(at, 'url must be https or null');
    if (!Array.isArray(p.search) || p.search.some((s) => !SEARCH_METHODS.includes(s))) {
      err(at, `search must list methods from ${SEARCH_METHODS.join(', ')}`);
    }
    if (!GALLERY_ACCESS.includes(p.gallery)) err(at, `gallery must be one of ${GALLERY_ACCESS.join(', ')}`);
    if (p.runsOn && !platformIds.has(p.runsOn)) err(at, `runsOn names unknown platform ${p.runsOn}`);
    for (const id of p.covers ?? []) if (!platformIds.has(id)) err(at, `covers names unknown platform ${id}`);
    if (p.kind === 'aggregator' && !Number.isInteger(p.windowDays)) err(at, 'aggregator needs integer windowDays');
    for (const link of p.links ?? []) if (!isHttpsUrl(link.url)) err(at, `link ${link.label} must be https`);
    if (p.verified && !isIsoDate(p.verified)) err(at, 'verified must be YYYY-MM-DD');
  }

  for (const s of spots) {
    const at = `spot ${s.id}`;
    const { lat, lng } = s.center ?? {};
    if (typeof lat !== 'number' || typeof lng !== 'number') err(at, 'center needs numeric lat and lng');
    for (const id of s.nearby ?? []) {
      if (id === s.id) err(at, 'cannot be nearby itself');
      else if (!spotIds.has(id)) err(at, `nearby names unknown spot ${id}`);
    }
    for (const page of s.platformPages ?? []) {
      if (!platformIds.has(page.platform)) err(at, `platformPages names unknown platform ${page.platform}`);
      if (!isHttpsUrl(page.url)) err(at, 'platformPages url must be https');
    }
  }

  for (const e of entries) {
    const at = `entry ${e.id}`;
    const platform = platforms.find((p) => p.id === e.platform);
    if (!platform) err(at, `unknown platform ${e.platform}`);
    else if (platform.kind === 'aggregator') err(at, 'entries cannot sit on an aggregator');
    if (!Array.isArray(e.spots) || e.spots.length === 0) err(at, 'needs at least one spot');
    for (const id of e.spots ?? []) if (!spotIds.has(id)) err(at, `unknown spot ${id}`);
    if (e.url === null) warnings.push(`${at}: no link yet`);
    else if (!isHttpsUrl(e.url)) err(at, 'url must be https or null');
    if (!Array.isArray(e.schedule)) err(at, 'schedule must be an array (empty when unknown)');
    for (const [i, slot] of (e.schedule ?? []).entries()) {
      const where = `${at} schedule[${i}]`;
      if (!Array.isArray(slot.days) || slot.days.length === 0 || slot.days.some((d) => !DAYS.includes(d))) {
        err(where, `days must list values from ${DAYS.join(', ')}`);
      }
      if (!isTime(slot.from) || !isTime(slot.to)) err(where, 'from and to must be HH:MM');
      else if (toMinutes(slot.from) >= toMinutes(slot.to)) err(where, 'from must be before to');
    }
    for (const [i, album] of (e.albums ?? []).entries()) {
      const where = `${at} albums[${i}]`;
      if (album.date !== null && !isIsoDate(album.date)) err(where, 'date must be YYYY-MM-DD or null');
      if (album.url !== null && !isHttpsUrl(album.url)) err(where, 'url must be https or null');
    }
    if (e.search && e.search.some((s) => !SEARCH_METHODS.includes(s))) err(at, 'unknown search method');
    if (e.gallery && !GALLERY_ACCESS.includes(e.gallery)) err(at, 'unknown gallery access');
    if (!isIsoDate(e.verified)) err(at, 'verified must be YYYY-MM-DD');
  }

  return { errors, warnings };
}

// The published shape: each entry gains the platform's search method, gallery
// access and turnaround unless it sets its own, plus the platform's name.
export function resolveDirectory({ platforms, spots, entries }, { generated } = {}) {
  const byId = new Map(platforms.map((p) => [p.id, p]));
  const resolved = entries.map((e) => {
    const p = byId.get(e.platform);
    return {
      ...e,
      platformName: p.name,
      search: e.search ?? p.search,
      gallery: e.gallery ?? p.gallery,
      turnaround: e.turnaround ?? p.turnaround,
    };
  });
  const counts = Object.fromEntries(spots.map((s) => [s.id, resolved.filter((e) => e.spots.includes(s.id)).length]));
  return {
    version: 1,
    generated: generated ?? null,
    spots: spots.map((s) => ({ ...s, entryCount: counts[s.id] })),
    platforms,
    entries: resolved,
  };
}
