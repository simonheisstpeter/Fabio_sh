import type { Project } from "./db";
import type { Translations } from "../i18n/index";

/** Helpers shared by the /projects layouts (see components/projects/variants). */

export function describe(p: Project, locale: string): string {
  return p.description[locale] || p.description.en || p.description.de || "";
}

/** Data attributes the search/filter/sort script on /projects reads. */
export function itemData(p: Project, locale: string): Record<string, string> {
  return {
    "data-title": p.title.toLowerCase(),
    "data-description": describe(p, locale).toLowerCase(),
    "data-categories": JSON.stringify(p.categories),
    "data-created": p.createdAt,
  };
}

export function host(url: string): string {
  try {
    return url ? new URL(url).host.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

export type ProjectState = "active" | "paused" | "online" | "offline";

export function stateOf(p: Project): ProjectState {
  if (!p.finished) return p.published ? "active" : "paused";
  return p.online ? "online" : "offline";
}

export function stateLabel(p: Project, t: Translations): string {
  return { active: t.homeActive, paused: t.statusStandby, online: t.statusOnline, offline: t.statusOffline }[stateOf(p)];
}

export const year = (p: Project) => new Date(p.createdAt).getFullYear();

export type ProjectGroups = { current: Project[]; upcoming: Project[]; finished: Project[] };
