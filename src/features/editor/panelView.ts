// 5-tab inspector model for the editor side panel: range (trim / cut mode switch + inputs),
// picture (crop · rotate · flip · output size), masks (mosaic · blur), overlays (PIP) and export.

import type { Effects } from "../../lib/ipc";
// `.ts` so Node runs this module in `npm run test:ts` (panelView.test.ts).
import { isNone } from "./effects.ts";

export type PanelTab = "range" | "picture" | "masks" | "overlays" | "export";

export const PANEL_TABS: readonly PanelTab[] = ["range", "picture", "masks", "overlays", "export"];

/** What a tab holds: a count, "on", or nothing. */
export type TabBadge = number | "on" | null;

/** Picture effects of the picture tab (crop · rotate · flip · output size), excluding masks and PIP. */
export function pictureOn(e: Effects): boolean {
  return !isNone({ ...e, masks: [], overlays: [] });
}

/** The badge on each tab: cut ranges, picture on, mask boxes, PIP items. */
export function tabBadges(cutMode: boolean, removed: number, effects: Effects): Record<PanelTab, TabBadge> {
  return {
    range: cutMode && removed > 0 ? removed : null,
    picture: pictureOn(effects) ? "on" : null,
    masks: effects.masks.length > 0 ? effects.masks.length : null,
    overlays: effects.overlays.length > 0 ? effects.overlays.length : null,
    export: null,
  };
}

/** The tab ArrowRight · ArrowLeft (wrapping) or Home · End move to; null for any other key. */
export function nextTab(current: PanelTab, key: string): PanelTab | null {
  const i = PANEL_TABS.indexOf(current);
  if (i < 0) return null;
  const n = PANEL_TABS.length;
  switch (key) {
    case "ArrowRight":
      return PANEL_TABS[(i + 1) % n];
    case "ArrowLeft":
      return PANEL_TABS[(i + n - 1) % n];
    case "Home":
      return PANEL_TABS[0];
    case "End":
      return PANEL_TABS[n - 1];
    default:
      return null;
  }
}
