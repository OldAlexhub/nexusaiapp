// Emulator-only harness. Bundle directly into src/debug/assets/index.android.bundle; never ship it.
import React, { useEffect } from 'react';
import { AppRegistry, Text } from 'react-native';
import { Native } from '../src/native';
import { useApp } from '../src/state';
import { startCaptureBridge, useCapture, captureBackgroundTask } from '../src/captureBridge';
if (!__DEV__) throw new Error('Capture QA is debug-only');
function CaptureQA() {
  useEffect(() => {
    const unsub = useCapture.subscribe(s => console.log('CAPTURE_QA', JSON.stringify(s)));
    (async () => {
      const baseUrl = 'http://10.0.2.2:3003';
      const response = await fetch(baseUrl + '/api/auth/login', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Nexus-Client': 'android' },
        body: JSON.stringify({ email: 'owner@example.test', password: 'local-testing-passphrase' }) });
      if (!response.ok) throw new Error('Start the isolated QA server and fixtures first');
      const login = await response.json();
      const session = { baseUrl, token: login.token, ownerId: login.user.id, name: 'Capture QA' };
      await Native.setSession(JSON.stringify(session));
      useApp.setState({ session, ready: true });
      await startCaptureBridge();
    })().catch(e => console.log('CAPTURE_QA_ERROR', e.message));
    return unsub;
  }, []);
  return <Text style={{ padding: 40 }}>Isolated on-device transcription test</Text>;
}
AppRegistry.registerComponent('nexus_life_ai', () => CaptureQA);
AppRegistry.registerHeadlessTask('NexusCaptureTask', () => captureBackgroundTask);
