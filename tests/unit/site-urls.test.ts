import { describe, expect, it } from "vitest";
import {
  INDEXABLE_LOCALES,
  localeUrl,
  pageUrls,
  projectPageUrls,
  sitemapUrls,
  splitLocalePath,
} from "../../src/lib/site-urls";

describe("site urls", () => {
  it("builds one URL form: no trailing slash, except the bare root", () => {
    expect(localeUrl("de", "")).toBe("https://fabio.sh/");
    expect(localeUrl("de", "projects")).toBe("https://fabio.sh/projects");
    expect(localeUrl("en", "")).toBe("https://fabio.sh/en");
    expect(localeUrl("en", "projects")).toBe("https://fabio.sh/en/projects");
  });

  it("splits the locale off a path", () => {
    expect(splitLocalePath("/")).toEqual({ locale: "de", page: "" });
    expect(splitLocalePath("/projects/")).toEqual({ locale: "de", page: "projects" });
    expect(splitLocalePath("/en")).toEqual({ locale: "en", page: "" });
    expect(splitLocalePath("/en-x-cowboy/docs/a/")).toEqual({ locale: "en-x-cowboy", page: "docs/a" });
    // A page that merely starts like a locale is not one.
    expect(splitLocalePath("/english")).toEqual({ locale: "de", page: "english" });
  });

  it("gives the same canonical with or without a trailing slash", () => {
    expect(pageUrls("/projects").canonical).toBe("https://fabio.sh/projects");
    expect(pageUrls("/projects/").canonical).toBe("https://fabio.sh/projects");
    expect(pageUrls("/en/").canonical).toBe("https://fabio.sh/en");
    expect(pageUrls("/").canonical).toBe("https://fabio.sh/");
  });

  it("points novelty locales' canonical at the English page", () => {
    expect(pageUrls("/en-x-cowboy/projects").canonical).toBe("https://fabio.sh/en/projects");
    expect(pageUrls("/en-x-leet").canonical).toBe("https://fabio.sh/en");
  });

  it("lists hreflang alternates of the same page, plus x-default", () => {
    const { alternates } = pageUrls("/fr/projects");
    expect(alternates).toContainEqual({ hreflang: "de", href: "https://fabio.sh/projects" });
    expect(alternates).toContainEqual({ hreflang: "en", href: "https://fabio.sh/en/projects" });
    expect(alternates).toContainEqual({ hreflang: "x-default", href: "https://fabio.sh/projects" });
    expect(alternates.some((a) => a.hreflang.startsWith("en-x-"))).toBe(false);
    expect(alternates).toHaveLength(INDEXABLE_LOCALES.length + 1);
  });

  it("sitemap and project ping lists use the same URLs", () => {
    const sitemap = sitemapUrls();
    expect(sitemap).toContain("https://fabio.sh/projects");
    expect(sitemap.some((u) => u.includes("en-x-") || u.includes("/cv"))).toBe(false);
    for (const u of projectPageUrls()) expect(sitemap).toContain(u);
  });
});
