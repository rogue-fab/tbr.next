import { NextRequest, NextResponse } from "next/server";
import { createContactToken } from "../../../lib/contactToken";
import { sendContactToAdmin, sendContactVerificationEmail } from "../../../lib/email";
import { PHOTO_PERMISSION, PHOTO_PERMISSION_VERSION } from "../../../lib/photoPermission";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB

type ContactPayload = {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
  messageType?: string;
  securityAnswer?: string;
  website?: string;
};

/** Reads the type from the file itself, so a renamed file can't pass as a photo. */
function imageType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

// Simple in-memory rate limiting (resets on cold start)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_MAX_REQUESTS = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const requests = rateLimitMap.get(ip) || [];

  // Remove requests outside the window
  const recentRequests = requests.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);

  if (recentRequests.length >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }

  // Add current request
  recentRequests.push(now);
  rateLimitMap.set(ip, recentRequests);

  // Clean up old entries periodically (simple cleanup)
  if (rateLimitMap.size > 1000) {
    for (const [key, timestamps] of rateLimitMap.entries()) {
      const filtered = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (filtered.length === 0) {
        rateLimitMap.delete(key);
      } else {
        rateLimitMap.set(key, filtered);
      }
    }
  }

  return true;
}

export async function POST(req: NextRequest) {
  try {
    // Accept JSON (text-only) or multipart/form-data (with an optional photo).
    let name: string | undefined,
      email: string | undefined,
      subject: string | undefined,
      message: string | undefined,
      messageType: string | undefined,
      securityAnswer: string | undefined,
      website: string | undefined;
    let file: File | null = null;
    let photoConsent = false;

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      name = form.get("name")?.toString();
      email = form.get("email")?.toString();
      subject = form.get("subject")?.toString();
      message = form.get("message")?.toString();
      messageType = form.get("messageType")?.toString();
      securityAnswer = form.get("securityAnswer")?.toString();
      website = form.get("website")?.toString();
      photoConsent = form.get("photoConsent")?.toString() === "yes";
      const f = form.get("photo");
      if (f && typeof f === "object" && "arrayBuffer" in f) file = f as File;
    } else {
      const body: ContactPayload = await req.json();
      ({ name, email, subject, message, messageType, securityAnswer, website } = body);
    }

    // Basic validation
    if (!name || !email || !subject || !message) {
      return NextResponse.json(
        { ok: false, error: "Missing required fields" },
        { status: 400 }
      );
    }

    if (typeof name !== "string" || typeof email !== "string" || typeof subject !== "string" || typeof message !== "string") {
      return NextResponse.json(
        { ok: false, error: "Invalid field types" },
        { status: 400 }
      );
    }

    if (!email.includes("@")) {
      return NextResponse.json(
        { ok: false, error: "Invalid email address" },
        { status: 400 }
      );
    }

    // Photos skip the math question: the hidden field and the rate limit below still apply.
    if (!file && securityAnswer !== "5") {
      return NextResponse.json(
        { ok: false, error: "Security verification failed" },
        { status: 400 }
      );
    }

    // Honeypot check - if filled, treat as spam but return success
    if (website && website.trim()) {
      return NextResponse.json({ ok: true });
    }

    // No photo is stored without the permission that goes with it.
    if (file && !photoConsent) {
      return NextResponse.json({ ok: false, error: "Please agree to the photo permission first." }, { status: 400 });
    }

    // Rate limiting
    const forwarded = req.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : req.ip || "unknown";

    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { ok: false, error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    // A photo goes straight to the site owner. Nothing is stored here, and the sender has no email to confirm.
    if (file) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const type = imageType(bytes);
      if (!type) {
        return NextResponse.json({ ok: false, error: "Photo must be a JPEG, PNG, or WebP image." }, { status: 400 });
      }
      if (bytes.length > MAX_IMAGE_BYTES) {
        return NextResponse.json({ ok: false, error: "Photo must be under 6 MB." }, { status: 400 });
      }
      try {
        await sendContactToAdmin(
          {
            name: name.trim().slice(0, 80),
            email: email.trim(),
            subject: subject.trim().slice(0, 160),
            messageType: "Photo Submission",
            message: `${message.trim().slice(0, 2000)}\n\nPhoto permission, agreed ${new Date().toISOString().slice(0, 10)} (text version ${PHOTO_PERMISSION_VERSION}):\n${PHOTO_PERMISSION}`,
            createdAt: Date.now(),
          },
          { filename: `photo.${type.split("/")[1]!.replace("jpeg", "jpg")}`, content: bytes, contentType: type },
        );
      } catch (err) {
        console.error("[contact-form] photo email failed:", err);
        return NextResponse.json({ ok: false, error: "Your photo didn't send. Please try again in a few minutes." }, { status: 503 });
      }
      return NextResponse.json({ ok: true });
    }

    // Build payload
    const payload = {
      name: name.trim(),
      email: email.trim(),
      subject: subject.trim(),
      messageType: messageType || "General",
      message: message.trim(),
      createdAt: Date.now(),
    };

    // Create verification token
    const token = createContactToken(payload);

    // Construct verification URL
    const base = process.env.NEXT_PUBLIC_SITE_URL || "https://tubebenderreviews.com";
    const verifyUrl = new URL("/api/contact/verify", base);
    verifyUrl.searchParams.set("token", token);

    // Send verification email
    await sendContactVerificationEmail({
      to: payload.email,
      name: payload.name,
      subject: payload.subject,
      messageType: payload.messageType,
      message: payload.message,
      verifyUrl: verifyUrl.toString(),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[contact-form] Error processing request:", error);
    return NextResponse.json(
      { ok: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
