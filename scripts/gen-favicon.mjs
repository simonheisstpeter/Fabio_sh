// Regenerates the favicon set from the brand mark in src/lib/mosaic.ts, so
// the icon can never drift from the sphere drawn on the page:
//   public/favicon.svg, public/favicon-32.png, public/apple-touch-icon.png
// Run with: npm run favicon   (needs Node 22.6+ for --experimental-strip-types)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SPHERE_PRESETS, spherePaths } from "../src/lib/mosaic.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { size, seed } = SPHERE_PRESETS.mark;
// No gaps in the favicon: missing tiles read as noise at 16px.
const paths = spherePaths(size, seed, 0);
const body = paths.map((p) => `<path fill="${p.fill}" d="${p.d}"/>`).join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${body}</svg>\n`;
writeFileSync(join(root, "public/favicon.svg"), svg);

const { default: sharp } = await import("sharp");
await sharp(Buffer.from(svg), { density: 600 }).resize(32, 32).png().toFile(join(root, "public/favicon-32.png"));
// Apple touch icon: the mark on the night canvas with 10% padding
const pad = size * 0.125;
const touch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${size + 2 * pad} ${size + 2 * pad}"><rect x="${-pad}" y="${-pad}" width="${size + 2 * pad}" height="${size + 2 * pad}" fill="#0b0d0c"/>${body}</svg>`;
await sharp(Buffer.from(touch), { density: 600 }).resize(180, 180).png().toFile(join(root, "public/apple-touch-icon.png"));
console.log("favicon.svg, favicon-32.png, apple-touch-icon.png written");
