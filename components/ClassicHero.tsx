// The original home page hero (photo background).
import Link from "next/link";
import { Tag, ShieldCheck, TrendingUp, Gauge, Layers, Eye } from "lucide-react";

export default function ClassicHero({ modelCount }: { modelCount: number }) {
  return (
    <>
      {/* HERO BLOCK (image + overlay + content) */}
      <section className="relative overflow-hidden">
        {/* Hero Background */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat bg-[url('/images/hero/hero-industrial-1000.webp')] md:bg-[url('/images/hero/hero-industrial-1920.webp')]"
        />

        {/* Dark overlay to keep text readable */}
        <div className="absolute inset-0 bg-black/65" />

        {/* Foreground content */}
        <div className="relative">
          {/* Hero section */}
          <section className="relative mx-auto max-w-6xl px-6 pt-24 pb-20 text-center text-white min-h-[36rem] md:min-h-[42rem]">
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight">
            Find the Right Tube Bender in Minutes.
          </h1>
          <p className="mt-8 text-sm sm:text-base text-white/80 max-w-2xl mx-auto">
            Compare published capacity, complete-setup price, dies, mandrel and S-bend capability across
            popular shop benders — all in one place.
          </p>

          {/* Proof tiles */}
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl mx-auto text-left text-xs sm:text-sm">
            {[
              {
                Icon: Gauge,
                title: "100-Point Scoring System",
                body: "14 categories weighted for real shop priorities — capacity, tooling cost, value, and more.",
              },
              {
                Icon: Layers,
                title: `${modelCount} ${modelCount === 1 ? "Model" : "Models"} Reviewed`,
                body: "Popular fabrication benders scored on one common, published framework.",
              },
              {
                Icon: Eye,
                title: "100% Transparent",
                body: "Every score shows its math and cites its source — check any call yourself.",
              },
            ].map(({ Icon, title, body }) => (
              <div
                key={title}
                className="group rounded-xl border border-white/25 bg-white/10 px-4 py-3.5 shadow-lg backdrop-blur-sm transition-colors hover:border-orange-400/60 hover:bg-white/15"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/20 text-orange-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="font-semibold text-white">{title}</div>
                </div>
                <div className="mt-1.5 text-white/70">{body}</div>
              </div>
            ))}
          </div>

            {/* Trust line (above buttons) */}
          <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 text-xs sm:text-sm text-white/80">
            <div className="inline-flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-orange-400" />
              <span>Expert-Analyzed</span>
            </div>
            <div className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-orange-400" />
              <span>Unbiased Reviews</span>
            </div>
            <div className="inline-flex items-center gap-2">
              <Tag className="h-4 w-4 text-orange-400" />
              <span>Value-Focused</span>
            </div>
          </div>

          <div className="mt-10 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/compare"
              className="inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent transition-colors"
              aria-label="Start comparing tube benders"
            >
              Start Comparing
            </Link>
            <Link
              href="/guide"
              className="inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium border border-white/30 text-white hover:bg-white/10 transition-colors"
              aria-label="Open buyer's guide"
            >
              Buyer&apos;s Guide
            </Link>
          </div>

          {/* Mobile attribution in-flow */}
          <p className="mt-10 text-xs text-white/70 sm:hidden">
            Built by Mechanical Engineer Joseph Gambino — data-driven, brand-agnostic comparisons.
          </p>

          {/* Desktop attribution pinned to bottom-right of hero */}
          <div className="hidden sm:block absolute bottom-4 right-6 text-[11px] text-white/75 text-right max-w-xs leading-snug">
            Built by Mechanical Engineer Joseph Gambino
            <br />
            — data-driven, brand-agnostic comparisons.
          </div>
          </section>
        </div>
      </section>
    </>
  );
}
