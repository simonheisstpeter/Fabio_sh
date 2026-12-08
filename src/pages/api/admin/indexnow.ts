import type { APIRoute } from "astro";
import { submitUrls } from "../../../lib/indexnow";
import { sitemapUrls } from "../../../lib/site-urls";
import { redirectGet, redirectTo } from "../../../lib/response";

const PAGE = "/admin";

export const GET = redirectGet(PAGE);

/** Submits every sitemap URL to IndexNow; the dashboard shows the outcome. */
export const POST: APIRoute = async () => {
  const result = await submitUrls(sitemapUrls());
  return redirectTo(`${PAGE}?indexnow=${result.ok ? "ok" : result.status}#indexnow`);
};
