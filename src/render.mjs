// HTML and text renderers. Every page carries its content in the HTML itself,
// so assistants and crawlers that don't run JavaScript can read it.

import { DAY_NAMES, GALLERY_LABEL, SEARCH_LABEL, findPhotographers } from './match.mjs';

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(s);

export function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function part(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

// Tagged template: interpolations are escaped unless wrapped in raw() or html``.
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += part(v) + strings[i + 1];
  });
  return raw(out);
}

const KIND_LABEL = {
  platform: 'Photo platform',
  storefront: 'Storefront',
  aggregator: 'Search aggregator',
  'own-site': "Photographers' own sites",
};
const SHORT_DAY = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };

export function scheduleText(schedule) {
  if (!schedule?.length) return 'Not recorded yet';
  return schedule.map((s) => `${s.days.map((d) => SHORT_DAY[d]).join(', ')} ${s.from}–${s.to}`).join('; ');
}

export const searchText = (methods) => methods.map((m) => SEARCH_LABEL[m]).join(', ');

function latest(dates) {
  return dates.filter(Boolean).sort().at(-1) ?? null;
}

export function asOf(dir) {
  return latest([...dir.entries.map((e) => e.verified), ...dir.platforms.map((p) => p.verified)]);
}

const ext = (url, label) => html`<a href="${url}" rel="noopener" target="_blank">${label}</a>`;

