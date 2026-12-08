import { describe, expect, it } from "vitest";
import { projectFromForm, slugify, validateProjectLinks } from "../../src/lib/project-form";
import { parseLanguages } from "../../src/lib/db";

function form(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

describe("slugify", () => {
  it("lower-cases, trims and hyphenates whitespace", () => {
    expect(slugify("  My Cool   Project ")).toBe("my-cool-project");
    expect(slugify("")).toBe("");
  });
});

describe("parseLanguages", () => {
  it("splits flag from name on the first space", () => {
    expect(parseLanguages("🇩🇪 German\n🇬🇧 British English")).toEqual([
      { flag: "🇩🇪", lang: "German" },
      { flag: "🇬🇧", lang: "British English" },
    ]);
  });

  it("tolerates missing flags and blank lines", () => {
    expect(parseLanguages("\n  \nplain\n")).toEqual([{ flag: "", lang: "plain" }]);
  });
});

describe("projectFromForm", () => {
  it("maps fields, trims the title and reads the boolean flags", () => {
    const input = projectFromForm(
      form({ title: "  T ", image: "/i.png", url: "https://x", published: "1", online: "1" }),
      "my-id",
    );
    expect(input).toMatchObject({
      id: "my-id",
      title: "T",
      image: "/i.png",
      url: "https://x",
      published: true,
      finished: false,
      online: true,
    });
  });

  it("reads the home page slot and ignores unknown values", () => {
    expect(projectFromForm(form({ title: "t", featured: "1" }), "id").featured).toBe(1);
    expect(projectFromForm(form({ title: "t", featured: "2" }), "id").featured).toBe(2);
    expect(projectFromForm(form({ title: "t", featured: "0" }), "id").featured).toBe(0);
    expect(projectFromForm(form({ title: "t", featured: "3" }), "id").featured).toBe(3);
    expect(projectFromForm(form({ title: "t", year: "2024" }), "id").year).toBe(2024);
    expect(projectFromForm(form({ title: "t", year: "nope" }), "id").year).toBeNull();
    expect(projectFromForm(form({ title: "t" }), "id").year).toBeNull();
    expect(projectFromForm(form({ title: "t", featured: "9" }), "id").featured).toBe(0);
    expect(projectFromForm(form({ title: "t" }), "id").featured).toBe(0);
  });

  it("keeps descriptions only for real locales and drops blank ones", () => {
    const input = projectFromForm(
      form({ title: "t", desc_de: "Hallo", desc_en: "   ", desc_xx: "unknown locale" }),
      "id",
    );
    expect(input.description).toEqual({ de: "Hallo" });
  });

  it("splits categories on lines and parses languages", () => {
    const input = projectFromForm(
      form({ title: "t", categories: "Web\n\n AI \n", languages: "🇩🇪 German" }),
      "id",
    );
    expect(input.categories).toEqual(["Web", "AI"]);
    expect(input.languages).toEqual([{ flag: "🇩🇪", lang: "German" }]);
  });
});

describe("validateProjectLinks", () => {
  const input = (url: string, image: string) =>
    projectFromForm(form({ title: "T", url, image }), "t");

  it("keeps a valid url and a same-origin image path, trimmed", () => {
    const r = validateProjectLinks(input(" https://fabio.sh ", " /meta_pic.png "));
    expect(r).toEqual({ input: expect.objectContaining({ url: "https://fabio.sh", image: "/meta_pic.png" }) });
  });

  it("allows both fields to stay empty", () => {
    expect(validateProjectLinks(input("", ""))).toEqual({ input: expect.objectContaining({ url: "", image: "" }) });
  });

  it("refuses script urls and images from other hosts", () => {
    expect(validateProjectLinks(input("javascript:alert(1)", ""))).toEqual({ error: "url must be an http(s) address" });
    for (const image of ["https://cdn.example/x.png", "//evil.example/x.png", "javascript:alert(1)"]) {
      expect(validateProjectLinks(input("", image)), image).toEqual({
        error: "image must be a path on this site, e.g. /project.png",
      });
    }
  });
});
