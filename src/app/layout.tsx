import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "../styles/app.css";
import App from "../App";
import { SITE } from "../atlas/server";
import { OLD_LINKS } from "../lib/route";

const TITLE = "Stella · Illustrated IELTS Vocabulary & Skills";
const DESCRIPTION =
  "7,298 illustrated IELTS vocabulary words with native audio, FSRS spaced repetition, and human-crafted Vietnamese guidance. Free and open-source.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESCRIPTION,
  verification: { google: "A6aqukF9YCr_COezLPQ6uNhAkX47u_EqM-Qprkokyv8" },
  icons: { icon: { url: "/favicon.svg", type: "image/svg+xml" }, apple: "/icon-512.png" },
  manifest: "/manifest.webmanifest",
  alternates: { types: { "application/json": "/ai-catalog.json" } },
  openGraph: { type: "website", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Stella · Illustrated IELTS Ecosystem" },
};

export const viewport: Viewport = { themeColor: "#0D1120", viewportFit: "cover", width: "device-width", initialScale: 1 };

// Apply the saved theme (dark by default) before first paint.
const THEME = `(function(){var t="dark";try{var s=JSON.parse(localStorage.getItem("word-atlas:settings")||"{}");if(s.theme)t=s.theme}catch(e){}if(t!=="system")document.documentElement.setAttribute("data-theme",t)})()`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: OLD_LINKS }} />
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        <link rel="preload" href="/atlas/index.json?v=stella-v2" as="fetch" crossOrigin="anonymous" />
        <link rel="preload" as="image" href="/brand/hero-sm.webp" media="(max-width: 759px)" fetchPriority="high" />
        <link rel="preload" as="image" href="/brand/hero.webp" media="(min-width: 760px)" fetchPriority="high" />
      </head>
      <body>
        <App>{children}</App>
      </body>
    </html>
  );
}
