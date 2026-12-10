// Vertical accordion model for the editor side panel: cut ranges (cut mode only), picture effects,
// masks (mosaic · blur), overlays (PiP) and export settings. Each section expands or collapses on
// its own above the fixed export footer; trim start/end lives in the range bar above the timeline.

import type { Effects } from "../../lib/ipc";
// `.ts` so Node runs this module in `npm run test:ts` (panelView.test.ts).
import { isNone } from "./effects.ts";

export type PanelSection = "range" | "picture" | "masks" | "overlays" | "export";

export type PanelOpen = Record<PanelSection, boolean>;

export const ALL_SECTIONS: readonly PanelSection[] = ["range", "picture", "masks", "overlays", "export"];

export const TRIM_SECTIONS: readonly PanelSection[] = ["picture", "masks", "overlays", "export"];

export const DEFAULT_PANEL_OPEN: PanelOpen = {
  range: true,
  picture: false,
  masks: false,
  overlays: false,
  export: true,
};

/** What a collapsed or expanded section holds: a count, "on", or nothing. */
export type SectionBadge = number | "on" | null;

/** Sections shown in the right drawer: trim mode edits start/end above the timeline, cut mode keeps the list. */
export function visibleSections(cutMode: boolean): readonly PanelSection[] {
  return cutMode ? ALL_SECTIONS : TRIM_SECTIONS;
}

export function toggleSection(open: PanelOpen, section: PanelSection): PanelOpen {
  return { ...open, [section]: !open[section] };
}

export function openSection(open: PanelOpen, section: PanelSection): PanelOpen {
  return open[section] ? open : { ...open, [section]: true };
}

/** Picture effects of the picture section (crop · rotate · flip · output size), excluding masks and overlays. */
export function pictureOn(e: Effects): boolean {
  return !isNone({ ...e, masks: [], overlays: [] });
}

/** The badge on each section header: cut ranges, picture on, mask boxes, overlay files. */
export function sectionBadges(cutMode: boolean, removed: number, effects: Effects): Record<PanelSection, SectionBadge> {
  return {
    range: cutMode && removed > 0 ? removed : null,
    picture: pictureOn(effects) ? "on" : null,
    masks: effects.masks.length > 0 ? effects.masks.length : null,
    overlays: effects.overlays.length > 0 ? effects.overlays.length : null,
    export: null,
  };
}

/** The section ArrowDown · ArrowUp (wrapping) or Home · End move focus to; null for any other key. */
export function nextSection(sections: readonly PanelSection[], current: PanelSection, key: string): PanelSection | null {
  const i = sections.indexOf(current);
  if (i < 0 || sections.length === 0) return null;
  const n = sections.length;
  switch (key) {
    case "ArrowDown":
      return sections[(i + 1) % n];
    case "ArrowUp":
      return sections[(i + n - 1) % n];
    case "Home":
      return sections[0];
    case "End":
      return sections[n - 1];
    default:
      return null;
  }
}
