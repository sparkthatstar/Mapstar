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

The workflow needs a signing keystore, stored as GitHub secrets. Everything
below is done **once**. `keytool` is a small program that comes with
Android Studio / Java — nothing extra to install. `*.jks` files are
git-ignored as a safety net; never commit one.

#### Part A — Create the key in PowerShell (Windows)

1. Press the **Windows key + R** together, type `powershell`, press **Enter**.
   A dark/blue window opens — that is PowerShell. Leave it open.
2. Move to your home folder (the key file will be created there):
   ```
   cd $HOME
   ```
3. Paste this command and press Enter (in PowerShell, **right-click** pastes):
   ```
   keytool -genkeypair -v -keystore mapstar-upload.jks -alias mapstar -keyalg RSA -keysize 2048 -validity 10000
   ```
   *If you get “keytool is not recognized…”, Android Studio's copy is used
   instead — paste this full-path version:*
   ```
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore mapstar-upload.jks -alias mapstar -keyalg RSA -keysize 2048 -validity 10000
   ```
4. It now asks questions — type an answer and press Enter each time:
   - `What is your first and last name?` → type `Mapstar`
   - `What is the name of your organizational unit?` → type `Mapstar`
   - `What is the name of your organization?` → type `Mapstar`
   - `What is the name of your City or Locality?` → type your city, e.g. `Lagos`
   - `What is the name of your State or Province?` → type your state, e.g. `Lagos`
   - `What is the two-letter country code…?` → type `NG`
   - `Is CN=…, OU=…, O=…, L=…, ST=…, C=NG correct?` → type `yes`
   - `Enter keystore password:` → **invent a password, type it, Enter.**
     (Typing looks invisible — no dots appear. That's normal.)
   - `Re-enter new password:` → type the same password again.
   - `Enter key password for <mapstar>:` → just press **Enter** (same
     password is reused), or type a second password if you prefer.
   - **Write both passwords down somewhere safe.** You will need them in
     Part C, and losing the file/passwords means existing installs can
     never be updated again.
5. Success looks like: `Generating 2,048 bit RSA key pair and self-signed
   certificate…` then `Storing mapstar-upload.jks`. The file now exists in
   your home folder (`C:\Users\<you>\mapstar-upload.jks`).

#### Part B — Copy the key into your clipboard (same PowerShell window)

Paste this one line and press Enter. No output is normal — it silently
copies the encoded key to your clipboard:
```
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\mapstar-upload.jks")) | Set-Clipboard
```

#### Part C — Paste everything into GitHub (web browser)

1. Open your browser → go to **github.com** → sign in → open the
   **`sparkthatstar/Mapstar`** repository.
2. Click the **Settings** tab near the top-right of the repo page
   (the one with the gear icon — it is the repo's Settings, not GitHub's).
3. In the left sidebar, click **Secrets and variables → Actions**.
4. Click the green **New repository secret** button.
5. Fill in the form and click **Add secret**:
   | Name (type exactly) | Secret (paste/type this value) |
   |---|---|
   | `MAPSTAR_KEYSTORE_BASE64` | **Paste** (Ctrl+V) from Part B |
   | `MAPSTAR_KEYSTORE_PASSWORD` | the password from Part A step 4 |
   | `MAPSTAR_KEY_ALIAS` | `mapstar` |
   | `MAPSTAR_KEY_PASSWORD` | the key password (same as above if you pressed Enter) |
6. Repeat steps 4–5 three more times until all 4 secrets are listed.
   (Values show as ••• afterwards — normal.)

#### Part D — Back up + first run

1. **Back up `mapstar-upload.jks`** (copy it to a USB stick / password
   manager vault / safe folder). Losing it means future updates can't be
   signed for existing installs.
2. First automated build: on the repo page, click the **Actions** tab →
   in the left list click **Android APK (automated build + publish)** →
   **Run workflow** (right side) → green **Run workflow** button.
   First run takes ~10–20 minutes (downloading Android SDK). A green ✓
   means success; the APK appears under the repo's **Releases** (right
   sidebar) as release `android-latest`, and Settings in the app then
   offers it as an update.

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
