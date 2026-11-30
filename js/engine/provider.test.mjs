import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithRetry } from './provider.js';

const response = (status, retryAfter = null) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: name => name === 'retry-after' ? retryAfter : null },
});

test('returns successful responses without retrying', async () => {
  let calls = 0;
  const result = await fetchWithRetry('/test', {}, { fetchImpl: async () => { calls++; return response(200); } });
  assert.equal(result.status, 200);
  assert.equal(calls, 1);
});

test('retries rate limits and honours a bounded Retry-After delay', async () => {
  let calls = 0, waits = [];
  const result = await fetchWithRetry('/test', {}, {
    maxAttempts: 3, fetchImpl: async () => (++calls === 1 ? response(429, '2') : response(200)),
    sleep: async ms => waits.push(ms),
  });
  assert.equal(result.status, 200);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [2000]);
});

test('retries server errors but returns the final response for caller handling', async () => {
  let calls = 0;
  const result = await fetchWithRetry('/test', {}, {
    maxAttempts: 2, fetchImpl: async () => { calls++; return response(503); }, sleep: async () => {},
  });
  assert.equal(result.status, 503);
  assert.equal(calls, 2);
});

test('retries transient network errors up to the configured limit', async () => {
  let calls = 0;
  const result = await fetchWithRetry('/test', {}, {
    maxAttempts: 2, fetchImpl: async () => { calls++; if (calls === 1) throw new Error('offline'); return response(200); },
    sleep: async () => {},
  });
  assert.equal(result.status, 200);
  assert.equal(calls, 2);
});

test('does not retry client errors such as forbidden', async () => {
  let calls = 0;
  const result = await fetchWithRetry('/test', {}, { fetchImpl: async () => { calls++; return response(403); } });
  assert.equal(result.status, 403);
  assert.equal(calls, 1);
});
