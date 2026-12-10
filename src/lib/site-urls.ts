import { LOCALES, DEFAULT_LOCALE } from "../i18n/locales.js";

/**
 * One place that decides what a page's public address is. The sitemap, the
 * `<link rel="canonical">` / hreflang tags and IndexNow submissions all use it,
 * so search engines get the same URL for a page from every signal.
 *
 * The form: no trailing slash (`/projects`, `/en/projects`), except the bare
 * root `https://fabio.sh/`.
 */
export const SITE = "https://fabio.sh";

/**
 * The `en-x-*` locales are novelty translations (Cowboy, Leet, …) of the
 * English content. They stay reachable for humans, but are left out of the
 * sitemap and hreflang, and their canonical points at the English page.
 */
export const INDEXABLE_LOCALES: string[] = LOCALES.filter((l) => !l.startsWith("en-x-"));

/**
 * Indexable pages. Deliberately excludes:
 *   /cv      — access-gated, and disallowed in robots.txt
 *   /test    — unlinked scratch page
 *   /docs/*  — personal notes, linkable but not for the index
 */
export const SITEMAP_PAGES = ["", "about", "contact", "projects", "social", "courses", "mediakit"];

/**
 * Pages whose main content is the same in every language (only the menu and
 * a heading are translated): the course list is English, the mediakit is
 * mostly English, and the social feed is the same Bluesky posts everywhere.
 * Google treated their 14 language copies as duplicates and picked its own
 * canonical, so all copies now point at the one unprefixed URL, carry no
 * hreflang, and only that URL is in the sitemap. Visitors still get them in
 * their language.
 */
export const SINGLE_LANGUAGE_PAGES = ["courses", "mediakit", "social"];

export function isSingleLanguage(page: string): boolean {
  return SINGLE_LANGUAGE_PAGES.includes(page);
}

/** The locales a page is listed under: one for single-language pages. */
export function indexedLocales(page: string): string[] {
  return isSingleLanguage(page) ? [DEFAULT_LOCALE] : INDEXABLE_LOCALES;
}

/** Absolute URL of `page` ("" for home, or "projects", "docs/x"…) in `locale`. */
export function localeUrl(locale: string, page: string): string {
  const prefix = locale === DEFAULT_LOCALE ? "" : `/${locale}`;
  const path = `${prefix}/${page}`.replace(/\/+$/, "");
  return `${SITE}${path || "/"}`;
}

/** Splits a request path into its locale and the page path without slashes. */
export function splitLocalePath(pathname: string): { locale: string; page: string } {
  const parts = pathname.split("/").filter(Boolean);
  const locale = parts.length > 0 && LOCALES.includes(parts[0]) ? parts.shift()! : DEFAULT_LOCALE;
  return { locale, page: parts.join("/") };
}

/** The canonical locale of a page: novelty variants defer to English. */
export function canonicalLocale(locale: string): string {
  return locale.startsWith("en-x-") ? "en" : locale;
}

export type PageUrls = {
  canonical: string;
  /** hreflang → URL of the same page in that language, plus `x-default`. */
  alternates: { hreflang: string; href: string }[];
};

/** Canonical URL and language alternates for a request path. */
export function pageUrls(pathname: string): PageUrls {
  const { locale, page } = splitLocalePath(pathname);
  if (isSingleLanguage(page)) return { canonical: localeUrl(DEFAULT_LOCALE, page), alternates: [] };
  return {
    canonical: localeUrl(canonicalLocale(locale), page),
    alternates: [
      ...INDEXABLE_LOCALES.map((l) => ({ hreflang: l, href: localeUrl(l, page) })),
      { hreflang: "x-default", href: localeUrl(DEFAULT_LOCALE, page) },
    ],
  };
}

/** Every URL in the sitemap, in sitemap order. */
export function sitemapUrls(): string[] {
  return INDEXABLE_LOCALES.flatMap((locale) =>
    SITEMAP_PAGES.filter((page) => indexedLocales(page).includes(locale)).map((page) => localeUrl(locale, page)),
  );
}

/** Home and /projects in every indexable language: what a project edit changes. */
export function projectPageUrls(): string[] {
  return INDEXABLE_LOCALES.flatMap((locale) => ["", "projects"].map((page) => localeUrl(locale, page)));
}
