# Nexus Life AI Android

Personal companion to MemoMind One. Android lives here; the backend and its public dashboard live separately in ../server. The fixed personal server is **https://nexuslife.server.oldalexhub.com**.

## Use version 1.6

Deploy server 1.6, update Android in place using artifacts/Nexus-Life-AI-1.6.apk, and import the matching artifacts/Nexus-Life-MemoMind-1.6.zip in MemoMind. Existing app data, keys and pending work are retained. The active assistant uses the server-configured Nexus mylife specialist; legacy ChatGPT credentials are not used.

Start on-device transcription in Glasses, then start Day Capture in the MemoMind plugin. The phone locally transcribes SDK audio before sending text to Nexus. Today > Moments shows source transcripts, journals and follow-up proposals. The signed APK includes the checksum-verified multilingual Whisper tiny model. Capture keeps at most approximately ten minutes of pending audio and pauses when full.

See the [setup, comparison and limits](../server/docs/NEXUS_DAY_CAPTURE.md). The live specialist still needs its published application boundaries corrected. Exact MemoMind+ parity and uninterrupted all-day physical capture are not yet verified. Existing native MemoMind features and text Share/export remain available.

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
