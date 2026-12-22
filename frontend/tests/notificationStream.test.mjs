import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watchNotificationStream } from '../src/services/notificationStream.ts';

const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('the stream authenticates, handles split frames and resyncs after reconnect', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const connections = [];
  let updates = 0;
  let token = 'first';
  globalThis.localStorage = { getItem: () => token };
  globalThis.window = new EventTarget();
  t.after(() => { delete globalThis.localStorage; delete globalThis.window; });
  t.mock.method(globalThis, 'fetch', async (url, { headers, signal }) => {
    const body = new ReadableStream({
      start(controller) {
        const send = line => controller.enqueue(new TextEncoder().encode(line));
        connections.push({ url, headers, signal, send, close: () => controller.close() });
        signal.addEventListener('abort', () => controller.error(signal.reason));
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const stop = watchNotificationStream('/notifications/stream', () => { updates++; });
  const first = connections[0];
  assert.equal(first.url, '/notifications/stream');
  assert.equal(first.headers.Authorization, 'Bearer first');
  first.send('data:ready\n\n');
  first.send(':keep-alive\n\ndata:cha');
  await nextTurn();
  assert.equal(updates, 1);
  first.send('nged\r\n\r\n');
  await nextTurn();
  assert.equal(updates, 2);

  first.close();
  await nextTurn();
  token = 'renewed';
  t.mock.timers.tick(1000);
  const second = connections[1];
  assert.equal(second.headers.Authorization, 'Bearer renewed');
  const before = updates;
  second.send('data:ready\n\n');
  await nextTurn();
  assert.equal(updates, before + 1);
  stop();
  assert.ok(second.signal.aborted);
  await nextTurn();
  window.dispatchEvent(new Event('online'));
  t.mock.timers.tick(60_000);
  assert.equal(connections.length, 2);
  assert.equal(updates, before + 1);
});
