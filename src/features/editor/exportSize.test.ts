// 크기 in the export panel's foot: the original's size next to the result's to expect.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { AudioStream, EstimateEntry, MediaInfo } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { DEFAULT_EXPORT, type ExportChoice } from "./exportOptions.ts";
import { copyBytes, type ExportEstimate, sizeLine } from "./exportSize.ts";

const aac: AudioStream = { index: 1, codec: "aac", startTime: 0, channels: 2, sampleRate: 48000, language: null };

function media(patch: Partial<MediaInfo> = {}): MediaInfo {
  return {
    path: "/영상/여행 브이로그 01.mp4",
    fileName: "여행 브이로그 01.mp4",
    sizeBytes: 3_900_000_000,
    duration: 600,
    formatName: "mov,mp4,m4a,3gp,3g2,mj2",
    bitRate: null,
    video: null,
    audio: [aac],
    subtitleCount: 0,
    otherCount: 0,
    ...patch,
  } as MediaInfo;
}

const precise: ExportChoice = { ...DEFAULT_EXPORT, mode: "precise", codec: "hevc" };
const none: ExportEstimate = { entry: null, paused: false, stale: false };
const entry = (e: Partial<EstimateEntry> & Pick<EstimateEntry, "state">): ExportEstimate => ({
  entry: { path: "/영상/여행 브이로그 01.mp4", key: "k", ...e } as EstimateEntry,
  paused: false,
  stale: false,
});

test("무손실: the kept share of the original, a little less without the sound", () => {
  const w = ko.exportSize;
  const info = media();
  assert.equal(copyBytes(info, 150), 975_000_000);
  assert.equal(copyBytes(info, 900), 3_900_000_000, "never more than the file");
  assert.equal(copyBytes(media({ sizeBytes: null }), 150), null);
  const l = sizeLine(ko, info, DEFAULT_EXPORT, 150, none);
  assert.deepEqual(l, { source: w.source("3.9GB"), result: w.about("975MB"), tone: "est", saving: ko.convert.estimate.saved(75), title: w.copyHow });
  assert.equal(sizeLine(ko, info, DEFAULT_EXPORT, 600, none).saving, null, "the whole file copied: nothing saved to say");
  const muted = sizeLine(ko, info, { ...DEFAULT_EXPORT, removeAudio: true }, 150, none);
  assert.deepEqual([muted.result, muted.saving, muted.title], [w.copyMuted("975MB"), null, w.copyMutedHow]);
  // Nothing to take out of a silent file: the plain share.
  assert.equal(sizeLine(ko, media({ audio: [] }), { ...DEFAULT_EXPORT, removeAudio: true }, 150, none).result, w.about("975MB"));
  // An edit that cannot be exported, a file of unknown size.
  assert.deepEqual([sizeLine(ko, info, DEFAULT_EXPORT, null, none).result, sizeLine(ko, info, DEFAULT_EXPORT, null, none).saving], ["—", null]);
  const unknown = sizeLine(ko, media({ sizeBytes: null }), DEFAULT_EXPORT, 150, none);
  assert.deepEqual([unknown.source, unknown.result], [w.sourceUnknown, "—"]);
});

test("정밀: the test encode's state, then its size against the original's", () => {
  const w = ko.exportSize;
  const info = media();
  assert.deepEqual([sizeLine(ko, info, precise, 300, none).result, sizeLine(ko, info, precise, 300, none).tone], [w.waiting, "muted"]);
  const waiting = sizeLine(ko, info, precise, 300, entry({ state: "waiting" }));
  assert.equal(waiting.title, w.waitingWhy);
  const queued = sizeLine(ko, info, precise, 300, { ...entry({ state: "waiting" }), paused: true });
  assert.deepEqual([queued.result, queued.title], [w.afterQueue, ko.convert.estimate.afterQueueWhy]);
  const running = sizeLine(ko, info, precise, 300, entry({ state: "running", percent: 34.9 }));
  assert.deepEqual([running.result, running.tone, running.saving], [w.running(34), "busy", null]);
  const failed = sizeLine(ko, info, precise, 300, entry({ state: "failed", error: { code: "sampleEmpty" } }));
  assert.deepEqual([failed.result, failed.tone, failed.title], [w.failed, "bad", ko.msg.sampleEmpty({ code: "sampleEmpty" }, () => "")]);

  const done = sizeLine(ko, info, precise, 300, entry({ state: "done", bytes: 1_200_000_000, low: 900_000_000, high: 1_600_000_000, encoder: "VideoToolbox", whole: false }));
  assert.deepEqual(done, {
    source: w.source("3.9GB"),
    result: w.about("1.2GB"),
    tone: "est",
    saving: ko.convert.estimate.saved(69),
    title: `${w.samplesHow("VideoToolbox")} · ${ko.convert.estimate.range("900MB", "1.6GB")}`,
  });
  // Tried whole (a short result): its own size, no spread; bigger than the original says so.
  const whole = sizeLine(ko, media({ sizeBytes: 1_000_000 }), precise, 20, entry({ state: "done", bytes: 1_500_000, low: 1_500_000, high: 1_500_000, encoder: "libx265", whole: true }));
  assert.deepEqual([whole.title, whole.saving], [w.wholeHow("libx265"), ko.convert.estimate.grew(50)]);
});

test("English", () => {
  const l = sizeLine(en, media(), DEFAULT_EXPORT, 150, none);
  assert.deepEqual([l.source, l.result], ["Original 3.9GB", "About 975MB"]);
  assert.equal(sizeLine(en, media(), precise, 300, entry({ state: "running", percent: 5 })).result, "Estimating 5%");
});
