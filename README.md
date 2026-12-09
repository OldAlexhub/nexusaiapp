# Nexus Life AI Android

Personal phone and Galaxy Watch companion. Android lives here; the backend and its public dashboard live separately in ../server. The fixed personal server is **https://nexuslife.server.oldalexhub.com**.

## Version 1.9 - phone and Galaxy Watch recorder (2026-12-08)

The MemoMind One glasses are retired. Nexus now records all day with the phone's own microphone, and the Galaxy Watch adds a second microphone. Audio is uploaded to your server, archived and transcribed there. Nexus turns each conversation into memories and proposed follow-ups. The phone's on-device recognizer shows a live draft and covers server outages. Details: [recorder](../server/docs/NEXUS_PHONE_RECORDER.md).

- **Recorder screen** (Today > Recorder): live level, pause 15 min or 1 h, resume, stop, live draft, today's conversations with playback and summaries, upload queue, server transcriber and archive status, watch status, and settings: privacy category, live draft languages, keep silent audio, Wi-Fi only, local days, quality, microphone source, vocabulary.
- **Notification**: shows recording or paused state, with Pause and Resume actions. After a reboot or system kill, Android 14+ requires one tap on "Resume recording", or opening the app.
- **Offline**: recordings queue on the phone and upload when online; sign-out waits until they reach the server.
- Autopilot alerts are ordinary notifications; Galaxy Wearable mirrors them to the watch. Since 1.9.1, Settings > Autopilot shows the daily notification count and controls each kind: after-prayer remembrance (off, Fajr and Maghrib, or every prayer), 0-8 rotating Quranic adhkar and du'as a day within chosen hours (63 items; none repeats until all have been shown), and 1-3 Quran portions a day that continue through the mushaf.

Install:

1. Phone: install `artifacts/Nexus-Life-AI-1.9.6.apk` over the previous release; data and saved watch pairing are kept. **Home opens first, with Start recording immediately visible.** Allow the microphone and notifications. Use the permanent **Record** tab for summaries, watch setup and recording settings. Battery controls are in Record > Settings > Keep it running.
2. Watch: keep both devices on the same Wi-Fi. For first pairing, open Settings > Developer options > Wireless debugging > **Pair new device** on the watch. On the phone, tap **Your watch** on Home (or **Record > Watch**), tap **Install on watch** and enter the six-digit code. If already paired, leave Wireless debugging on its main screen and tap **Connect & install**; no new code is needed. Keep Nexus open until it finishes. The phone carries the matching watch APK, installs it, grants microphone access and opens the watch app. Automatic connection lookup from 1.9.4 remains available (up to 90 seconds, cancellable). Manual address entry is under Advanced. Check that Wireless debugging is off afterward; Wi-Fi can then be turned off. Later updates reuse pairing. `scripts/Install-Watch.ps1` remains a PC alternative. Distribution stays private, outside Google Play.
3. Build: `powershell -File scripts/Build-AndroidRelease.ps1` builds and signs both APKs with `.local/signing`; the same key is required for every update.

**Quiet hours (1.9.3):** both microphones follow the existing server settings `quietStart`, `quietEnd` and `timezone`, including the watch's independent mode. They stop capture during that window and resume afterward if still enabled. Equal start/end times disable quiet hours. The last synced schedule works offline; changes arrive on app sync or the Android background sync (normally every 15 minutes, subject to OS delays). Until settings are available, recording waits. Existing clips can still upload and be transcribed during quiet hours. Your server AI remains the only AI provider.

Sections below are historical.

## Version 1.8 — Autopilot (hands-free glasses alerts)

Settings → **Autopilot** schedules, with no further taps: the five prayer times, remembrance after each prayer (Sahih Muslim 591, 597), morning and evening remembrance (Abu Dawud 5082), a daily Quran portion that advances each day (Tanzil text, Pickthall meaning), Friday preparation, device-calendar alerts before each event, and a morning agenda. Items are ordinary Android notifications; the official MemoMind app forwards them to the glasses through its own notification access, so they do not depend on the Nexus plugin being open. Worship text is bundled and attributed, never generated. Calendar items are read on the phone from every account synced to the device calendar.

Autopilot keeps a rolling seven days armed (calendar: two days) and refreshes on app resume, the 15-minute background checks, boot, app update and whenever the MemoMind glasses connect over Bluetooth — which also restores glasses standby. When enabled, it replaces the server's short "Morning/Evening remembrance" and "Friday reading" presets so the glasses never show both. Professional reminders (meetings) now show their text; only restricted records stay hidden.

One-time setup: calendar and nearby-devices permissions, exact alarms, unrestricted battery, and in MemoMind keep notification display on with Nexus Life AI allowed. The Autopilot screen shows each as a checklist and can send a test to the glasses.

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
