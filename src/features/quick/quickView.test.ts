// 우클릭 변환 · 다음으로 열기's small window: choice view, queued batches, rows, headings and buttons.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Named, Preset, QueueItem, QuickConvert } from "../../lib/ipc";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import {
  addBatch,
  EMPTY_SESSION,
  pickPreset,
  quickButtons,
  quickHeading,
  quickPercent,
  quickPhase,
  quickRows,
  type QuickSession,
} from "./quickView.ts";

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
      summary: { length: 6, codec: "hevc", encoder: "VideoToolbox", fallback: "libx265", tenBit: false, hdr: false, scaled: null, frameRate: null, speed: null, audio: { kind: "copy" }, container: "mp4" },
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

test("batches add up and choice batches merge without duplicates", () => {
  const one = addBatch(EMPTY_SESSION, queued([1, 2]));
  const two = addBatch(one, queued([3], { refused: [skipped], preset: "보관용" }));
  assert.deepEqual(two.ids, [1, 2, 3]);
  assert.deepEqual([two.preset, two.refused.length], ["보관용", 1]);

  const first = addBatch(EMPTY_SESSION, { kind: "choose", reason: "open", atLaunch: true, paths: ["/a.mp4"], canEdit: true });
  assert.equal(first.canEdit, true);
  const more = addBatch(first, { kind: "choose", reason: "open", atLaunch: false, paths: ["/a.mp4", "/b.mkv"], canEdit: true });
  assert.deepEqual(more.pending, ["/a.mp4", "/b.mkv"]);
  assert.equal(more.canEdit, false);

  const started = addBatch(more, queued([1]));
  assert.deepEqual(started.pending, []);
  assert.equal(started.pendingReason, null);
});

test("pickPreset keeps the current choice, else falls back to ★, else first preset", () => {
  const p = (name: string): Named<Preset> => ({
    name,
    settings: {
      mode: "precise",
      codec: "hevc",
      quality: "small",
      videoShort: 1080,
      frameRate: 24,
      speed: null,
      tenBit: false,
      audio: "none",
      gifRate: 15,
      gifShort: 360,
      encoder: null,
      container: null,
      skipSame: false,
      outputDir: null,
      suffix: null,
    },
  });
  const list = [p("1080p-1x"), p("1080p-1.5x")];
  assert.equal(pickPreset([], null, null), null);
  assert.equal(pickPreset(list, null, null), "1080p-1x");
  assert.equal(pickPreset(list, "1080p-1.5x", null), "1080p-1.5x");
  assert.equal(pickPreset(list, "1080p-1.5x", "1080p-1x"), "1080p-1x");
  assert.equal(pickPreset(list, "1080p-1.5x", "삭제됨"), "1080p-1.5x");
});

test("each file's line follows its queue item (convert and export tasks alike)", () => {
  const s: QuickSession = addBatch(EMPTY_SESSION, queued([1, 2, 3, 4, 5], { refused: [skipped, { path: "/영상/깨진.mp4", error: { code: "notMedia" } }] }));
  const exportItem: QueueItem = {
    ...item(1, "done"),
    info: {
      kind: "export",
      source: "/Users/나/내 영상/클립 01.mov",
      sourceName: "클립 01.mov",
      edit: "trim",
      mode: "precise",
      codec: "gif",
      quality: "small",
      removeAudio: false,
      summary: {
        visibleStart: 0,
        exactStart: true,
        length: 5,
        codec: "gif",
        encoder: "GIF",
        fallback: null,
        tenBit: false,
        audio: "none",
        pieces: 1,
        keptRemovals: [],
        picture: [640, 360],
        frameRate: 15,
        speed: null,
        masks: 0,
        overlays: 0,
      },
    },
    output: "/Users/나/내 영상/클립 01.gif",
  };
  const items = [
    exportItem,
    item(2, "running", { progress: { id: 2, percent: 42.7, outTime: 2.5, speed: 2, fps: 60 } as QueueItem["progress"] }),
    item(3, "waiting"),
    item(4, "failed", { error: { code: "ffmpegFailed" } }),
    item(5, "canceled"),
  ];
  const rows = quickRows(ko, s, items);
  assert.deepEqual(
    rows.map((r) => [r.name, r.detail, r.tone, r.percent]),
    [
      ["클립 01.mov", "→ 클립 01.gif · 1.6MB", "done", 100],
      ["클립 02.mov", "42%", "busy", 42],
      ["클립 03.mov", "대기", "wait", 0],
      ["클립 04.mov", "FFmpeg가 오류로 끝났습니다.", "bad", 100],
      ["클립 05.mov", "취소됨", "muted", 100],
      ["이미 H.265.mp4", "이미 H.265 영상이라 건너뛰었습니다 (프리셋의 ‘출력과 같은 코덱인 파일 건너뛰기’).", "muted", null],
      ["깨진.mp4", ko.msg.notMedia({ code: "notMedia" }, () => ""), "bad", null],
    ],
  );
  assert.equal(quickPercent(rows), Math.floor((100 + 42 + 0 + 100 + 100) / 5));
  const canceling = quickRows(ko, s, [item(1, "running", { canceling: true })])[0];
  assert.equal(canceling.detail, "취소하는 중…");
});

