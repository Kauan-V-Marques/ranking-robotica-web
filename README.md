# Robotics Ranking Dashboard

![CI](https://github.com/Kauan-V-Marques/ranking-robotica-web/actions/workflows/ci.yml/badge.svg)
![HTML](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?logo=javascript&logoColor=black)

Web dashboard that shows **robotics competition standings**: podium, full table and match results. It consumes the [Robótica API](https://github.com/Kauan-V-Marques/robotica-api-flask) (Flask + MongoDB) and also works on its own with bundled demo data.

**Live demo:** https://kauan-v-marques.github.io/ranking-robotica-web/

> The interface is in Brazilian Portuguese (the audience of the competitions); code, tests and docs are in English. All demo data is fictitious.

![Dashboard showing the 3 kg sumo ranking](docs/screenshot.png)

## Features

- One tab per category, in two formats:
  - **sumo** (`partidas`): points, games, wins, draws, losses and round difference
  - **line follower** (`tempo`): best lap, average, valid runs and gap to the leader
- Podium with the top three; robots tied for a place all get a card
- Robot/team filter that ignores accents and case ("faisca" finds "Faísca")
- Match results, newest first, with the winner highlighted
- Auto-refresh every 15 s when connected to the API (paused while the browser tab is hidden)
- Shareable link per category (`?categoria=seguidor_de_linha`)
- Keyboard-accessible tabs (arrow keys, Home/End), automatic light/dark theme, responsive layout
- Defensive against the API: every field (text **and** numbers) is HTML-escaped, requests time out after 10 s, stale responses are discarded and only `http(s)` API addresses are accepted

## Stack

| Area | Tooling |
| --- | --- |
| UI | HTML5, CSS3 (custom properties, grid), vanilla JavaScript ES modules, no framework, no build step |
| Data | REST API (Flask + MongoDB) or static JSON demo files |
| Tests | Node's built-in `node:test`, 39 tests, coverage report |
| Quality | ESLint (flat config) |
| CI / hosting | GitHub Actions, GitHub Pages |

## Architecture

```mermaid
flowchart LR
    U[Browser] --> A[js/app.js<br/>DOM, events, state]
    A --> S[js/source.js<br/>fetch with timeout]
    S -->|"?api=http://..."| API[(Robótica API<br/>Flask + MongoDB)]
    S -->|default| D[(data/demo/*.json)]
    A --> R[js/render.js<br/>HTML templates, escaped]
    R --> F[js/ranking.js<br/>formatting, gap, filter, sorting]
    A --> F
```

`app.js` is the only module that touches the DOM. Everything it renders comes from pure functions in `render.js` and `ranking.js`, which is what the tests cover.

## Project structure

```text
index.html
css/style.css        layout, light/dark themes and mobile version
js/source.js         where data comes from: real API or demo files (timeout, error messages)
js/ranking.js        pure helpers: lap formatting, gap to leader, filter, podium, sorting
js/render.js         pure functions that build the tabs, podium, table and match list HTML
js/app.js            wires everything to the page and handles events
data/demo/           sample API responses saved as JSON (fictitious data)
tests/               node:test suites (helpers, rendering, data source, demo data)
```

## Using it with the API

Start the [Robótica API](https://github.com/Kauan-V-Marques/robotica-api-flask) and pass its address in the URL:

```text
https://kauan-v-marques.github.io/ranking-robotica-web/?api=http://localhost:8000
```

When connected, the badge switches to **Ao vivo** (live) and the auto-refresh option appears.

## Running locally

ES modules need to be served over HTTP (`file://` does not work):

```bash
python -m http.server 8080
# or
npm start
```

## Tests and lint

```bash
npm ci                  # dev dependencies (ESLint only)
npm test                # all test suites
npm run test:coverage   # same, with a coverage table
npm run lint
```

- **Helpers** (`ranking.test.mjs`): lap formatting (`17,620 s`, `1:02,345`) and rounding, gap to the leader, signed round difference, accent-insensitive filter, winner, podium ties, newest-first sorting, date ranges and invalid values
- **Rendering** (`render.test.mjs`): tabs with roving tabindex, podium ties, both table formats, empty states, match order and winner, and HTML escaping of every API field
- **Data source** (`source.test.mjs`): URL building and encoding, demo file paths, API error messages, request timeout and rejection of non-http API addresses
- **Demo data** (`demo-data.test.mjs`): every category has a ranking file, positions are ordered, points/games/round difference add up and matches reference robots from the ranking

GitHub Actions runs lint, the tests with coverage and a JSON check of the demo data on every push.

## License

MIT
