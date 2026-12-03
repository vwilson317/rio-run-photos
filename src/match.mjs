// Matching logic shared by the build, the browser "find" page and (later) an
// API or MCP server. No imports, no Node APIs: this file is served as-is.

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_NAMES = {
  sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday',
  thu: 'Thursday', fri: 'Friday', sat: 'Saturday',
};

export const SEARCH_LABEL = { selfie: 'Selfie', bib: 'Bib number', name: 'Name' };
export const GALLERY_LABEL = {
  open: 'Browsable',
  'selfie-only': 'Selfie only',
  varies: 'Varies by album',
  unknown: 'Unknown',
};

// Photographers' hours are approximate, so a run this close to a slot counts.
const TIME_MARGIN_MIN = 30;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseIsoDate(iso) {
  const m = ISO_DATE.exec(iso ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date;
}

export function isIsoDate(value) {
  return parseIsoDate(value) !== null;
}

export function isTime(value) {
  return HH_MM.test(value ?? '');
}

export function toMinutes(hhmm) {
  const m = HH_MM.exec(hhmm ?? '');
  if (!m) throw new Error(`Not an HH:MM time: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

// Day of the week for a calendar date, independent of the caller's time zone.
export function weekdayOf(iso) {
  const date = parseIsoDate(iso);
  if (!date) throw new Error(`Not a YYYY-MM-DD date: ${iso}`);
  return DAYS[date.getUTCDay()];
}

// Whole days from `fromIso` to `toIso` (negative when `toIso` is earlier).
export function daysBetween(fromIso, toIso) {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) throw new Error(`Bad dates: ${fromIso}, ${toIso}`);
  return Math.round((b - a) / 86_400_000);
}

// How a photographer's usual schedule fits a run:
//   null      no day given, nothing to compare
//   'unknown' the photographer's schedule isn't recorded yet
//   'match'   they usually shoot that day (and around that time, if given)
//   'off'     their recorded schedule doesn't cover it
export function scheduleFit(schedule, day, time) {
  if (!day) return null;
  if (!schedule || schedule.length === 0) return 'unknown';
  const slots = schedule.filter((slot) => slot.days.includes(day));
  if (slots.length === 0) return 'off';
  if (!time) return 'match';
  const t = toMinutes(time);
  const inSlot = slots.some(
    (slot) => t >= toMinutes(slot.from) - TIME_MARGIN_MIN && t <= toMinutes(slot.to) + TIME_MARGIN_MIN,
  );
  return inSlot ? 'match' : 'off';
}

// "A", "A and B", "A, B and C".
export function joinAnd(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const FIT_RANK = { match: 0, unknown: 1, off: 2 };
const WHERE_RANK = { spot: 0, nearby: 1 };

// Find who may have photographed a run at `spot` on `date` (optional) around
// `time` (optional). `directory` is the resolved directory: the shape of
// api/directory.json. `today` (YYYY-MM-DD) drives date-dependent tips.
export function findPhotographers(directory, { spot: spotId, date, time } = {}, { today } = {}) {
  const spot = directory.spots.find((s) => s.id === spotId);
  if (!spot) throw new Error(`Unknown spot: ${spotId}`);
  if (date && !isIsoDate(date)) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  if (time && !isTime(time)) throw new Error(`Not an HH:MM time: ${time}`);

  const day = date ? weekdayOf(date) : null;
  const nearby = new Set(spot.nearby ?? []);
  const results = [];

  for (const entry of directory.entries) {
    let where = null;
    if (entry.spots.includes(spot.id)) where = 'spot';
    else if (entry.spots.some((id) => nearby.has(id))) where = 'nearby';
    if (!where) continue;
    results.push({ entry, where, fit: scheduleFit(entry.schedule, day, time) });
  }

  results.sort(
    (a, b) =>
      WHERE_RANK[a.where] - WHERE_RANK[b.where] ||
      (FIT_RANK[a.fit] ?? 0) - (FIT_RANK[b.fit] ?? 0) ||
      a.entry.name.localeCompare(b.entry.name),
  );

  return { spot, day, results, tips: buildTips(directory, results, date, today) };
}

function buildTips(directory, results, date, today) {
  const tips = [];
  const age = date && today && isIsoDate(today) ? daysBetween(date, today) : null;

  if (age !== null && age < 0) {
    tips.push('That date is in the future.');
  }

  for (const agg of directory.platforms.filter((p) => p.kind === 'aggregator' && p.windowDays)) {
    const covered = joinAnd(
      (agg.covers ?? []).map((id) => directory.platforms.find((p) => p.id === id)?.name).filter(Boolean),
    );
    if (age === null) {
      tips.push(`${agg.name} runs one free selfie search across ${covered} for the last ${agg.windowDays} days.`);
    } else if (age >= 0 && age <= agg.windowDays) {
      tips.push(
        `This run was ${age === 0 ? 'today' : `${age} day${age === 1 ? '' : 's'} ago`}, so ${agg.name}'s free selfie search across ${covered} still covers it.`,
      );
    } else if (age > agg.windowDays) {
      tips.push(`${agg.name} only covers the last ${agg.windowDays} days, so search each platform directly.`);
    }
  }

  const seen = new Set();
  for (const { entry } of results) {
    const platform = directory.platforms.find((p) => p.id === entry.platform);
    if (platform?.warning && !seen.has(platform.id)) {
      seen.add(platform.id);
      tips.push(platform.warning);
    }
  }
  return tips;
}
