import { afterEach, describe, expect, it, vi } from "vitest";
import { INDEXNOW_ENDPOINT, indexNowKey, submitUrls } from "../../src/lib/indexnow";

const KEY = "0123456789abcdef0123456789abcdef";

afterEach(() => {
  delete process.env.INDEXNOW_KEY;
});

function fakeFetch(status: number) {
  return vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("indexnow", () => {
  it("only accepts a well-formed key", () => {
    expect(indexNowKey()).toBeNull();
    process.env.INDEXNOW_KEY = "short";
    expect(indexNowKey()).toBeNull();
    process.env.INDEXNOW_KEY = "bad key with spaces";
    expect(indexNowKey()).toBeNull();
    process.env.INDEXNOW_KEY = ` ${KEY} `;
    expect(indexNowKey()).toBe(KEY);
  });

  it("sends nothing without a key", async () => {
    const f = fakeFetch(200);
    expect(await submitUrls(["https://fabio.sh/"], f)).toEqual({ ok: false, status: "disabled" });
    expect(f).not.toHaveBeenCalled();
  });

  it("posts host, key, key location and only this host's URLs, once each", async () => {
    process.env.INDEXNOW_KEY = KEY;
    const f = fakeFetch(202);
    const result = await submitUrls(
      ["https://fabio.sh/", "https://fabio.sh/", "https://evil.example/x", "https://fabio.sh/en/projects"],
      f,
    );
    expect(result).toEqual({ ok: true, status: 202 });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(INDEXNOW_ENDPOINT);
    expect(JSON.parse(String(init.body))).toEqual({
      host: "fabio.sh",
      key: KEY,
      keyLocation: "https://fabio.sh/indexnow-key.txt",
      urlList: ["https://fabio.sh/", "https://fabio.sh/en/projects"],
    });
  });

  it("reports rejections and network errors", async () => {
    process.env.INDEXNOW_KEY = KEY;
    expect(await submitUrls(["https://fabio.sh/"], fakeFetch(403))).toEqual({ ok: false, status: 403 });
    const broken = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await submitUrls(["https://fabio.sh/"], broken)).toEqual({ ok: false, status: "network" });
  });
});
