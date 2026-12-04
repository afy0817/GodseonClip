// 우클릭 변환 · 다음으로 열기's small window: what it was given (quick.rs `QuickConvert`, batch after
// batch), each file's line as it waits or converts, the heading and the buttons. Pure, no IPC
// (`pnpm run test:ts` runs it: imports are types or `.ts` modules).

import type { ChooseReason, Msg, Named, Preset, QueueItem, QuickConvert } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { formatBytes } from "../../lib/time.ts";
import { nameOf } from "../convert/convertView.ts";

/** What the window was given since it opened (a second right-click or Open With adds to it). */
export interface QuickSession {
  /** The preset the last batch was queued with. */
  preset: string | null;
  /** Its queue items, in order. */
  ids: number[];
  /** Files that did not go in, and why. */
  refused: { path: string; error: Msg }[];
  /** What the folder scan said. */
  notices: Msg[];
  /** Files waiting in the choice view (Open With, or right-click convert without a ★ preset). */
  pending: string[];
  /** Why `pending` waits for a choice; null when empty. */
  pendingReason: ChooseReason | null;
  /** True when `pending` is a single non-directory file that can open directly in the editor. */
  canEdit: boolean;
}

export const EMPTY_SESSION: QuickSession = {
  preset: null,
  ids: [],
  refused: [],
  notices: [],
  pending: [],
  pendingReason: null,
  canEdit: false,
};

export function addBatch(s: QuickSession, r: QuickConvert): QuickSession {
  if (r.kind === "choose") {
    const merged = [...s.pending, ...r.paths.filter((p) => !s.pending.includes(p))];
    const canEdit = merged.length === 1 && (s.pending.length === 0 ? r.canEdit : s.canEdit && r.canEdit);
    const pendingReason = s.pendingReason === "open" ? "open" : r.reason;
    return { ...s, pending: merged, pendingReason, canEdit };
  }
  return {
    preset: r.preset,
    ids: [...s.ids, ...r.queued.map((q) => q.id)],
    refused: [...s.refused, ...r.refused],
    notices: [...s.notices, ...r.notices],
    pending: [],
    pendingReason: null,
    canEdit: false,
  };
}

/** Picks the preset shown in the choice dropdown: current pick if still present, else ★ 대표, else first preset. */
export function pickPreset(presets: Named<Preset>[], quick: string | null, current: string | null): string | null {
  if (current && presets.some((p) => p.name === current)) return current;
  if (quick && presets.some((p) => p.name === quick)) return quick;
  return presets[0]?.name ?? null;
}

export type RowTone = "wait" | "busy" | "done" | "bad" | "muted";

export interface QuickRow {
  key: string;
  name: string;
  /** Under or beside the name: the state, the result, or why. */
  detail: string;
  tone: RowTone;
  /** 0–100 while it is in the queue; null for a file that did not go in or waits for a choice. */
  percent: number | null;
}

function itemRow(t: Messages, id: number, item: QueueItem | undefined): QuickRow {
  const w = t.quickWindow;
  if (!item) return { key: `q${id}`, name: "", detail: w.waiting, tone: "wait", percent: 0 };
  const row = { key: `q${id}`, name: item.info.sourceName };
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

/** One line per file: queued items as they run, refused items, and files waiting in the choice view. */
export function quickRows(t: Messages, s: QuickSession, items: QueueItem[]): QuickRow[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const pendingDetail = s.pendingReason === "noPreset" ? t.quickWindow.noPresetRow : t.quickWindow.chooseRow;
  const pendingTone: RowTone = s.pendingReason === "noPreset" ? "muted" : "wait";
  return [
    ...s.ids.map((id) => itemRow(t, id, byId.get(id))),
    ...s.refused.map((f, i): QuickRow => ({
      key: `r${i}`,
      name: nameOf(f.path),
      detail: say(t, f.error),
      tone: f.error.code === "alreadyInCodec" ? "muted" : "bad",
      percent: null,
    })),
    ...s.pending.map((p, i): QuickRow => ({ key: `p${i}`, name: nameOf(p), detail: pendingDetail, tone: pendingTone, percent: null })),
  ];
}

/**
 * starting: fetching batch or starting FFmpeg · choose: waiting for the user to pick 편집기/일괄 변환
 * or 즉시 변환 · running: an item waits or runs · finished: all items ended · failed: refused before
 * anything could start (e.g. no FFmpeg on direct right-click convert).
 */
export type QuickPhase = "starting" | "choose" | "running" | "finished" | "failed";

export function quickPhase(s: QuickSession, items: QueueItem[], taking: boolean, error: Msg | null): QuickPhase {
  const nothing = s.ids.length === 0 && s.refused.length === 0;
  if (nothing && s.pending.length > 0) return taking ? "starting" : "choose";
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
    case "choose":
      return s.pendingReason === "noPreset"
        ? { title: w.noPreset, sub: w.noPresetWhy }
        : { title: w.chooseTitle(s.pending.length), sub: w.chooseSub };
    case "running":
      return { title: w.converting(ended, queued.length), sub: preset };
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
export type QuickButton = "cancel" | "reveal" | "toEditor" | "toList" | "convertNow" | "openApp" | "close" | "ok";

export function quickButtons(phase: QuickPhase, s: QuickSession, rows: QuickRow[], hasPreset = false): QuickButton[] {
  switch (phase) {
    case "starting":
      return ["close"];
    case "choose":
      if (s.canEdit) {
        return hasPreset ? ["close", "toEditor", "convertNow"] : ["close", "toList", "toEditor"];
      }
      return hasPreset ? ["close", "toList", "convertNow"] : ["close", "toList"];
    case "running":
      return ["cancel"];
    case "failed":
      return ["close", "openApp"];
    case "finished":
      return [
        ...(rows.some((r) => r.tone === "done") ? (["reveal"] as const) : []),
        ...(s.pending.length > 0 ? ([s.canEdit ? "toEditor" : "toList"] as const) : []),
        "ok",
      ];
  }
}
