import { DatabaseSync } from "node:sqlite";
import { safeHttpUrl, safeSrc } from "./safe-url";
import { join } from "path";
import { createHmac, randomBytes } from "node:crypto";
import { runMigrations } from "./migrate-runner.js";

// Without a configured secret the hashes would be reversible by brute-forcing
// the IPv4 space, so fall back to a random per-process key instead of a known
// constant. Rate limits then reset on restart — degraded, but never guessable.
let _ipSecret: string | null = null;
function ipSecret(): string {
  if (_ipSecret) return _ipSecret;
  const configured = process.env.IP_HASH_SECRET;
  if (configured && configured !== "changeme") return (_ipSecret = configured);
  console.warn("[security] IP_HASH_SECRET is not set — using a random per-process key");
  return (_ipSecret = randomBytes(32).toString("hex"));
}

export function hashIp(ip: string): string {
  return createHmac("sha256", ipSecret()).update(ip).digest("hex");
}

export function parseLanguages(raw: string): { flag: string; lang: string }[] {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const firstSpace = line.indexOf(" ");
      if (firstSpace === -1) return { flag: "", lang: line };
      return {
        flag: line.slice(0, firstSpace),
        lang: line.slice(firstSpace + 1).trim(),
      };
    });
}

// ── CV constants (shared across API routes) ────────────────────────────────

export const CV_COOKIE = "cv_secret";
export const CV_LANGS = ["de", "en"] as const;
export type CvLang = (typeof CV_LANGS)[number];

// ── DB singleton ───────────────────────────────────────────────────────────

const dbPath = process.env.DATABASE_PATH ?? join(process.cwd(), "db/fabio.db");

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (_db) return _db;

  _db = new DatabaseSync(dbPath);

  _db.exec("PRAGMA journal_mode = WAL");
  _db.exec("PRAGMA foreign_keys = ON");
  _db.exec("PRAGMA synchronous = NORMAL"); // safe with WAL; better write throughput
  _db.exec("PRAGMA cache_size = -4000"); // 4 MB page cache
  _db.exec("PRAGMA temp_store = memory"); // temp tables/indices in RAM
  _db.exec("PRAGMA mmap_size = 67108864"); // 64 MB memory-mapped reads
  _db.exec("PRAGMA busy_timeout = 5000"); // wait up to 5 s before SQLITE_BUSY

  // Schema is owned entirely by the versioned migration runner. It records what
  // it applies in `schema_migrations`, snapshots the DB first, and is a no-op
  // once up to date — so booting a fresh container migrates prod automatically.
  runMigrations(_db, { dbPath, log: (msg) => console.log(msg) });

  return _db;
}

// ── Schema ─────────────────────────────────────────────────────────────────
// Table definitions and all schema changes live in `migrations.js`, applied by
// `migrate-runner.js`. Nothing here creates or alters tables.

// ── Project types & helpers ────────────────────────────────────────────────

type ProjectRow = {
  id: string;
  title: string;
  published: number;
  finished: number;
  online: number;
  image: string;
  url: string;
  languages: string;
  created_at: string;
  featured: number;
  year: number | null;
};

export type Project = {
  id: string;
  title: string;
  description: Record<string, string>;
  categories: string[];
  published: boolean;
  finished: boolean;
  online: boolean;
  image: string;
  url: string;
  languages: { lang: string; flag: string }[];
  createdAt: string;
  /** Home page slot: 0 = none, otherwise one of FEATURED_SLOTS. */
  featured: FeaturedSlot;
  /** The year the work belongs to (admin-set); null when not set yet. */
  year: number | null;
};

export const YEAR_MIN = 1990;
export const YEAR_MAX = 2100;

/** A project year from form/DB input, or null when empty or out of range. */
export function toProjectYear(value: unknown): number | null {
  const s = String(value ?? "").trim();
  if (!/^\d{4}$/.test(s)) return null;
  const n = Number(s);
  return n >= YEAR_MIN && n <= YEAR_MAX ? n : null;
}

/** Newest year first; projects without a year last, then newest added, then title. */
export function compareByYear(a: Project, b: Project): number {
  return (
    (b.year ?? 0) - (a.year ?? 0) ||
    b.createdAt.localeCompare(a.createdAt) ||
    a.title.localeCompare(b.title)
  );
}

