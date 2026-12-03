# Rio Run Photos

A directory of the photographers who shoot runners at Rio's Zona Sul spots: Ipanema, Leblon, Copacabana, Leme, Lagoa, Aterro and Barra. For each one it lists the platform they sell on and how to search it. It's built so that people and AI assistants can both use it: every page is plain HTML, the data is public JSON, and `llms.txt` tells an assistant how to answer "find my running photos from Saturday in Ipanema".

This is Phase 1 of the plan in the research doc *Rio run photo finder: research and MVP*. It has no login, stores no photos, and never handles face photos.

## Run it

```sh
npm run build   # writes the site to public/
npm run serve   # previews it at http://localhost:8080/
npm test        # node --test, no dependencies
```

It needs Node 20 or later and has no npm dependencies. Set `SITE_URL` when building to get absolute links in `llms.txt` and a `sitemap.xml`. On Netlify the built-in `URL` variable is used automatically, and `netlify.toml` is already set up.

## What gets built

| Path | For |
| --- | --- |
| `/` | Directory with spot and "browsable gallery" filters, plus a list of platforms |
| `/spots/<id>/` | Who shoots at a spot and nearby, and how to find photos from a run there |
| `/platforms/<id>/` | How a platform searches, plus its listings |
| `/find/?spot=&date=&time=` | Matches a run to photographers (JavaScript) |
| `/api/directory.json` | Everything, with platform defaults filled in |
| `/api/spots/<id>.json` | One spot's listings, plus `nearby` |
| `/llms.txt` | Instructions and field reference for assistants |

## Data

All data lives in `data/`, and the build checks it (unknown ids, bad times, non-https links):

- `platforms.json`: Foco Radical, Fotop, Fotto, Banlek, Foto Run, photographers' own sites, and the Bora Correr aggregator. Each records search methods, gallery access, turnaround and warnings.
- `spots.json`: spot ids, aliases, neighbouring spots, approximate centre coordinates (for the Phase 2 run matching), and per-platform location pages.
- `entries.json`: one listing per photographer, or recurring album series, at a set of spots. `schedule` is a list of `{ "days": ["sat"], "from": "06:00", "to": "10:00" }` slots in Rio time, left empty until known. An entry inherits `search`, `gallery` and `turnaround` from its platform unless it sets its own.

To add a listing, append to `entries.json` and run `npm test`. The build prints the gaps still to fill, such as listings with no link yet.

The matching logic is in `src/match.mjs`. It has no imports, so the find page loads the same file in the browser, and a future API or MCP server can import it too. It ranks listings at the spot before nearby ones, and a matching schedule before an unknown one. It also adds date-based tips, for example that Bora Correr only covers the last 30 days.

## Seed data and gaps

The 10 seed listings come only from what the research docs sourced. The six Banlek photographers (Renan Felix, piresfoto, AV Fotografia, Anderson Vieira, Florencia Urbani, Coelho) have no album link yet, and no listing has a schedule yet. Muse's `vincent.json` / `results.md` hold the album URLs, time windows and prices for 19 Banlek albums. Importing those is the next data step.

## Next

1. Import Muse's album data to fill links, schedules and prices.
2. "Add from a QR card URL": detect the platform from a pasted link.
3. Phase 2: "pick your recent run" via Strava (single-player) or GPX upload, matched by time window and distance to each spot. Strava terms apply: show data only to that user, cache for at most 7 days, no AI step.
4. An MCP server over the same data, so Claude and ChatGPT can query it directly.
