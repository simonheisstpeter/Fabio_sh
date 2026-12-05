// Mosaic sphere: the v9 "Mono Index" brand mark. A disc of square tiles,
// shaded from the light top-left (#a7f3d0) to the dark bottom-right
// (#064e3b) with a little seeded jitter so it reads as a hand-laid mosaic.
// Deterministic: the same (size, seed) always yields the same tiles, so the
// server render, the favicon and the design canvas match exactly.

const MOSAIC_RAMP = ["#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#047857", "#064e3b"];

/** Tile edge inside a 1x1 cell; the remaining 0.12 is the grout. */
const TILE = 0.88;

function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export type MosaicPath = { fill: string; d: string };

/** Eye cut-outs in unit-disc coordinates (y up), looking straight ahead. */
function isEye(x: number, y: number): boolean {
    return Math.abs(Math.abs(x) - 0.27) < 0.1 && Math.abs(y - 0.16) < 0.15;
}

/**
 * The two sphere instances used across the site, so every caller (logo,
 * footer, hero, mediakit, favicon script) draws the identical tiles.
 * `mark` is the brand mark and favicon, `sun` the larger hero sphere.
 */
export const SPHERE_PRESETS = {
    mark: { size: 17, seed: 9 },
    sun: { size: 45, seed: 5 },
} as const;
export type SpherePreset = keyof typeof SPHERE_PRESETS;

/**
 * Tiles of a shaded sphere `n` cells across, grouped into one path per color
 * so the SVG stays small (one <path> per ramp step). With `eyes`, the stones
 * where the character's eyes sit are left out (same place as the WebGL eyes
 * in src/lib/globe.ts), without changing any other tile.
 */
export function spherePaths(n = 29, seed = 21, gaps = 0.06, eyes = false): MosaicPath[] {
    const rnd = mulberry32(seed);
    const c = (n - 1) / 2;
    const buckets: string[][] = MOSAIC_RAMP.map(() => []);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const dx = x - c;
            const dy = y - c;
            if (dx * dx + dy * dy > (c + 0.5) * (c + 0.5)) continue;
            const lx = x - c * 0.55;
            const ly = y - c * 0.5;
            const dist = Math.sqrt(lx * lx + ly * ly) / (n * 0.95);
            const jitter = (rnd() - 0.5) * 1.4;
            const i = Math.min(5, Math.max(0, Math.floor(dist * 6 + jitter)));
            if (rnd() < gaps) continue;
            if (eyes && isEye(dx / (c + 0.5), -dy / (c + 0.5))) continue;
            buckets[i].push(`M${x} ${y}h${TILE}v${TILE}h-${TILE}z`);
        }
    }
    return buckets
        .map((parts, i) => ({ fill: MOSAIC_RAMP[i], d: parts.join("") }))
        .filter((p) => p.d.length > 0);
}
