import type { Metadata } from "next";
import "./globals.css";
import "./ui-layout.css";
import "./skill-cards.css";

import { siteDescription,siteName,siteTitle,siteUrl } from "../lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  alternates: { canonical:siteUrl },
  description: siteDescription,
  openGraph: {
    siteName,
    title: siteTitle,
    description: siteDescription,
    type: "website",
    locale: "ko_KR",
  },
  twitter: {
    card: "summary",
    title: siteTitle,
    description: siteDescription,
  },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body>{children}</body></html>;
}
