import { create } from 'zustand';
import { RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import { initWhisper, type WhisperContext } from 'whisper.rn/index';
import { z } from 'zod';
import { Native, cached, saveCache } from './native';
import { request, ApiError } from './services';
import { useApp } from './state';

export const useCapture = create<{ enabled: boolean; phase: string; error: string; processed: number }>(() => ({ enabled: false, phase: 'Stopped', error: '', processed: 0 }));
const headerSchema = z.object({ type: z.literal('audio'), id: z.uuid(), sessionId: z.uuid(),
  sequence: z.number().int().min(0), startedAt: z.string().datetime({ offset: true }),
  durationMs: z.number().int().min(1).max(60000), discontinuity: z.boolean(),
  bytes: z.number().int().min(2).max(1920000), language: z.enum(['en', 'ar', 'auto']).default('auto') }).strict();
let context: WhisperContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;
let activeOwner = '';
let stopping: Promise<void> | null = null;
let starting: Promise<void> | null = null;
let transcription: Promise<void> = Promise.resolve();
const peers = new Map<string, RTCPeerConnection>();
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function startCaptureBridge() {
  if (stopping) await stopping;
  if (starting) return starting;
  starting = startBridge().finally(() => { starting = null; });
  return starting;
}
async function startBridge() {
  if (timer) return;
  useCapture.setState({ phase: 'Loading on-device speech recognition', error: '' });
  try {
    activeOwner = useApp.getState().session?.ownerId ?? '';
    if (!activeOwner) throw new Error('Connect to Nexus first');
    context ??= await initWhisper({ filePath: 'speech/ggml-tiny.bin', isBundleAsset: true, useGpu: false });
    if (!(await Native.captureServiceStatus())) await Native.captureService(true);
    for (let i = 0; i < 50 && !(await Native.captureServiceStatus()); i++) await sleep(100);
    if (!(await Native.captureServiceStatus())) throw new Error('Android could not start transcription. Keep Nexus open and retry.');
    useCapture.setState({ enabled: true, phase: 'On standby · ready for your glasses' });
    timer = setInterval(() => { void poll(); }, 3000);
    await poll();
  } catch (e: any) { useCapture.setState({ enabled: false, error: e.message, phase: 'Speech recognition unavailable' }); throw e; }
}
export async function stopCaptureBridge() {
  if (stopping) return stopping;
  stopping = stopBridge().finally(() => { stopping = null; });
  return stopping;
}
async function stopBridge() {
  if (timer) clearInterval(timer); timer = null;
  useCapture.setState({ enabled: false, phase: 'Stopped' });
  for (const peer of peers.values()) peer.close(); peers.clear();
  await transcription;
  await context?.release(); context = null;
  await Native.captureService(false);
}
export async function captureBackgroundTask() {
  // Rebuild the receiver when Android recreates the process. Native owns Pause.
  try {
    const raw = await Native.getSession();
    if (!raw) return;
    if (!useApp.getState().session) useApp.setState({ session: JSON.parse(raw) });
    if (!(await Native.captureServiceStatus())) return;
    await startCaptureBridge();
    while (await Native.captureServiceStatus()) await sleep(3000);
  } finally { await stopCaptureBridge(); }
}
async function poll() {
  if (polling || !useCapture.getState().enabled) return;
  polling = true;
  try {
    if (useApp.getState().session?.ownerId !== activeOwner) { void stopCaptureBridge(); return; }
    if (!(await Native.captureServiceStatus())) { void stopCaptureBridge(); return; }
    const { items } = await request('/capture/bridges');
    useCapture.setState({ error: '' });
    for (const offer of items) {
      if (peers.has(offer.id) || peers.size >= 2) continue;
      await connect(offer);
    }
  } catch (e: any) { useCapture.setState({ error: e.message }); }
  finally { polling = false; }
}
async function connect(offer: any) {
  // No STUN or TURN: audio is sent directly to the companion, never relayed by a server.
  const peer = new RTCPeerConnection({ iceServers: [] });
  peers.set(offer.id, peer);
  let channel: any;
  const close = () => { peer.close(); peers.delete(offer.id); };
  peer.addEventListener('connectionstatechange', () => {
    if (['failed', 'closed', 'disconnected'].includes(peer.connectionState)) close();
  });
  peer.addEventListener('datachannel', event => {
    channel = event.channel;
    channel.binaryType = 'arraybuffer';
    let header: z.infer<typeof headerSchema> | null = null;
    let chunks: Uint8Array[] = [], received = 0, busy = false;
    channel.addEventListener('message', (event: any) => {
      try {
        if (!useCapture.getState().enabled || useApp.getState().session?.ownerId !== activeOwner) { close(); return; }
        if (typeof event.data === 'string') {
          if (busy || header) throw new Error('Wait for the previous transcript');
          header = headerSchema.parse(JSON.parse(event.data));
          if (header.bytes !== Math.round(header.durationMs * 32)) throw new Error('Invalid PCM duration');
          chunks = []; received = 0;
          return;
        }
        if (!header || !(event.data instanceof ArrayBuffer)) throw new Error('Audio metadata is missing');
        received += event.data.byteLength;
        if (received > header.bytes) throw new Error('Audio exceeds its declared size');
        chunks.push(new Uint8Array(event.data));
        if (received !== header.bytes) return;
        const job = header, pcm = new Uint8Array(received); let offset = 0;
        for (const chunk of chunks) { pcm.set(chunk, offset); offset += chunk.length; }
        header = null; chunks = []; busy = true;
        transcription = transcription.then(async () => {
          if (!context || !useCapture.getState().enabled) throw new Error('Transcription stopped');
          useCapture.setState({ phase: 'Transcribing on this phone', error: '' });
          const { type, bytes, language, ...metadata } = job;
          const previous = await request(`/capture/segments/${job.id}`).catch(e => {
            if (e instanceof ApiError && e.status === 404) return null;
            throw e;
          });
          if (previous) {
            if (previous.session_id !== job.sessionId || previous.device_id !== offer.device_id || previous.sequence !== job.sequence ||
              Date.parse(previous.started_at) !== Date.parse(job.startedAt) || previous.duration_ms !== job.durationMs || previous.discontinuity !== job.discontinuity)
              throw new Error('This segment ID was already used for different audio');
            if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'saved', id: job.id, recordId: previous.record_id }));
            useCapture.setState({ phase: 'Ready for the next conversation', error: '' });
            return;
          }
          const captureSession = useApp.getState().session;
          const key = `capture-transcript:${captureSession?.ownerId}:${job.id}`;
          let saved = await cached<any>(key);
          if (!saved) {
            const samples = pcm.byteLength / 2, view = new DataView(pcm.buffer);
            let energy = 0;
            for (let i = 0; i < samples; i++) energy += (view.getInt16(i * 2, true) / 32768) ** 2;
            // Silence gating avoids common Whisper hallucinations on silent capture frames.
            // whisper.rn 0.7.4's native requireAudioBufferArgument calls decodePcm16.
            // Its older TypeScript Float32 comment is incorrect for this pinned native version.
            const answer = energy / samples < 0.000005 ? { result: '', isAborted: false } : await context.transcribeData(pcm.buffer, {
              language, translate: false, maxThreads: 4, temperature: 0,
            }).promise;
            if (answer.isAborted) throw new Error('Transcription interrupted; audio is retained in MemoMind');
            saved = { deviceId: offer.device_id, ...metadata, text: answer.result.trim() };
            await saveCache(key, saved);
          }
          if (useApp.getState().session?.ownerId !== captureSession?.ownerId) throw new Error('Account changed; transcript retained for the original account');
          const result = await request('/capture/text', saved);
          if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'saved', id: job.id, recordId: result.recordId }));
          await saveCache(key, null);
          useCapture.setState(s => ({ processed: s.processed + (result.recordId ? 1 : 0), phase: 'Ready for the next conversation' }));
        }).catch((e: any) => {
          useCapture.setState({ error: e.message, phase: 'Transcript saved on phone · reconnecting automatically' });
          if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'retry', id: job.id }));
        }).finally(() => { busy = false; });
      } catch (e: any) { useCapture.setState({ error: e.message }); close(); }
    });
  });
  try {
    await peer.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: offer.offer }));
    await peer.setLocalDescription(await peer.createAnswer());
    for (let i = 0; i < 50 && peer.iceGatheringState !== 'complete'; i++) await sleep(100);
    await request(`/capture/bridges/${offer.id}/answer`, { answer: peer.localDescription?.sdp });
    setTimeout(() => { if (peer.connectionState !== 'connected') close(); }, 30000);
  } catch (e) { close(); throw e; }
}
