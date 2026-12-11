export async function* parseSseStream(bodyStream) {
  if (!bodyStream) return;
  const reader = bodyStream.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) continue;
        if (trimmed.startsWith('data:')) {
          const payload = trimmed.slice(5).trim();
          yield payload;
        }
      }
    }

    const tail = (buffer + decoder.decode()).trim();
    if (tail.startsWith('data:')) {
      yield tail.slice(5).trim();
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore already released
    }
  }
}

export function createWebTransport({ fetchImpl = globalThis.fetch, keyResolver = null } = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('FETCH_UNAVAILABLE: A fetch implementation is required.');
  }

  return {
    name: 'T-web',

    async request({
      url,
      method = 'POST',
      headers = {},
      body = null,
      signal = null,
      timeoutMs = 45000,
      slotId = null,
      authHeaderName = null,
      authPrefix = '',
    }) {
      const finalHeaders = { ...headers };
      let resolvedSecret = null;

      if (slotId && keyResolver) {
        const resolved = keyResolver.getKeyForRequest(slotId, url);
        resolvedSecret = resolved.apiKey;
        if (authHeaderName) {
          finalHeaders[authHeaderName] = `${authPrefix}${resolved.apiKey}`;
        }
      }

      const controller = new AbortController();
      let timedOut = false;
      const timer = timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

      const onExternalAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) {
          controller.abort();
        } else {
          signal.addEventListener('abort', onExternalAbort, { once: true });
        }
      }

      try {
        const response = await fetchImpl(url, {
          method,
          headers: finalHeaders,
          body: body == null || typeof body === 'string' ? body : JSON.stringify(body),
          signal: controller.signal,
        });

        return {
          ok: response.ok,
          status: response.status,
          headers: response.headers,
          body: response.body,
          resolvedSecret,
          text: () => response.text(),
          json: () => response.json(),
        };
      } catch (err) {
        if (timedOut && err?.name === 'AbortError') {
          const timeoutErr = new Error('Request timed out');
          timeoutErr.name = 'AbortError';
          timeoutErr.isTimeout = true;
          throw timeoutErr;
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}
