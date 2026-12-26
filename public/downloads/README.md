# Android APK download folder

Drop the built Android app here as **`mapstar.apk`** and it will be served at
`https://mapstar1.vercel.app/downloads/mapstar.apk` — which is exactly where
the **Settings → Download the Mapstar App → Android** button points.

## How to build the APK (Android Studio, ~10 min first time)

Full step-by-step with pictures-in-words is in `docs/android-apk.md`.
Short version:

1. In the project root terminal: `npx cap sync android`
2. Open the `android/` folder in Android Studio → wait for Gradle sync.
3. Menu **Build → Build APK(s)**.
4. Copy the result
   `android/app/build/outputs/apk/debug/app-debug.apk`
   to this folder, renamed to **`mapstar.apk`**.
5. Commit + push. Vercel deploys it automatically.

## Notes

- The Settings button can be pointed elsewhere with the
  `NEXT_PUBLIC_ANDROID_APK_URL` env var (see `.env.example`) — use that if
  you'd rather host the APK on GitHub Releases instead of in this repo.
- Debug APKs are fine for direct installs/testing. For a smaller, store-ready
  signed release APK use **Build → Generate Signed App Bundle / APK** in
  Android Studio (same output locations, `release/` instead of `debug/`) —
  and keep your keystore file + password backed up somewhere safe; losing
  them means future updates can't be signed with the same key.
