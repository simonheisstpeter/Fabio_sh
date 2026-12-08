import type { APIRoute } from "astro";
import { indexNowKey } from "../lib/indexnow";

/** IndexNow key file (see lib/indexnow.ts). 404 while INDEXNOW_KEY is unset. */
export const GET: APIRoute = () => {
  const key = indexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
