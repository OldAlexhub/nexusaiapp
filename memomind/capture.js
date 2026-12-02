import { opusRecordingToWav } from './vendor/recording-playback.js';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export function joinOpus(chunks) {
  const size = chunks.reduce((n, c) => n + c.data.length, 0);
  const data = new Uint8Array(size), frameLengths = []; let offset = 0;
  for (const chunk of chunks) { data.set(chunk.data, offset); offset += chunk.data.length; frameLengths.push(...chunk.frameLengths); }
  return { data, frameLengths };
}

/** SDK audio stays in the phone's private plugin storage and a direct WebRTC channel. */
export function createDayCapture(gm, api, onState) {
  let db, session, capture, reader, peer, channel, sending = false, stopped = true, sequence = 0;
  let chunks = [], partialId = '', segmentStart = '', gap = false, language = 'auto';
  let deviceId = '', retryTimer, pendingAck, opening = false, consuming;
  let automatic = false, available = false, blocked = false, nextStart = 0, standbyOptions = {}, stopping;
  let generation = 0, disposed = false;
  const notify = message => onState({ recording: !stopped, message });
  const database = async () => {
    if (db) return db;
    db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('nexus-day-capture-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('audio', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Private audio storage is unavailable. Capture was not started.'));
    });
    return db;
  };
  const store = async (action, value) => {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('audio', action === 'getAll' ? 'readonly' : 'readwrite');
      const request = tx.objectStore('audio')[action](value);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(new Error('Audio could not be kept on this phone. Capture has paused.'));
      tx.onabort = tx.onerror;
    });
  };
  async function checkpoint(complete = false) {
    if (!chunks.length) return;
    const recording = joinOpus(chunks);
    await store('put', { id: partialId, sessionId: session.id, deviceId, sequence,
      startedAt: segmentStart, durationMs: recording.frameLengths.length * 20, discontinuity: gap,
      language, recording, complete });
    if (complete) { chunks = []; partialId = ''; sequence++; gap = false; }
  }
  async function connect() {
    if (channel?.readyState === 'open') return;
    peer?.close();
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This MemoMind runtime does not support the phone-local audio connection. Shared transcripts remain available.');
    peer = new RTCPeerConnection({ iceServers: [] });
    const current = peer;
    channel = current.createDataChannel('nexus-local-audio', { ordered: true });
    channel.binaryType = 'arraybuffer';
    channel.onmessage = event => {
      try {
        const message = JSON.parse(event.data);
        if (message.id === pendingAck?.id) {
          if (message.type === 'saved') pendingAck.resolve();
          else pendingAck.reject(new Error('On-device transcription needs a retry. Open Nexus to check its status.'));
        }
      } catch { /* malformed messages never discard local audio */ }
    };
    channel.onclose = () => pendingAck?.reject(new Error('Phone transcription disconnected. Audio stays on this phone.'));
    await current.setLocalDescription(await current.createOffer());
    for (let i = 0; i < 50 && current.iceGatheringState !== 'complete'; i++) await pause(100);
    const id = crypto.randomUUID();
    await api('/capture/bridge', { id, offer: current.localDescription.sdp });
    for (let i = 0; i < 30; i++) {
      if (current !== peer) throw new Error('Phone connection changed');
      const result = await api(`/capture/bridge/${id}`);
      if (result.answer) { await current.setRemoteDescription({ type: 'answer', sdp: result.answer }); break; }
      await pause(1000);
    }
    for (let i = 0; i < 100 && channel.readyState !== 'open'; i++) await pause(100);
    if (channel.readyState !== 'open') throw new Error('Waiting for your phone · reconnecting automatically');
  }
  async function drain() {
    if (disposed || sending || opening) return;
    sending = true;
    try {
      const jobs = (await store('getAll')).filter(j => j.complete).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      if (!jobs.length) return;
      deviceId = (await api('/status')).id;
      for (const job of jobs) {
        if (job.deviceId !== deviceId) throw new Error('Saved audio belongs to the previous plugin connection. Reconnect that account before retrying.');
        await connect();
        notify(`Transcribing on your phone · ${jobs.length} queued segment(s)`);
        const wav = await opusRecordingToWav(job.recording);
        const pcm = (await wav.arrayBuffer()).slice(44);
        const { recording, complete, deviceId: unused, ...metadata } = job;
        let timeout;
        const receipt = new Promise((resolve, reject) => {
          pendingAck = { id: job.id, resolve, reject };
          timeout = setTimeout(() => reject(new Error('Phone transcription timed out. Audio is retained for retry.')), 180000);
        });
        // Attach rejection immediately, including while binary writes are in progress.
        receipt.catch(() => {});
        try {
          channel.send(JSON.stringify({ type: 'audio', ...metadata, bytes: pcm.byteLength }));
          for (let offset = 0; offset < pcm.byteLength; offset += 16384) {
            const deadline = Date.now() + 10000;
            while (channel.bufferedAmount > 262144) {
              if (Date.now() > deadline || channel.readyState !== 'open') throw new Error('Phone audio connection stalled');
              await pause(20);
            }
            channel.send(pcm.slice(offset, offset + 16384));
          }
          await receipt;
          await store('delete', job.id);
        } finally { clearTimeout(timeout); pendingAck = null; }
      }
      notify(stopped ? 'Stopped · all captured text saved' : 'Recording · speech is transcribed on this phone');
    } catch (e) { peer?.close(); peer = null; channel = null; notify(e.message); }
    finally { sending = false; }
  }
  async function stop(message = 'Paused · finishing saved audio', preserveStandby = false) {
    generation++;
    if (!preserveStandby) automatic = false;
    if (stopping) return stopping;
    stopping = finishStop(message).finally(() => { stopping = null; });
    return stopping;
  }
  async function finishStop(message) {
    stopped = true;
    await capture?.stop().catch(() => {});
    await consuming?.catch(() => {});
    await checkpoint(true);
    if (session) {
      await api(`/capture/sessions/${session.id}/stop`, { endedAt: new Date().toISOString() }).catch(() => {});
      session = null;
    }
    capture = null; notify(message); void drain();
  }
  async function start(options = {}) {
    const revision = generation;
    if (stopping) await stopping;
    if (disposed || revision !== generation) return;
    if (opening || !stopped) return;
    opening = true;
    try {
      await database();
      const pending = await store('getAll');
      if (pending.length >= 20) throw new Error('Ten minutes of audio are waiting. Finish transcription before recording more.');
      deviceId = (await api('/status')).id;
      language = options.language || 'auto';
      notify('Connecting to on-device transcription…');
      await connect();
      if (disposed || revision !== generation) throw new Error('Standby paused');
      session = { id: crypto.randomUUID(), startedAt: new Date().toISOString(), classification: options.classification || 'personal' };
      await api('/capture/sessions', session);
      if (disposed || revision !== generation) throw new Error('Standby paused');
      capture = await gm.audio.openCapture({ pickupMode: 'frontBalanced', noiseReduction: true,
        profile: 'reliable' });
      if (disposed || revision !== generation) { await capture.stop().catch(() => {}); throw new Error('Standby paused'); }
      reader = capture.stream.getReader(); stopped = false; sequence = 0;
      notify('Recording · speech is transcribed on this phone');
      consuming = (async () => {
        let previousSequence, failure;
        try {
          while (!stopped) {
            const { value, done } = await reader.read(); if (done) break;
            if (!partialId) { partialId = crypto.randomUUID(); segmentStart = new Date(Date.now() - value.durationMs).toISOString(); }
            gap ||= value.discontinuity || value.droppedFrameCount > 0 || previousSequence !== undefined && value.sequence !== previousSequence + 1;
            previousSequence = value.sequence;
            chunks.push({ data: value.data.slice(), frameLengths: [...value.frameLengths] });
            const complete = chunks.reduce((n, c) => n + c.frameLengths.length, 0) >= 1500;
            await checkpoint(complete);
            if (complete) {
              void drain();
              if ((await store('getAll')).length >= 20) throw new Error('Capture paused: ten minutes of audio are waiting for the phone. Retry transcription to continue.');
            }
          }
        } catch (e) { failure = e.message; }
        finally {
          stopped = true;
          await capture?.stop().catch(() => {});
          await checkpoint(true).catch(e => notify(e.message));
          reader?.releaseLock(); reader = null;
          if (session) await api(`/capture/sessions/${session.id}/stop`, { endedAt: new Date().toISOString() }).catch(() => {});
          session = null;
          nextStart = Date.now() + 15000;
          notify(failure || (automatic ? 'On standby · reconnecting to your glasses' : 'Capture ended · saved audio is finishing on your phone'));
          void drain();
        }
      })();
      ensureTimer();
    } catch (e) {
      stopped = true;
      if (session) await api(`/capture/sessions/${session.id}/stop`, { endedAt: new Date().toISOString() }).catch(() => {});
      session = null;
      notify(e.message); throw e;
    }
    finally { opening = false; }
  }
  async function recover() {
    for (const job of await store('getAll')) if (!job.complete) await store('put', { ...job, complete: true, discontinuity: true });
    ensureTimer();
    void drain();
  }
  function ensureTimer() {
    if (!retryTimer) retryTimer = setInterval(() => { void drain(); void reconcile(); }, 15000);
  }
  async function reconcile() {
    if (disposed || !automatic || !available || blocked || !stopped || opening || stopping || Date.now() < nextStart) return;
    nextStart = Date.now() + 30000;
    try { await start(standbyOptions); }
    catch (e) {
      // A denied capability is not a transient connection: never prompt in a loop.
      blocked = /permission|not.granted|undeclared|not.support/i.test(e.code || e.message);
      notify(blocked ? 'Glasses audio is unavailable in this MemoMind session' : 'On standby · reconnecting automatically');
    }
  }
  return { start, stop, retry: drain, recover,
    async standby(enabled, connected, options = {}) {
      automatic = enabled; available = connected; standbyOptions = options;
      ensureTimer();
      if (!enabled || !connected) { await stop(enabled ? 'On standby · waiting for your glasses' : 'Standby paused', true); return; }
      await reconcile();
    },
    refreshCapabilities() { blocked = false; nextStart = 0; },
    close() { disposed = true; generation++; stopped = true; clearInterval(retryTimer); void capture?.stop().catch(() => {}); peer?.close(); },
  };
}
