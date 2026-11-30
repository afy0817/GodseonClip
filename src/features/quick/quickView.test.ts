// 우클릭 변환's small 변환 창: what it was given, each file's line, the heading and the buttons.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueueItem, QuickConvert } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { addBatch, EMPTY_SESSION, quickButtons, quickHeading, quickPercent, quickPhase, quickRows, type QuickSession } from "./quickView.ts";

const queued = (ids: number[], over: Partial<Extract<QuickConvert, { kind: "queued" }>> = {}): QuickConvert => ({
  kind: "queued",
  preset: "공유용 H.265",
  atLaunch: true,
  queued: ids.map((id) => ({ path: `/Users/나/내 영상/클립 0${id}.mov`, id })),
  refused: [],
  notices: [],
  ...over,
});

function item(id: number, state: QueueItem["state"], over: Partial<QueueItem> = {}): QueueItem {
  return {
    id,
    info: {
      kind: "convert",
      source: `/Users/나/내 영상/클립 0${id}.mov`,
      sourceName: `클립 0${id}.mov`,
      quality: "small",
      summary: { length: 6, codec: "hevc", encoder: "VideoToolbox", fallback: "libx265", tenBit: false, hdr: false, scaled: null, frameRate: null, audio: { kind: "copy" }, container: "mp4" },
      estimatedBytes: null,
    },
    state,
    canceling: false,
    output: `/Users/나/내 영상/클립 0${id}_h265.mp4`,
    outputBytes: state === "done" ? 1_600_000 : null,
    progress: null,
    note: null,
    error: null,
    commandLine: "",
    log: null,
    startedAt: null,
    elapsedMs: null,
    ...over,
  } as QueueItem;
}

const skipped = { path: "C:\\영상\\이미 H.265.mp4", error: { code: "alreadyInCodec" as const, codec: "hevc" as const } };

test("batches add up: a second right-click joins the window", () => {
  const one = addBatch(EMPTY_SESSION, queued([1, 2]));
  const two = addBatch(one, queued([3], { refused: [skipped], preset: "보관용" }));
  assert.deepEqual(two.ids, [1, 2, 3]);
  assert.deepEqual([two.preset, two.refused.length], ["보관용", 1]);
  const listed = addBatch(addBatch(EMPTY_SESSION, { kind: "listed", atLaunch: true, paths: ["/a.mp4"] }), { kind: "listed", atLaunch: false, paths: ["/a.mp4", "/b.mkv"] });
  assert.deepEqual(listed.listed, ["/a.mp4", "/b.mkv"], "each file once");
});

test("each file's line follows its queue item", () => {
  const s: QuickSession = addBatch(EMPTY_SESSION, queued([1, 2, 3, 4, 5], { refused: [skipped, { path: "/영상/깨진.mp4", error: { code: "notMedia" } }] }));
  const items = [
    item(1, "done"),
    item(2, "running", { progress: { id: 2, percent: 42.7, outTime: 2.5, speed: 2, fps: 60 } as QueueItem["progress"] }),
    item(3, "waiting"),
    item(4, "failed", { error: { code: "ffmpegFailed" } }),
    item(5, "canceled"),
  ];
  const rows = quickRows(ko, s, items);
  assert.deepEqual(
    rows.map((r) => [r.name, r.detail, r.tone, r.percent]),
    [
      ["클립 01.mov", "→ 클립 01_h265.mp4 · 1.6MB", "done", 100],
      ["클립 02.mov", "42%", "busy", 42],
      ["클립 03.mov", "대기", "wait", 0],
      ["클립 04.mov", "FFmpeg가 오류로 끝났습니다.", "bad", 100],
      ["클립 05.mov", "취소됨", "muted", 100],
      ["이미 H.265.mp4", "이미 H.265 영상이라 건너뛰었습니다 (프리셋의 ‘출력과 같은 코덱인 파일 건너뛰기’).", "muted", null],
      ["깨진.mp4", ko.msg.notMedia({ code: "notMedia" }, () => ""), "bad", null],
    ],
  );
  assert.equal(quickPercent(rows), Math.floor((100 + 42 + 0 + 100 + 100) / 5), "files that did not go in do not count");
  const canceling = quickRows(ko, s, [item(1, "running", { canceling: true })])[0];
  assert.equal(canceling.detail, "취소하는 중…");
});

