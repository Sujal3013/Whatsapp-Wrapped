import type { Metadata, Viewport } from "next";
import { Anek_Devanagari, Figtree } from "next/font/google";
import { APP_NAME, PITCH, TAGLINE } from "@/lib/config";
import "./globals.css";

// Hindi names need letters Figtree doesn't have.
const anek = Anek_Devanagari({ subsets: ["devanagari"], variable: "--font-anek", display: "swap" });
const figtree = Figtree({ subsets: ["latin", "latin-ext"], variable: "--font-figtree", display: "swap" });

const title = `${APP_NAME}: ${PITCH}`;
const description = `${TAGLINE}. Turn a WhatsApp chat into a short animated film with music. Your messages and names never leave your device.`;
// The picture for shared links is opengraph-image.png, next to this file.
export const metadata: Metadata = { title, description, openGraph: { title, description, siteName: APP_NAME, type: "website" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffe7c9", colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anek.variable} ${figtree.variable}`}>
      <body>{children}</body>
    </html>
  );
}
