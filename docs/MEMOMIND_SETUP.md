# Nexus Life on MemoMind - version 1.3

The Android app, server and MemoMind developer plugin work together. The Android APK alone does not install software into the glasses.

## Update order

1. Deploy `../server/artifacts/Nexus-Life-Server-1.3.zip` through your existing Nexus application. Keep its database and settings. The dashboard remains inside `server/public/`; the hostname stays `nexuslife.server.oldalexhub.com`.
2. Install `artifacts/Nexus-Life-AI-1.3.apk` over the existing Nexus Android installation. Keep app storage and ChatGPT authorization. It uses version code 4 and the original release signing key.
3. When the glasses arrive, pair them in the official MemoMind app. Use the official Desktop Studio with `artifacts/Nexus-Life-MemoMind-1.3.zip`. The selected phone plugin must be **Nexus Life 1.3.0** and the glasses plugin **GM Web Bridge 2** (`com.gm.example.web-bridge`). The bundle includes the matching review attachments.
4. Follow Studio's import/QR flow into MemoMind **Settings > Memo Lab > Developer Workbench** (wording can vary by app version). The app and computer need the same trusted network for installation. The official app retains an imported package; normal subsequent launches do not need the computer.
5. Open the Nexus plugin. Once, enter its connection code in Nexus **Settings > Glasses companion**. This grants only the revocable glasses connection; no account password or server address is entered.
6. Choose **Start session and open MemoMind** in Nexus when you want prompt ChatGPT processing while using the glasses. The visible Android session lasts at most two hours and has a Stop notification. Ordinary background work remains subject to Android scheduling.

The owner's S24 Ultra has official MemoMind 1.3.84 (128). Memo Lab was observed on the actual phone; Developer Workbench access, package import and firmware compatibility are not yet verified. The owner has not received the glasses. An account/app/firmware restriction can still prevent developer-plugin use; a successful build is not proof of access.

## What appears

Nexus gathers short cards from saved context: geographic next prayer, attributed duaa/dhikr, allowed reminders, commitments, family events, learning/review, project next steps, meeting scripts and safe companion replies. Restricted, deleted and expired sources are excluded. Saved items also offer **Show on glasses**.

Tap the glasses control to advance a page. Double tap opens actions; tap selects and double tap confirms. Hold closes the display. These are the official simulator's button mappings; verify the device's actual controls after arrival. The preview keeps the native 600 x 350 proportions, with Arabic shaped by the phone canvas before bitmap delivery.

The plugin can queue complementary requests such as a meeting briefing, next lesson or date-night plan. ChatGPT runs on the authorized Android phone, Nexus saves the result, and the active plugin refreshes it. Requests and failed actions remain visible and saved. Suspended plugins stop network/display work and resume when the official host permits.

## Native MemoMind boundary

MemoMind retains pairing, recording, transcription, translation, navigation, audio and its native AI. Its reviewed public SDK does not expose a general native-AI transcript feed or insertion into the native teleprompter. Share/export native meeting results into Nexus; Copy/Share prepared scripts into the official workflow. Nexus can display its own paginated briefing through the plugin. It does not claim control of MemoMind's native teleprompter or always-on execution over native apps.

## Build and evidence

`python scripts/Build-MemoMind.py` uses the pinned official toolkit at `fc11250cc2e302977df60338089f3c4c2400d8cf`, its MMPKG packager and `check_pair.py --delivery --bundle`. The ZIP is assembled in the documented four-file format; it was not exported or executed by Desktop Studio. The matching GMP/review artifacts are preserved under `artifacts/memomind/`.

Browser Studio exercises the Web Bridge, not the GMP binary. See `../server/docs/TEST_REPORT.md` for exact evidence. Remaining acceptance includes actual installation, display/Arabic readability, buttons, suspension/coexistence, Bluetooth reconnect, screen-off behavior and real ChatGPT responses on the owner account.

Official references: [toolkit and Desktop Studio](https://github.com/memomind-open/plugin-open-platform), [hardware setup](https://open-platform.memo-mind.com/docs/get-started/quickstart/hardware/?lang=en), [lifecycle](https://open-platform.memo-mind.com/docs/build/background-lifecycle/?lang=en).
