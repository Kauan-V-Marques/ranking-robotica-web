// Wires the pure modules to the page. Everything the controller needs from the browser
// (window, data source, download) is injected, so tests can drive it with jsdom.

import { barChartSvg, lineChartSvg } from './chart.js';
import { csvFileName, matchesCsv, rankingCsv } from './export.js';
import { SORT_KEYS, filterRows, formatDateRange, formatLap, nextSort, sortRows, withGapToLeader } from './ranking.js';
import {
  historyFiltersHtml,
  historyHtml,
  podiumHtml,
  robotDialogHtml,
  statsHtml,
  tableHtml,
  tabsHtml,
} from './render.js';
import { isApiUrl } from './source.js';
import { categorySummary, filterMatches, groupByRound, pointsTimeline, robotSummary } from './stats.js';
import { THEME_LABELS, nextTheme, readTheme, resolveTheme, saveTheme } from './theme.js';

export const REFRESH_MS = 15_000;

/** Default download: a UTF-8 CSV with BOM (so Excel shows accents correctly). */
export function browserDownload(win) {
  return (fileName, text) => {
    const blob = new win.Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' });
    const url = win.URL.createObjectURL(blob);
    const link = win.document.createElement('a');
    link.href = url;
    link.download = fileName;
    win.document.body.append(link);
    link.click();
    link.remove();
    win.URL.revokeObjectURL(url);
  };
}

