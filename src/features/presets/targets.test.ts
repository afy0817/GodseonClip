// 간편's 목적 cards: what each sets, which card the settings are, when a card cannot be picked.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { EncoderChoice, EncoderOptions, ExportEncoders, MediaInfo } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { DEFAULT_CONVERT } from "../convert/convertView.ts";
import { DEFAULT_EXPORT, predictedExportName, requestOptions } from "../editor/exportOptions.ts";
import {
  applyConvertTarget,
  applyExportTarget,
  CONVERT_TARGETS,
  convertTargetBlock,
  convertTargetOf,
  EXPORT_TARGETS,
  type ExportCardContext,
  exportTargetBlock,
  exportTargetOf,
} from "./targets.ts";

const enc = (name: string): EncoderChoice => ({ name, label: name, hardware: false, fallback: null, fallbackLabel: null });
const all: ExportEncoders = { h264: enc("libx264"), hevc: enc("libx265"), av1: enc("libsvtav1"), vp9: enc("libvpx-vp9") };
const ctx: ExportCardContext = { hasVideo: true, hasAudio: true, effectsOn: false, encoders: all, opus: true };
const info = { path: "/영상/제주 여행.mov", fileName: "제주 여행.mov", audio: [{}], video: { codec: "h264" } } as unknown as MediaInfo;

test("each editor card sets what it is for and is found again", () => {
  assert.deepEqual(EXPORT_TARGETS, ["original", "share", "small", "web", "gif", "archive"]);
  assert.equal(exportTargetOf(DEFAULT_EXPORT), "original", "the first time: 원본 그대로");
  for (const id of EXPORT_TARGETS) {
    const c = applyExportTarget(DEFAULT_EXPORT, id);
    assert.equal(exportTargetOf(c), id, id);
    assert.equal(exportTargetOf(applyExportTarget(applyExportTarget(DEFAULT_EXPORT, "gif"), id)), id, `${id} after another card`);
  }
  const send = (id: Parameters<typeof applyExportTarget>[1]) => requestOptions(applyExportTarget(DEFAULT_EXPORT, id));
  assert.deepEqual(send("share"), { mode: "precise", codec: "h264", quality: "balanced", frameRate: null, gifShort: null, removeAudio: false, videoShort: 1080, tenBit: false, speed: null });
  assert.deepEqual(send("web"), { mode: "precise", codec: "vp9", quality: "balanced", frameRate: null, gifShort: null, removeAudio: false, videoShort: 1080, tenBit: false, speed: null });
  assert.deepEqual(send("archive"), { mode: "precise", codec: "hevc", quality: "high", frameRate: null, gifShort: null, removeAudio: false, videoShort: null, tenBit: true, speed: null });
  assert.deepEqual(send("small").codec, "hevc");
  assert.deepEqual(send("gif"), { mode: "precise", codec: "gif", quality: "balanced", frameRate: 15, gifShort: 360, removeAudio: false, videoShort: null, tenBit: false, speed: null });
  assert.equal(predictedExportName(info, applyExportTarget(DEFAULT_EXPORT, "web"), false), "제주 여행_trim_vp9.webm");
  assert.equal(predictedExportName(info, applyExportTarget(DEFAULT_EXPORT, "share"), true), "제주 여행_h264.mp4");
  // A GIF card leaves the video's own settings for when a video card comes back.
  const custom = { ...applyExportTarget(DEFAULT_EXPORT, "share"), frameRate: 30 };
  assert.equal(exportTargetOf(custom), null, "changed in 고급: no card");
  assert.equal(exportTargetOf({ ...applyExportTarget(DEFAULT_EXPORT, "share"), speed: 2 }), null, "changed speed in 고급: no card");
  assert.equal(applyExportTarget(custom, "gif").frameRate, 30);
  // Sound taken out in 고급 is no card either; a card puts it back.
  assert.equal(exportTargetOf({ ...applyExportTarget(DEFAULT_EXPORT, "small"), removeAudio: true }), null);
});

test("an editor card that cannot be picked says why", () => {
  assert.equal(exportTargetBlock(ko, "original", { ...ctx, effectsOn: true }), ko.targets.effectsOn, "a stream copy would drop the effects");
  assert.equal(exportTargetBlock(ko, "share", { ...ctx, hasVideo: false }), ko.exportPanel.noVideoTitle);
  assert.equal(exportTargetBlock(ko, "original", { ...ctx, hasVideo: false }), null, "a sound file copies too");
  assert.equal(exportTargetBlock(ko, "share", { ...ctx, encoders: { ...all, h264: null } }), say(ko, { code: "noEncoder", codec: "h264" }));
  assert.equal(exportTargetBlock(ko, "archive", { ...ctx, encoders: { ...all, hevc: null } }), say(ko, { code: "noEncoder", codec: "hevc" }));
  assert.equal(exportTargetBlock(ko, "web", { ...ctx, opus: false }), say(ko, { code: "webmNeedsOpus" }));
  assert.equal(exportTargetBlock(ko, "web", { ...ctx, opus: false, hasAudio: false }), null, "no sound to encode");
  assert.equal(exportTargetBlock(ko, "share", { ...ctx, encoders: null }), null, "nothing refused before the encoder test");
  for (const id of EXPORT_TARGETS) assert.equal(exportTargetBlock(ko, id, ctx), null, id);
});

test("convert cards: four, the folder and the name ending kept", () => {
  assert.deepEqual(CONVERT_TARGETS, ["share", "small", "web", "archive"]);
  const mine = { ...DEFAULT_CONVERT, outputDir: "/Users/나/결과", suffix: "_공유", skipSame: false };
  for (const id of CONVERT_TARGETS) {
    const c = applyConvertTarget(mine, id);
    assert.equal(convertTargetOf(c), id, id);
    assert.deepEqual([c.outputDir, c.suffix, c.skipSame], ["/Users/나/결과", "_공유", false], id);
  }
  assert.deepEqual(applyConvertTarget(mine, "web"), { ...mine, codec: "vp9", container: "webm", resolution: "p1080", quality: "balanced", tenBit: false, frameRate: null, audio: "copyOrAac", encoder: null });
  assert.equal(convertTargetOf(DEFAULT_CONVERT), null, "H.265 균형 is no card");
  const options: EncoderOptions = { auto: { ...all, vp9: null }, h264: [], hevc: [], av1: [], vp9: [] };
  assert.equal(convertTargetBlock(ko, "web", options, true), ko.convert.encoder.noEncoder.vp9);
  assert.equal(convertTargetBlock(ko, "web", null, false), say(ko, { code: "webmNeedsOpus" }));
  assert.equal(convertTargetBlock(ko, "share", options, false), null);
});

test("English", () => {
  assert.equal(en.targets.share.spec, "MP4 · H.264 · up to 1080p");
  assert.equal(exportTargetBlock(en, "original", { ...ctx, effectsOn: true }), "Picture effects are on, so it needs re-encoding");
});
