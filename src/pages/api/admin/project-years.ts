import type { APIRoute } from "astro";
import { setProjectYears } from "../../../lib/db";
import { redirectGet, redirectTo } from "../../../lib/response";
import { scheduleProjectPing } from "../../../lib/indexnow";

const PAGE = "/admin/projects";

export const GET = redirectGet(PAGE);

/** Saves the year column of the admin project list: one `year_<id>` input per project. */
export const POST: APIRoute = async ({ request }) => {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return redirectTo(`${PAGE}?error=form`);
  }
  const years: Record<string, string> = {};
  for (const [key, value] of form) {
    if (key.startsWith("year_")) years[key.slice(5)] = String(value);
  }
  const bad = setProjectYears(years);
  if (bad.length) return redirectTo(`${PAGE}?error=year`);
  scheduleProjectPing();
  return redirectTo(`${PAGE}?ok=years`);
};
