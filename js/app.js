import { createSource, isApiUrl } from './source.js';
import { filterRows, formatDateRange, withGapToLeader } from './ranking.js';
import { matchesHtml, podiumHtml, tableHtml, tabsHtml } from './render.js';

const REFRESH_MS = 15_000;
const params = new URLSearchParams(location.search);
const apiParam = params.get('api');
const source = createSource(apiParam);

const el = {
  eventName: document.querySelector('#event-name'),
  eventInfo: document.querySelector('#event-info'),
  sourceBadge: document.querySelector('#source-badge'),
  tabs: document.querySelector('#tabs'),
  podium: document.querySelector('#podium'),
  table: document.querySelector('#ranking-table'),
  tableWrap: document.querySelector('.table-wrap'),
  matches: document.querySelector('#matches'),
  matchesSection: document.querySelector('#matches-section'),
  search: document.querySelector('#search'),
  autoRefresh: document.querySelector('#auto-refresh'),
  updatedAt: document.querySelector('#updated-at'),
  error: document.querySelector('#error'),
};

const state = { event: null, category: null, ranking: [], mode: null, timer: null, request: 0 };

function showError(message) {
  el.error.hidden = !message;
  el.error.textContent = message ?? '';
}

function setCategoryInUrl(category) {
  const url = new URL(location.href);
  url.searchParams.set('categoria', category);
  history.replaceState(null, '', url);
}

function renderTable() {
  el.table.innerHTML = tableHtml(filterRows(state.ranking, el.search.value), state.mode);
}

async function loadCategory(category) {
  // Each call gets an id; a slower response (or error) from a previous tab or refresh
  // is discarded so it cannot overwrite the category the user is looking at now.
  const request = ++state.request;
  state.category = category;
  state.mode = state.event.categories[category].mode;
  setCategoryInUrl(category);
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
    el.podium.innerHTML = podiumHtml(state.ranking, state.mode);
    renderTable();
    const list = Array.isArray(matches) ? matches : [];
    el.matchesSection.hidden = state.mode !== 'partidas' || list.length === 0;
    el.matches.innerHTML = matchesHtml(list);
    el.updatedAt.textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR')}`;
    showError(null);
  } catch (error) {
    if (request === state.request) showError(`Não foi possível carregar a categoria (${error.message}).`);
  } finally {
    if (request === state.request) el.tableWrap.removeAttribute('aria-busy');
  }
}

function setAutoRefresh(enabled) {
  clearInterval(state.timer);
  state.timer = enabled
    ? setInterval(() => {
        // No point in polling the API while the tab is in the background
        if (document.visibilityState === 'visible' && state.category) loadCategory(state.category);
      }, REFRESH_MS)
    : null;
}

async function init() {
  el.sourceBadge.textContent = source.live ? 'Ao vivo' : 'Demonstração';
  el.sourceBadge.classList.toggle('live', source.live);
  el.sourceBadge.title = `Origem: ${source.label}`;
  el.autoRefresh.closest('label').hidden = !source.live;

  try {
    const events = await source.events();
    if (!Array.isArray(events) || events.length === 0) throw new Error('Nenhuma competição cadastrada.');
    const chosen = events.find((e) => e.id === params.get('evento')) ?? events[0];
    state.event = await source.event(chosen.id);

    el.eventName.textContent = state.event.name;
    el.eventInfo.textContent = [state.event.city, formatDateRange(state.event.start_date, state.event.end_date)]
      .filter(Boolean)
      .join(' · ');
    document.title = `${state.event.name} · Ranking`;

    const codes = Object.keys(state.event.categories ?? {});
    if (codes.length === 0) throw new Error('A competição ainda não tem resultados.');
    await loadCategory(codes.includes(params.get('categoria')) ? params.get('categoria') : codes[0]);
    if (apiParam && !isApiUrl(apiParam)) {
      showError(`Endereço da API inválido (${apiParam}). Use algo como ?api=http://localhost:8000. Mostrando os dados de demonstração.`);
    }
  } catch (error) {
    showError(
      source.live
        ? `Não foi possível carregar os dados da API (${error.message}). Confira se ela está rodando em ${source.label}.`
        : `Não foi possível carregar os dados (${error.message}).`,
    );
  }
}

function selectTab(button) {
  if (button && button.dataset.category !== state.category) loadCategory(button.dataset.category);
}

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
  el.tabs.querySelector(`[data-category="${CSS.escape(next.dataset.category)}"]`)?.focus();
});

el.search.addEventListener('input', renderTable);
el.autoRefresh.addEventListener('change', () => setAutoRefresh(el.autoRefresh.checked));

init();
