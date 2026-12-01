// 설정 프리셋: the choices as saved and back, which one is on screen, what a typed name will do.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConvertPreset, ExportPreset, Named } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { DEFAULT_CONVERT } from "../convert/convertView.ts";
import { DEFAULT_EXPORT } from "../editor/exportOptions.ts";
import {
  checkName,
  cleanName,
  convertChoiceOf,
  convertPresetOf,
  exportChoiceOf,
  exportPresetOf,
  matching,
  MAX_PRESETS,
  optionLabel,
  quickNote,
  sameConvert,
  sameExport,
  starButton,
} from "./presetView.ts";

const gif: ExportPreset = { mode: "precise", codec: "gif", quality: "small", frameRate: null, gifRate: 10, gifShort: 240, removeAudio: false, videoShort: null, tenBit: false, speed: null };
const named = <T>(name: string, settings: T): Named<T> => ({ name, settings });

test("the editor's choices as a preset and back", () => {
  assert.deepEqual(exportChoiceOf(exportPresetOf(DEFAULT_EXPORT)), DEFAULT_EXPORT);
  const choice = { ...DEFAULT_EXPORT, ...gif };
  assert.deepEqual(exportPresetOf(choice), gif);
  assert.deepEqual(exportChoiceOf(gif), choice);
  // 무손실 keeps the codec, as the 방식 button does.
  assert.equal(exportChoiceOf({ ...gif, mode: "lossless" }).codec, "source");
  assert.ok(sameExport(exportPresetOf(choice), gif));
  for (const [k, v] of Object.entries({ mode: "lossless", codec: "av1", quality: "high", frameRate: 30, gifRate: 15, gifShort: 360, removeAudio: true, videoShort: 720, tenBit: true, speed: 2 })) {
    assert.ok(!sameExport(gif, { ...gif, [k]: v }), k);
  }
});

test("the convert settings as a preset and back", () => {
  const settings: ConvertPreset = {
    ...convertPresetOf(DEFAULT_CONVERT),
    codec: "av1",
    container: "webm",
    encoder: "libsvtav1",
    outputDir: "/Users/나/변환 결과",
    suffix: "_공유용",
    skipSame: false,
  };
  assert.deepEqual(convertChoiceOf(settings), settings);
  assert.deepEqual(convertChoiceOf(convertPresetOf(DEFAULT_CONVERT)), DEFAULT_CONVERT);
  // A container the codec cannot go in (a file edited by hand): MP4, as switching the codec does.
  assert.equal(convertChoiceOf({ ...settings, container: "mov" }).container, "mp4");
  assert.ok(sameConvert(settings, { ...settings }));
  assert.ok(!sameConvert(settings, { ...settings, suffix: null }), "the codec's own ending is not the same as a typed one");
  assert.ok(!sameConvert(settings, { ...settings, outputDir: null }));
});

test("the preset on screen is the first one with the same settings", () => {
  const list = [named("공유용 GIF", gif), named("빠르게", exportPresetOf(DEFAULT_EXPORT)), named("같은 것", gif)];
  assert.equal(matching(list, gif, sameExport), "공유용 GIF");
  assert.equal(matching(list, exportPresetOf(DEFAULT_EXPORT), sameExport), "빠르게");
  assert.equal(matching(list, { ...gif, quality: "high" }, sameExport), null, "직접 설정");
  assert.equal(matching([], gif, sameExport), null);
});

test("a typed name: refused, new, or over a preset (as presets.rs)", () => {
  const list = [named("공유용 GIF", gif), named("빠르게", gif)];
  assert.equal(cleanName("  줄\n바꿈\t "), "줄 바꿈");
  assert.deepEqual(checkName(ko, list, "   ", null), { problem: say(ko, { code: "presetNameEmpty" }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "가".repeat(41), null), { problem: say(ko, { code: "presetNameTooLong", max: 40 }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "가".repeat(40), null), { problem: null, overwrites: false });
  assert.deepEqual(checkName(ko, list, " 빠르게 ", null), { problem: null, overwrites: true }, "saving over a name");
  // Renaming: another preset's name is refused, its own is fine.
  assert.deepEqual(checkName(ko, list, "빠르게", "공유용 GIF"), { problem: say(ko, { code: "presetNameTaken", name: "빠르게" }), overwrites: false });
  assert.deepEqual(checkName(ko, list, "공유용 GIF", "공유용 GIF"), { problem: null, overwrites: false });
  // Full: a new name is refused, saving over one is not.
  const full = Array.from({ length: MAX_PRESETS }, (_, i) => named(`프리셋 ${i}`, gif));
  assert.equal(checkName(ko, full, "하나 더", null).problem, say(ko, { code: "presetLimit", max: MAX_PRESETS }));
  assert.deepEqual(checkName(ko, full, "프리셋 3", null), { problem: null, overwrites: true });
  assert.equal(checkName(ko, full, "다른 이름", "프리셋 3").problem, null, "a rename adds nothing");
});

test("the ★ stars the preset on screen and unstars the 대표", () => {
  assert.deepEqual(starButton(null, null), { pressed: false, disabled: true, next: null }, "직접 설정: nothing to star");
  assert.deepEqual(starButton(null, "공유용"), { pressed: false, disabled: true, next: null });
  assert.deepEqual(starButton("보관용", null), { pressed: false, disabled: false, next: "보관용" });
  assert.deepEqual(starButton("보관용", "공유용"), { pressed: false, disabled: false, next: "보관용" }, "another becomes the 대표");
  assert.deepEqual(starButton("공유용", "공유용"), { pressed: true, disabled: false, next: null }, "a click unstars it");
  assert.equal(optionLabel(ko, "공유용", "공유용"), "★ 공유용");
  assert.equal(optionLabel(ko, "보관용", "공유용"), "보관용");
  assert.equal(optionLabel(ko, "보관용", null), "보관용");
  assert.equal(quickNote(ko, 0, null), null, "no preset saved: the bar's own help");
  assert.equal(quickNote(ko, 2, null), ko.quick.noStarNote);
  assert.match(quickNote(ko, 2, "공유용") ?? "", /^★ 대표 ‘공유용’ — /);
});

test("English", () => {
  assert.equal(checkName(en, [named("Share", gif)], "Share", "Old").problem, "A preset named “Share” already exists.");
  assert.equal(en.presets.overwriteNote("Share"), "Replaces the “Share” preset with these settings.");
  assert.match(quickNote(en, 1, "Share") ?? "", /^★ “Share” — right-click videos/);
  assert.equal(optionLabel(en, "Share", "Share"), "★ Share");
});
