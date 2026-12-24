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

## Updating the app later

Web changes (99% of updates) need **no** rebuild — the native shell loads the
live site. Rebuild + replace `public/downloads/mapstar.apk` only when native
code, permissions, icons, or the Capacitor version change. Users just
re-download and install over the old one.
