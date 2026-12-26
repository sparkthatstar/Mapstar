# Mapstar native calling (Capacitor Android/iOS)

The web app (`mapstar1.vercel.app`) is the single codebase. The native
shells load it remotely (`server.url` in `capacitor.config.ts`) and add
platform calling powers the browser can't provide:

- **Android**: FCM call pushes → Telecom self-managed `ConnectionService`
  (system incoming-call UI, lock screen, Bluetooth/headset answer) with a
  `phoneCall` foreground-service + full-screen-intent fallback.
- **iOS**: PushKit VoIP pushes → CallKit system incoming-call UI
  (answer/reject from lock screen, system audio routing).
- **Both**: signaling, auth, call state, and history stay in Supabase
  Postgres via the existing `/api/call` actions (DB-backed, ~1s polling in
  the WebView + push wake-up when closed). No media is recorded or stored.

## Flow

1. Caller taps Voice/Video Call → overlay initiates (`/api/call initiate`,
   payload now includes `video`) → callee gets a Web Push **and** (native
   builds) an FCM/APNs VoIP push with the same `callId` payload.
2. Callee device: Telecom/CallKit reports the incoming call → system rings.
   Answer/reject from system UI forwards into the WebView as
   `mapstar-incoming-call` / `mapstar-call-control` events
   (`src/lib/native-calls.ts`), which the call overlay consumes
   (`handleAcceptCall` / `handleRejectCall`).
3. SDP/ICE exchange uses the existing `/api/call` signal actions; ICE
   restart renegotiation recovers network handovers (2 attempts, then hangup).
4. Unanswered hangups write a MISSED log card in chat **and** push a
   missed-call notification to the callee outside the app.

## One-time setup you must do

### Bundle ID
`capacitor.config.ts` uses `com.mapstar.app`. If you use another id, change
it there **and** in Firebase/Apple configs, then run `npx cap sync`.

### Android (Firebase)
1. Firebase Console → create Android app with package `com.mapstar.app`.
2. Download `google-services.json` → place at `android/app/google-services.json`
   (the build applies the google-services plugin only when this file exists).
   ✅ Done: `google-services.json` for project `mapstar-pro` is now committed
   (`android/app/google-services.json`, package `com.mapstar.app`); root
   `android/build.gradle` already carries the google-services 4.4.2 classpath
   (Groovy equivalent of the Kotlin-DSL snippet) and `firebase-messaging` is a
   direct app dependency. ⚠️ Restrict the API key in Google Cloud Console →
   APIs & Services → Credentials → Android key → Application restrictions →
   Android apps → package `com.mapstar.app` + your SHA-1 (debug + release).
3. Build: install JDK 17 + Android SDK, then
   `npx cap sync android` and open `android/` in Android Studio (or
   `cd android && ./gradlew assembleDebug`).
4. The native Kotlin/Java sources in `android/app/src/main/java/com/mapstar/app/`
   (`MapstarConnectionService`, `IncomingCallService`,
   `MapstarFirebaseMessagingService`, `MainActivity`) were written without an
   Android SDK in the authoring environment — expect minor first-build fixes
   (imports/API levels) and verify the Telecom self-managed flow on a device.

### iOS (Apple)
1. Needs a Mac with Xcode. Open `ios/App/App.xcworkspace`.
2. Set the team + bundle id, add **Push Notifications** capability and
   **Background Modes → Voice over IP** (plist entries already added).
3. Upload an APNs Auth Key (.p8) to Firebase (if using FCM to reach iOS) or
   configure VoIP pushes from your server (PushKit needs the .p8-based
   provider token; payload keys: `callId`, `callerName`, `channelId`, `video`).
4. `NativeCallPlugin.swift` (App target) bridges CallKit actions to JS;
   confirm it registers on first Xcode build.
5. `npx cap sync ios` after any web/config change.

### TURN (production reliability)
The `/api/turn-credentials` endpoint merges relay sources in this order
(deduped by first URL), always behind the client's STUN list:

1. **Cloudflare Calls API (recommended)** — enable TURN for the account, then
   set `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` (token permission:
   Account → Calls → Edit; legacy `CLOUDFLARE_AUTH_EMAIL` +
   `CLOUDFLARE_API_KEY` also supported). The server mints ephemeral
   credentials via `POST /accounts/{id}/calls/turn/credentials` and caches
   them until shortly before their TTL (`CLOUDFLARE_TURN_TTL`, default 86400).
2. Static provider env: `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`.
3. `TURN_CREDENTIALS_URL` provider endpoint returning `iceServers`.
4. Cloudflare's public speed-test ephemeral TURN (no env needed — dev-grade
   last resort so calls still connect with zero configuration).

All sources are optional and independently fail-soft: a missing/broken
source never breaks the endpoint, and STUN-only still works on friendly NATs.

Bandwidth tracking: clients report relay candidate-pair byte counters
(`getStats()`) during connected calls to `POST /api/call {action:'turn-usage'}`;
Star Power → **API Management** aggregates month/30-day GB and warns when
checkpoints (default 1/5/10/25 GB) are crossed. The same tab shows a
0→1000+ GB billing-period bar (scale extends past 1000 GB as usage grows);
the period auto-rolls monthly and can be reset manually there. The same tab holds the
global TURN enable/disable toggle (`/api/admin/api-management`).

## Permissions

Settings → **Device Access & Hardware Controls** → **Enable Voice & Video
Calls** requests microphone + camera in one tap, then notifications + push
subscription (needed for ringing when the app is closed). Individual
Mic/Camera/Notification rows remain for granular control.

## Permission deep links

Browsers/OSes never re-show a permission prompt after a denial. When a call
tap detects `denied` state (or the prompt is refused), the app now offers
**Open App Settings**:

- **Android**: `window.MapstarNative.openPermissionSettings()` (JS bridge in
  `MainActivity`) opens `ACTION_APPLICATION_DETAILS_SETTINGS` for the app —
  the exact page with Microphone/Camera/Notifications toggles.
- **iOS**: `NativeCall.openPermissionSettings()` opens
  `UIApplication.openSettingsURLString` — this app's page in iOS Settings.
- **Web/PWA**: falls back to the in-app Settings tab
  (Device Access & Hardware Controls) with unblock guidance, since browsers
  expose no API to jump to their site-settings page.

## Testing checklist

- [ ] Two devices, both apps killed: voice call rings on callee lock screen
- [ ] Same for video call; answer via system UI; media both ways
- [ ] Reject via system UI → caller sees “Call Declined”, declined log in chat
- [ ] Let it ring out / caller cancels → missed-call push + MISSED log card
- [ ] Answer, then toggle Wi-Fi off/on (network handover) → ICE restart recovers
- [ ] Speaker toggle routes to loudspeaker (Android `setSinkId` devices)
- [ ] Airplane-mode peer: call times out cleanly, no stuck ringing
