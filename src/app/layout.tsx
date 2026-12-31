import type { Metadata, Viewport } from "next";
import { Inter, Orbitron } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import InvisibleAutoRefresh from "@/components/mapstar/invisible-auto-refresh";
import BackButtonBridge from "@/components/mapstar/back-button-bridge";

const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const orbitron = Orbitron({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["700", "900"],
});

export const metadata: Metadata = {
  title: "Mapstar — Nigeria's verified marketplace for everything.",
  description:
    "Discover verified listings for property, vehicles, electronics, fashion, home goods & more across Nigeria. Chat with sellers, pay securely, and trade with confidence.",
  keywords: ["Mapstar", "marketplace", "Nigeria", "buy and sell", "property", "vehicles", "electronics", "fashion", "home goods", "online marketplace"],
  authors: [{ name: "Mapstar" }],
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: ["/icon-192.png"],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#F6F9FF",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${orbitron.variable} antialiased min-h-screen bg-[#F6F9FF] dark:bg-[#0B1220] text-[#0F1B2D] dark:text-[#EAF2FF] transition-colors duration-200`}
      >
        <ThemeProvider>
          <InvisibleAutoRefresh />
          <BackButtonBridge />
          {children}
          <Toaster />
          <Sonner position="top-right" richColors />
        </ThemeProvider>
      </body>
    </html>
  );
}

