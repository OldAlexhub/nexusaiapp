# Nexus Life AI Android

Personal companion to MemoMind One. Android lives here; the backend and its public dashboard live separately in ../server. The fixed personal server is **https://nexuslife.server.oldalexhub.com**.

## Use version 1.7

Android 1.7 and the matched MemoMind 1.7 package automatically enter standby after linking and the host's initial grants. The phone receiver and plugin reconnect automatically; Pause persists across reopen. The conversation shows standby and real server progress. Speech is transcribed on the phone and saved requests flow into the app without per-save approvals.

Update in place with `artifacts/Nexus-Life-AI-1.7.apk` and the checked `artifacts/Nexus-Life-MemoMind-1.7.zip`; preserve existing app data. The server uses its configured Nexus specialist and migration 009 recovers old integration-update failures. No model key or legacy ChatGPT credential is sent to the plugin.

See [standby behavior and limits](../server/docs/NEXUS_STANDBY.md) and [exact emulator/live-model evidence](../server/docs/TEST_REPORT.md). Physical glasses and all-day endurance remain unverified. The official host still controls permission, connection and lifecycle.

## Develop and build

Use Android Studio's JDK, the Android SDK and Node.js 24 LTS.

```powershell
npm ci
npm start
npm run android
npx tsc --noEmit
npm test -- --runInBand
powershell -NoProfile -File scripts/Build-AndroidRelease.ps1
```

The signed output is artifacts/Nexus-Life-AI-1.6.apk, version code 7, using the existing private key in .local/signing. Preserve that key for future updates. The optional one-use personal enrollment ticket is provisioned by ../server/scripts/provision-personal-device.mjs into ignored .local/personal-device.json; debug builds do not embed it.

Existing authenticated installations register a Keystore public key automatically and renew by signed challenge. Fresh private installs use the one-use ticket. Dashboard Settings can issue a replacement pairing link, without entering server credentials on the phone.

shared/core contains the independently buildable contract copy; update it using npm run sync:android from the server after canonical schema changes. memomind contains the connected official SDK plugin. Build/check its paired package using python scripts/Build-MemoMind.py with the documented local toolkit.

Nexus LLM inference runs on the server. Audio transcription runs locally on Android; only text goes to Nexus. See the server [test report](../server/docs/TEST_REPORT.md) and [known limits](../server/docs/KNOWN_ISSUES.md).