/**
 * Project slots on the home page, each held by at most one project:
 * 1 = main card, 2 = accent card, 3 = lead (top left, "Leitartikel"),
 * 4–7 = the four archive rows in order.
 */
export const FEATURED_SLOTS = [1, 2, 3, 4, 5, 6, 7] as const;
export type FeaturedSlot = 0 | (typeof FEATURED_SLOTS)[number];
export const LEAD_SLOT = 3;
export const ARCHIVE_SLOTS = [4, 5, 6, 7] as const;

/** Admin-facing names, in the order the slots appear on the home page. */
export const HOME_SLOTS: { slot: (typeof FEATURED_SLOTS)[number]; label: string; hint: string }[] = [
  { slot: 3, label: "Lead", hint: "top left, replaces the intro text" },
  { slot: 1, label: "Main card", hint: "large, with image" },
  { slot: 2, label: "Second card", hint: "accent tile" },
  { slot: 4, label: "Archive 1", hint: "" },
  { slot: 5, label: "Archive 2", hint: "" },
  { slot: 6, label: "Archive 3", hint: "" },
  { slot: 7, label: "Archive 4", hint: "" },
];

export function slotLabel(slot: FeaturedSlot): string {
  return HOME_SLOTS.find((s) => s.slot === slot)?.label ?? "";
}

export function toFeaturedSlot(value: unknown): FeaturedSlot {
  const n = Number(value);
  return (FEATURED_SLOTS as readonly number[]).includes(n) ? (n as FeaturedSlot) : 0;
}

function rowToProject(
  row: ProjectRow,
  description: Record<string, string> = {},
  categories: string[] = [],
): Project {
  return {
    id: row.id,
    title: row.title,
    description,
    categories,
    published: Boolean(row.published),
    finished: Boolean(row.finished),
    online: Boolean(row.online),
    // guarded on read so rows saved before validation existed are covered too
    image: safeSrc(row.image) ?? "",
    url: safeHttpUrl(row.url) ?? "",
    languages: JSON.parse(row.languages),
    createdAt: row.created_at,
    featured: toFeaturedSlot(row.featured),
    year: toProjectYear(row.year),
  };
}

let _projectsCache: { data: Project[]; expiresAt: number } | null = null;
const PROJECTS_CACHE_TTL = 60_000;

/**
 * Three queries — projects, all translations, all categories — stitched in
 * memory. Deliberately not a per-project lookup: that would be N+1.
 */
export function getAllProjects(): Project[] {
  const now = Date.now();
  if (_projectsCache && _projectsCache.expiresAt > now) return _projectsCache.data;

  const db = getDb();
  const rows = db.prepare("SELECT * FROM projects").all() as ProjectRow[];

  const descriptions = new Map<string, Record<string, string>>();
  for (const t of db
    .prepare("SELECT project_id, locale, description FROM project_translations")
    .all() as { project_id: string; locale: string; description: string }[]) {
    (descriptions.get(t.project_id) ?? descriptions.set(t.project_id, {}).get(t.project_id)!)[
      t.locale
    ] = t.description;
  }

  const categories = new Map<string, string[]>();
  for (const c of db
    .prepare("SELECT project_id, category FROM project_categories ORDER BY category")
    .all() as { project_id: string; category: string }[]) {
    (categories.get(c.project_id) ?? categories.set(c.project_id, []).get(c.project_id)!).push(
      c.category,
    );
  }

  const data = rows
    .map((r) => rowToProject(r, descriptions.get(r.id) ?? {}, categories.get(r.id) ?? []))
    .sort(compareByYear);
  _projectsCache = { data, expiresAt: now + PROJECTS_CACHE_TTL };
  return data;
}

/** Single project with its relations — for the admin edit page. */
export function getProject(id: string): Project | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as
    | ProjectRow
    | undefined;
  if (!row) return null;

  const description: Record<string, string> = {};
  for (const t of db
    .prepare("SELECT locale, description FROM project_translations WHERE project_id = ?")
    .all(id) as { locale: string; description: string }[]) {
    description[t.locale] = t.description;
  }

  const categories = (
    db
      .prepare("SELECT category FROM project_categories WHERE project_id = ? ORDER BY category")
      .all(id) as { category: string }[]
  ).map((c) => c.category);

  return rowToProject(row, description, categories);
}

