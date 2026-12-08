import { describe, expect, it } from "vitest";
import { jsonLd, structuredData } from "../../src/lib/structured-data";

const base = {
  url: "https://fabio.sh/about",
  title: "Über mich – fabio.sh",
  description: "About",
  language: "de",
  bio: "Bio",
  image: "https://fabio.sh/meta_pic.png",
};

describe("structured data", () => {
  it("describes the person, the site and the page in one graph", () => {
    const graph = structuredData({ ...base, page: "about" })["@graph"] as Record<string, unknown>[];
    expect(graph.map((n) => n["@type"])).toEqual(["Person", "WebSite", "ProfilePage"]);
    expect(graph[2]).toMatchObject({ url: base.url, mainEntity: { "@id": "https://fabio.sh/#person" } });
  });

  it("uses WebPage about the person elsewhere", () => {
    const graph = structuredData({ ...base, url: "https://fabio.sh/", page: "" })["@graph"] as Record<string, unknown>[];
    expect(graph[2]).toMatchObject({ "@type": "WebPage", about: { "@id": "https://fabio.sh/#person" } });
  });

  it("can never close its script element", () => {
    const out = jsonLd(structuredData({ ...base, page: "", title: "</script><script>alert(1)</script>" }));
    expect(out).not.toContain("</script");
    expect(JSON.parse(out)["@graph"][2].name).toBe("</script><script>alert(1)</script>");
  });
});
