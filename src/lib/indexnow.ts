import { SITE, projectPageUrls } from "./site-urls";

/**
 * IndexNow (https://www.indexnow.org): tells Bing, Yandex, Seznam, Naver and
 * Yep that URLs changed, so they recrawl them soon. Google does not take part.
 *
 * Set `INDEXNOW_KEY` (8–128 letters, digits or dashes) to turn it on. The key
 * is public by design: it is served at /indexnow-key.txt, which is how the
 * search engines check that the submitter controls the host. Without the
 * variable nothing is ever sent.
 */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const KEY_PATH = "/indexnow-key.txt";

/** Wait this long after the last project edit, so a burst of saves sends one
 * request, and the CDN's 60 s page cache has expired when crawlers arrive. */
export const DEBOUNCE_MS = 90_000;

export function indexNowKey(): string | null {
  const key = process.env.INDEXNOW_KEY?.trim() ?? "";
  return /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
}

/** "ok" (200/202), the HTTP status otherwise, or why nothing was sent. */
export type SubmitResult = { ok: boolean; status: number | "disabled" | "network" };

export async function submitUrls(urls: string[], fetchImpl: typeof fetch = fetch): Promise<SubmitResult> {
  const key = indexNowKey();
  if (!key) return { ok: false, status: "disabled" };
  const host = new URL(SITE).host;
  const urlList = [...new Set(urls)].filter((u) => new URL(u).host === host).slice(0, 10_000);
  if (urlList.length === 0) return { ok: true, status: 200 };
  try {
    const res = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${SITE}${KEY_PATH}`, urlList }),
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: res.status === 200 || res.status === 202, status: res.status };
  } catch {
    return { ok: false, status: "network" };
  }
}

let pending: ReturnType<typeof setTimeout> | null = null;

/**
 * Called after any change to projects or the home slots: queues one
 * submission of home + /projects in every language. Fire and forget; a failed
 * ping only means search engines find the change on their next regular crawl.
 */
export function scheduleProjectPing(): void {
  if (!indexNowKey()) return;
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void submitUrls(projectPageUrls()).then((r) => {
      if (!r.ok) console.warn(`[indexnow] submission failed: ${r.status}`);
    });
  }, DEBOUNCE_MS);
  pending.unref?.();
}
