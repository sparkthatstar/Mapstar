import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  // TODO: change to your production bundle id before store submission.
  appId: 'com.mapstar.app',
  appName: 'Mapstar',
  // The native shells load the deployed web app (Next.js API routes cannot be
  // static-exported into the bundle). JS native bridges (push, calling) run
  // inside this WebView via src/lib/native-calls.ts.
  // Synced with latest web/UI release (MIS, listings renewal, Socials UI, deal unpinning, OTP SMTP fix, My Listings active tracking, Me skeleton loading, two-way finalise, service-worker local caching).
  webDir: 'public',
  server: {
    url: 'https://mapstar1.vercel.app',
    cleartext: false,
    androidScheme: 'https',
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
  android: {
    // Allow camera/microphone in the WebView for WebRTC calls.
    webContentsDebuggingEnabled: false,
  },
}

export default config
