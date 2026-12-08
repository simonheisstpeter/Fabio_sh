import { parseLanguages, toFeaturedSlot, toProjectYear, type ProjectInput } from "./db";
import { LOCALES } from "../i18n/locales.js";
import { safeHttpUrl, safeLocalPath } from "./safe-url";

/**
 * Single source of truth for turning the admin project form into a row.
 * Previously this mapping was duplicated between the create and update routes,
 * so adding a field meant editing both.
 */
export function projectFromForm(form: FormData, id: string): ProjectInput {
  // The admin form renders a textarea per locale. Before normalisation only six
  // were persisted and the rest were silently dropped; now all of them survive.
  const description: Record<string, string> = {};
  for (const locale of LOCALES) {
    const value = String(form.get(`desc_${locale}`) ?? "");
    if (value.trim()) description[locale] = value;
  }

  return {
    id,
    title: String(form.get("title") ?? "").trim(),
    description,
    categories: String(form.get("categories") ?? "")
      .split("\n")
      .map((c) => c.trim())
      .filter(Boolean),
    published: Boolean(form.get("published")),
    finished: Boolean(form.get("finished")),
    online: Boolean(form.get("online")),
    image: String(form.get("image") ?? ""),
    url: String(form.get("url") ?? ""),
    languages: parseLanguages(String(form.get("languages") ?? "")),
    featured: toFeaturedSlot(form.get("featured")),
    year: toProjectYear(form.get("year")),
  };
}

/**
 * Rejects links and images the site would refuse to render: the url must be
 * an http(s) address, the image a path on this site (the CSP only loads
 * images from the same origin). Returns the input with both trimmed, or an
 * error message for the admin.
 */
export function validateProjectLinks(input: ProjectInput): { input: ProjectInput } | { error: string } {
  const url = input.url.trim();
  if (url && !safeHttpUrl(url)) return { error: "url must be an http(s) address" };
  const image = input.image.trim();
  if (image && !safeLocalPath(image)) return { error: "image must be a path on this site, e.g. /project.png" };
  return { input: { ...input, url, image } };
}

/** `my Project ` -> `my-project` */
export function slugify(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, "-");
}
