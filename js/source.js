// Data source: the real API (?api=http://localhost:8000) or the bundled demo files.

export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * First contact with a live API. Free hosts (Render) put the server to sleep when idle and the
 * next request takes ~50 s while it boots, so the first call gets a long budget with retries and
 * the page is told when it is taking longer than usual.
 */
export const WAKE_UP = {
  deadlineMs: 90_000, // give up after this long in total
  attemptTimeoutMs: 60_000, // one request may stay pending while the host boots the server
  retryDelayMs: 3_000,
  slowAfterMs: 3_000, // show the "waking up the server" message after this
};

/** Network errors, timeouts and gateway errors are worth retrying; other HTTP errors are not. */
export function isRetryable(error) {
  return error?.status === undefined || [502, 503, 504].includes(error.status);
}

/**
 * GET a JSON document. Fails with a readable message on HTTP errors (using the API's
 * {"error": "..."} body when present) and when the server does not answer in time. The timeout
 * covers the body too: a connection that stalls after the headers must not hang the page.
 */
export async function getJson(url, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        message = (await response.json()).error ?? message;
      } catch {
        /* body is not JSON, or did not arrive in time: the status is enough */
      }
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (controller.signal.aborted && error.status === undefined) {
      throw new Error(`tempo esgotado após ${timeoutMs / 1000} s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET ``url`` until it answers or ``deadlineMs`` runs out, calling ``onSlow`` once when the
 * server takes longer than ``slowAfterMs`` (or the first attempt fails).
 */
export async function wakeUp(
  url,
  { fetchImpl = globalThis.fetch, onSlow = () => {}, now = Date.now, sleep = delay, ...settings } = {},
) {
  const { deadlineMs, attemptTimeoutMs, retryDelayMs, slowAfterMs } = { ...WAKE_UP, ...settings };
  const started = now();
  let slow = false;
  const markSlow = () => {
    if (!slow) {
      slow = true;
      onSlow();
    }
  };
  const slowTimer = setTimeout(markSlow, slowAfterMs);
  try {
    for (;;) {
      const remaining = deadlineMs - (now() - started);
      try {
        return await getJson(url, { fetchImpl, timeoutMs: Math.max(1, Math.min(attemptTimeoutMs, remaining)) });
      } catch (error) {
        if (!isRetryable(error)) throw error;
        if (deadlineMs - (now() - started) <= retryDelayMs) {
          throw new Error(`o servidor não respondeu em ${Math.round(deadlineMs / 1000)} s: ${error.message}`);
        }
        markSlow();
        await sleep(retryDelayMs);
      }
    }
  } finally {
    clearTimeout(slowTimer);
  }
}

function liveSource(baseUrl, options) {
  const base = baseUrl.replace(/\/+$/, '');
  const get = (path) => getJson(`${base}${path}`, options);
  const id = (value) => encodeURIComponent(value);
  return {
    live: true,
    label: base,
    // Cheap CORS-enabled route (/health is outside /api, so browsers cannot read it cross-origin)
    wake: ({ onSlow } = {}) =>
      wakeUp(`${base}/api/robots/categories`, { fetchImpl: options.fetchImpl, onSlow, ...options.wakeUp }),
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
