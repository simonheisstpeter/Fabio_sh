// The only inline scripts the site ships. They must run before first paint,
// so they cannot be external files. Every layout renders them from here with
// `<script is:inline set:html={...}>`, and src/middleware.ts allows exactly
// these bodies by hash in the CSP, so script-src needs no 'unsafe-inline'
// and an injected inline script would be blocked. Change the text here and
// the hash follows automatically.
import { createHash } from "node:crypto";

/**
 * Sets html[data-theme] from localStorage or prefers-color-scheme before the
 * first paint (no theme flash). The ClientRouter replaces <html> attributes
 * with the incoming page's, which the server renders without data-theme, and
 * this script does not run again, so the current theme is carried over
 * before every swap. Harmless on pages without the router (admin).
 */
export const THEME_INIT = `(function () {
  try {
    var t = localStorage.getItem("theme");
    if (t !== "dark" && t !== "light") {
      t = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.dataset.theme = t;
  } catch (e) {
    document.documentElement.dataset.theme = "light";
  }
  if (!window.__themeSwap) {
    window.__themeSwap = true;
    document.addEventListener("astro:before-swap", function (e) {
      var cur = document.documentElement.dataset.theme;
      if (cur) e.newDocument.documentElement.dataset.theme = cur;
    });
  }
})();`;

const INLINE_SCRIPTS = [THEME_INIT];

/** CSP source expressions ('sha256-…') for every inline script above. */
export const INLINE_SCRIPT_HASHES = INLINE_SCRIPTS.map(
  (body) => `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`,
);
