# Robotics Ranking Dashboard

![CI](https://github.com/Kauan-V-Marques/ranking-robotica-web/actions/workflows/ci.yml/badge.svg)
![HTML](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?logo=javascript&logoColor=black)

Web dashboard that shows **robotics competition standings**: podium, sortable table, per-robot statistics, charts, match history and CSV export. It works offline as an installable PWA. It consumes the [Robótica API](https://github.com/Kauan-V-Marques/robotica-api-flask) (Flask + MongoDB) and also works on its own with bundled demo data.

**Live demo:** https://kauan-v-marques.github.io/ranking-robotica-web/

> The interface is in Brazilian Portuguese (the audience of the competitions); code, tests and docs are in English. All demo data is fictitious.

![Dashboard showing the 3 kg sumo ranking](docs/screenshot.png)

## Features

- One tab per category, in two formats:
  - **sumo** (`partidas`): points, games, wins, draws, losses and round difference
  - **line follower** (`tempo`): best lap, average, valid runs and gap to the leader
- Podium with the top three; robots tied for a place all get a card
- **Sortable table**: click any column header (stable sort, accent-aware, missing values always last, `aria-sort` for screen readers)
- **Search** by robot or team that ignores accents and case ("faisca" finds "Faísca"), highlights the matches and shows "N of M robots"; press `/` to jump to it and `Esc` to clear it
- **Robot detail dialog**: click a robot to see win rate, points per game, rounds for/against, the last five results (V/E/D) and every match it played; for line followers, best lap, average, consistency (average − best) and gap to the leader
- **Category statistics**: KPI cards (matches, rounds per match, draw rate, best attack; or fastest lap, median, spread) plus dependency-free **SVG charts**: points per robot, points evolution match by match, best lap per robot
- **Match history** grouped by round (qualifying → final) with filters by robot and round
- **CSV export** of the current (filtered and sorted) ranking and of the filtered matches: `;` separator, decimal comma and UTF-8 BOM so Excel in pt-BR opens it correctly, and protection against CSV formula injection
- **Light / dark / automatic theme** toggle, remembered per browser (safe when storage is blocked)
- **Offline support**: a service worker caches the app and demo data (stale-while-revalidate) and the last API responses (network-first), so the last standings stay visible when the venue Wi-Fi drops; an offline notice appears; installable via the web manifest
- Auto-refresh every 15 s when connected to the API (paused while the browser tab is hidden)
- Shareable links that keep category, search and sort (`?categoria=sumo_3kg&busca=delta&ordem=points:desc`)
- Accessibility: skip link, keyboard-accessible tabs (arrow keys, Home/End), table captions, live region announcing updates, native `<dialog>`, visible focus, `prefers-reduced-motion`
- **Cold-start aware**: the first request to a live API retries network and gateway errors for up to 90 s and shows a "waking up the server" notice, so a free-tier server that was asleep (Render) does not look broken
- Defensive against the API: every field (text **and** numbers) is HTML-escaped, requests time out after 10 s, stale responses are discarded and only `http(s)` API addresses are accepted

## Stack

| Area | Tooling |
| --- | --- |
| UI | HTML5, CSS3 (custom properties, grid), vanilla JavaScript ES modules, inline SVG charts, no framework, no build step |
| Data | REST API (Flask + MongoDB) or static JSON demo files |
| Offline | Service worker + web app manifest (PWA) |
| Tests | Node's built-in `node:test`, 106 tests (unit, service worker in a `vm` sandbox, jsdom integration), ~99% line coverage |
| Quality | ESLint (flat config) |
| CI / hosting | GitHub Actions, GitHub Pages |

## Architecture

```mermaid
flowchart LR
    U[Browser] --> A[js/app.js<br/>bootstrap]
    A --> C[js/controller.js<br/>DOM, events, state, URL]
    C --> S[js/source.js<br/>fetch with timeout]
    S -->|"?api=http://..."| API[(Robótica API<br/>Flask + MongoDB)]
    S -->|default| D[(data/demo/*.json)]
    C --> R[js/render.js<br/>HTML templates, escaped]
    C --> CH[js/chart.js<br/>SVG charts]
    C --> ST[js/stats.js<br/>robot and category stats]
    C --> EX[js/export.js<br/>CSV]
    C --> TH[js/theme.js<br/>theme preference]
    R --> F[js/ranking.js<br/>formatting, sort, filter, highlight]
    SW[sw.js<br/>service worker] -. caches .-> D
    SW -. caches .-> API
```

`controller.js` is the only module that touches the DOM, and it receives the window, the data source and the download function as parameters, so the integration tests run it in jsdom with the demo data. Everything it renders comes from pure functions in the other modules, which have their own unit tests.

## Project structure

```text
index.html
css/style.css        layout, light/dark themes and mobile version
js/source.js         where data comes from: real API or demo files (timeout, error messages)
js/ranking.js        pure helpers: lap formatting, gap to leader, filter, highlight, podium, sorting
js/stats.js          per-robot results and summary, category KPIs, points timeline, rounds
js/chart.js          bar and line charts as SVG strings
js/export.js         CSV generation (escaping, formula-injection guard, file names)
js/theme.js          light/dark/auto preference with safe storage access
js/render.js         pure functions that build the tabs, podium, table, KPIs, dialog and history HTML
js/controller.js     wires everything to the page and handles events (dependencies injected)
js/app.js            entry point: creates the source, starts the controller, registers sw.js
sw.js                service worker: offline cache for the app shell, demo data and API responses
manifest.webmanifest PWA metadata; icons/ holds the SVG icon
data/demo/           sample API responses saved as JSON (fictitious data)
tests/               node:test suites (helpers, stats, charts, export, theme, rendering, data source,
                     demo data, service worker and jsdom integration)
```

## Using it with the API

Without parameters the dashboard shows the bundled demo data. Pass the address of a running
[Robótica API](https://github.com/Kauan-V-Marques/robotica-api-flask) in `?api=` to read real data:

```text
https://kauan-v-marques.github.io/ranking-robotica-web/?api=https://<service>.onrender.com
https://kauan-v-marques.github.io/ranking-robotica-web/?api=http://localhost:8000
```

When connected, the badge switches to **Ao vivo** (live) and the auto-refresh option appears.

**Live API for free:** the API repository has a Render Blueprint and a step-by-step guide
([Deploy for free (Render + MongoDB Atlas)](https://github.com/Kauan-V-Marques/robotica-api-flask#deploy-for-free-render--mongodb-atlas)).
It already allows this site's origin (`https://kauan-v-marques.github.io`) in `CORS_ORIGINS` and loads
the sample competition on its first start. Render's free plan puts the server to sleep after
15 minutes without traffic, so the first visit can take about 50 seconds: the page shows
*"Acordando o servidor…"* and keeps retrying for up to 90 seconds. If the API stays unreachable,
an error explains it, and opening the page without `?api=` shows the demo data.

## Running locally

ES modules need to be served over HTTP (`file://` does not work):

```bash
python -m http.server 8080
# or
npm start
```

## Tests and lint

```bash
npm ci                  # dev dependencies (ESLint and jsdom)
npm test                # all test suites
npm run test:coverage   # same, with a coverage table
npm run lint
```

- **Helpers** (`ranking.test.mjs`): lap formatting (`17,620 s`, `1:02,345`) and rounding, gap to the leader, signed round difference, accent-insensitive filter, winner, podium ties, newest-first sorting, date ranges and invalid values
- **Rendering** (`render.test.mjs`): tabs with roving tabindex, podium ties, both table formats, empty states, match order and winner, and HTML escaping of every API field
- **Data source** (`source.test.mjs`): URL building and encoding, demo file paths, API error messages, request timeout and rejection of non-http API addresses; cold-start wake-up with a virtual clock (retries through 502/503/network errors, gives up at the deadline, no retry on 404, waking message while a slow request is pending)
- **Demo data** (`demo-data.test.mjs`): every category has a ranking file, positions are ordered, points/games/round difference add up and matches reference robots from the ranking
- **Sorting and highlight** (`table.test.mjs`): stable numeric/text sort, accents, missing values last, header toggling, `<mark>` highlighting that stays escaped
- **Statistics** (`stats.test.mjs`): results from a robot's point of view (ids or names), summaries checked against the demo ranking, form, points timeline that ends at the ranking totals, KPIs, grouping and filters
- **Charts and export** (`chart.test.mjs`, `export.test.mjs`): bar scaling, missing values, escaping, line coordinates; CSV quoting, decimal comma, formula-injection guard, file names
- **Theme** (`theme.test.mjs`): cycle, system preference, and storage that throws
- **Views** (`render-views.test.mjs`): sortable headers with `aria-sort`, robot buttons, KPI cards, robot dialog in both modes, grouped history and filter options
- **Service worker** (`sw.test.mjs`): runs `sw.js` in a `vm` sandbox with fake caches/fetch — every app and demo file is precached, old caches are dropped, cache-first for the shell (also with query strings), network-first with fallback for the API, 503 when nothing is available
- **Integration** (`app.test.mjs`): the real `index.html` and controller in jsdom — initial load, sorting and URL state, restoring a shared link, search + Escape, `/` shortcut, robot dialog following the sorted/filtered view, tab keyboard navigation, history filters, CSV downloads, theme persistence, offline notice, stale responses, API errors and the "waking up the server" notice

GitHub Actions runs lint, the tests with coverage and a JSON check of the demo data on every push.

## License

MIT
