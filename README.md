# Nexus Life AI Android

Personal Android companion to MemoMind One. The server is a separate sibling folder: `../server`. The default server address is **https://nexuslife.server.oldalexhub.com**.

## Develop

Use Android Studio's JDK, the Android SDK and Node.js 24 LTS.

```powershell
npm ci
npm start
npm run android
```

The React Native project lives directly here: `android/`, `src/` and `App.tsx`. `shared/core/` contains local copies of the server's contracts so the Android project can build independently. Update these from the server with `npm run sync:android` when changing shared schemas.

## Build a signed personal APK

```powershell
powershell -NoProfile -File scripts/Build-AndroidRelease.ps1
```

Output: `artifacts/Nexus-Life-AI-1.0.apk`. The generated release key and credentials are private in `.local/signing/`; back them up privately and preserve them for app updates. They are excluded from Git.

Connect ChatGPT from Settings on the phone. Authorization, credentials and inference remain on Android. Prayer times follow opted-in geography and timezone, with manual location, calculation-method and mosque overrides. The companion preserves the official MemoMind app's pairing, recording, captions, translation and navigation workflows. The optional display-only briefing plugin lives in `memomind/`.

Type check with `npx tsc --noEmit`. Server deployment and dashboard instructions are in [the server README](../server/README.md). See the server's [test report](../server/docs/TEST_REPORT.md) and [known limitations](../server/docs/KNOWN_ISSUES.md) for device validation status.
