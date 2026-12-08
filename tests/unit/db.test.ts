import type { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { freshEnv } from "../helpers/unit";
import type { ProjectInput } from "../../src/lib/db";

async function setup() {
  const env = freshEnv({ IP_HASH_SECRET: "s" });
  const lib = await env.db();
  return { lib, db: lib.getDb() };
}

const project = (over: Partial<ProjectInput> = {}): ProjectInput => ({
  id: "p1",
  title: "Project One",
  description: { de: "Hallo", en: "Hello" },
  categories: ["Web", "AI"],
  published: true,
  finished: false,
  online: true,
  image: "/i.png",
  url: "https://example.com",
  languages: [{ flag: "🇩🇪", lang: "German" }],
  featured: 0,
  year: null,
  ...over,
});

const count = (db: DatabaseSync, table: string) =>
  (db.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;

describe("connection", () => {
  it("enables foreign keys, WAL and a busy timeout, and migrates on first use", async () => {
    const { db } = await setup();
    expect(db.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
    expect(db.prepare("PRAGMA journal_mode").get()).toEqual({ journal_mode: "wal" });
    expect(db.prepare("PRAGMA busy_timeout").get()).toEqual({ timeout: 5000 });
    expect(db.prepare("SELECT MAX(id) m FROM schema_migrations").get()).toEqual({ m: 7 });
  });

  it("is a singleton", async () => {
    const { lib } = await setup();
    expect(lib.getDb()).toBe(lib.getDb());
  });
});

describe("project year", () => {
  it("parses four-digit years in range, anything else is null", async () => {
    const { lib } = await setup();
    expect(lib.toProjectYear("2024")).toBe(2024);
    expect(lib.toProjectYear(" 2019 ")).toBe(2019);
    for (const bad of ["", "24", "20245", "1800", "3000", "20x4", null, undefined]) {
      expect(lib.toProjectYear(bad), String(bad)).toBeNull();
    }
  });

  it("stores the year and lists projects newest year first, without a year last", async () => {
    const { lib } = await setup();
    lib.saveProject(project({ id: "old", title: "Old", year: 2019 }), "insert");
    lib.saveProject(project({ id: "none", title: "None" }), "insert");
    lib.saveProject(project({ id: "new", title: "New", year: 2025 }), "insert");
    lib.saveProject(project({ id: "mid", title: "Mid", year: 2022 }), "insert");
    expect(lib.getAllProjects().map((p) => p.id)).toEqual(["new", "mid", "old", "none"]);
    expect(lib.getProjectsList().map((p) => p.id)).toEqual(["new", "mid", "old", "none"]);
    expect(lib.getProject("old")!.year).toBe(2019);
  });

  it("sets many years at once; one bad value saves nothing", async () => {
    const { lib } = await setup();
    lib.saveProject(project({ id: "a", year: 2020 }), "insert");
    lib.saveProject(project({ id: "b" }), "insert");
    expect(lib.setProjectYears({ a: "", b: "2023" })).toEqual([]);
    expect([lib.getProject("a")!.year, lib.getProject("b")!.year]).toEqual([null, 2023]);
    expect(lib.setProjectYears({ a: "2021", b: "99" })).toEqual(["b"]);
    expect([lib.getProject("a")!.year, lib.getProject("b")!.year]).toEqual([null, 2023]);
  });
});

describe("featured slots", () => {
  it("stores the slot and reads it back", async () => {
    const { lib } = await setup();
    lib.saveProject(project({ featured: 2 }), "insert");
    expect(lib.getProject("p1")!.featured).toBe(2);
    expect(lib.getProjectsList()[0].featured).toBe(2);
  });

  it("gives a slot to one project only: taking it frees it elsewhere", async () => {
    const { lib } = await setup();
    lib.saveProject(project({ id: "a", featured: 1 }), "insert");
    lib.saveProject(project({ id: "b", featured: 2 }), "insert");
    lib.saveProject(project({ id: "c", featured: 1 }), "insert");
    const slots = Object.fromEntries(lib.getAllProjects().map((p) => [p.id, p.featured]));
    expect(slots).toEqual({ a: 0, b: 2, c: 1 });

    lib.saveProject(project({ id: "b", featured: 1 }), "update");
    const after = Object.fromEntries(lib.getAllProjects().map((p) => [p.id, p.featured]));
    expect(after).toEqual({ a: 0, b: 1, c: 0 });
  });

  it("sets all home slots at once: lead, cards and archive rows", async () => {
    const { lib } = await setup();
    for (const id of ["a", "b", "c", "d"]) lib.saveProject(project({ id }), "insert");
    lib.saveProject(project({ id: "e", featured: 1 }), "insert");
    expect(lib.setHomeSlots({ 3: "a", 1: "", 2: "b", 4: "c", 5: "d", 6: "", 7: "" })).toBeNull();
    const slots = Object.fromEntries(lib.getAllProjects().map((p) => [p.id, p.featured]));
    // e lost the main card: the form set it to automatic
    expect(slots).toEqual({ a: 3, b: 2, c: 4, d: 5, e: 0 });
    expect(lib.slotLabel(3)).toBe("Lead");
    expect(lib.slotLabel(7)).toBe("Archive 4");
  });

  it("refuses a project in two slots or an unknown id, and changes nothing", async () => {
    const { lib } = await setup();
    lib.saveProject(project({ id: "a", featured: 1 }), "insert");
    expect(lib.setHomeSlots({ 3: "a", 4: "a" })).toBe("duplicate");
    expect(lib.setHomeSlots({ 3: "nope" })).toBe("unknown");
    expect(lib.getProject("a")!.featured).toBe(1);
  });

  it("treats anything but a known slot as not featured", async () => {
    const { lib, db } = await setup();
    lib.saveProject(project(), "insert");
    db.prepare("UPDATE projects SET featured = 99 WHERE id = 'p1'").run();
    lib.invalidateProjectsCache();
    expect(lib.getProject("p1")!.featured).toBe(0);
    expect(lib.toFeaturedSlot("2")).toBe(2);
    expect(lib.toFeaturedSlot("x")).toBe(0);
    expect(lib.toFeaturedSlot(null)).toBe(0);
  });
});

describe("saveProject", () => {
  it("inserts the project with its translations and categories, stamping created_at", async () => {
    const { lib } = await setup();
    lib.saveProject(project(), "insert");

    const p = lib.getProject("p1")!;
    expect(p).toMatchObject({
      id: "p1",
      title: "Project One",
      published: true,
      finished: false,
      online: true,
      description: { de: "Hallo", en: "Hello" },
      categories: ["AI", "Web"], // ORDER BY category
      languages: [{ flag: "🇩🇪", lang: "German" }],
    });
    expect(Date.parse(p.createdAt)).not.toBeNaN();
  });

  it("skips blank descriptions and de-duplicates categories", async () => {
    const { lib } = await setup();
    lib.saveProject(
      project({ description: { de: "x", en: "   " }, categories: ["Web", "Web", "  Web  ", ""] }),
      "insert",
    );
    const p = lib.getProject("p1")!;
    expect(p.description).toEqual({ de: "x" });
    expect(p.categories).toEqual(["Web"]);
  });

  it("update replaces children wholesale and keeps created_at", async () => {
    const { lib } = await setup();
    lib.saveProject(project(), "insert");
    const createdAt = lib.getProject("p1")!.createdAt;

    lib.saveProject(
      project({ title: "Renamed", description: { es: "Hola" }, categories: ["Only"], published: false }),
      "update",
    );

    const p = lib.getProject("p1")!;
    expect(p).toMatchObject({ title: "Renamed", published: false, description: { es: "Hola" }, categories: ["Only"] });
    expect(p.createdAt).toBe(createdAt);
  });

  it("is atomic: a failed insert leaves the existing project untouched", async () => {
    const { lib, db } = await setup();
    lib.saveProject(project(), "insert");

    // Same id → the INSERT violates the primary key inside the transaction.
    expect(() => lib.saveProject(project({ title: "Clobber", description: { de: "changed" } }), "insert")).toThrow(
      /UNIQUE|PRIMARY/i,
    );

    expect(lib.getProject("p1")).toMatchObject({ title: "Project One", description: { de: "Hallo", en: "Hello" } });
    // …and the connection is usable afterwards (transaction was rolled back, not left open).
    expect(() => db.exec("BEGIN IMMEDIATE; COMMIT")).not.toThrow();
  });

  it("updating a missing project throws NotFoundError and writes nothing", async () => {
    const { lib, db } = await setup();
    expect(() => lib.saveProject(project({ id: "ghost" }), "update")).toThrow(lib.NotFoundError);
    expect(count(db, "projects")).toBe(0);
    expect(count(db, "project_translations")).toBe(0);
    expect(count(db, "project_categories")).toBe(0);
  });

  it("rolls back the parent row when a child write fails", async () => {
    const { lib, db } = await setup();
    // A trigger that makes the translation insert fail mid-transaction.
    db.exec(`CREATE TRIGGER boom BEFORE INSERT ON project_translations
             BEGIN SELECT RAISE(ABORT, 'translation failed'); END`);

    expect(() => lib.saveProject(project(), "insert")).toThrow(/translation failed/);
    expect(count(db, "projects")).toBe(0);
  });
});

describe("deleteProject", () => {
  it("cascades to translations and categories", async () => {
    const { lib, db } = await setup();
    lib.saveProject(project(), "insert");
    lib.deleteProject("p1");
    expect(count(db, "projects")).toBe(0);
    expect(count(db, "project_translations")).toBe(0);
    expect(count(db, "project_categories")).toBe(0);
  });

  it("deleting an unknown id is a no-op", async () => {
    const { lib } = await setup();
    expect(() => lib.deleteProject("nope")).not.toThrow();
  });
});

describe("getAllProjects", () => {
  it("runs a constant number of queries regardless of project count (no N+1)", async () => {
    const { lib, db } = await setup();
    for (let i = 0; i < 25; i++) {
      lib.saveProject(project({ id: `p${i}`, title: `P${i}` }), "insert");
    }
    lib.invalidateProjectsCache();

    const prepare = vi.spyOn(db, "prepare");
    const all = lib.getAllProjects();

    expect(all).toHaveLength(25);
    expect(prepare).toHaveBeenCalledTimes(3);
    expect(all.every((p) => p.categories.length === 2 && p.description.de === "Hallo")).toBe(true);
  });

  it("serves from cache until a write invalidates it", async () => {
    const { lib, db } = await setup();
    lib.saveProject(project(), "insert");
    expect(lib.getAllProjects()).toHaveLength(1);

    // Raw write bypasses invalidation → still cached.
    db.prepare("INSERT INTO projects (id, title, created_at) VALUES ('raw','Raw','x')").run();
    expect(lib.getAllProjects()).toHaveLength(1);

    // A real write through the API invalidates.
    lib.saveProject(project({ id: "p2" }), "insert");
    expect(lib.getAllProjects().map((p) => p.id).sort()).toEqual(["p1", "p2", "raw"]);
  });

  it("gives projects without children empty relations rather than undefined", async () => {
    const { lib, db } = await setup();
    db.prepare("INSERT INTO projects (id, title, created_at) VALUES ('bare','Bare','x')").run();
    expect(lib.getAllProjects()[0]).toMatchObject({ description: {}, categories: [], languages: [] });
  });
});

describe("courses", () => {
  const insertCourse = (db: DatabaseSync, id: string, cert: Buffer | null) =>
    db
      .prepare(
        `INSERT INTO courses (id, title, topics, certificate, certificate_name, published, sort_order)
         VALUES (?, ?, '["A","B"]', ?, ?, 1, 0)`,
      )
      .run(id, id.toUpperCase(), cert, cert ? "c.pdf" : "");

  it("list queries expose hasCertificate but never the blob", async () => {
    const { lib, db } = await setup();
    insertCourse(db, "with", Buffer.from("%PDF-big"));
    insertCourse(db, "without", null);
    lib.invalidateCoursesCache();

    const byId = Object.fromEntries(lib.getAllCourses().map((c) => [c.id, c]));
    expect(byId.with.hasCertificate).toBe(true);
    expect(byId.without.hasCertificate).toBe(false);
    for (const c of Object.values(byId)) expect(c).not.toHaveProperty("certificate");
    expect(byId.with.topics).toEqual(["A", "B"]);
    expect(lib.getCourse("with")).not.toHaveProperty("certificate");
  });

  it("getCourse returns null for an unknown id", async () => {
    const { lib } = await setup();
    expect(lib.getCourse("nope")).toBeNull();
  });

  it("caches the list until invalidated", async () => {
    const { lib, db } = await setup();
    insertCourse(db, "a", null);
    expect(lib.getAllCourses()).toHaveLength(1);
    insertCourse(db, "b", null);
    expect(lib.getAllCourses()).toHaveLength(1);
    lib.invalidateCoursesCache();
    expect(lib.getAllCourses()).toHaveLength(2);
  });
});

describe("CV helpers", () => {
  it("return null (not undefined) when nothing is stored", async () => {
    const { lib } = await setup();
    expect(lib.getCvFile("de")).toBeNull();
    expect(lib.getCvFileData("de")).toBeNull();
    expect(lib.getCvSecretByValue("nope")).toBeNull();
    expect(lib.getCvFiles()).toEqual({ de: null, en: null });
  });

  it("caches file data until invalidated", async () => {
    const { lib, db } = await setup();
    db.prepare("INSERT INTO cv_files (lang, data, filename, size) VALUES ('en', ?, 'cv.pdf', 3)").run(Buffer.from("abc"));
    // node:sqlite hands BLOBs back as Uint8Array (typed Buffer in db.ts) — compare as text.
    const text = (lang: "en") => Buffer.from(lib.getCvFileData(lang)!).toString();
    expect(text("en")).toBe("abc");

    db.prepare("UPDATE cv_files SET data = ? WHERE lang = 'en'").run(Buffer.from("xyz"));
    expect(text("en")).toBe("abc");
    lib.invalidateCvCache("en");
    expect(text("en")).toBe("xyz");
  });

  it("drops cached file data after a minute without requests", async () => {
    const { lib, db } = await setup();
    vi.useFakeTimers();
    try {
      db.prepare("INSERT INTO cv_files (lang, data, filename, size) VALUES ('de', ?, 'cv.pdf', 3)").run(Buffer.from("abc"));
      const text = () => Buffer.from(lib.getCvFileData("de")!).toString();
      expect(text()).toBe("abc");
      db.prepare("UPDATE cv_files SET data = ? WHERE lang = 'de'").run(Buffer.from("xyz"));

      vi.advanceTimersByTime(50_000);
      expect(text()).toBe("abc"); // still cached, and this request restarts the minute
      vi.advanceTimersByTime(50_000);
      expect(text()).toBe("abc");
      vi.advanceTimersByTime(61_000);
      expect(text()).toBe("xyz"); // evicted, read fresh from the database
    } finally {
      vi.useRealTimers();
    }
  });

  it("secret lookup is cached, and deletion is honoured once the cache entry is dropped", async () => {
    const { lib, db } = await setup();
    db.prepare("INSERT INTO cv_secrets (label, secret) VALUES ('l', 'open-sesame')").run();
    expect(lib.getCvSecretByValue("open-sesame")).toMatchObject({ label: "l" });

    db.prepare("DELETE FROM cv_secrets").run();
    expect(lib.getCvSecretByValue("open-sesame")).not.toBeNull(); // cached ≤ 30 s
    lib.invalidateCvSecretCache("open-sesame");
    expect(lib.getCvSecretByValue("open-sesame")).toBeNull();
  });

  it("does not cache misses, so a newly created secret works at once", async () => {
    const { lib, db } = await setup();
    expect(lib.getCvSecretByValue("later")).toBeNull();
    db.prepare("INSERT INTO cv_secrets (label, secret) VALUES ('l', 'later')").run();
    expect(lib.getCvSecretByValue("later")).not.toBeNull();
  });

  it("recordCvAccess bumps the counter and stamps last_opened_at", async () => {
    const { lib, db } = await setup();
    db.prepare("INSERT INTO cv_secrets (label, secret) VALUES ('l', 'abcdefgh')").run();
    const { id } = db.prepare("SELECT id FROM cv_secrets").get() as { id: number };

    lib.recordCvAccess(id);
    lib.recordCvAccess(id);

    expect(db.prepare("SELECT view_count, last_opened_at FROM cv_secrets").get()).toMatchObject({
      view_count: 2,
      last_opened_at: expect.any(String),
    });
  });

  it("secrets are unique", async () => {
    const { db } = await setup();
    db.prepare("INSERT INTO cv_secrets (label, secret) VALUES ('a', 'same-secret')").run();
    expect(() => db.prepare("INSERT INTO cv_secrets (label, secret) VALUES ('b', 'same-secret')").run()).toThrow(
      /UNIQUE/i,
    );
  });
});
