/**
 * Who sent this request. Vercel sets x-real-ip itself, so a visitor can't fake it;
 * x-forwarded-for is only the fallback for running locally. (Next 15 removed request.ip and request.geo.)
 */
export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() || (headers.get("x-forwarded-for") || "").split(",")[0]!.trim();
}

export function clientCountry(headers: Headers): string {
  return headers.get("x-vercel-ip-country") || "";
}
