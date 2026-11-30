// Small, dependency-free HTTP resilience primitive for public data providers.
// Retries only transient network failures, HTTP 429, and HTTP 5xx responses.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function retryDelay(response, attempt, baseDelayMs) {
  const header = response?.headers?.get?.('retry-after');
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 10000);
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - Date.now()), 10000);
  }
  return Math.min(baseDelayMs * (2 ** attempt), 5000);
}

export async function fetchWithRetry(url, init = {}, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const maxAttempts = Math.max(1, Math.min(4, options.maxAttempts ?? 3));
  const timeoutMs = Math.max(1, options.timeoutMs ?? 15000);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 250);
  const sleep = options.sleep || wait;
  if (typeof fetchImpl !== 'function') throw new Error('Fetch is not available in this environment');

  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (init.signal?.aborted) throw init.signal.reason || new Error('Request aborted');
    const controller = new AbortController();
    const onAbort = () => controller.abort(init.signal.reason);
    init.signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error('Provider request timed out')), timeoutMs);
    let response;
    try {
      response = await fetchImpl(url, { ...init, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (init.signal?.aborted || attempt === maxAttempts - 1) throw error;
    } finally {
      clearTimeout(timer);
      init.signal?.removeEventListener('abort', onAbort);
    }

    if (response) {
      const transient = response.status === 429 || response.status >= 500;
      if (!transient || attempt === maxAttempts - 1) return response;
      await sleep(retryDelay(response, attempt, baseDelayMs));
    } else {
      await sleep(Math.min(baseDelayMs * (2 ** attempt), 5000));
    }
  }
  throw lastError || new Error('Provider request failed');
}
