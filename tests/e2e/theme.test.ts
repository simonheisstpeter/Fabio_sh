import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, startServer, type Server } from "./harness";

let s: Server;
let anon: Client;

beforeAll(async () => {
  s = await startServer();
  anon = new Client(s.url);
});
afterAll(() => s.stop());

describe("dark/light theme system", () => {
  it("declares light+dark color-scheme and ships a pre-paint theme init script", async () => {
    const res = await anon.get("/");
    const html = await res.text();
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    // inline init script in <head>: sets data-theme from localStorage or
    // prefers-color-scheme before first paint (no theme flash)
    expect(html).toContain('localStorage.getItem("theme")');
    expect(html).toContain("document.documentElement.dataset.theme");
    expect(html).toContain("prefers-color-scheme: dark");
  });

  it("keeps the chosen theme across client-side navigations", async () => {
    // ClientRouter swaps <html> attributes for the incoming page's, which has no
    // data-theme; the head script copies the current theme onto it first.
    const html = await (await anon.get("/")).text();
    expect(html).toContain('"astro:before-swap"');
    expect(html).toContain("e.newDocument.documentElement.dataset.theme = cur");
  });

  it("renders theme toggle buttons (desktop nav + mobile menu) with a localized label", async () => {
    const html = await (await anon.get("/")).text();
    const toggles = html.match(/data-theme-toggle/g) ?? [];
    expect(toggles.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('aria-label="Farbschema wechseln"'); // default locale de
  });

  it("public pages render the v9 mono layer; admin keeps the v8 frame — no glass world, no pixel strips", async () => {
    // v9 "Mono Index": public layout opts in via data-design="mono"; the glass
    // world and the brutalist page frame are retired there
    for (const path of ["/", "/projects", "/about", "/contact", "/courses", "/404"]) {
      const res = await anon.get(path);
      expect([200, 404], path).toContain(res.status); // /404 renders with status 404
      const html = await res.text();
      expect(html, path).toContain('data-design="mono"');
      expect(html, path).not.toContain("g-world");
      expect(html, path).not.toContain('class="page-frame"');
      expect(html, path).not.toContain("edge-strip");
      expect(html, path).not.toContain("pixel-strip");
      expect(html, path).not.toContain("fc fc-");
      // the mosaic sphere is the brand mark in the nav and the favicon
      expect(html, path).toContain("mosaic-sphere");
      expect(html, path).toContain('href="/favicon.svg"');
    }
    // fresh DB has no admin yet, so /admin/login redirects to /admin/register;
    // the admin layout never opts into the public design layer
    const admin = await (await anon.get("/admin/register")).text();
    expect(admin).toContain('class="page-frame"');
    expect(admin).not.toContain('data-design="mono"');
  });

  it("the index renders the night edition: cropped lowercase hero, hairline cells, letters + form", async () => {
    const html = await (await anon.get("/")).text();
    expect(html).toContain('class="ed-hero"');
    expect(html).toMatch(/<h1 id="hero-title">fabio</);
    expect(html).toContain("ed-sun");
    expect(html).toContain('class="ed-row"');
    expect(html).toContain('id="contact"');
    // the old glass hero, its ?hero= previews and the marquee are gone
    expect(html).not.toContain("gh-v");
    expect(html).not.toContain("marquee");
    expect(await (await anon.get("/?hero=3")).text()).not.toContain("gh-v3");
  });

  it("preloads the two Plex Mono weights painted first, from fingerprinted immutable files", async () => {
    const html = await (await anon.get("/")).text();
    const preloads = [...html.matchAll(/<link[^>]+rel="preload"[^>]*>/g)].map((m) => m[0]);
    const fonts = preloads
      .map((l) => /href="([^"]+\.woff2)"/.exec(l)?.[1])
      .filter((h): h is string => Boolean(h));
    expect(fonts).toHaveLength(2);
    for (const w of ["200", "400"]) {
      expect(fonts.some((h) => new RegExp(`^/_astro/ibm-plex-mono-latin-${w}-normal\\.[\\w-]+\\.woff2$`).test(h))).toBe(true);
    }
    expect(html).not.toContain('href="/fonts/AndesNeue-Black.woff2"');
    expect(html).not.toContain('href="/fonts/AndesNeue-Book.woff2"');
    expect(html).not.toContain("handjet");
    expect(html).not.toContain("silkscreen");
    const font = await anon.get(fonts[0]);
    expect(font.status).toBe(200);
    expect(font.headers.get("content-type")).toContain("font/woff2");
    expect(font.headers.get("cache-control")).toContain("immutable");
    // shipped without TrueType hinting: ~9.4 KB instead of ~15 KB per weight
    expect((await font.arrayBuffer()).byteLength).toBeLessThan(11_000);
    const fav = await anon.get("/favicon.svg");
    expect(fav.status).toBe(200);
  });

  it("ships dark tokens, the mono layer and the display type system in the built CSS", async () => {
    const html = await (await anon.get("/")).text();
    const hrefs = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"[^>]*>/g)].map((m) => m[1]);
    expect(hrefs.length, "stylesheet links in HTML").toBeGreaterThan(0);
    // mediakit design samples are components, not pages, so their CSS stays off the site
    expect(hrefs.join(" ")).not.toMatch(/CardSample|ContactSample/);
    let css = "";
    for (const href of hrefs) css += await (await anon.get(href)).text();
    // built CSS is minified: attribute quotes and spaces after colons are stripped
    expect(css).toContain("html[data-theme=dark]");
    expect(css).toContain("--ink-rgb:230 251 242");
    expect(css).toContain("--paper:#0a1512");
    expect(css).toContain(".page-frame");
    // v9 public design layer: Papier Mono (light) and Nachtausgabe (dark) tokens
    expect(css).toContain("html[data-design=mono]");
    expect(css).toContain("--paper:#f2efe8");
    expect(css).toContain("--paper:#0b0d0c");
    expect(css).toContain("IBM Plex Mono");
    // Cyrillic only joins the stack on Ukrainian pages; no 500 weight ships
    expect(css).toContain('"IBM Plex Mono Cyrillic"');
    expect(css).toMatch(/:lang\(uk\)/);
    expect(css).not.toContain("-500-normal");
    expect(css).toContain(".ed-hero");
    expect(css).not.toContain("html[data-design=site]");
    expect(css).toContain(".font-display");
    expect(css).toContain(".h-display");
    expect(css).toContain(".caret");
    expect(css).not.toContain("AndesNeueMedium");
    expect(css).not.toContain("AndesNeueLight");
    expect(css).not.toContain("AndesNeueExtraLight");
    expect(css).not.toContain("AndesNeueBold");
    expect(css).not.toContain("Handjet");
    expect(css).not.toContain("Silkscreen");
    expect(css).not.toContain(".pixel-strip");
    expect(css).not.toContain(".pixel-checker");
    expect(css).not.toContain(".dither-fade");
    // previously-undefined classes used in markup must now exist
    for (const cls of [".sticky", ".bg-paper\\/95", ".md\\:mt-24", ".pb-24", ".w-40", ".translate-y-1\\.5"]) {
      expect(css, cls).toContain(cls);
    }
  });

  it("admin layout follows the same theme system", async () => {
    const res = await anon.get("/admin/register");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/<meta[^>]+name="color-scheme"[^>]+content="light dark"[^>]*>/);
    expect(html).toContain("document.documentElement.dataset.theme");
    expect(html).toContain('class="page-frame"');
  });
});