export function invalidateProjectsCache(): void {
  _projectsCache = null;
}

export type ProjectInput = {
  id: string;
  title: string;
  /** Any locale key; empty values are not stored. */
  description: Record<string, string>;
  categories: string[];
  published: boolean;
  finished: boolean;
  online: boolean;
  image: string;
  url: string;
  languages: { lang: string; flag: string }[];
  featured: FeaturedSlot;
  year: number | null;
};

/**
 * Writes a project and its relations as one unit — shared by create and update
 * so the column list lives in exactly one place. Child rows are replaced
 * wholesale, which is simplest and correct for the handful of rows involved.
 */
export function saveProject(input: ProjectInput, mode: "insert" | "update"): void {
  const db = getDb();

  db.exec("BEGIN IMMEDIATE");
  try {
    if (mode === "insert") {
      // No DB-level default (node:sqlite rejects non-constant ALTER TABLE
      // defaults, so the column was added bare) — every insert path must
      // supply created_at itself.
      db.prepare(
        `INSERT INTO projects (id, title, published, finished, online, image, url, languages, created_at, featured, year)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        input.id,
        input.title,
        input.published ? 1 : 0,
        input.finished ? 1 : 0,
        input.online ? 1 : 0,
        input.image,
        input.url,
        JSON.stringify(input.languages),
        new Date().toISOString(),
        input.featured,
        input.year,
      );
    } else {
      const info = db
        .prepare(
          `UPDATE projects SET title = ?, published = ?, finished = ?, online = ?,
                               image = ?, url = ?, languages = ?, featured = ?, year = ?
           WHERE id = ?`,
        )
        .run(
          input.title,
          input.published ? 1 : 0,
          input.finished ? 1 : 0,
          input.online ? 1 : 0,
          input.image,
          input.url,
          JSON.stringify(input.languages),
          input.featured,
          input.year,
          input.id,
        );
      if (info.changes === 0) throw new NotFoundError(`Project "${input.id}" not found`);
    }

    // A slot holds one project: taking it frees it everywhere else.
    if (input.featured) {
      db.prepare("UPDATE projects SET featured = 0 WHERE featured = ? AND id <> ?").run(
        input.featured,
        input.id,
      );
    }

    db.prepare("DELETE FROM project_translations WHERE project_id = ?").run(input.id);
    const insertTranslation = db.prepare(
      "INSERT INTO project_translations (project_id, locale, description) VALUES (?, ?, ?)",
    );
    for (const [locale, description] of Object.entries(input.description)) {
      if (description.trim()) insertTranslation.run(input.id, locale, description);
    }

    db.prepare("DELETE FROM project_categories WHERE project_id = ?").run(input.id);
    const insertCategory = db.prepare(
      "INSERT OR IGNORE INTO project_categories (project_id, category) VALUES (?, ?)",
    );
    for (const category of input.categories) {
      if (category.trim()) insertCategory.run(input.id, category.trim());
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  invalidateProjectsCache();
}

export class NotFoundError extends Error {}

/**
 * Sets every home page slot at once (the admin "Home page" screen). `slots`
 * maps a slot to a project id, or "" for "fill automatically". A project can
 * hold one slot only; unknown ids are refused. Returns why nothing was saved,
 * or null when saved.
 */
export function setHomeSlots(slots: Partial<Record<FeaturedSlot, string>>): "duplicate" | "unknown" | null {
  const db = getDb();
  const chosen = Object.entries(slots).filter(([slot, id]) => toFeaturedSlot(slot) && id);
  const ids = chosen.map(([, id]) => id!);
  if (new Set(ids).size !== ids.length) return "duplicate";
  const exists = db.prepare("SELECT 1 FROM projects WHERE id = ?");
  for (const id of ids) if (!exists.get(id)) return "unknown";

  db.exec("BEGIN IMMEDIATE");
  try {
    const free = db.prepare("UPDATE projects SET featured = 0 WHERE featured = ?");
    for (const slot of Object.keys(slots)) if (toFeaturedSlot(slot)) free.run(Number(slot));
    const take = db.prepare("UPDATE projects SET featured = ? WHERE id = ?");
    for (const [slot, id] of chosen) take.run(Number(slot), id!);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  invalidateProjectsCache();
  return null;
}

export function deleteProject(id: string): void {
  // project_translations / project_categories cascade via FK.
  getDb().prepare("DELETE FROM projects WHERE id = ?").run(id);
  invalidateProjectsCache();
}

export type ProjectListItem = {
  id: string;
  title: string;
  published: boolean;
  finished: boolean;
  online: boolean;
  featured: FeaturedSlot;
  year: number | null;
};

type ProjectListRow = {
  id: string;
  title: string;
  published: number;
  finished: number;
  online: number;
  featured: number;
  year: number | null;
};

export function getProjectsList(): ProjectListItem[] {
  return (
    getDb()
      .prepare(
        "SELECT id, title, published, finished, online, featured, year FROM projects ORDER BY year IS NULL, year DESC, title",
      )
      .all() as ProjectListRow[]
  ).map((r) => ({
    id: r.id,
    title: r.title,
    published: Boolean(r.published),
    finished: Boolean(r.finished),
    online: Boolean(r.online),
    featured: toFeaturedSlot(r.featured),
    year: toProjectYear(r.year),
  }));
}

/**
 * Sets the year of several projects at once (the admin project list).
 * `years` maps a project id to its year input; empty clears it. Returns the
 * ids whose value was not a year between YEAR_MIN and YEAR_MAX — nothing is
 * saved then.
 */
export function setProjectYears(years: Record<string, string>): string[] {
  const parsed = Object.entries(years).map(([id, raw]) => [id, raw.trim(), toProjectYear(raw)] as const);
  const bad = parsed.filter(([, raw, year]) => raw !== "" && year === null).map(([id]) => id);
  if (bad.length) return bad;
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const set = db.prepare("UPDATE projects SET year = ? WHERE id = ?");
    for (const [id, , year] of parsed) set.run(year, id);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  invalidateProjectsCache();
  return [];
}

// ── Course types & helpers ─────────────────────────────────────────────────

export type CourseStatus = "not_started" | "in_progress" | "completed";

export type CourseRow = {
  id: string;
  title: string;
  platform: string;
  status: string;
  progress: number;
  topics: string;
  url: string;
  start_date: string;
  end_date: string;
  certificate: Uint8Array | null;
  certificate_name: string;
  notes: string;
  published: number;
  sort_order: number;
  created_at: string;
};

/**
 * Same as CourseRow but with the certificate BLOB replaced by a flag.
 * Certificates can be 10 MB each, so list queries must never select the blob —
 * they only ever need to know whether one exists.
 */
type CourseListRow = Omit<CourseRow, "certificate"> & { has_certificate: number };

const COURSE_LIST_COLUMNS = `
  id, title, platform, status, progress, topics, url, start_date, end_date,
  certificate IS NOT NULL AS has_certificate, certificate_name, notes,
  published, sort_order, created_at
`;

export type Course = {
  id: string;
  title: string;
  platform: string;
  status: CourseStatus;
  progress: number;
  topics: string[];
  url: string;
  startDate: string;
  endDate: string;
  hasCertificate: boolean;
  certificateName: string;
  notes: string;
  published: boolean;
  sortOrder: number;
  createdAt: string;
};

function rowToCourse(row: CourseListRow): Course {
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    status: row.status as CourseStatus,
    progress: row.progress,
    topics: JSON.parse(row.topics),
    url: safeHttpUrl(row.url) ?? "",
    startDate: row.start_date,
    endDate: row.end_date,
    hasCertificate: Boolean(row.has_certificate),
    certificateName: row.certificate_name,
    notes: row.notes,
    published: Boolean(row.published),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

let _coursesCache: { data: Course[]; expiresAt: number } | null = null;
const COURSES_CACHE_TTL = 60_000;

export function getAllCourses(): Course[] {
  const now = Date.now();
  if (_coursesCache && _coursesCache.expiresAt > now) return _coursesCache.data;
  const rows = getDb()
    .prepare(`SELECT ${COURSE_LIST_COLUMNS} FROM courses ORDER BY sort_order, created_at`)
    .all() as CourseListRow[];
  const data = rows.map(rowToCourse);
  _coursesCache = { data, expiresAt: now + COURSES_CACHE_TTL };
  return data;
}

export function invalidateCoursesCache(): void {
  _coursesCache = null;
}

export function getCourse(id: string): Course | null {
  const row = getDb()
    .prepare(`SELECT ${COURSE_LIST_COLUMNS} FROM courses WHERE id = ?`)
    .get(id) as CourseListRow | undefined;
  return row ? rowToCourse(row) : null;
}

// ── CV types ───────────────────────────────────────────────────────────────

export type CvFileRow = {
  lang: CvLang;
  filename: string;
  size: number;
  uploaded_at: string;
};

export type CvSecretRow = {
  id: number;
  label: string;
  secret: string;
  view_count: number;
  last_opened_at: string | null;
  created_at: string;
};

// ── CV file helpers ────────────────────────────────────────────────────────

export function getCvFile(lang: CvLang): CvFileRow | null {
  return (getDb()
    .prepare(
      "SELECT lang, filename, size, uploaded_at FROM cv_files WHERE lang = ?",
    )
    .get(lang) as CvFileRow | undefined) ?? null;
}

export function getCvFiles(): Record<CvLang, CvFileRow | null> {
  const rows = getDb()
    .prepare("SELECT lang, filename, size, uploaded_at FROM cv_files")
    .all() as CvFileRow[];
  const map: Record<CvLang, CvFileRow | null> = { de: null, en: null };
  for (const row of rows) map[row.lang] = row;
  return map;
}

// PDF blobs are large. A viewer fetches the file in quick bursts (the iframe,
// then range or re-requests), so keep it in memory briefly and drop it once
// nobody has asked for a minute: up to 10 MB per language would otherwise
// stay resident for the life of the process. Invalidated on upload.
const CV_CACHE_IDLE_MS = 60_000;
const _cvDataCache = new Map<CvLang, { data: Buffer; timer: ReturnType<typeof setTimeout> }>();

function evictCvLater(lang: CvLang, data: Buffer): Buffer {
  const prev = _cvDataCache.get(lang);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => _cvDataCache.delete(lang), CV_CACHE_IDLE_MS);
  timer.unref?.();
  _cvDataCache.set(lang, { data, timer });
  return data;
}

export function getCvFileData(lang: CvLang): Buffer | null {
  const cached = _cvDataCache.get(lang);
  if (cached) return evictCvLater(lang, cached.data);
  const row = getDb().prepare("SELECT data FROM cv_files WHERE lang = ?").get(lang) as
    | { data: Buffer }
    | undefined;
  return row ? evictCvLater(lang, row.data) : null;
}

export function invalidateCvCache(lang?: CvLang): void {
  for (const [key, entry] of _cvDataCache) {
    if (lang && key !== lang) continue;
    clearTimeout(entry.timer);
    _cvDataCache.delete(key);
  }
}

// ── CV secret helpers ──────────────────────────────────────────────────────

// Cache secret lookups to avoid a DB read on every /api/cv/file request.
// TTL is short so deleted secrets stop working within 30 s.
const _secretCache = new Map<string, { row: CvSecretRow; expiresAt: number }>();
const SECRET_CACHE_TTL = 30_000;

export function getCvSecretByValue(secret: string): CvSecretRow | null {
  const cached = _secretCache.get(secret);
  if (cached && cached.expiresAt > Date.now()) return cached.row;
  const row = getDb()
    .prepare(
      "SELECT id, label, secret, view_count, last_opened_at, created_at FROM cv_secrets WHERE secret = ?",
    )
    .get(secret) as CvSecretRow | undefined;
  if (row)
    _secretCache.set(secret, { row, expiresAt: Date.now() + SECRET_CACHE_TTL });
  else _secretCache.delete(secret);
  return row ?? null;
}

export function invalidateCvSecretCache(secret?: string): void {
  if (secret) _secretCache.delete(secret);
  else _secretCache.clear();
}

export function getCvSecrets(): CvSecretRow[] {
  return getDb()
    .prepare(
      "SELECT id, label, secret, view_count, last_opened_at, created_at FROM cv_secrets ORDER BY created_at DESC",
    )
    .all() as CvSecretRow[];
}

export function recordCvAccess(secretId: number): void {
  getDb()
    .prepare(
      "UPDATE cv_secrets SET view_count = view_count + 1, last_opened_at = CURRENT_TIMESTAMP WHERE id = ?",
    )
    .run(secretId);
}
