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

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const photo = f.get("photo");
    setError("");
    if (!(photo instanceof File) || !photo.size) return setError("Choose a photo first.");
    setBusy(true);
    try {
      let small: File;
      try { small = await shrinkPhoto(photo); } catch { throw new Error("We couldn't read that photo. Try a JPEG, or a screenshot of it."); }
      const out = new FormData();
      for (const k of ["name", "email", "website", "securityAnswer"]) out.set(k, String(f.get(k) ?? ""));
      out.set("messageType", "Photo Submission");
      out.set("subject", `Photo: ${f.get("model")}`);
      out.set("message", [`Bender: ${f.get("model")}`, `Credit: ${f.get("credit") || "none"}`, `Ties to a bender maker: ${f.get("ties") || "none given"}`].join("\n"));
      out.set("photoConsent", f.get("photoConsent") ? "yes" : "");
      out.set("photo", small);
      const r = await fetch("/api/contact", { method: "POST", body: out });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || "That didn't send. Please try again.");
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't send. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) return (
    <div role="status" className="rounded-lg border border-emerald-600 bg-emerald-50 p-5 text-emerald-950">
      <p className="text-lg font-semibold">One more step: check your email.</p>
      <p className="mt-1">Click the link we just sent. Your photo doesn&apos;t reach us until you do.</p>
      <button type="button" onClick={() => setSent(false)} className="mt-3 min-h-[44px] font-semibold underline">Send another photo</button>
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-5 rounded-lg border border-gray-200 p-5 dark:border-gray-700">
      <label className={label}>Your photo
        <input required name="photo" type="file" accept="image/*" className={`${field} file:mr-3 file:rounded file:border-0 file:bg-[var(--hb-cta)] file:px-3 file:py-1.5 file:font-semibold file:text-white`} />
      </label>
      <label className={label}>Which bender is it?
        <select required name="model" defaultValue="" className={field}>
          <option value="" disabled>Choose one</option>
          <optgroup label="We need these">{models.filter((m) => m.needed).map((m) => <option key={m.name}>{m.name}</option>)}</optgroup>
          <optgroup label="We have these, but more is good">{models.filter((m) => !m.needed).map((m) => <option key={m.name}>{m.name}</option>)}</optgroup>
          <option>Another bender</option>
        </select>
      </label>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className={label}>Your name<input required name="name" autoComplete="name" className={field} /></label>
        <label className={label}>Email<input required type="email" name="email" autoComplete="email" className={field} /></label>
      </div>
      <label className={label}>Credit line <span className="font-normal">(optional, shown with the photo)</span>
        <input name="credit" maxLength={80} placeholder="Name, shop or @handle" className={field} />
      </label>
      <label className={label}>Does a bender maker sponsor or employ you?
        <select required name="ties" defaultValue="" className={field}>
          <option value="" disabled>Choose one</option>
          <option>No</option><option>Yes, RogueFab</option><option>Yes, another maker</option>
        </select>
      </label>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-gray-800 dark:text-gray-200">
        <input required type="checkbox" name="photoConsent" className="mt-1 h-5 w-5 shrink-0" />
        <span>{PHOTO_PERMISSION}</span>
      </label>
      <label className={label}>What is 1 + 4? <span className="font-normal">(stops spam)</span>
        <input required name="securityAnswer" inputMode="numeric" className={`${field} block max-w-[7rem]`} />
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error && <p role="alert" className="font-semibold text-red-700 dark:text-red-400">{error}</p>}
      <button disabled={busy} className="min-h-[48px] rounded-md bg-[var(--hb-cta)] px-6 text-base font-bold text-white hover:bg-[var(--hb-cta-hover)] disabled:opacity-60">{busy ? "Sending…" : "Send photo"}</button>
      <p className="text-sm text-gray-600 dark:text-gray-400">We shrink the photo and remove its location data before it leaves your phone. We only use your email to confirm it and to reach you about it.</p>
    </form>
  );
}
