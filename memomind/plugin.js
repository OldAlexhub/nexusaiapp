import { createDayCapture } from './capture.js';
import { createGMPlugin } from './vendor/gm-plugin-web-sdk.esm.js';
import {
  pagesFor,
  drawCard,
  grayTiles,
  literalLz4,
  base64,
} from './display.js';
const gm = createGMPlugin({ timeoutMs: 20000 }),
  $ = id => document.getElementById(id),
  canvas = $('screen');
const BASE = 'https://nexuslife.server.oldalexhub.com/wearable/v1',
  KEY = 'nexus.connection.v1',
  OUTBOX = 'nexus.actions.v1',
  FOLLOW = 'nexus.follow.v1';
const STANDBY = 'nexus.standby.v1';
let standby = { enabled: true, classification: 'personal', language: 'auto' }, audioAvailable = false;
let token = '',
  linked = false,
  running = false,
  connected = false,
  closed = false,
  generation = 0,
  subscription = null,
  timer = null,
  frame = 0,
  displayOpen = false,
  displayAccepted = false,
  lastFrame = '';
let cards = [],
  index = 0,
  page = 0,
  reveal = false,
  menu = false,
  choice = 0,
  queue = [],
  sending = false,
  renderChain = Promise.resolve(),
  requests = new Set(),
  refreshing = false,
  starting = false,
  followRequestId = '',
  refreshMs = 30000;
