export function createThrottledStreamRenderer({ intervalMs = 100, onRender }) {
  let buffer = '';
  let timer = null;
  let lastRenderTime = 0;

  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    lastRenderTime = Date.now();
    onRender(buffer);
  }

  function push(deltaText) {
    if (!deltaText) return;
    buffer += deltaText;
    const elapsed = Date.now() - lastRenderTime;

    if (elapsed >= intervalMs && !timer) {
      flush();
    } else if (!timer) {
      timer = setTimeout(flush, Math.max(0, intervalMs - elapsed));
    }
  }

  function finish() {
    flush();
    return buffer;
  }

  function getText() {
    return buffer;
  }

  return { push, finish, getText };
}
