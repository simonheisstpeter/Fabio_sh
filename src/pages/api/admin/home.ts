import type { APIRoute } from "astro";
import { FEATURED_SLOTS, setHomeSlots, type FeaturedSlot } from "../../../lib/db";
import { redirectGet, redirectTo } from "../../../lib/response";
import { scheduleProjectPing } from "../../../lib/indexnow";

const PAGE = "/admin/home";

export const GET = redirectGet(PAGE);

/** Saves the home page screen: one `slot_<n>` select per slot, "" = automatic. */
export const POST: APIRoute = async ({ request }) => {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return redirectTo(`${PAGE}?error=form`);
  }
  const slots: Partial<Record<FeaturedSlot, string>> = {};
  for (const slot of FEATURED_SLOTS) {
    const value = form.get(`slot_${slot}`);
    if (value !== null) slots[slot] = String(value).trim();
  }
  const error = setHomeSlots(slots);
  if (error) return redirectTo(`${PAGE}?error=${error}`);
  scheduleProjectPing();
  return redirectTo(`${PAGE}?ok=1`);
};
