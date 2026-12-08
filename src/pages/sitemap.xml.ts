import type { APIRoute } from "astro";
import { DEFAULT_LOCALE } from "../i18n/locales.js";
import { INDEXABLE_LOCALES, SITEMAP_PAGES, localeUrl } from "../lib/site-urls";

// Which pages and locales are indexable, and the URL form, live in
// lib/site-urls.ts so the sitemap, canonical tags and IndexNow agree.
export const GET: APIRoute = () => {
  const entries = INDEXABLE_LOCALES.flatMap((locale) =>
    SITEMAP_PAGES.map((page) => {
      // Every URL advertises all its locale siblings, so the variants are
      // understood as translations rather than duplicate content.
      const alternates = INDEXABLE_LOCALES.map(
        (alt) => `    <xhtml:link rel="alternate" hreflang="${alt}" href="${localeUrl(alt, page)}"/>`,
      ).join("\n");

      return [
        "  <url>",
        `    <loc>${localeUrl(locale, page)}</loc>`,
        alternates,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${localeUrl(DEFAULT_LOCALE, page)}"/>`,
        "  </url>",
      ].join("\n");
    }),
  ).join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
</urlset>`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
