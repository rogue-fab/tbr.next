import "./globals.css";
import Header from "../components/Header";
import type { Metadata } from "next";
import { ThemeProvider } from "../components/ThemeProvider";
import TempBanner from "../components/TempBanner";
import PageViewTracker from "../components/PageViewTracker";
import JsonLd from "../components/JsonLd";
import { organizationJsonLd, websiteJsonLd } from "../lib/jsonld";
import Link from "next/link";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  "https://www.tubebenderreviews.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "TubeBenderReviews", template: "%s | TubeBenderReviews" },
  description:
    "Tube benders compared on makers' published specs and real setup prices, with every score and source shown.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  /**
   * TEMP banner is now data-driven (see components/TempBanner.tsx):
   * it stays up until ACTIVE_THRESHOLD models are complete, and only then
   * honors NEXT_PUBLIC_SHOW_TEMP_BANNER being turned off.
   */
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="overflow-x-clip bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 antialiased dark:bg-gray-950 dark:text-gray-100">
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
        <PageViewTracker />
        <ThemeProvider>
          <div className="min-h-screen flex flex-col">
            <TempBanner />
            <Header />
            <main className="mx-auto max-w-6xl px-6 py-8 flex-1 w-full">
              {children}
            </main>
            <footer className="border-t border-muted bg-muted/40 mt-8">
              <div className="container mx-auto px-4 py-3 text-xs text-muted-foreground flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Disclosure: TubeBenderReviews is published by{" "}
                  <span className="font-medium">Joseph Gambino</span>, who owns RogueFab. RogueFab makes some of the tube benders scored here.
                </p>
                <p>
                  Learn more on the{" "}
                  <Link href="/about" className="underline">
                    About &amp; Disclosures
                  </Link>{" "}
                  page ·{" "}
                  <Link href="/pricing" className="underline">
                    How we handle prices
                  </Link>{" "}
                  ·{" "}
                  <Link href="/privacy" className="underline">
                    Privacy
                  </Link>
                </p>
              </div>
            </footer>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
