import { SITE } from "./site-urls";

/**
 * schema.org JSON-LD for every page: who the site is about (Person), the site
 * itself (WebSite) and the current page (WebPage, or ProfilePage on /about).
 * Search engines use it for the knowledge panel and rich results; Bing
 * Webmaster reports its absence.
 */
export const PERSON_ID = `${SITE}/#person`;
export const WEBSITE_ID = `${SITE}/#website`;

export type PageInfo = {
  /** Canonical URL of the page. */
  url: string;
  title: string;
  description: string;
  /** BCP 47 language of the page, e.g. "de". */
  language: string;
  /** The page path without locale, e.g. "" or "about". */
  page: string;
  /** A one-sentence bio in the page's language. */
  bio: string;
  image: string;
};

export function structuredData(p: PageInfo): Record<string, unknown> {
  const isProfile = p.page === "about";
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": PERSON_ID,
        name: "Fabio Gschweidl",
        url: `${SITE}/`,
        description: p.bio,
        image: p.image,
        address: { "@type": "PostalAddress", addressCountry: "AT" },
        knowsAbout: ["Digital media", "Web infrastructure", "Software development"],
        sameAs: ["https://bsky.app/profile/fabio.sh"],
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: `${SITE}/`,
        name: "fabio.sh",
        inLanguage: p.language,
        publisher: { "@id": PERSON_ID },
      },
      {
        "@type": isProfile ? "ProfilePage" : "WebPage",
        "@id": p.url,
        url: p.url,
        name: p.title,
        description: p.description,
        inLanguage: p.language,
        isPartOf: { "@id": WEBSITE_ID },
        ...(isProfile ? { mainEntity: { "@id": PERSON_ID } } : { about: { "@id": PERSON_ID } }),
      },
    ],
  };
}

/** JSON for a `<script type="application/ld+json">` body. `<` is escaped so
 * no value can close the script element. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
