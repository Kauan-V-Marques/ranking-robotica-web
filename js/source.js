// Data source: the real API (?api=http://localhost:8000) or the bundled demo files.

export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * GET a JSON document. Fails with a readable message on HTTP errors (using the API's
 * {"error": "..."} body when present) and when the server does not answer in time.
 */
export async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`tempo esgotado após ${timeoutMs / 1000} s`);
    throw error;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      message = (await response.json()).error ?? message;
    } catch {
      /* body is not JSON */
    }
    throw new Error(message);
  }
  return response.json();
}

function liveSource(baseUrl, options) {
  const base = baseUrl.replace(/\/+$/, '');
  const get = (path) => getJson(`${base}${path}`, options);
  const id = (value) => encodeURIComponent(value);
  return {
    live: true,
    label: base,
    categories: () => get('/api/robots/categories'),
    events: () => get('/api/events'),
    event: (eventId) => get(`/api/events/${id(eventId)}`),
    ranking: (eventId, category) => get(`/api/events/${id(eventId)}/ranking?category=${id(category)}`),
    matches: (eventId, category) => get(`/api/events/${id(eventId)}/matches?category=${id(category)}`),
  };
}

function demoSource(folder, options) {
  const get = (file) => getJson(`${folder}/${file}`, options);
  return {
    live: false,
    label: 'dados de demonstração',
    categories: () => get('categories.json'),
    events: () => get('events.json'),
    event: () => get('event.json'),
    ranking: (_eventId, category) => get(`ranking-${encodeURIComponent(category)}.json`),
    matches: (_eventId, category) => get(`matches-${encodeURIComponent(category)}.json`),
  };
}

/** Only http(s) URLs are accepted for ?api=, anything else falls back to the demo data. */
export function isApiUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createSource(apiBase, options = {}) {
  return apiBase && isApiUrl(apiBase) ? liveSource(apiBase, options) : demoSource('data/demo', options);
}
