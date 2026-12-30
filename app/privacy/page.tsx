import { pageMeta } from "../../lib/pageMeta";
import Link from "next/link";

export const metadata = pageMeta({
  title: "Privacy",
  description:
    "What TubeBenderReviews collects, why, and what it never does.",
  path: "/privacy",
});

const UPDATED = "December 29, 2026";

export default function PrivacyPage() {
  return (
    <main className="container mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <p className="mt-1 text-xs text-muted-foreground">Last updated {UPDATED}</p>

      <h2 className="mt-8 text-lg font-semibold">The short version</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>No advertising, no third-party trackers, no Google Analytics, and we never sell or share your data.</li>
        <li>No tracking cookies. That is why there is no cookie banner.</li>
        <li>We count visits anonymously so we know which pages are useful.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Visit statistics</h2>
      <p className="mt-2">
        When a page loads, your browser sends a small anonymous note: the page, the site you came
        from, any campaign tag in the link, your browser and device type, and country (from our host). To
        count unique visitors we make a one-way code from your IP address and browser, mixed
        with a secret that changes every day. We never store your IP address, and the code
        can't be traced back to you or linked from one day to the next. We also count clicks to
        manufacturers' websites.
      </p>
      <p className="mt-2">
        When you leave a page, your browser also tells us how long the page was on screen, how far
        you scrolled and how many times you clicked, tapped or typed (never what you typed). We use
        that to estimate reading time.
      </p>
      <p className="mt-2">
        To learn how many visits we can't measure, we check your browser's time zone against
        the time zone of your connection, whether an ad blocker is running, whether cookies are off,
        and whether Do Not Track or Global Privacy Control is on. All of this is added into hourly
        totals. For each daily code we keep only the date and how many pages it viewed, not which
        pages.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Security</h2>
      <p className="mt-2">
        We count automated traffic such as search engines and bots. When a request looks like an
        attack, we may keep a sample of it for about 45 days: the time, the address requested, the
        browser name it gave and an anonymous code that changes daily. We don't store its IP
        address.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Things stored in your browser</h2>
      <p className="mt-2">
        Your compare list, column choices and light/dark theme are saved in your own browser so the
        site remembers them. They never leave your device for tracking, and you can clear them any
        time from your browser settings.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Votes</h2>
      <p className="mt-2">
        If you answer a &quot;Did you like this?&quot; question, we add one to a total. Your browser remembers your
        answer. To stop repeat voting, we also keep one-way codes made from your IP address, browser, screen size and a
        secret that changes daily. They aren&apos;t linked to how you voted, and we clear them when the first vote comes in on a later day.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Contact form</h2>
      <p className="mt-2">
        If you contact us, we use your name, email and message only to reply and to verify your
        email address. A photo you send is shrunk
        on your device first, which removes its location data. It comes
        straight to us by email with the permission you agreed to. If we publish it, only the name you gave for the credit is shown, never your email. We don't add you to any mailing list.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Service providers</h2>
      <p className="mt-2">
        The site is hosted on Vercel, its data is stored with Neon, and confirmation emails are
        sent by our email provider. They process data only to run the site.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Questions or deletion requests</h2>
      <p className="mt-2">
        Use the contact form on the <Link href="/about" className="underline">About</Link> page. We
        will answer and delete anything you sent us on request.
      </p>
    </main>
  );
}
