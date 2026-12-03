// Progressive enhancement: directory filters on the home page, and run
// matching on the find page. Every page is readable without this script.

import { DAY_NAMES, GALLERY_LABEL, SEARCH_LABEL, findPhotographers } from './match.mjs';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const pad = (n) => String(n).padStart(2, '0');
function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
}

// --- Home page: filter the directory table -------------------------------

const filters = document.querySelector('.filters');
const table = document.querySelector('#directory table.entries');
if (filters && table) {
  filters.hidden = false;
  const spot = document.getElementById('spot-filter');
  const browsable = document.getElementById('browsable-filter');
  const count = document.getElementById('filter-count');
  const rows = [...table.tBodies[0].rows];
  const apply = () => {
    let shown = 0;
    for (const row of rows) {
      const ok =
        (!spot.value || row.dataset.spots.split(' ').includes(spot.value)) &&
        (!browsable.checked || row.dataset.gallery === 'open');
      row.hidden = !ok;
      if (ok) shown += 1;
    }
    count.textContent = `${shown} of ${rows.length} shown`;
  };
  spot.addEventListener('change', apply);
  browsable.addEventListener('change', apply);
  apply();
}

// --- Find page: match a run to photographers ------------------------------

const resultsBox = document.getElementById('results');
if (resultsBox) {
  const params = new URLSearchParams(location.search);
  const form = document.querySelector('form.find');
  for (const name of ['spot', 'date', 'time']) {
    if (params.get(name)) form.elements[name].value = params.get(name);
  }
  if (params.get('spot')) showResults(params);
}

const FIT_TEXT = {
  match: (day) => `Usually shoots on ${DAY_NAMES[day]}s`,
  unknown: () => 'Shooting days not recorded yet',
  off: (day) => `Not usually out on ${DAY_NAMES[day]}s`,
};

async function showResults(params) {
  resultsBox.replaceChildren(el('p', { class: 'hint' }, 'Loading…'));
  try {
    const response = await fetch(new URL('../api/directory.json', import.meta.url));
    if (!response.ok) throw new Error(`directory.json returned ${response.status}`);
    const dir = await response.json();
    const query = {
      spot: params.get('spot'),
      date: params.get('date') || undefined,
      time: params.get('time') || undefined,
    };
    const { spot, day, results, tips } = findPhotographers(dir, query, { today: localToday() });
    resultsBox.replaceChildren(...renderResults(dir, spot, day, query, results, tips));
  } catch (error) {
    resultsBox.replaceChildren(el('p', { class: 'warning' }, `Something went wrong: ${error.message}`));
  }
}

function renderResults(dir, spot, day, query, results, tips) {
  const when = query.date ? ` on ${formatDate(query.date)}${query.time ? ` around ${query.time}` : ''}` : '';
  const heading = el(
    'h2',
    {},
    results.length
      ? `${results.length} listing${results.length === 1 ? '' : 's'} may have photographed you at ${spot.name}${when}`
      : `No photographers listed at ${spot.name} yet`,
  );
  const cards = results.map(({ entry, where, fit }) => {
    const platform = dir.platforms.find((p) => p.id === entry.platform);
    const otherSpots = entry.spots.filter((id) => id !== spot.id).map((id) => dir.spots.find((s) => s.id === id).name);
    const link = entry.url
      ? el('a', { class: 'button', href: entry.url, target: '_blank', rel: 'noopener' }, 'Open album')
      : platform.url
        ? el('a', { class: 'button secondary', href: platform.url, target: '_blank', rel: 'noopener' }, `Search ${platform.name} for “${entry.name}”`)
        : null;
    return el(
      'li',
      { class: `result fit-${fit ?? 'none'}` },
      el('h3', {}, entry.name, el('span', { class: 'hint' }, ` · ${entry.platformName}`)),
      el(
        'p',
        { class: 'badges' },
        where === 'nearby' ? el('span', { class: 'badge' }, `Nearby: ${otherSpots.join(', ')}`) : null,
        fit ? el('span', { class: `badge ${fit}` }, FIT_TEXT[fit](day)) : null,
        el('span', { class: 'badge' }, `Search by ${entry.search.map((m) => SEARCH_LABEL[m].toLowerCase()).join(', ')}`),
        el('span', { class: 'badge' }, `Gallery: ${GALLERY_LABEL[entry.gallery].toLowerCase()}`),
      ),
      entry.notes ? el('p', { class: 'note' }, entry.notes) : null,
      link,
    );
  });
  return [
    heading,
    tips.length ? el('ul', { class: 'tips' }, tips.map((t) => el('li', {}, t))) : null,
    el('ol', { class: 'results' }, cards),
  ].filter(Boolean);
}
