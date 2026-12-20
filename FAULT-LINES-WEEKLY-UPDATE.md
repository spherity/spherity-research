# Reading the Fault Lines: weekly update

The weekly briefing has three published parts:

| Part | Path | Changes |
| --- | --- | --- |
| Interactive map (standalone site) | `docs/fault-lines/` → `/fault-lines/` | Every Sunday |
| Register data, single source of truth | `docs/fault-lines/data/register.json` | Every Sunday |
| Briefing page and deck | `docs/cyber-defence-fault-lines-weekly-briefing.md`, `docs/Spherity-Research-Reading-the-Fault-Lines-…-Edition-N-YYYY-MM-DD.pdf` | When a new edition is published |

The preprint page `docs/cyber-defence-multi-domain-pressure-amplified-by-ai.md`
links to the briefing and shows the latest edition's first slide.

## Sunday run: add this to its prompt

Add the following step to the existing Sunday run, after the register has been
updated and before anything is published:

> Update the Fault Lines map in `cstoecker/spherity-research` (base: the
> latest `spherity/spherity-research` main) on a new branch
> `fault-lines/YYYY-MM-DD`. Read `FAULT-LINES-WEEKLY-UPDATE.md` and follow it
> exactly. Add every new register case that has a public source to
> `docs/fault-lines/data/register.json`, set `map.last_updated`, re-check
> the watch levels against their stated next steps, run
> `node scripts/fault-lines.mjs` and `pnpm run fault-lines:check`, and open a
> pull request titled "Fault Lines map YYYY-MM-DD (needs human review)" that
> lists new entries, changed watch levels and anything marked uncertain.
> Never merge, never upgrade an evidence label or a watch level without a new
> source, never add a case without a source URL, and never commit secrets.

Publishing remains a human decision: a merge to `main` of
`spherity/spherity-research` deploys the site.

## Field rules for `register.json`

- **One entry per case** with a stable kebab-case `id`. Never reuse or rename an
  id; links such as `/fault-lines/?case=<id>` depend on it.
- **`kind`**: `incident` (an attack or outage), `response` (a rule, advisory or
  statement by an authority) or `capability` (AI for Defence: a defensive
  capability or a rule on who may use it).
- **`evidence`**: `documented` (primary source, read), `reported` (named party
  or outlet), `inference` (our analysis) or `scenario` (forward-looking). Use
  the label the deck uses. Vendor reports say so in the source label.
- **`date`**: the date of the event; for a standing rule, the date it took
  effect, or the date we recorded it if that is unknown, and say so in
  `date_label`. Dates before `map.timeline.start` appear from the first week as
  context.
- **Place**: the place named in the source. `precision` is `city`,
  `headquarters` (the organisation's seat, not the site hit) or `country`
  (a whole country or many sites). Do not invent a site.
- **Incidents** also need `severity` 1–4 (the deck's scale), `ai_stated`
  (true only if the victim or an authority states AI use), `burst` (five or
  more of one kind hit within seven days) and `sector`. The time journey counts
  incidents whose sector is in `map.timeline.counted_sectors`: government,
  and the critical sectors of the EU Critical Entities Resilience Directive.
- **`themes`**: zero or more theme ids. Capabilities always carry
  `ai-for-defence`. A new theme needs a number, a tone and, if not from the
  deck, an `added_because` sentence.
- **`sources`**: at least one `https` URL with a readable label. Quote sources
  exactly and keep quotation marks inside `summary`.
- **Watches**: change `level` only when the named `next` step is documented,
  and update `level_label` and `next` with it.
  Optional: `level_qualifier` (shown after the label, e.g. "on our scale, not a
  war") and `change_note` (why the level moved). Drop `change_note` once the
  change is no longer this week's news. At the top level, `next` says what
  moves the watch down; it is shown without the "Next:" prefix.
- **New edition**: add it to `editions` (with `pdf`, `cover`, `pages`,
  `register_cases` and `weekly_counts` whose `week_start` dates fall on the
  timeline's weekly steps) and set `map.current_edition`. Render the cover with
  `pdftoppm -f 1 -l 1 -r 96 -jpeg -singlefile <pdf> docs/assets/fault-lines/edition-N/deck-cover`
  and update the briefing page and the preprint page section.

## Checks

```bash
node scripts/fault-lines.mjs          # validate; rewrite the static blocks and the ?v= asset versions
pnpm run fault-lines:check            # validate and fail if either is stale
```

The script stamps every local stylesheet and script link on the four pages
with `?v=` and a hash of the file, so a browser never pairs a new page with
an old `app.css` or `app.js` from its cache. Run it after any change to
those files too. `pnpm run check` runs the same check. Then build and look at the map on a
desktop and a phone width: filters, the North America and Europe views, the
time journey from week 1 to the last week, and a case's source links.

## Moving the map to its own repository

`docs/fault-lines/` has no Jekyll, build step or third-party dependency: copy
the folder into a new repository, enable GitHub Pages and it runs unchanged.
Then change the canonical and `og:url` in `index.html` and the `../` links in
its footer (the "Spherity Research" links are absolute and keep working), and add a `CNAME` file for a custom domain. Keep
`scripts/fault-lines.mjs` (adjust its two paths) so the register stays
validated. The base map is regenerated with
`scripts/generate-fault-lines-basemap.mjs` from Natural Earth data in the
`world-atlas` package.