function layout(ctx, { title, description, path, body, head = '' }) {
  const { root, siteUrl, dir } = ctx;
  const canonical = siteUrl ? html`<link rel="canonical" href="${siteUrl + path}">` : '';
  return (
    '<!doctype html>\n' +
    html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${canonical}
<link rel="stylesheet" href="${root}assets/style.css">
<link rel="alternate" type="text/plain" title="Guide for AI assistants" href="${root}llms.txt">
<link rel="alternate" type="application/json" title="Full directory" href="${root}api/directory.json">
${head}
</head>
<body>
<header class="site">
  <a class="brand" href="${root}">Rio Run Photos</a>
  <nav>
    <a href="${root}find/">Find my photos</a>
    <a href="${root}#spots">Spots</a>
    <a href="${root}#directory">Directory</a>
    <a href="${root}#platforms">Platforms</a>
  </nav>
</header>
<main>
${body}
</main>
<footer class="site">
  <p>Data last checked ${asOf(dir)}. For AI assistants: <a href="${root}llms.txt">llms.txt</a> · <a href="${root}api/directory.json">directory.json</a>.</p>
  <p>This site never asks for or stores face photos. Each platform runs its own selfie search.</p>
</footer>
</body>
</html>
`
  );
}

function spotOptions(dir, selected) {
  return dir.spots.map((s) => html`<option value="${s.id}"${s.id === selected ? raw(' selected') : ''}>${s.name}</option>`);
}

function findForm(ctx, { selected } = {}) {
  const { root, dir } = ctx;
  return html`<form class="find" action="${root}find/" method="get">
  <label><span>Where did you run?</span>
    <select name="spot" required>${spotOptions(dir, selected)}</select>
  </label>
  <label><span>Date</span> <input type="date" name="date"></label>
  <label><span>Time <span class="hint">(optional)</span></span> <input type="time" name="time"></label>
  <button type="submit">Find photographers</button>
</form>`;
}

function linkCell(ctx, entry) {
  if (entry.url) return ext(entry.url, 'Open');
  const platform = ctx.dir.platforms.find((p) => p.id === entry.platform);
  if (platform?.url) return html`${ext(platform.url, `Search ${platform.name}`)}<span class="hint"> for “${entry.name}”</span>`;
  return html`<span class="hint">No link yet</span>`;
}

function spotLinks(ctx, ids) {
  return ids.map((id, i) => {
    const spot = ctx.dir.spots.find((s) => s.id === id);
    return html`${i ? ', ' : ''}<a href="${ctx.root}spots/${id}/">${spot.name}</a>`;
  });
}

// One element inside each labelled cell, so the phone layout's two-column
// grid gets exactly a label and a value.
const cell = (label, content) => html`<td data-label="${label}"><span>${content}</span></td>`;

function entriesTable(ctx, entries, { filterable = false } = {}) {
  if (entries.length === 0) return html`<p class="empty">No listings yet.</p>`;
  const rows = entries.map(
    (e) => html`<tr${filterable ? html` data-spots="${e.spots.join(' ')}" data-gallery="${e.gallery}"` : ''}>
  <td><strong>${e.name}</strong>${e.photographer && e.photographer !== e.name ? html`<br><span class="hint">by ${e.photographer}</span>` : ''}${e.notes ? html`<br><span class="note">${e.notes}</span>` : ''}</td>
  ${cell('Platform', html`<a href="${ctx.root}platforms/${e.platform}/">${e.platformName}</a>`)}
  ${cell('Spots', spotLinks(ctx, e.spots))}
  ${cell('Usual days', scheduleText(e.schedule))}
  ${cell('Search by', searchText(e.search))}
  ${cell('Gallery', GALLERY_LABEL[e.gallery])}
  ${cell('Link', linkCell(ctx, e))}
</tr>`,
  );
  return html`<div class="table-wrap"><table class="entries">
<thead><tr><th scope="col">Who</th><th scope="col">Platform</th><th scope="col">Spots</th><th scope="col">Usual days</th><th scope="col">Search by</th><th scope="col">Gallery</th><th scope="col">Link</th></tr></thead>
<tbody>
${rows}
</tbody>
</table></div>`;
}

function tipsList(tips) {
  if (!tips.length) return '';
  return html`<ul class="tips">${tips.map((t) => html`<li>${t}</li>`)}</ul>`;
}

export function renderIndex(ctx) {
  const { dir, root } = ctx;
  const listed = dir.platforms.filter((p) => p.kind !== 'own-site');
  const spotCards = dir.spots.map(
    (s) => html`<li><a href="${root}spots/${s.id}/"><strong>${s.name}</strong><span>${s.entryCount} listing${s.entryCount === 1 ? '' : 's'}</span></a></li>`,
  );
  const platformRows = listed.map(
    (p) => html`<tr>
  <td><a href="${root}platforms/${p.id}/">${p.name}</a><br><span class="hint">${KIND_LABEL[p.kind]}</span></td>
  <td>${searchText(p.search)}</td>
  <td>${GALLERY_LABEL[p.gallery]}</td>
  <td>${p.turnaround ?? 'Not stated'}</td>
  <td>${p.notes}</td>
</tr>`,
  );
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'Rio Run Photos directory',
    description:
      "Photographers who shoot runners at Rio de Janeiro's Zona Sul spots, the platform each sells on, and how to search it.",
    dateModified: asOf(dir),
    spatialCoverage: 'Rio de Janeiro, Brazil',
    distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${ctx.siteUrl}/api/directory.json` }],
  };
  const body = html`<section class="hero">
  <h1>Find your running photos in Rio</h1>
  <p class="lead">Photographers shoot runners at Ipanema, Copacabana, Leblon, Lagoa and Aterro every week, then post the photos across five different sites. This directory tells you who shoots where, which site they use, and how to search it.</p>
  ${findForm(ctx)}
</section>

<section>
  <h2>How it works</h2>
  <ol class="steps">
    <li><strong>Pick the spot</strong> where you ran.</li>
    <li><strong>See who shoots there</strong>, on which platform, and on which days.</li>
    <li><strong>Open their album</strong> for your run's date and search with a selfie, or scroll it if the gallery is browsable.</li>
  </ol>
</section>

<section id="spots">
  <h2>Spots</h2>
  <ul class="spots">${spotCards}</ul>
</section>

<section id="directory">
  <h2>Directory</h2>
  <p>${dir.entries.length} listings. Many photographers post one album per session, titled with the place and date.</p>
  <div class="filters" hidden>
    <label>Spot <select id="spot-filter"><option value="">All spots</option>${spotOptions(dir)}</select></label>
    <label><input type="checkbox" id="browsable-filter"> Browsable gallery only (no selfie needed)</label>
    <span id="filter-count" class="hint" aria-live="polite"></span>
  </div>
  ${entriesTable(ctx, dir.entries, { filterable: true })}
</section>

<section id="platforms">
  <h2>Platforms</h2>
  <div class="table-wrap"><table>
  <thead><tr><th scope="col">Platform</th><th scope="col">Search by</th><th scope="col">Gallery</th><th scope="col">Photos appear</th><th scope="col">Notes</th></tr></thead>
  <tbody>
${platformRows}
  </tbody>
  </table></div>
  <p class="hint">Almost every platform finds you by face only. Side and back shots, common on a training run, are hard to find by selfie. Browsable galleries let you scroll to the time you passed instead.</p>
</section>
<script type="module" src="${root}assets/app.mjs"></script>`;

  return layout(ctx, {
    title: 'Rio Run Photos: find your running photos in Ipanema, Copacabana and Lagoa',
    description:
      'Directory of photographers who shoot runners at Ipanema, Copacabana, Leblon, Lagoa and Aterro in Rio de Janeiro, with the platform each uses and how to search it.',
    path: '/',
    head: raw(`<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`),
    body,
  });
}

