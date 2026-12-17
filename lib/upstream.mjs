import { retryAt, cooldownError } from '../public/request-policy.mjs';
const queues = new Map();
export async function upstreamJSON(url, bucket, { timeout = 15000, format = 'json' } = {}) {
  const host = new URL(url).host;
  const previous = queues.get(host) || Promise.resolve();
  const task = previous
    .catch(() => {})
    .then(async () => {
      const key = 'request-policy/' + host + '.json',
        object = await bucket.get(key),
        old = object ? (object.json ? await object.json() : JSON.parse(await object.text())) : {},
        now = Date.now();
      if (old.cooldown > now) throw cooldownError(old.cooldown, host);
      const wait = Math.min(2000, Math.max(0, (old.next || 0) - now));
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const state = { ...old, next: Date.now() + 2000 };
      await bucket.put(key, JSON.stringify(state));
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeout),
        headers: {
          Accept: format === 'text' ? 'text/plain' : 'application/json',
          'User-Agent': 'EARTH-ATLAS/1.0 (https://github.com/banderson777/ATLAS-Science-Feeds)',
        },
      });
      if (response.status === 429) {
        state.failures = (old.failures || 0) + 1;
        state.cooldown = retryAt(response.headers.get('Retry-After'), Date.now(), state.failures);
        await bucket.put(key, JSON.stringify(state));
        throw cooldownError(state.cooldown, host);
      }
      if (!response.ok) throw Error('Provider HTTP ' + response.status);
      await bucket.put(key, JSON.stringify({ next: state.next, failures: 0, cooldown: 0 }));
      return format === 'text' ? await response.text() : await response.json();
    });
  queues.set(host, task);
  try {
    return await task;
  } finally {
    if (queues.get(host) === task) queues.delete(host);
  }
}
