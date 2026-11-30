// 우클릭 변환's small 변환 창 (2026-11-30, user request "작은 창만 띄워서 바로 변환 후 확인만 하고
// 닫혔으면"): what it was given (quick.rs `QuickConvert`, batch after batch), each file's line as
// its queue item goes, the heading and the buttons. Pure, no IPC (`npm run test:ts` runs it:
// imports are types or `.ts` modules).

import type { Msg, QueueItem, QuickConvert } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { formatBytes } from "../../lib/time.ts";
import { nameOf } from "../convert/convertView.ts";

/** What the window was given since it opened (a second right-click adds to it). */
export interface QuickSession {
  /** The 대표 프리셋 the last batch was queued with. */
  preset: string | null;
  /** Its queue items, in order. */
  ids: number[];
  /** Files that did not go in, and why. */
  refused: { path: string; error: Msg }[];
  /** What the folder scan said. */
  notices: Msg[];
  /** No 대표 프리셋: files for the 일괄 변환 list. */
  listed: string[];
}

export const EMPTY_SESSION: QuickSession = { preset: null, ids: [], refused: [], notices: [], listed: [] };

export function addBatch(s: QuickSession, r: QuickConvert): QuickSession {
  if (r.kind === "listed") return { ...s, listed: [...s.listed, ...r.paths.filter((p) => !s.listed.includes(p))] };
  return {
    preset: r.preset,
    ids: [...s.ids, ...r.queued.map((q) => q.id)],
    refused: [...s.refused, ...r.refused],
    notices: [...s.notices, ...r.notices],
    listed: s.listed,
  };
}

export type RowTone = "wait" | "busy" | "done" | "bad" | "muted";

export interface QuickRow {
  key: string;
  name: string;
  /** Under or beside the name: the state, the result, or why. */
  detail: string;
  tone: RowTone;
  /** 0–100 while it is in the queue; null for a file that did not go in. */
  percent: number | null;
}

function itemRow(t: Messages, id: number, item: QueueItem | undefined): QuickRow {
  const w = t.quickWindow;
  if (!item) return { key: `q${id}`, name: "", detail: w.waiting, tone: "wait", percent: 0 };
  const name = item.info.kind === "convert" ? item.info.sourceName : nameOf(item.output);
  const row = { key: `q${id}`, name };
  switch (item.state) {
    case "waiting":
      return { ...row, detail: w.waiting, tone: "wait", percent: 0 };
    case "running": {
      const p = Math.floor(item.progress?.percent ?? 0);
      return { ...row, detail: item.canceling ? w.canceling : `${p}%`, tone: "busy", percent: p };
    }
    case "done":
      return { ...row, detail: w.done(nameOf(item.output), item.outputBytes === null ? null : formatBytes(item.outputBytes)), tone: "done", percent: 100 };
    case "failed":
      return { ...row, detail: say(t, item.error ?? { code: "ffmpegFailed" }), tone: "bad", percent: 100 };
    case "canceled":
      return { ...row, detail: w.canceled, tone: "muted", percent: 100 };
  }
}

/** One line per file: the queued ones as their items go, then the ones that did not go in, then those waiting for a 대표. */
export function quickRows(t: Messages, s: QuickSession, items: QueueItem[]): QuickRow[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return [
    ...s.ids.map((id) => itemRow(t, id, byId.get(id))),
    ...s.refused.map((f, i): QuickRow => ({
      key: `r${i}`,
      name: nameOf(f.path),
      detail: say(t, f.error),
      tone: f.error.code === "alreadyInCodec" ? "muted" : "bad",
      percent: null,
    })),
    ...s.listed.map((p, i): QuickRow => ({ key: `l${i}`, name: nameOf(p), detail: t.quickWindow.noPresetRow, tone: "muted", percent: null })),
  ];
}

/**
 * starting: asked, nothing back yet (FFmpeg and the encoder test can take seconds) · running: an item
 * waits or runs · finished: all of them ended · noPreset: only files waiting for a 대표 · failed: the
 * request was refused (no FFmpeg) and nothing came.
 */
export type QuickPhase = "starting" | "running" | "finished" | "noPreset" | "failed";

export function quickPhase(s: QuickSession, items: QueueItem[], taking: boolean, error: Msg | null): QuickPhase {
  const nothing = s.ids.length === 0 && s.refused.length === 0;
  if (nothing && s.listed.length > 0) return "noPreset";
  if (nothing) return error && !taking ? "failed" : "starting";
  const byId = new Map(items.map((i) => [i.id, i]));
  const active = s.ids.some((id) => {
    const item = byId.get(id);
    return !item || item.state === "waiting" || item.state === "running";
  });
  return active || taking ? "running" : "finished";
}

/** How far the queued files are together, 0–100. */
export function quickPercent(rows: QuickRow[]): number {
  const queued = rows.filter((r) => r.percent !== null);
  if (queued.length === 0) return 0;
  return Math.floor(queued.reduce((sum, r) => sum + (r.percent ?? 0), 0) / queued.length);
}

export interface QuickHeading {
  title: string;
  sub: string;
}

export function quickHeading(t: Messages, s: QuickSession, phase: QuickPhase, rows: QuickRow[], error: Msg | null): QuickHeading {
  const w = t.quickWindow;
  const preset = s.preset ? w.preset(s.preset) : "";
  const queued = rows.filter((r) => r.percent !== null);
  const ended = queued.filter((r) => r.tone === "done" || r.tone === "bad" || r.tone === "muted").length;
  switch (phase) {
    case "starting":
      return { title: w.starting, sub: "" };
    case "running":
      return { title: w.converting(ended, queued.length), sub: preset };
    case "noPreset":
      return { title: w.noPreset, sub: w.noPresetWhy };
    case "failed":
      return { title: w.failed, sub: error ? say(t, error) : "" };
    case "finished": {
      const ok = queued.filter((r) => r.tone === "done").length;
      const bad = queued.filter((r) => r.tone === "bad").length;
      const canceled = queued.filter((r) => r.tone === "muted").length;
      const title = ok === 0 ? w.nothingDone : bad + canceled > 0 ? w.doneSome(ok, bad, canceled) : w.allDone(ok);
      return { title, sub: preset };
    }
  }
}

/** The buttons along the bottom, the main one last. */
export type QuickButton = "cancel" | "reveal" | "toList" | "openApp" | "close" | "ok";

export function quickButtons(phase: QuickPhase, s: QuickSession, rows: QuickRow[]): QuickButton[] {
  switch (phase) {
    case "starting":
      return ["close"];
    case "running":
      return ["cancel"];
    case "noPreset":
      return ["close", "toList"];
    case "failed":
      return ["close", "openApp"];
    case "finished":
      return [...(rows.some((r) => r.tone === "done") ? (["reveal"] as const) : []), ...(s.listed.length > 0 ? (["toList"] as const) : []), "ok"];
  }
}