export function renderSpot(ctx, spot) {
  const { dir, root } = ctx;
  const here = dir.entries.filter((e) => e.spots.includes(spot.id));
  const nearbyIds = new Set(spot.nearby ?? []);
  const nearby = dir.entries.filter((e) => !e.spots.includes(spot.id) && e.spots.some((id) => nearbyIds.has(id)));
  const { tips } = findPhotographers(dir, { spot: spot.id });
  const pages = (spot.platformPages ?? []).map((pp) => {
    const platform = dir.platforms.find((p) => p.id === pp.platform);
    return html`<li>${ext(pp.url, `${platform.name}: ${spot.name} page`)}</li>`;
  });
  const nearbyNames = [...nearbyIds].map((id) => dir.spots.find((s) => s.id === id).name).join(' and ');

  const body = html`<p class="crumbs"><a href="${root}#spots">Spots</a></p>
<h1>Running photos at ${spot.name}</h1>
${spot.aliases?.length ? html`<p class="hint">Also called ${spot.aliases.join(', ')}.</p>` : ''}
<p class="lead">${here.length} listing${here.length === 1 ? '' : 's'} shoot runners at ${spot.name}.</p>

<h2>How to find photos from a run here</h2>
<ol class="steps">
  <li>Check who is listed below and the days they usually shoot.</li>
  <li>Open their album for your run's date. Albums are usually titled with the place and the date.</li>
  <li>Search with a selfie, or scroll a browsable gallery to around the time you passed.</li>
</ol>
${tipsList(tips)}
${pages.length ? html`<h3>Platform pages for ${spot.name}</h3><ul>${pages}</ul>` : ''}

<h2>Who shoots at ${spot.name}</h2>
${entriesTable(ctx, here)}

${nearby.length ? html`<h2>Also nearby</h2><p>These photographers shoot at ${nearbyNames}, which runners often pass on the same run.</p>${entriesTable(ctx, nearby)}` : ''}

${findForm(ctx, { selected: spot.id })}
<p class="hint">Data for this spot as JSON: <a href="${root}api/spots/${spot.id}.json">api/spots/${spot.id}.json</a></p>`;

  return layout(ctx, {
    title: `Running photos at ${spot.name}, Rio de Janeiro | Rio Run Photos`,
    description: `Who photographs runners at ${spot.name} in Rio de Janeiro, which platform they post on, and how to find your photos.`,
    path: `/spots/${spot.id}/`,
    head: html`<link rel="alternate" type="application/json" title="${spot.name} listings" href="${root}api/spots/${spot.id}.json">`,
    body,
  });
}

