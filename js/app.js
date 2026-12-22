// Entry point: builds the data source from the URL and starts the dashboard.
import { createApp } from './controller.js';
import { createSource } from './source.js';

const app = createApp(window, { source: createSource(new URLSearchParams(location.search).get('api')) });
app.start();

// Offline support: cache the app shell and the last data seen (see sw.js).
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* offline mode is a progressive enhancement */
    });
  });
}
