import { describe, expect, it } from "vitest";
import { safeHttpUrl, safeLocalPath, safeSrc } from "../../src/lib/safe-url";

describe("safeHttpUrl", () => {
  it("keeps absolute http(s) URLs", () => {
    expect(safeHttpUrl("https://fabio.sh/projects")).toBe("https://fabio.sh/projects");
    expect(safeHttpUrl(" http://example.com ")).toBe("http://example.com/");
  });

  it("drops script, data and other schemes, relative paths and junk", () => {
    for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,<b>x</b>", "vbscript:x", "ftp://x", "/projects", "//evil.example", "", "   ", "not a url"]) {
      expect(safeHttpUrl(bad), bad).toBeNull();
    }
    expect(safeHttpUrl(undefined)).toBeNull();
    expect(safeHttpUrl(42)).toBeNull();
  });
});

describe("safeSrc", () => {
  it("allows same-origin paths and http(s) URLs", () => {
    expect(safeSrc("/meta_pic.png")).toBe("/meta_pic.png");
    expect(safeSrc("https://cdn.example/x.png")).toBe("https://cdn.example/x.png");
  });

  it("rejects protocol-relative and script URLs", () => {
    for (const bad of ["//evil.example/x.png", "/\\evil.example/x.png", "javascript:alert(1)", "data:image/svg+xml,<svg/>", ""]) {
      expect(safeSrc(bad), bad).toBeNull();
    }
  });
});

describe("safeLocalPath", () => {
  it("accepts only same-origin paths", () => {
    expect(safeLocalPath(" /a/b.png ")).toBe("/a/b.png");
    for (const bad of ["https://x.example/a.png", "//x.example", "/\\x.example", "a.png", ""]) {
      expect(safeLocalPath(bad), bad).toBeNull();
    }
  });
});