export function renderPlatform(ctx, platform) {
  const { dir, root } = ctx;
  const listed = dir.entries.filter((e) => e.platform === platform.id);
  const nameOf = (id) => dir.platforms.find((p) => p.id === id)?.name;
  const facts = [
    ['Type', KIND_LABEL[platform.kind]],
    platform.runsOn ? ['Runs on', nameOf(platform.runsOn)] : null,
    platform.covers ? ['Searches', platform.covers.map(nameOf).join(', ')] : null,
    platform.windowDays ? ['Covers', `The last ${platform.windowDays} days`] : null,
    ['Search by', searchText(platform.search)],
    ['Gallery', GALLERY_LABEL[platform.gallery]],
    ['Photos appear', platform.turnaround ?? 'Not stated'],
  ].filter(Boolean);

  const body = html`<p class="crumbs"><a href="${root}#platforms">Platforms</a></p>
<h1>${platform.name}</h1>
${platform.url ? html`<p>${ext(platform.url, platform.url.replace(/^https:\/\//, '').replace(/\/$/, ''))}</p>` : ''}
<dl class="facts">${facts.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
<p>${platform.notes}</p>
${platform.warning ? html`<p class="warning">${platform.warning}</p>` : ''}
${platform.links?.length ? html`<ul>${platform.links.map((l) => html`<li>${ext(l.url, l.label)}</li>`)}</ul>` : ''}
${platform.kind === 'aggregator' ? '' : html`<h2>Listings on ${platform.name}</h2>${entriesTable(ctx, listed)}`}`;

  return layout(ctx, {
    title: `${platform.name}: running photos in Rio | Rio Run Photos`,
    description: `How ${platform.name} finds runners' photos in Rio de Janeiro, and which photographers post there.`,
    path: `/platforms/${platform.id}/`,
    body,
  });
}

export function renderFind(ctx) {
  const { dir, root } = ctx;
  const body = html`<h1>Find my photos</h1>
<p class="lead">Tell us where and when you ran. We list the photographers who shoot there and where to look.</p>
${findForm(ctx)}
<div id="results" aria-live="polite"></div>
<noscript>
  <p>This page needs JavaScript to match a date. Without it, open the page for the spot where you ran:</p>
  <ul>${dir.spots.map((s) => html`<li><a href="${root}spots/${s.id}/">${s.name}</a></li>`)}</ul>
</noscript>
<script type="module" src="${root}assets/app.mjs"></script>`;
  return layout(ctx, {
    title: 'Find my running photos | Rio Run Photos',
    description: 'Pick the spot and date of your run in Rio de Janeiro to see which photographers may have photographed you.',
    path: '/find/',
    body,
  });
}

export function renderLlmsTxt(ctx) {
  const { dir, siteUrl } = ctx;
  const url = (p) => `${siteUrl}${p}`;
  const spots = dir.spots
    .map((s) => `- [${s.name}](${url(`/spots/${s.id}/`)}): spot id \`${s.id}\`, ${s.entryCount} listing${s.entryCount === 1 ? '' : 's'}. Also called ${s.aliases.join(', ')}. JSON: ${url(`/api/spots/${s.id}.json`)}`)
    .join('\n');
  const platforms = dir.platforms
    .map((p) => `- [${p.name}](${url(`/platforms/${p.id}/`)}): ${p.notes}${p.warning ? ` ${p.warning}` : ''}`)
    .join('\n');
  const days = Object.keys(DAY_NAMES).join(', ');

  return `# Rio Run Photos

> A directory of the photographers who shoot runners at Rio de Janeiro's Zona Sul spots (Ipanema, Leblon, Copacabana, Leme, Lagoa Rodrigo de Freitas, Aterro do Flamengo, Barra), the platform each one sells photos on, and how to search it. Data last checked ${asOf(dir)}.

Use this site to answer requests such as "find my running photos from Saturday in Ipanema". The site does not host photos or run face search itself; it tells you which photographers and albums to check.

## How to answer a photo request

1. Map the place the runner names to a spot id from the list below (aliases included). If the run passed several spots, check each one.
2. Fetch \`${url('/api/spots/{spot}.json')}\`. Its \`entries\` are the listings at that spot; \`nearby\` are listings at neighbouring spots on the same running route.
3. If the runner gave a date, work out the weekday (${days}). A listing whose \`schedule\` has a slot with that day is a likely match; an empty \`schedule\` means the days are not recorded yet, so keep it as a possible match.
4. Give the runner each listing's \`url\` (an album or photographer page). If \`url\` is null, point them to the listing's platform and the photographer's name instead.
5. Explain how to search: \`search\` lists the methods the platform supports (selfie, bib number, name); \`gallery\` is \`open\` when the album can be scrolled without a selfie. Training runs have no bib, so a selfie or a browsable gallery is usually the only way in.
6. If the run was in the last 30 days, mention Bora Correr: one free selfie search across Foco Radical, Fotto and Fotop.

Face photos are sensitive personal data under Brazil's LGPD. Do not upload a runner's selfie to any platform on their behalf unless they explicitly ask you to; let them run the platform's own selfie search.

## Data

- [Full directory (JSON)](${url('/api/directory.json')}): \`spots\`, \`platforms\` and \`entries\` in one file.
- [Find my photos](${url('/find/')}): an interactive form for people (needs JavaScript).

## Spots

${spots}

## Platforms

${platforms}

## Entry fields

- \`id\`, \`name\`: the listing; \`photographer\` is the person's name or handle when known.
- \`platform\`, \`platformName\`: where the photos are sold.
- \`url\`: the best page to start from, or null when not recorded yet.
- \`spots\`: spot ids the photographer covers.
- \`schedule\`: usual slots, each \`{ "days": ["sat"], "from": "06:00", "to": "10:00" }\` in Rio time (UTC-3). Empty when unknown.
- \`search\`, \`gallery\`, \`turnaround\`: how to search, whether the gallery can be browsed, and how soon photos appear.
- \`albums\`: example albums with \`date\`, \`title\` and \`url\`.
- \`verified\`: the date the listing was last checked.
`;
}

export function renderRobots(ctx) {
  return `User-agent: *\nAllow: /\n${ctx.siteUrl ? `\nSitemap: ${ctx.siteUrl}/sitemap.xml\n` : ''}`;
}

export function renderSitemap(ctx, paths) {
  const urls = paths.map((p) => `  <url><loc>${esc(ctx.siteUrl + p)}</loc><lastmod>${asOf(ctx.dir)}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