export function createApp(win, { source, download = browserDownload(win) }) {
  const doc = win.document;
  const $ = (selector) => doc.querySelector(selector);
  const params = new win.URLSearchParams(win.location.search);
  const apiParam = params.get('api');

  const el = {
    eventName: $('#event-name'),
    eventInfo: $('#event-info'),
    sourceBadge: $('#source-badge'),
    tabs: $('#tabs'),
    podium: $('#podium'),
    table: $('#ranking-table'),
    tableWrap: $('.table-wrap'),
    search: $('#search'),
    resultCount: $('#result-count'),
    autoRefresh: $('#auto-refresh'),
    updatedAt: $('#updated-at'),
    error: $('#error'),
    status: $('#status'),
    offline: $('#offline'),
    waking: $('#waking'),
    themeToggle: $('#theme-toggle'),
    exportRanking: $('#export-ranking'),
    exportMatches: $('#export-matches'),
    kpis: $('#kpis'),
    chartMain: $('#chart-main'),
    chartTimeline: $('#chart-timeline'),
    statsSection: $('#stats-section'),
    matchesSection: $('#matches-section'),
    history: $('#history'),
    historyRobot: $('#history-robot'),
    historyRound: $('#history-round'),
    dialog: $('#robot-dialog'),
    dialogBody: $('#robot-dialog-body'),
  };

  const [sortKey, sortDirection] = (params.get('ordem') ?? '').split(':');
  const state = {
    event: null,
    category: null,
    mode: null,
    ranking: [],
    matches: [],
    view: [],
    sort: sortKey ? { key: sortKey, direction: sortDirection === 'desc' ? 'desc' : 'asc' } : null,
    history: { robot: '', round: '' },
    theme: readTheme(safeStorage()),
    timer: null,
    request: 0,
  };

  function safeStorage() {
    try {
      return win.localStorage;
    } catch {
      return null;
    }
  }

  // ------------------------------------------------------------------ helpers

  function showError(message) {
    el.error.hidden = !message;
    el.error.textContent = message ?? '';
  }

  function announce(message) {
    el.status.textContent = message;
  }

  function showWaking(visible) {
    if (!el.waking) return; // an older cached index.html may not have the notice yet
    el.waking.hidden = !visible;
    if (visible) announce(el.waking.textContent);
  }

  function updateUrl() {
    const url = new win.URL(win.location.href);
    const set = (key, value) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
    set('categoria', state.category);
    set('busca', el.search.value.trim());
    set('ordem', state.sort ? `${state.sort.key}:${state.sort.direction}` : '');
    win.history.replaceState(null, '', url);
  }

  // ------------------------------------------------------------------ theme

  function applyTheme() {
    const prefersDark = win.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    if (state.theme === 'auto') doc.documentElement.removeAttribute('data-theme');
    else doc.documentElement.setAttribute('data-theme', state.theme);
    doc.documentElement.dataset.resolvedTheme = resolveTheme(state.theme, prefersDark);
    el.themeToggle.textContent = THEME_LABELS[state.theme];
    el.themeToggle.setAttribute('aria-label', `${THEME_LABELS[state.theme]} (clique para trocar)`);
    el.themeToggle.title = THEME_LABELS[state.theme];
  }

  // ------------------------------------------------------------------ rendering

  function renderTable() {
    const term = el.search.value;
    const filtered = filterRows(state.ranking, term);
    state.view = state.sort ? sortRows(filtered, state.sort.key, state.sort.direction) : filtered;
    el.table.innerHTML = tableHtml(state.view, state.mode, { sort: state.sort, term });
    el.resultCount.textContent = term.trim()
      ? `${state.view.length} de ${state.ranking.length} robôs`
      : `${state.ranking.length} robôs`;
  }

  function renderStats() {
    el.kpis.innerHTML = statsHtml(categorySummary(state.ranking, state.matches, state.mode));
    if (state.mode === 'tempo') {
      const items = state.ranking.map((r) => ({ label: r.robot, value: r.best_ms }));
      el.chartMain.innerHTML = barChartSvg(items, { title: 'Melhor volta por robô (menor é melhor)', format: formatLap });
      el.chartTimeline.innerHTML = '';
      el.chartTimeline.hidden = true;
    } else {
      const items = state.ranking.map((r) => ({ label: r.robot, value: r.points, note: `${r.wins ?? 0}V` }));
      el.chartMain.innerHTML = barChartSvg(items, { title: 'Pontos por robô', format: (v) => `${v} pts` });
      const timeline = pointsTimeline(state.matches, state.ranking);
      el.chartTimeline.hidden = timeline.labels.length === 0;
      el.chartTimeline.innerHTML = el.chartTimeline.hidden
        ? ''
        : lineChartSvg(timeline, { title: 'Evolução dos pontos ao longo das partidas', yLabel: 'pontos' });
    }
    el.statsSection.hidden = state.ranking.length === 0;
  }

  function renderHistory() {
    const robots = [...new Set(state.matches.flatMap((m) => [m.robot_a_name, m.robot_b_name]))].filter(Boolean).sort();
    const rounds = groupByRound(state.matches).map((g) => g.round);
    if (!robots.includes(state.history.robot)) state.history.robot = '';
    if (!rounds.includes(state.history.round)) state.history.round = '';
    const options = historyFiltersHtml(robots, rounds, state.history);
    el.historyRobot.innerHTML = options.robots;
    el.historyRound.innerHTML = options.rounds;
    el.history.innerHTML = historyHtml(filterMatches(state.matches, state.history));
    el.matchesSection.hidden = state.mode !== 'partidas' || state.matches.length === 0;
  }

  // ------------------------------------------------------------------ data

  async function loadCategory(category) {
    // Each call gets an id; a slower response (or error) from a previous tab or refresh
    // is discarded so it cannot overwrite the category the user is looking at now.
    const request = ++state.request;
    const changed = category !== state.category;
    state.category = category;
    state.mode = state.event.categories[category].mode;
    if (changed && state.sort && !(state.sort.key in SORT_KEYS[state.mode])) {
      state.sort = null; // the column does not exist in this category
    }
    updateUrl();
    el.tabs.innerHTML = tabsHtml(state.event.categories, category);
    el.tableWrap.setAttribute('aria-busy', 'true');

    try {
      const [ranking, matches] = await Promise.all([
        source.ranking(state.event.id, category),
        state.mode === 'partidas' ? source.matches(state.event.id, category) : Promise.resolve([]),
      ]);
      if (request !== state.request) return;

      const rows = Array.isArray(ranking?.ranking) ? ranking.ranking : [];
      state.ranking = state.mode === 'tempo' ? withGapToLeader(rows) : rows;
      state.matches = Array.isArray(matches) ? matches : [];
      el.podium.innerHTML = podiumHtml(state.ranking, state.mode);
      renderTable();
      renderStats();
      renderHistory();
      el.updatedAt.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR')}`;
      announce(`${state.event.categories[category].name ?? category}: ${state.ranking.length} robôs na classificação.`);
      showError(null);
    } catch (error) {
      if (request === state.request) showError(`Não foi possível carregar a categoria (${error.message}).`);
    } finally {
      if (request === state.request) el.tableWrap.removeAttribute('aria-busy');
    }
  }

  function setAutoRefresh(enabled) {
    win.clearInterval(state.timer);
    state.timer = enabled
      ? win.setInterval(() => {
          // No point in polling the API while the tab is in the background
          if (doc.visibilityState === 'visible' && state.category) loadCategory(state.category);
        }, REFRESH_MS)
      : null;
  }

  // ------------------------------------------------------------------ dialog

  function openRobot(index) {
    const row = state.view[index];
    if (!row) return;
    const leader = state.ranking.find((r) => r.position === 1) ?? null;
    el.dialogBody.innerHTML = robotDialogHtml(robotSummary(row, state.matches, state.mode, leader));
    if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
    else el.dialog.setAttribute('open', '');
  }

  function closeDialog() {
    if (typeof el.dialog.close === 'function') el.dialog.close();
    else el.dialog.removeAttribute('open');
  }

  // ------------------------------------------------------------------ events

  function selectTab(button) {
    if (button && button.dataset.category !== state.category) return loadCategory(button.dataset.category);
    return undefined;
  }

  function bindEvents() {
    el.tabs.addEventListener('click', (event) => selectTab(event.target.closest('[data-category]')));

    // WAI-ARIA tabs pattern: arrow keys, Home and End move between categories
    el.tabs.addEventListener('keydown', (event) => {
      const tabs = [...el.tabs.querySelectorAll('[role="tab"]')];
      const current = tabs.findIndex((t) => t.dataset.category === state.category);
      const moves = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: tabs.length - 1 };
      if (!(event.key in moves) || tabs.length === 0) return;
      event.preventDefault();
      const next = tabs[(moves[event.key] + tabs.length) % tabs.length];
      selectTab(next);
      el.tabs.querySelector(`[data-category="${next.dataset.category.replace(/["\\]/g, '\\$&')}"]`)?.focus();
    });

    el.table.addEventListener('click', (event) => {
      const sortButton = event.target.closest('[data-sort]');
      if (sortButton) {
        state.sort = nextSort(state.sort, sortButton.dataset.sort, state.mode);
        renderTable();
        updateUrl();
        const label = sortButton.textContent.replace(/[▲▼]/g, '').trim();
        announce(`Tabela ordenada por ${label}, ${state.sort.direction === 'asc' ? 'crescente' : 'decrescente'}.`);
        el.table.querySelector(`[data-sort="${state.sort.key}"]`)?.focus();
        return;
      }
      const robot = event.target.closest('[data-robot-index]');
      if (robot) openRobot(Number(robot.dataset.robotIndex));
    });

    el.search.addEventListener('input', () => {
      renderTable();
      updateUrl();
    });
    el.search.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && el.search.value) {
        el.search.value = '';
        renderTable();
        updateUrl();
      }
    });

    // "/" jumps to the filter, like on GitHub, unless the user is already typing
    doc.addEventListener('keydown', (event) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(doc.activeElement?.tagName);
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        el.search.focus();
      }
    });

    el.historyRobot.addEventListener('change', () => {
      state.history.robot = el.historyRobot.value;
      renderHistory();
    });
    el.historyRound.addEventListener('change', () => {
      state.history.round = el.historyRound.value;
      renderHistory();
    });

    el.dialog.addEventListener('click', (event) => {
      // the close button, or a click on the backdrop (outside the dialog box)
      if (event.target.closest('[data-close-dialog]') || event.target === el.dialog) closeDialog();
    });

    el.exportRanking.addEventListener('click', () => {
      download(csvFileName(state.event?.name, state.category, 'ranking'), rankingCsv(state.view, state.mode));
      announce('Classificação exportada em CSV.');
    });
    el.exportMatches.addEventListener('click', () => {
      download(csvFileName(state.event?.name, state.category, 'partidas'), matchesCsv(filterMatches(state.matches, state.history)));
      announce('Partidas exportadas em CSV.');
    });

    el.themeToggle.addEventListener('click', () => {
      state.theme = nextTheme(state.theme);
      saveTheme(safeStorage(), state.theme);
      applyTheme();
      announce(THEME_LABELS[state.theme]);
    });

    el.autoRefresh.addEventListener('change', () => setAutoRefresh(el.autoRefresh.checked));

    const updateOnline = () => {
      el.offline.hidden = win.navigator.onLine !== false;
    };
    win.addEventListener('online', updateOnline);
    win.addEventListener('offline', updateOnline);
    updateOnline();
  }

  // ------------------------------------------------------------------ start

  async function start() {
    applyTheme();
    bindEvents();
    el.search.value = params.get('busca') ?? '';
    el.sourceBadge.textContent = source.live ? 'Ao vivo' : 'Demonstração';
    el.sourceBadge.classList.toggle('live', source.live);
    el.sourceBadge.title = `Origem: ${source.label}`;
    el.autoRefresh.closest('label').hidden = !source.live;

    try {
      if (source.wake) {
        // A sleeping free-tier server takes ~50 s to boot: say so instead of looking broken
        await source.wake({ onSlow: () => showWaking(true) });
        showWaking(false);
      }
      const events = await source.events();
      if (!Array.isArray(events) || events.length === 0) throw new Error('Nenhuma competição cadastrada.');
      const chosen = events.find((e) => e.id === params.get('evento')) ?? events[0];
      state.event = await source.event(chosen.id);

      el.eventName.textContent = state.event.name;
      el.eventInfo.textContent = [state.event.city, formatDateRange(state.event.start_date, state.event.end_date)]
        .filter(Boolean)
        .join(' · ');
      doc.title = `${state.event.name} · Ranking`;

      const codes = Object.keys(state.event.categories ?? {});
      if (codes.length === 0) throw new Error('A competição ainda não tem resultados.');
      await loadCategory(codes.includes(params.get('categoria')) ? params.get('categoria') : codes[0]);
      if (apiParam && !isApiUrl(apiParam)) {
        showError(`Endereço da API inválido (${apiParam}). Use algo como ?api=http://localhost:8000. Mostrando os dados de demonstração.`);
      }
    } catch (error) {
      showWaking(false);
      showError(
        source.live
          ? `Não foi possível carregar os dados da API (${error.message}). Confira se ela está rodando em ${source.label} ou abra a página sem ?api= para ver os dados de demonstração.`
          : `Não foi possível carregar os dados (${error.message}).`,
      );
    }
  }

  return { start, state, loadCategory, stop: () => setAutoRefresh(false) };
}
