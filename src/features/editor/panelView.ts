// The editor panel's tabs (canvas Editor.dc.html): its big groups, one shown at a time — 구간
// (자르기 · 구간 제거), 화면 (크롭 · 회전 · 출력 크기), 가리기 (모자이크 · 블러), 올리기 (PiP) and
// 내보내기 (방식 · 코덱 · 품질 · 프레임레이트 · 소리). The export's foot stays under every tab.

import type { Effects } from "../../lib/ipc";
// `.ts` so Node runs this module in `npm run test:ts` (panelView.test.ts).
import { isNone } from "./effects.ts";

export type PanelTab = "range" | "picture" | "masks" | "overlays" | "export";

export const PANEL_TABS: readonly PanelTab[] = ["range", "picture", "masks", "overlays", "export"];

/** What a tab holds while another one is shown: how many, "on", or nothing. */
export type TabBadge = number | "on" | null;

/** 화면 효과 of the 화면 tab (크롭 · 회전 · 뒤집기 · 출력 크기) are on; the boxes and PiP files have their own tabs. */
export function pictureOn(e: Effects): boolean {
  return !isNone({ ...e, masks: [], overlays: [] });
}

/** The badge on each tab: 구간 제거's ranges, 화면 on, the boxes to hide, the files put on top. */
export function tabBadges(cutMode: boolean, removed: number, effects: Effects): Record<PanelTab, TabBadge> {
  return {
    range: cutMode && removed > 0 ? removed : null,
    picture: pictureOn(effects) ? "on" : null,
    masks: effects.masks.length > 0 ? effects.masks.length : null,
    overlays: effects.overlays.length > 0 ? effects.overlays.length : null,
    export: null,
  };
}

/** The tab ← · → (wrapping) or Home · End move to from `tab`; null for any other key. */
export function nextTab(tab: PanelTab, key: string): PanelTab | null {
  const i = PANEL_TABS.indexOf(tab);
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
