// The editor side panel's vertical accordion: visible sections, open/toggle state, badges and keyboard navigation.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Effects, Mask, Overlay } from "../../lib/ipc";
import { NO_EFFECTS } from "./effects.ts";
import {
  ALL_SECTIONS,
  DEFAULT_PANEL_OPEN,
  nextSection,
  openSection,
  pictureOn,
  sectionBadges,
  toggleSection,
  TRIM_SECTIONS,
  visibleSections,
} from "./panelView.ts";

const mask: Mask = { x: 0, y: 0, width: 64, height: 64, start: 0, end: 2, kind: "mosaic", strength: 50 };
const overlay: Overlay = { path: "/영상/로고 01.png", x: 0, y: 0, width: 64, height: 64, start: 0, end: 2, offset: 0, opacity: 100, audio: false, volume: 100 };

test("trim mode omits the range section because start/end sits above the timeline; cut mode keeps it", () => {
  assert.deepEqual(visibleSections(false), TRIM_SECTIONS);
  assert.deepEqual(visibleSections(false), ["picture", "masks", "overlays", "export"]);
  assert.deepEqual(visibleSections(true), ALL_SECTIONS);
  assert.deepEqual(visibleSections(true), ["range", "picture", "masks", "overlays", "export"]);
});

test("sections toggle independently and openSection keeps identity when already open", () => {
  assert.deepEqual(DEFAULT_PANEL_OPEN, { range: true, picture: false, masks: false, overlays: false, export: true });
  const opened = toggleSection(DEFAULT_PANEL_OPEN, "picture");
  assert.equal(opened.picture, true);
  assert.equal(opened.export, true);
  assert.equal(openSection(opened, "picture"), opened);
  const closed = toggleSection(opened, "export");
  assert.equal(closed.export, false);
  assert.equal(closed.picture, true);
  assert.equal(openSection(closed, "export").export, true);
});

test("badges say what each section holds", () => {
  assert.deepEqual(sectionBadges(false, 0, NO_EFFECTS), { range: null, picture: null, masks: null, overlays: null, export: null });
  assert.equal(sectionBadges(true, 3, NO_EFFECTS).range, 3);
  assert.equal(sectionBadges(true, 0, NO_EFFECTS).range, null);
  assert.equal(sectionBadges(false, 3, NO_EFFECTS).range, null);
  const busy: Effects = { ...NO_EFFECTS, flipH: true, masks: [mask, mask], overlays: [overlay] };
  assert.deepEqual(sectionBadges(true, 1, busy), { range: 1, picture: "on", masks: 2, overlays: 1, export: null });
});

test("picture is on for its own effects only, not for masks or overlays", () => {
  assert.equal(pictureOn(NO_EFFECTS), false);
  assert.equal(pictureOn({ ...NO_EFFECTS, masks: [mask], overlays: [overlay] }), false);
  assert.equal(pictureOn({ ...NO_EFFECTS, crop: { x: 0, y: 0, width: 64, height: 64, ratio: null } }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, turn: 1 }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, turn: 4 }), false, "a whole turn is none");
  assert.equal(pictureOn({ ...NO_EFFECTS, flipV: true }), true);
  assert.equal(pictureOn({ ...NO_EFFECTS, size: { kind: "short", short: 720 } }), true);
});

test("vertical arrows wrap around visible sections, Home and End go to the ends", () => {
  assert.equal(nextSection(TRIM_SECTIONS, "picture", "ArrowDown"), "masks");
  assert.equal(nextSection(TRIM_SECTIONS, "export", "ArrowDown"), "picture");
  assert.equal(nextSection(TRIM_SECTIONS, "picture", "ArrowUp"), "export");
  assert.equal(nextSection(ALL_SECTIONS, "masks", "Home"), "range");
  assert.equal(nextSection(ALL_SECTIONS, "masks", "End"), "export");
  assert.equal(nextSection(TRIM_SECTIONS, "masks", "ArrowRight"), null);
  assert.equal(nextSection(TRIM_SECTIONS, "range", "ArrowDown"), null);
});
