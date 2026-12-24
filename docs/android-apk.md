# Android APK — build it, publish it, users download it from Settings

**How it works:** Settings (bottom section, "Download the Mapstar App") has an
**Android → Download APK** button pointing at `/downloads/mapstar.apk`, served
from this same site. You build the APK in Android Studio, drop the file into
`public/downloads/mapstar.apk`, commit + push — Vercel publishes it. Done.

iOS shows "Coming Soon" for now (Android is the focus).

---

## Part 1 — On your PC (Android Studio)

### 1. Sync the native project (terminal, project root)

```
npx cap sync android
```

This regenerates `android/app/src/main/assets/capacitor.config.json` from
`capacitor.config.ts` and copies the Capacitor plugins in. It is **required**
before every native build (the synced files are git-ignored by design).

### 2. Open the project in Android Studio

1. Launch **Android Studio**.
2. **File → Open…** and select the **`android`** folder inside the project
   (not the project root).
3. If asked “Trust this project?” → **Trust Project**.
4. Wait for **Gradle sync** (bottom-left progress). First time downloads
   Gradle 8.9 + dependencies — needs internet, allow 5–15 minutes.
5. If sync fails complaining about the JDK/Java version:
   **File → Settings** (or Ctrl+Alt+S) → **Build, Execution, Deployment →
   Build Tools → Gradle** → set **Gradle JDK = Embedded JDK** → Apply → sync
   again. (Do not point Gradle at a system JDK 25 — this project targets the
   JDK bundled with Android Studio.)

### 3. Build the APK

Menu **Build → Build APK(s)**.
When it finishes, a notification appears bottom-right — click **locate** to
open the folder, or navigate manually to:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

You should also see **“BUILD SUCCESSFUL”** in the Build output tab.
(If the build fails, copy the red error text from the Build tab and send it
back for a fix — first-build errors are normal.)

### 4. Publish the APK to the website

1. Copy `app-debug.apk` into the project at:
   **`public/downloads/mapstar.apk`** (rename exactly to `mapstar.apk`).
2. Commit and push `main` (Vercel deploys automatically):
   ```
   git add public/downloads/mapstar.apk
   git commit -m "add android apk download"
   git push origin main
   ```
3. When the deploy is Ready, open
   `https://mapstar1.vercel.app/downloads/mapstar.apk` — it should download
   the APK. That's the exact link the Settings button uses.

> Tip: a **release** APK (Build → Generate Signed App Bundle / APK → APK) is
> smaller. Debug is fine for now. If you make a signing keystore later, back
> up the `.jks` file and its password somewhere safe — losing them means
> future updates can't install over this one.

---

## Part 2 — Install & test on the phone you carry

1. On the phone, open **`mapstar1.vercel.app` → Settings → scroll to the
   bottom → “Download the Mapstar App” → Android → Download APK**.
2. Android may warn about installing from the browser: tap **Settings →
   Allow** (“Install unknown apps” for Chrome/your browser) → back → **Install**.
3. Open the installed **Mapstar** app and sign in.
4. Accept the first-launch prompts:
   notifications, microphone/camera, battery (“Allow” / Unrestricted),
   full-screen notifications.
5. Test ringing properly: from a second phone/account, start a voice call
   **with the Mapstar app fully closed and the screen off/locked**. It should
   ring full-screen with sound + vibration (system call UI).
6. Answer/decline from that screen and from the notification actions.

## Updating the app later — AUTOMATED (GitHub Actions)

Web changes (99% of updates) need **no** rebuild — the native shell loads the
live site. Native changes are built automatically:

- Push to `main` touching `android/**`, `capacitor.config.ts`, or
  `package.json` (or run **Actions → Android APK → Run workflow** manually)
  → the workflow in `.github/workflows/android-apk.yml` builds a signed
  release APK, publishes it to the rolling GitHub Release **`android-latest`**,
  and commits an updated `public/downloads/version.json`.
- The in-app **Settings → Download the Mapstar App** section reads
  `version.json`: the download button then points at the new release APK, and
  the installed app (via the `MapstarNative.getVersionCode()` bridge) sees
  “Update available / Update Now” when a newer build exists.

### One-time setup (required before the first automated build)

The workflow needs a signing keystore, stored as GitHub secrets. Do this once:

1. **Create the keystore** (terminal anywhere, e.g. your home folder — *not*
   inside the repo; `*.jks` is git-ignored as a safety net):
   ```
   keytool -genkeypair -v -keystore mapstar-upload.jks -alias mapstar -keyalg RSA -keysize 2048 -validity 10000
   ```
   Answer the prompts (name/org can be anything; **remember both passwords**).
   Android Studio ships `keytool` (in its `jre/bin`), or use any JDK keytool.
2. **Encode it as base64** (PowerShell):
   ```
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\mapstar-upload.jks")) | Set-Clipboard
   ```
   (now on your clipboard)
3. **Add 4 repository secrets** — GitHub repo page → **Settings → Secrets and
   variables → Actions → New repository secret** (repeat 4×):
   | Name | Value |
   |---|---|
   | `MAPSTAR_KEYSTORE_BASE64` | the base64 string from step 2 |
   | `MAPSTAR_KEYSTORE_PASSWORD` | the keystore password you set |
   | `MAPSTAR_KEY_ALIAS` | `mapstar` |
   | `MAPSTAR_KEY_PASSWORD` | the key password you set |
4. **Back up `mapstar-upload.jks` somewhere safe** (password manager / USB).
   Losing it means future updates can't be signed for existing installs.
5. Optional first run: **Actions tab → Android APK → Run workflow**.

> ⚠️ The current downloadable APK (v1.0 in `public/downloads/`) was signed
> with your PC's debug key. The first CI build uses the new upload key, so
> phones with v1.0 installed must **uninstall once** before installing a CI
> build (Android refuses cross-signature updates). After that, updates
> install straight over. (Alternative: base64 your existing
> `%USERPROFILE%\.android\debug.keystore` instead — alias `AndroidDebugKey`,
> passwords `android` — for seamless updates from day one, at the cost of
> using a debug key long-term. Not recommended once you have real users.)

Manual fallback (no CI): build in Android Studio as in Part 1, copy the APK to
`public/downloads/mapstar.apk`, commit + push, and bump `versionCode`/
`versionName` in `public/downloads/version.json` to match.

Icons: after any logo change, run `node scripts/generate-app-icons.mjs`
(regenerates PWA + Android icons from `public/icon.svg`), then
`npx cap sync android` and rebuild/push.
