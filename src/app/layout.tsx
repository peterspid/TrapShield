import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
  display: "swap"
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap"
});

const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const vercelSiteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const siteUrl = new URL(
  configuredSiteUrl && !configuredSiteUrl.includes("localhost")
    ? configuredSiteUrl
    : vercelSiteUrl
      ? `https://${vercelSiteUrl}`
      : "http://localhost:3000"
);

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "TrapShield AI",
    template: "%s | TrapShield AI"
  },
  description: "AI risk workbench for detecting fake crypto breakouts and liquidity traps.",
  applicationName: "TrapShield AI",
  manifest: "/site.webmanifest",
  alternates: {
    canonical: "/"
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" }
    ],
    apple: "/apple-touch-icon.png"
  },
  openGraph: {
    title: "TrapShield AI",
    description: "Detect fake breakouts, score trap probability, and guard on-chain execution.",
    url: "/",
    siteName: "TrapShield AI",
    type: "website",
    images: [
      {
        url: "/og.svg",
        width: 1200,
        height: 630,
        alt: "TrapShield AI crypto breakout risk workbench"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "TrapShield AI",
    description: "Detect fake breakouts, score trap probability, and guard on-chain execution.",
    images: ["/og.svg"]
  },
  robots: {
    index: true,
    follow: true
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#101812"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
