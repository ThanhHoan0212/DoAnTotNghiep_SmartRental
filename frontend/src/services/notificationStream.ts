// EventSource cannot set the bearer header. Keep credentials out of the URL.
export function watchNotificationStream(url: string, refresh: () => void) {
  let current: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 1000;

  const connect = async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;
    const controller = new AbortController();
    current = controller;
    const expire = () => controller.abort();
    let idle = setTimeout(expire, 15_000);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
        await response.body?.cancel();
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        clearTimeout(idle);
        idle = setTimeout(expire, 40_000);
        const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
        pending = lines.pop() ?? '';
        if (lines.some(line => /^data:\s*(ready|changed)\s*$/.test(line))) {
          delay = 1000;
          refresh();
        }
      }
    } catch {
      // The regular API refresh below also renews an expired access token.
    } finally {
      clearTimeout(idle);
      if (current === controller) {
        refresh();
        retry = setTimeout(connect, delay);
        delay = Math.min(20_000, delay * 2);
      }
    }
  };

  const stop = () => {
    clearTimeout(retry);
    const previous = current;
    current = undefined;
    previous?.abort();
  };
  const reconnect = () => {
    stop();
    void connect();
  };
  void connect();
  window.addEventListener('online', reconnect);
  return () => {
    window.removeEventListener('online', reconnect);
    stop();
  };
}