const current = () => cards[index];
const status = text => {
  $('status').textContent = text;
};
function tokenValue() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return base64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function api(path, body) {
  const ctrl = new AbortController(),
    timeout = setTimeout(() => ctrl.abort(), 18000);
  requests.add(ctrl);
  try {
    const r = await fetch(BASE + path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) {
      const e = new Error(data.message || 'Nexus is unavailable');
      e.status = r.status;
      throw e;
    }
    return data;
  } finally {
    clearTimeout(timeout);
    requests.delete(ctrl);
  }
}
// Capture networking is independent of display suspension. Audio never uses this HTTP path.
const captureApi = async (path, body) => {
  const result = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.timeout(18000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message || 'Nexus is unavailable');
  return data;
};
const dayCapture = createDayCapture(gm, captureApi, state => {
  $('capture-status').textContent = state.message;
  $('capture-start').disabled = state.recording;
  $('capture-stop').disabled = !standby.enabled;
});
async function syncStandby() {
  if (!linked) return;
  await dayCapture.standby(standby.enabled, connected && running && audioAvailable, standby);
}
async function setStandby(enabled) {
  standby = { enabled, classification: $('capture-classification').value, language: $('capture-language').value };
  await gm.storage.set(STANDBY, standby);
  dayCapture.refreshCapabilities();
  await syncStandby();
}
$('capture-start').onclick = () => setStandby(true).catch(e => { $('capture-status').textContent = e.message; });
$('capture-stop').onclick = () => setStandby(false).catch(e => { $('capture-status').textContent = e.message; });
$('capture-classification').onchange = $('capture-language').onchange = async () => {
  await dayCapture.stop('Updating capture preferences', true);
  await setStandby(standby.enabled);
};
$('capture-retry').onclick = () => dayCapture.retry();
function options() {
  const c = current();
  return [
    ...(c?.answer
      ? [
          {
            label: reveal ? 'Show question' : 'Reveal answer',
            run: () => {
              reveal = !reveal;
              page = 0;
              menu = false;
              render();
            },
          },
          ...(reveal
            ? [
                { label: 'Again', run: () => action('review_again') },
                { label: 'Remembered', run: () => action('review_easy') },
              ]
            : []),
        ]
      : []),
    {
      label: 'Ask for the next step',
      run: () =>
        ask(
          `Use my saved context to explain the next useful step for ${
            c?.title ?? 'today'
          }. Keep the answer concise for my glasses.`,
          c?.id,
        ),
    },
    { label: 'Dismiss this card', run: () => action('dismiss') },
    {
      label: 'Back to card',
      run: () => {
        menu = false;
        render();
      },
    },
    { label: 'Close display', run: closeDisplay },
  ];
}
function render() {
  const c = current();
  if (!c) return;
  const opts = options();
  choice = Math.min(choice, opts.length - 1);
  const start = Math.floor(choice / 5) * 5;
  const view = menu
    ? {
        title: 'Choose an action',
        text: opts
          .slice(start, start + 5)
          .map((o, i) => `${i + start === choice ? '› ' : '  '}${o.label}`)
          .join('\n'),
        module: 'controls',
      }
    : c;
  const pages = pagesFor(canvas, view, reveal && !menu);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${view.title}. ${view.text}`);
  canvas.dataset.cardId = c.id;
  canvas.dataset.state = c.state ?? 'saved';
  page = Math.min(page, pages.length - 1);
  drawCard(
    canvas,
    view,
    pages,
    menu ? 0 : page,
    menu ? 'TAP: CHOOSE · DOUBLE TAP: CONFIRM' : undefined,
  );
  $('position').textContent = `${index + 1} of ${cards.length} · ${c.title}${
    c.source ? ' · ' + c.source : ''
  }`;
  $('action-list').hidden = !menu;
  $('action-list').replaceChildren(
    ...opts.map((o, i) => {
      const b = document.createElement('button');
      b.textContent = o.label;
      b.className = 'secondary';
      b.setAttribute('aria-current', String(choice === i));
      b.onclick = () => guard(o.run);
      return b;
    }),
  );
  if (!running || !connected || closed) return;
  const signature = JSON.stringify([
    view.title,
    pages,
    menu ? 0 : page,
    menu,
    choice,
  ]);
  if (signature === lastFrame && displayOpen) return;
  const revision = generation,
    tiles = grayTiles(canvas);
  displayAccepted = false;
  renderChain = renderChain
    .catch(() => {})
    .then(async () => {
      if (revision !== generation || !running || !connected || closed) return;
      if (!displayOpen) {
        await gm.display.createPage();
        if (revision !== generation) return;
        displayOpen = true;
      }
      const frameId = ++frame;
      await gm.display.beginFrame({ frameId, tileCount: tiles.length });
      for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
        if (revision !== generation || !running || closed) return;
        const { bytes, ...tile } = tiles[tileIndex];
        await gm.display.updateFrameImageLz4({
          ...tile,
          frameId,
          tileIndex,
          decodedSize: bytes.length,
          dataBase64: base64(literalLz4(bytes)),
        });
      }
      if (revision !== generation) return;
      displayAccepted = true;
      lastFrame = signature;
      status('Glasses display command accepted.');
    })
    .catch(e => {
      if (revision !== generation || !running) return;
      displayOpen = false;
      status(e.message || 'Reconnect your glasses in MemoMind.');
    });
}
function next() {
  if (menu) {
    choice = (choice + 1) % options().length;
    render();
    return;
  }
  const c = current();
  if (!c) return;
  const pages = pagesFor(canvas, c, reveal);
  if (page + 1 < pages.length) page++;
  else {
    index = (index + 1) % cards.length;
    page = 0;
    reveal = false;
  }
  render();
}
function previous() {
  if (!cards.length) return;
  menu = false;
  if (page > 0) page--;
  else {
    index = (index - 1 + cards.length) % cards.length;
    page = 0;
    reveal = false;
  }
  render();
}
async function action(kind) {
  if (!current()) return;
  await enqueue({
    id: crypto.randomUUID(),
    action: kind,
    cardId: current().id,
  });
  menu = false;
  await refresh();
}
async function ask(prompt, cardId = 'request') {
  const id = crypto.randomUUID();
  // Persist the requested destination before sending, including across suspension.
  followRequestId = id;
  await gm.storage.set(FOLLOW, id);
  await enqueue({ id, action: 'ask', cardId, prompt });
  $('request').value = '';
  menu = false;
  status('Request saved. Nexus LLM on your phone will prepare the response.');
  await poll();
}
function showOutbox() {
  $('outbox').hidden = !queue.length;
  $('outbox-list').replaceChildren(
    ...queue.map(item => {
      const row = document.createElement('div'),
        label = document.createElement('p');
      label.textContent =
        (item.prompt ?? item.action.replaceAll('_', ' ')) +
        ' — ' +
        (item._error ?? 'Saved; waiting to send.');
      row.append(label);
      if (item._error) {
        const remove = document.createElement('button');
        remove.className = 'secondary';
        remove.textContent = 'Remove this unsent action';
        remove.onclick = () =>
          guard(async () => {
            queue = queue.filter(q => q.id !== item.id);
            await gm.storage.set(OUTBOX, queue);
            if (followRequestId === item.id) {
              followRequestId = '';
              await gm.storage.set(FOLLOW, '');
            }
            showOutbox();
          });
        row.append(remove);
      }
      return row;
    }),
  );
}
async function enqueue(value) {
  if (queue.length >= 100)
    throw Error('Review your saved actions before adding more.');
  queue.push(value);
  await gm.storage.set(OUTBOX, queue);
  showOutbox();
  await flush();
}
async function flush() {
  if (sending || !running || !linked) return;
  sending = true;
  try {
    for (const item of [...queue]) {
      if (!running) break;
      if (item._error) continue;
      const { _error, ...payload } = item;
      try {
        await api('/actions', payload);
      } catch (e) {
        if ([404, 409, 422].includes(e.status)) {
          item._error = e.message;
          await gm.storage.set(OUTBOX, queue);
          showOutbox();
          continue;
        }
        throw e;
      }
      queue = queue.filter(q => q.id !== item.id);
      await gm.storage.set(OUTBOX, queue);
      showOutbox();
    }
  } finally {
    sending = false;
  }
}
async function heartbeat() {
  if (!linked) return;
  await api('/heartbeat', {
    lifecycle: 'running',
    connected,
    displayAccepted,
    cardId: current()?.id ?? null,
    version: '1.7.0',
    error: null,
  });
}
async function refresh() {
  if (!running || !linked || refreshing === generation) return;
  const rev = generation;
  refreshing = rev;
  try {
    await flush();
    const feed = await api('/feed');
    if (rev !== generation || !running) return;
    const prior = current()?.id;
    cards = feed.cards ?? [];
    refreshMs = Math.min(
      30000,
      Math.max(3000, (feed.refreshSeconds ?? 30) * 1000),
    );
    let found = cards.findIndex(c => c.id === prior);
    if (followRequestId) {
      const reply = cards.findIndex(c =>
        c.id.startsWith(`reply:${followRequestId}:`),
      );
      if (reply >= 0) {
        found = reply;
        if (
          cards[reply].state === 'completed' ||
          cards[reply].state === 'failed'
        ) {
          followRequestId = '';
          await gm.storage.set(FOLLOW, '');
        }
      }
    }
    // A waiting request becomes its own response without an extra tap.
    if (found < 0 && prior?.startsWith('reply:'))
      found = cards.findIndex(c =>
        c.id.startsWith(prior.split(':').slice(0, 2).join(':') + ':'),
      );
    index = Math.max(0, found);
    if (current()?.id !== prior) {
      page = 0;
      reveal = false;
      menu = false;
    }
    if (!cards.length)
      cards = [
        {
          id: 'clear',
          title: 'All caught up',
          text: 'Your next useful update will appear here.',
          module: 'assistant',
        },
      ];
    render();
    await renderChain;
    await heartbeat();
  } catch (e) {
    if (rev === generation) {
      status(
        e.status === 401
          ? 'Reconnect this plugin from Nexus on your phone.'
          : 'Nexus is unavailable. Retry when connected; unfinished actions are saved.',
      );
      $('retry').hidden = false;
    }
  } finally {
    if (refreshing === rev) refreshing = false;
  }
}
async function poll() {
  clearTimeout(timer);
  if (!running) return;
  const rev = generation;
  try {
    if (!linked) {
      const s = await api('/status');
      linked = s.linked;
      if (linked) {
        $('pairing').hidden = true;
        $('companion').hidden = false;
        await dayCapture.recover();
        void syncStandby().catch(() => {});
        await refresh();
      }
    } else await refresh();
  } catch (e) {
    if (rev === generation) {
      status(e.message || 'Waiting for Nexus.');
      $('retry').hidden = false;
    }
  }
  if (running && rev === generation)
    timer = setTimeout(poll, linked && !followRequestId ? refreshMs : 3000);
}
async function connection() {
  const info = await gm.device.getInfo();
  connected = info.connected === true;
  if (!connected)
    status('Nexus is ready. Connect your glasses in MemoMind to display it.');
}
async function start() {
  if (starting) return;
  starting = true;
  try {
    $('retry').hidden = true;
    await gm.ready();
    const capabilities = await gm.runtime.getCapabilities();
    audioAvailable = !!capabilities.audio && capabilities.methods?.includes('audio.openCapture');
    const required = [
      'storage.get',
      'storage.set',
      'display.createPage',
      'display.beginFrame',
      'display.updateFrameImageLz4',
      'device.getInfo',
      'device.subscribeEvents',
    ];
    if (!required.every(method => capabilities.methods?.includes(method)))
      throw new Error(
        'This MemoMind runtime needs the matching Bridge 2.0 toolkit and display permissions.',
      );
    const life = await gm.runtime.getLifecycleState();
    running = (life.state ?? life.lifecycleState) === 'running';
    if (!running) {
      status('Nexus will resume when MemoMind starts this plugin.');
      return;
    }
    token = (await gm.storage.get(KEY)).value?.token ?? '';
    queue = (await gm.storage.get(OUTBOX)).value ?? [];
    followRequestId = (await gm.storage.get(FOLLOW)).value ?? '';
    standby = { ...standby, ...((await gm.storage.get(STANDBY)).value ?? {}) };
    $('capture-classification').value = standby.classification;
    $('capture-language').value = standby.language;
    showOutbox();
    if (!token) {
      token = tokenValue();
      await gm.storage.set(KEY, { token });
    }
    let s;
    try {
      s = await api('/status');
    } catch (e) {
      if (e.status !== 401 && e.status !== 400) throw e;
      s = { linked: false };
      token = tokenValue();
      await gm.storage.set(KEY, { token });
    }
    linked = !!s.linked;
    if (linked) void dayCapture.recover().catch(e => { $('capture-status').textContent = e.message; });
    if (!linked) {
      const pairing = await api('/pair', { token });
      $('pair-code').textContent = pairing.code?.replace(/(.{5})/, '$1–') ?? '';
      status('Enter this code in Nexus → Settings → Glasses.');
    }
    $('pairing').hidden = linked;
    $('companion').hidden = !linked;
    await connection();
    void syncStandby().catch(e => { $('capture-status').textContent = e.message; });
    if (subscription)
      await gm.device.unsubscribeEvents(subscription).catch(() => {});
    subscription = (await gm.device.subscribeEvents(['button', 'connection']))
      .subscriptionId;
    await poll();
  } finally {
    starting = false;
  }
}
async function closeDisplay() {
  closed = true;
  generation++;
  displayOpen = false;
  displayAccepted = false;
  menu = false;
  await renderChain.catch(() => {});
  await gm.display.closePage();
  $('reopen').hidden = false;
  status('Glasses display closed. MemoMind remains in control.');
  await heartbeat();
  await poll();
}
function guard(fn) {
  const revision = generation;
  Promise.resolve()
    .then(fn)
    .catch(e => {
      if (revision !== generation) return;
      status(e.message || 'Please reconnect and retry.');
      $('retry').hidden = false;
    });
}
$('next').onclick = next;
$('previous').onclick = previous;
$('actions').onclick = () => {
  menu = !menu;
  choice = 0;
  render();
};
$('close').onclick = () => guard(closeDisplay);
$('reopen').onclick = () => {
  closed = false;
  $('reopen').hidden = true;
  render();
};
$('retry').onclick = () => guard(start);
$('ask-form').onsubmit = e => {
  e.preventDefault();
  const prompt = $('request').value.trim();
  if (prompt) guard(() => ask(prompt));
};
document
  .querySelectorAll('[data-prompt]')
  .forEach(b => (b.onclick = () => guard(() => ask(b.dataset.prompt))));
gm.device.onButton(({ action }) => {
  if (!running || closed) return;
  if (action === 'single') next();
  else if (action === 'double') {
    if (menu) guard(options()[choice].run);
    else {
      menu = true;
      choice = 0;
      render();
    }
  } else if (action === 'long') guard(closeDisplay);
});
gm.device.onConnection(({ connected: value }) => {
  connected = value === true;
  displayOpen = false;
  displayAccepted = false;
  generation++;
  clearTimeout(timer);
  if (!connected) status('Glasses disconnected. Your place is kept.');
  void syncStandby().catch(() => {});
  guard(poll);
});
gm.on('runtime.lifecycleChanged', ({ state }) => {
  generation++;
  running = state === 'running';
  if (state === 'stopped' || state === 'failed') void dayCapture.standby(standby.enabled, false, standby).catch(() => {});
  displayOpen = false;
  displayAccepted = false;
  clearTimeout(timer);
  for (const r of requests) r.abort();
  if (running && !starting)
    guard(async () => {
      await connection();
      const capabilities = await gm.runtime.getCapabilities();
      audioAvailable = !!capabilities.audio && capabilities.methods?.includes('audio.openCapture');
      dayCapture.refreshCapabilities();
      void syncStandby().catch(() => {});
      await poll();
    });
  else if (!running)
    status(
      'Paused by MemoMind. Your work will resume when this plugin returns.',
    );
});
window.addEventListener('pagehide', () => {
  dayCapture.close();
  running = false;
  generation++;
  clearTimeout(timer);
  for (const r of requests) r.abort();
  if (subscription) gm.device.unsubscribeEvents(subscription).catch(() => {});
  gm.close();
});
guard(start);
