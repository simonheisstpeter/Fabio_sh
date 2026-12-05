// URL guards for values that end up in href/src attributes. Project and course
// links come from the admin form and feed links from PDS records; neither is
// validated on write, and the CSP allows inline scripts, so a stored
// `javascript:` URL would run on click. Everything rendered goes through here.

/** An absolute http(s) URL, normalised; anything else (javascript:, data:, junk) is null. */
export function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** For src attributes: a same-origin path ("/img.png") or an absolute http(s) URL. */
export function safeSrc(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  // "/x" is same-origin; "//host" and "/\host" would be protocol-relative
  if (/^\/(?![/\\])/.test(value)) return value;
  return safeHttpUrl(value);
}
