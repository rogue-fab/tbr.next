"use client";

import { useState } from "react";
import { PHOTO_PERMISSION } from "../lib/photoPermission";
import { shrinkPhoto } from "../lib/shrinkPhoto";

const field = "mt-1 w-full rounded-md border border-gray-400 bg-white px-3 py-2.5 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100";
const label = "block text-sm font-semibold text-gray-900 dark:text-gray-100";

export default function PhotoForm({ models }: { models: { name: string; needed: boolean }[] }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState<{ file: File; url: string } | null>(null);
  const [checking, setChecking] = useState(false);

  // Check the photo as soon as it's picked, so nobody fills in the form for one we can't use.
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const photo = input.files?.[0];
    if (ready) URL.revokeObjectURL(ready.url);
    setReady(null);
    setError("");
    if (!photo) return;
    setChecking(true);
    try {
      const file = await shrinkPhoto(photo);
      if (input.files?.[0] === photo) setReady({ file, url: URL.createObjectURL(file) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't read that photo. Take a screenshot of it and send that.");
      input.value = "";
    } finally {
      setChecking(false);
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    if (!ready) return setError("Choose a photo first.");
    setBusy(true);
    try {
      const out = new FormData();
      for (const k of ["name", "email", "website"]) out.set(k, String(f.get(k) ?? ""));
      out.set("messageType", "Photo Submission");
      out.set("subject", String(f.get("model")));
      out.set("message", `Bender: ${f.get("model")}\nCredit the photo to: ${f.get("name")}`);
      out.set("photoConsent", f.get("photoConsent") ? "yes" : "");
      out.set("photo", ready.file);
      const r = await fetch("/api/contact", { method: "POST", body: out });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || "That didn't send. Please try again.");
      setSent(true);
      URL.revokeObjectURL(ready.url);
      setReady(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't send. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) return (
    <div role="status" className="rounded-lg border border-emerald-600 bg-emerald-50 p-5 text-emerald-950">
      <p className="text-lg font-semibold">Got it. Thank you!</p>
      <p className="mt-1">Your photo is on its way to us. We&apos;ll look at it before it goes on the site.</p>
      <button type="button" onClick={() => setSent(false)} className="mt-3 min-h-[48px] w-full rounded-md border-2 border-emerald-800 bg-white px-6 text-base font-bold text-emerald-950 sm:w-auto">Send another photo</button>
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-5 rounded-lg border border-gray-200 p-5 dark:border-gray-700">
      <label className={label}>Your photo
        <input required name="photo" type="file" accept="image/*" onChange={pick} className={`${field} file:mr-3 file:rounded file:border-0 file:bg-[var(--hb-cta)] file:px-3 file:py-1.5 file:font-semibold file:text-white`} />
      </label>
      {checking && <p role="status" className="text-sm font-semibold text-gray-900 dark:text-gray-100">Getting your photo ready…</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ready && <img src={ready.url} alt="The photo you chose" className="max-h-56 rounded-md border border-gray-300 dark:border-gray-600" />}
      <label className={label}>Which bender is it?
        <select required name="model" defaultValue="" className={field}>
          <option value="" disabled>Choose one</option>
          <optgroup label="We need these">{models.filter((m) => m.needed).map((m) => <option key={m.name}>{m.name}</option>)}</optgroup>
          <optgroup label="We have these, but more is good">{models.filter((m) => !m.needed).map((m) => <option key={m.name}>{m.name}</option>)}</optgroup>
          <option>Another bender</option>
        </select>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className={label}>Your name, shop or @handle <span className="font-normal">(shown as the photo credit)</span><input required name="name" maxLength={80} className={field} /></label>
        <label className={label}>Email <span className="font-normal">(never shown)</span><input required type="email" name="email" autoComplete="email" className={field} /></label>
      </div>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-gray-800 dark:text-gray-200">
        <input required type="checkbox" name="photoConsent" className="mt-1 h-5 w-5 shrink-0" />
        <span>{PHOTO_PERMISSION}</span>
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <button disabled={busy || checking} className="min-h-[52px] w-full rounded-md border-2 border-[var(--hb-edge)] bg-[var(--hb-cta)] px-6 text-base sm:w-auto font-bold text-white hover:bg-[var(--hb-cta-hover)] disabled:opacity-60">{busy ? "Sending…" : "Send photo"}</button>
      <p className="text-sm text-gray-600 dark:text-gray-400">We shrink the photo and remove its location data before it leaves your phone. We only use your email to reach you about it.</p>
    </form>
  );
}
