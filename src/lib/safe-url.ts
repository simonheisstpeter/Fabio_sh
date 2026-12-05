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

/** A same-origin path ("/img.png"); "//host" and "/\host" are protocol-relative, so not. */
export function safeLocalPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  return /^\/(?![/\\])/.test(value) ? value : null;
}

/** For src attributes: a same-origin path or an absolute http(s) URL. */
export function safeSrc(raw: unknown): string | null {
  return safeLocalPath(raw) ?? safeHttpUrl(raw);
}
