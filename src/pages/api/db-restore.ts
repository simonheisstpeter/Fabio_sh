import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { jsonError, jsonOk, redirectGet } from "../../lib/response.js";
import { importToken, restoreDatabase } from "../../lib/db-restore.js";
import { checkRateLimit, clientIp, rateLimitKeyFor } from "../../lib/rate-limit";

// Token guesses per client and hour. A real restore needs one request (the
// server restarts on success), so this only slows down guessing.
const RATE_LIMIT = 5;
const RATE_WINDOW = 3600;

export const GET = redirectGet("/");

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const token = importToken();
  if (!token) return jsonError("Not found", 404);

  if (!checkRateLimit(rateLimitKeyFor(clientIp(request, clientAddress), "db-restore"), RATE_LIMIT, RATE_WINDOW).allowed) {
    return jsonError("Too many attempts", 429);
  }

  const provided = request.headers.get("x-import-token") ?? "";
  const given = Buffer.from(provided);
  const expected = Buffer.from(token);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return jsonError("Unauthorized", 401);
  }

  const form = await request.formData();
  const file = form.get("db");
  if (!(file instanceof File) || file.size === 0) {
    return jsonError("No database file provided (field \"db\")", 400);
  }

  const dbPath = process.env.DATABASE_PATH ?? join(process.cwd(), "db/fabio.db");
  const result = restoreDatabase(Buffer.from(await file.arrayBuffer()), dbPath);
  if (!result.ok) return jsonError(result.error, 400);

  // The server may hold the old DB open; exiting lets the platform restart the
  // container, which re-runs migrations (and only those) against the new file.
  setTimeout(() => process.exit(1), 500);

  return jsonOk({
    message: "Database restored. The container is restarting; allow a minute.",
    backups: { previous: result.backupPath },
  });
};