test("the phases: getting ready, running, finished, no 대표, refused", () => {
  assert.equal(quickPhase(EMPTY_SESSION, [], true, null), "starting");
  assert.equal(quickPhase(EMPTY_SESSION, [], false, { code: "ffmpegNotReady" }), "failed");
  assert.equal(quickPhase(EMPTY_SESSION, [], true, { code: "ffmpegNotReady" }), "starting", "asking again");
  const s = addBatch(EMPTY_SESSION, queued([1, 2]));
  assert.equal(quickPhase(s, [], false, null), "running", "items not in the snapshot yet");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "running")], false, null), "running");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "failed")], false, null), "finished");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "done")], true, null), "running", "another batch is on its way");
  const onlySkipped = addBatch(EMPTY_SESSION, queued([], { refused: [skipped] }));
  assert.equal(quickPhase(onlySkipped, [], false, null), "finished");
  const noStar = addBatch(EMPTY_SESSION, { kind: "listed", atLaunch: true, paths: ["/a.mp4"] });
  assert.equal(quickPhase(noStar, [], false, null), "noPreset");
});

test("heading and buttons per phase", () => {
  const s = addBatch(EMPTY_SESSION, queued([1, 2]));
  const running = [item(1, "done"), item(2, "running")];
  const rowsRunning = quickRows(ko, s, running);
  assert.deepEqual(quickHeading(ko, s, "running", rowsRunning, null), { title: "변환 중 · 1/2", sub: "대표 프리셋 ‘공유용 H.265’" });
  assert.deepEqual(quickButtons("running", s, rowsRunning), ["cancel"]);

  const done = quickRows(ko, s, [item(1, "done"), item(2, "done")]);
  assert.equal(quickHeading(ko, s, "finished", done, null).title, "2개 변환을 마쳤습니다");
  assert.deepEqual(quickButtons("finished", s, done), ["reveal", "ok"]);
  const one = addBatch(EMPTY_SESSION, queued([1]));
  assert.equal(quickHeading(ko, one, "finished", quickRows(ko, one, [item(1, "done")]), null).title, "변환을 마쳤습니다");
  const mixed = quickRows(ko, s, [item(1, "done"), item(2, "failed")]);
  assert.equal(quickHeading(ko, s, "finished", mixed, null).title, "1개 완료 · 1개 실패");
  const canceled = quickRows(ko, s, [item(1, "done"), item(2, "canceled")]);
  assert.equal(quickHeading(ko, s, "finished", canceled, null).title, "1개 완료 · 1개 취소");
  const three = addBatch(EMPTY_SESSION, queued([1, 2, 3]));
  const all = quickRows(ko, three, [item(1, "done"), item(2, "failed"), item(3, "canceled")]);
  assert.equal(quickHeading(ko, three, "finished", all, null).title, "1개 완료 · 1개 실패 · 1개 취소");
  assert.equal(quickHeading(en, three, "finished", quickRows(en, three, [item(1, "done"), item(2, "failed"), item(3, "canceled")]), null).title, "1 done · 1 failed · 1 canceled");
  const none = quickRows(ko, s, [item(1, "canceled"), item(2, "canceled")]);
  assert.equal(quickHeading(ko, s, "finished", none, null).title, "변환한 파일이 없습니다");
  assert.deepEqual(quickButtons("finished", s, none), ["ok"], "nothing to show in a folder");

  assert.deepEqual(quickButtons("noPreset", EMPTY_SESSION, []), ["close", "toList"]);
  assert.deepEqual(quickButtons("failed", EMPTY_SESSION, []), ["close", "openApp"]);
  assert.deepEqual(quickButtons("starting", EMPTY_SESSION, []), ["close"]);
  assert.deepEqual(quickHeading(ko, EMPTY_SESSION, "failed", [], { code: "ffmpegNotReady" }).sub, ko.msg.ffmpegNotReady({ code: "ffmpegNotReady" }, () => ""));
});

test("English", () => {
  const s = addBatch(EMPTY_SESSION, queued([1, 2], { preset: "Share" }));
  const rows = quickRows(en, s, [item(1, "done"), item(2, "waiting")]);
  assert.deepEqual(quickHeading(en, s, "running", rows, null), { title: "Converting · 1/2", sub: "Starred preset “Share”" });
  assert.deepEqual([rows[0].detail, rows[1].detail], ["→ 클립 01_h265.mp4 · 1.6MB", "Waiting"]);
  assert.equal(quickHeading(en, s, "finished", quickRows(en, s, [item(1, "done"), item(2, "done")]), null).title, "Converted 2 files");
});