test("the phases: starting, choose, running, finished, failed", () => {
  assert.equal(quickPhase(EMPTY_SESSION, [], true, null), "starting");
  assert.equal(quickPhase(EMPTY_SESSION, [], false, { code: "ffmpegNotReady" }), "failed");
  assert.equal(quickPhase(EMPTY_SESSION, [], true, { code: "ffmpegNotReady" }), "starting");
  const choose = addBatch(EMPTY_SESSION, { kind: "choose", reason: "open", atLaunch: true, paths: ["/a.mp4"], canEdit: true });
  assert.equal(quickPhase(choose, [], false, null), "choose");
  assert.equal(quickPhase(choose, [], true, null), "starting");
  const s = addBatch(EMPTY_SESSION, queued([1, 2]));
  assert.equal(quickPhase(s, [], false, null), "running");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "running")], false, null), "running");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "failed")], false, null), "finished");
  assert.equal(quickPhase(s, [item(1, "done"), item(2, "done")], true, null), "running");
  const onlySkipped = addBatch(EMPTY_SESSION, queued([], { refused: [skipped] }));
  assert.equal(quickPhase(onlySkipped, [], false, null), "finished");
});

test("heading and buttons per phase (including Open With choice view)", () => {
  const oneOpen = addBatch(EMPTY_SESSION, { kind: "choose", reason: "open", atLaunch: true, paths: ["/a.mp4"], canEdit: true });
  assert.equal(quickHeading(ko, oneOpen, "choose", quickRows(ko, oneOpen, []), null).title, "어떻게 열까요?");
  assert.deepEqual(quickButtons("choose", oneOpen, [], true), ["close", "toEditor", "convertNow"]);
  assert.deepEqual(quickButtons("choose", oneOpen, [], false), ["close", "toList", "toEditor"]);

  const multiOpen = addBatch(EMPTY_SESSION, { kind: "choose", reason: "open", atLaunch: true, paths: ["/a.mp4", "/b.mp4"], canEdit: false });
  assert.equal(quickHeading(ko, multiOpen, "choose", quickRows(ko, multiOpen, []), null).title, "영상 2개를 어떻게 열까요?");
  assert.deepEqual(quickButtons("choose", multiOpen, [], true), ["close", "toList", "convertNow"]);
  assert.deepEqual(quickButtons("choose", multiOpen, [], false), ["close", "toList"]);

  const noStar = addBatch(EMPTY_SESSION, { kind: "choose", reason: "noPreset", atLaunch: true, paths: ["/a.mp4"], canEdit: true });
  assert.equal(quickHeading(ko, noStar, "choose", quickRows(ko, noStar, []), null).title, "대표 프리셋이 없습니다");
  assert.deepEqual(quickButtons("choose", noStar, [], true), ["close", "toEditor", "convertNow"]);

  const s = addBatch(EMPTY_SESSION, queued([1, 2]));
  const running = [item(1, "done"), item(2, "running")];
  const rowsRunning = quickRows(ko, s, running);
  assert.deepEqual(quickHeading(ko, s, "running", rowsRunning, null), { title: "변환 중 · 1/2", sub: "프리셋 ‘공유용 H.265’" });
  assert.deepEqual(quickButtons("running", s, rowsRunning), ["cancel"]);

  const done = quickRows(ko, s, [item(1, "done"), item(2, "done")]);
  assert.equal(quickHeading(ko, s, "finished", done, null).title, "2개 변환을 마쳤습니다");
  assert.deepEqual(quickButtons("finished", s, done), ["reveal", "ok"]);
  const three = addBatch(EMPTY_SESSION, queued([1, 2, 3]));
  const all = quickRows(ko, three, [item(1, "done"), item(2, "failed"), item(3, "canceled")]);
  assert.equal(quickHeading(ko, three, "finished", all, null).title, "1개 완료 · 1개 실패 · 1개 취소");
  assert.equal(quickHeading(en, three, "finished", quickRows(en, three, [item(1, "done"), item(2, "failed"), item(3, "canceled")]), null).title, "1 done · 1 failed · 1 canceled");
  const none = quickRows(ko, s, [item(1, "canceled"), item(2, "canceled")]);
  assert.equal(quickHeading(ko, s, "finished", none, null).title, "변환한 파일이 없습니다");
  assert.deepEqual(quickButtons("finished", s, none), ["ok"]);

  assert.deepEqual(quickButtons("failed", EMPTY_SESSION, []), ["close", "openApp"]);
  assert.deepEqual(quickButtons("starting", EMPTY_SESSION, []), ["close"]);
});

test("English", () => {
  const s = addBatch(EMPTY_SESSION, queued([1, 2], { preset: "Share" }));
  const rows = quickRows(en, s, [item(1, "done"), item(2, "waiting")]);
  assert.deepEqual(quickHeading(en, s, "running", rows, null), { title: "Converting · 1/2", sub: "Preset “Share”" });
  assert.deepEqual([rows[0].detail, rows[1].detail], ["→ 클립 01_h265.mp4 · 1.6MB", "Waiting"]);
  assert.equal(quickHeading(en, s, "finished", quickRows(en, s, [item(1, "done"), item(2, "done")]), null).title, "Converted 2 files");
  const choose = addBatch(EMPTY_SESSION, { kind: "choose", reason: "open", atLaunch: true, paths: ["/a.mp4"], canEdit: true });
  assert.equal(quickHeading(en, choose, "choose", [], null).title, "How would you like to open this?");
});
