// The editor panel's tabs: their badges and the keys that move between them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Effects, Mask, Overlay } from "../../lib/ipc";
import { NO_EFFECTS } from "./effects.ts";
import { nextTab, PANEL_TABS, pictureOn, tabBadges } from "./panelView.ts";

const mask: Mask = { x: 0, y: 0, width: 64, height: 64, start: 0, end: 2, kind: "mosaic", strength: 50 };
const overlay: Overlay = { path: "/영상/로고 01.png", x: 0, y: 0, width: 64, height: 64, start: 0, end: 2, offset: 0, opacity: 100, audio: false, volume: 100 };

test("badges say what another tab holds", () => {
  assert.deepEqual(tabBadges(false, 0, NO_EFFECTS), { range: null, picture: null, masks: null, overlays: null, export: null });
  // 구간 제거 counts its ranges; 자르기's one range is no news.
  assert.equal(tabBadges(true, 3, NO_EFFECTS).range, 3);
  assert.equal(tabBadges(true, 0, NO_EFFECTS).range, null);
  assert.equal(tabBadges(false, 3, NO_EFFECTS).range, null);
  const busy: Effects = { ...NO_EFFECTS, flipH: true, masks: [mask, mask], overlays: [overlay] };
  assert.deepEqual(tabBadges(true, 1, busy), { range: 1, picture: "on", masks: 2, overlays: 1, export: null });
});

test("화면 is on for its own effects only, not for the boxes or the files on top", () => {
  assert.equal(pictureOn(NO_EFFECTS), false);
  assert.equal(pictureOn({ ...NO_EFFECTS, masks: [mask], overlays: [overlay] }), false);
  assert.equal(pictureOn({ ...NO_EFFECTS, crop: { x: 0, y: 0, width: 64, height: 64, ratio: null } }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, turn: 1 }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, turn: 4 }), false, "a whole turn is none");
  assert.equal(pictureOn({ ...NO_EFFECTS, flipV: true }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, size: { kind: "short", short: 720 } }), true);
});

test("arrows wrap around the tabs, Home and End go to the ends", () => {
  assert.deepEqual(PANEL_TABS, ["range", "picture", "masks", "overlays", "export"]);
  assert.equal(nextTab("range", "ArrowRight"), "picture");
  assert.equal(nextTab("export", "ArrowRight"), "range");
  assert.equal(nextTab("range", "ArrowLeft"), "export");
  assert.equal(nextTab("masks", "Home"), "range");
  assert.equal(nextTab("masks", "End"), "export");
  assert.equal(nextTab("masks", "ArrowUp"), null);
  assert.equal(nextTab("masks", " "), null);
});
