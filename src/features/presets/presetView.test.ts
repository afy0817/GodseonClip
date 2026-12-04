// Shared 설정 프리셋: mapping between unified Preset and both screens (editor & 일괄 변환), matching, names and ★.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Named, Preset } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { DEFAULT_CONVERT } from "../convert/convertView.ts";
import { DEFAULT_EXPORT } from "../editor/exportOptions.ts";
import {
  checkName,
  cleanName,
  convertChoiceOf,
  convertSupportsPreset,
  exportChoiceOf,
  matchingConvert,
  matchingExport,
  MAX_PRESETS,
  optionLabel,
  presetFromConvert,
  presetFromExport,
  quickNote,
  starButton,
} from "./presetView.ts";

const gif: Preset = {
  mode: "precise",
  codec: "gif",
  quality: "small",
  videoShort: null,
  frameRate: null,
  speed: null,
  tenBit: false,
  audio: "copyOrAac",
  gifRate: 10,
  gifShort: 240,
  encoder: null,
  container: null,
  skipSame: false,
  outputDir: null,
  suffix: null,
};

const hevc1080Mute: Preset = {
  mode: "precise",
  codec: "hevc",
  quality: "small",
  videoShort: 1080,
  frameRate: 24,
  speed: 1.5,
  tenBit: false,
  audio: "none",
  gifRate: 15,
  gifShort: 360,
  encoder: null,
  container: null,
  skipSame: false,
  outputDir: null,
  suffix: null,
};

const named = (name: string, settings: Preset): Named<Preset> => ({ name, settings });

test("unified preset round-trips with editor and batch convert choices", () => {
  assert.deepEqual(exportChoiceOf(presetFromExport(DEFAULT_EXPORT)), DEFAULT_EXPORT);
  assert.deepEqual(convertChoiceOf(presetFromConvert(DEFAULT_CONVERT)), DEFAULT_CONVERT);

  // An editor-saved HEVC 1080p 1.5× muted preset applies cleanly to batch convert and matches there too.
  const conv = convertChoiceOf(hevc1080Mute);
  assert.ok(conv !== null);
  assert.deepEqual(
    [conv.codec, conv.resolution, conv.frameRate, conv.speed, conv.audio, conv.container, conv.skipSame],
    ["hevc", "p1080", 24, 1.5, "none", "mp4", false],
  );
  assert.equal(matchingConvert([named("1080p-1.5x", hevc1080Mute)], conv), "1080p-1.5x");
  assert.equal(matchingExport([named("1080p-1.5x", hevc1080Mute)], exportChoiceOf(hevc1080Mute)), "1080p-1.5x");

  // Overwriting from the editor preserves convert-only fields when the codec matches.
  const av1WithDir = presetFromConvert({ ...DEFAULT_CONVERT, codec: "av1", container: "webm", outputDir: "/변환", suffix: "_웹", skipSame: true });
  const updated = presetFromExport({ ...exportChoiceOf(av1WithDir), quality: "small" }, av1WithDir);
  assert.deepEqual([updated.quality, updated.container, updated.outputDir, updated.suffix, updated.skipSame], ["small", "webm", "/변환", "_웹", true]);

  // Editor-only presets (GIF, source, lossless) are rejected by batch convert but kept in the shared list.
  assert.equal(convertSupportsPreset(gif), false);
  assert.equal(convertChoiceOf(gif), null);
  assert.equal(convertSupportsPreset(presetFromExport(DEFAULT_EXPORT)), false);
  assert.equal(exportChoiceOf({ ...gif, mode: "lossless" }).codec, "source");
});

test("matching picks the first preset whose screen choices match", () => {
  const list = [named("공유용 GIF", gif), named("빠르게", presetFromExport(DEFAULT_EXPORT)), named("1080p-1.5x", hevc1080Mute)];
  assert.equal(matchingExport(list, exportChoiceOf(gif)), "공유용 GIF");
  assert.equal(matchingExport(list, DEFAULT_EXPORT), "빠르게");
  assert.equal(matchingExport(list, { ...exportChoiceOf(gif), quality: "high" }), null);
  assert.equal(matchingConvert(list, convertChoiceOf(hevc1080Mute)!), "1080p-1.5x");
  assert.equal(matchingConvert(list, DEFAULT_CONVERT), null);
});

test("a typed name: refused, new, or over a preset (as presets.rs)", () => {
  const list = [named("공유용 GIF", gif), named("빠르게", gif)];
  assert.equal(cleanName("  줄\n바꿈\t "), "줄 바꿈");
  assert.deepEqual(checkName(ko, list, "   ", null), { problem: say(ko, { code: "presetNameEmpty" }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "가".repeat(41), null), { problem: say(ko, { code: "presetNameTooLong", max: 40 }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "가".repeat(40), null), { problem: null, overwrites: false });
  assert.deepEqual(checkName(ko, list, " 빠르게 ", null), { problem: null, overwrites: true });
  assert.deepEqual(checkName(ko, list, "빠르게", "공유용 GIF"), { problem: say(ko, { code: "presetNameTaken", name: "빠르게" }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "공유용 GIF", "공유용 GIF"), { problem: null, overwrites: false });
  const full = Array.from({ length: MAX_PRESETS }, (_, i) => named(`프리셋 ${i}`, gif));
  assert.equal(checkName(ko, full, "하나 더", null).problem, say(ko, { code: "presetLimit", max: MAX_PRESETS }));
  assert.deepEqual(checkName(ko, full, "프리셋 3", null), { problem: null, overwrites: true });
  assert.equal(checkName(ko, full, "다른 이름", "프리셋 3").problem, null);
});

test("the ★ stars any preset on screen and optionLabel marks editor-only on batch convert", () => {
  assert.deepEqual(starButton(null, null), { pressed: false, disabled: true, next: null });
  assert.deepEqual(starButton("보관용", null), { pressed: false, disabled: false, next: "보관용" });
  assert.deepEqual(starButton("보관용", "공유용"), { pressed: false, disabled: false, next: "보관용" });
  assert.deepEqual(starButton("공유용", "공유용"), { pressed: true, disabled: false, next: null });
  assert.equal(optionLabel(ko, "공유용", "공유용"), "★ 공유용");
  assert.equal(optionLabel(ko, "움짤", "움짤", true), "★ 움짤 (편집기 전용)");
  assert.equal(optionLabel(ko, "움짤", null, true), "움짤 (편집기 전용)");
  assert.equal(quickNote(ko, 0, null), null);
  assert.equal(quickNote(ko, 2, null), ko.quick.noStarNote);
  assert.match(quickNote(ko, 2, "공유용") ?? "", /^★ 대표 ‘공유용’ — /);
});

test("English", () => {
  assert.equal(checkName(en, [named("Share", gif)], "Share", "Old").problem, "A preset named “Share” already exists.");
  assert.equal(en.presets.overwriteNote("Share"), "Replaces the “Share” preset with these settings.");
  assert.equal(optionLabel(en, "GIF", "GIF", true), "★ GIF (Editor only)");
  assert.match(quickNote(en, 1, "Share") ?? "", /^★ “Share” — shared by Editor and Batch convert/);
});
