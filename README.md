# Nexus Life AI Android

Personal companion to MemoMind One. Android lives here; the backend and its public dashboard live separately in ../server. The fixed personal server is **https://nexuslife.server.oldalexhub.com**.

## Use version 1.5

Deploy server 1.5 through the existing Nexus application, then update with artifacts/Nexus-Life-AI-1.5.apk. Do not uninstall first: updating preserves ChatGPT authorization, device keys, preferences and pending work. Use the matching 1.5 MemoMind package when the glasses arrive. Server 1.5 retains the native PDF dashboard reports from 1.4.

Version 1.3.1 retains a valid ChatGPT approval even if the browser closes its local connection, ignores aborted browser preconnects, and reuses the issued registration when retrying. It verifies identity before saving tokens and reports plan access only when granted. After a previously interrupted sign-in, choose Continue with ChatGPT again.

The phone opens to Companion, with Today and Saved beside it. Tell Nexus what you need by typing or short dictation. ChatGPT prepares research, family plans, lessons, feedback and meeting scripts; Nexus shows progress, saves the results and offers undo. The phone does not ask for a server address, username or password.

Share/export a native MemoMind meeting result to Nexus to remember it and connect follow-ups. Recording and native AI stay with MemoMind. Prepared scripts can be copied/shared to the official teleprompter workflow. The connected Nexus plugin can display its own paginated cards and briefings; physical acceptance awaits the glasses.

The MemoMind integration is a separate paired developer package, artifacts/Nexus-Life-MemoMind-1.5.zip. It includes the Web plugin and matching glasses bridge. See [setup and acceptance](docs/MEMOMIND_SETUP.md). Settings > Glasses companion links it once. Thereafter, opening Nexus automatically arms a bounded two-hour responsive window unless paused or background work is disabled. The APK alone does not install the plugin into the official app.

Requests in the plugin automatically show their waiting state and saved answer. Explicitly shared meeting text saves in the background and queues follow-through according to your preferences. Temporary connection failures retry with backoff; completed model output is retained so saving it again does not rerun ChatGPT. Persistent failures remain visible. ChatGPT runs per task, then stops; ordinary prayer, reminder and saved-card updates do not require it. Outside the responsive window Android controls background scheduling, and a suspended MemoMind plugin cannot guarantee immediate display.

Today brings forward learning and project continuation alongside geography-aware prayer and sourced remembrance. Worship includes the full offline Quran, bookmarks and recall practice. Learning includes quizzes, spaced repetition, math/code and listening. Reports and detailed controls stay secondary. Background companion work follows Android scheduling, network and battery limits. See ../server/docs/FEATURE_COVERAGE.md for the restored scope and boundaries.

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

The signed output is artifacts/Nexus-Life-AI-1.5.apk, version code 6, using the existing private key in .local/signing. Preserve that key for future updates. The optional one-use personal enrollment ticket is provisioned by ../server/scripts/provision-personal-device.mjs into ignored .local/personal-device.json; debug builds do not embed it.

Existing authenticated installations register a Keystore public key automatically and renew by signed challenge. Fresh private installs use the one-use ticket. Dashboard Settings can issue a replacement pairing link, without entering server credentials on the phone.

shared/core contains the independently buildable contract copy; update it using npm run sync:android from the server after canonical schema changes. memomind contains the connected official SDK plugin. Build/check its paired package using python scripts/Build-MemoMind.py with the documented local toolkit.

ChatGPT authorization and inference stay on Android. AI work processes in Nexus or bounded Android background tasks; the server stores/queues work and runs schedules independently. See the server [companion guide](../server/docs/COMPANION.md), [test report](../server/docs/TEST_REPORT.md) and [known limits](../server/docs/KNOWN_ISSUES.md).
