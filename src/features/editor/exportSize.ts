// 크기 (the export panel's foot): the open file's size next to the result's to expect. 무손실: the
// kept share of the file (a stream copy keeps the bit rate). 정밀: a test encode of a few stretches
// of the result with the same settings (estimate.rs via export::prepare_samples — `entry`).
// Pure, no IPC.

import type { EstimateEntry, MediaInfo } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import { formatBytes } from "../../lib/time.ts";
// `.ts` so Node runs this module in `npm run test:ts` (exportSize.test.ts).
import { type ExportChoice, removesAudio } from "./exportOptions.ts";

export type SizeTone = "est" | "busy" | "muted" | "bad";

export interface SizeLine {
  /** "원본 3.9GB". */
  source: string;
  /** The result's: "약 1.2GB", "계산 중 34%", … */
  result: string;
  tone: SizeTone;
  /** "69% 절감" · "12% 증가" once both sizes are known. */
  saving: string | null;
  /** On hover: how the result's size was found, or why it was not. */
  title: string | null;
}

/** The editor's test encode: the reply or event for the request asked for last. */
export interface ExportEstimate {
  entry: EstimateEntry | null;
  /** The 작업 큐 runs an item: tests wait. */
  paused: boolean;
  /** The settings changed since `entry` was asked for (the new one is on its way). */
  stale: boolean;
}

/** Stream copy keeps the bit rate: the kept share of the file's size. */
export function copyBytes(info: MediaInfo, length: number): number | null {
  if (info.sizeBytes == null || !(info.duration > 0)) return null;
  return Math.round(info.sizeBytes * Math.min(1, Math.max(0, length / info.duration)));
}

/** "69% 절감" · "12% 증가"; null when about the same (a whole file copied says nothing new). */
function saving(t: Messages, bytes: number, source: number | null): string | null {
  if (source == null || source <= 0) return null;
  const p = Math.round((1 - bytes / source) * 100);
  return p > 0 ? t.convert.estimate.saved(p) : p < 0 ? t.convert.estimate.grew(-p) : null;
}

/**
 * The row: 원본 X → the result's size. `length`: the result's playing length (null while the edit
 * cannot be exported — nothing to size).
 */
export function sizeLine(t: Messages, info: MediaInfo, choice: ExportChoice, length: number | null, est: ExportEstimate): SizeLine {
  const w = t.exportSize;
  const source = info.sizeBytes != null ? w.source(formatBytes(info.sizeBytes)) : w.sourceUnknown;
  const line = (result: string, tone: SizeTone, title: string | null, bytes: number | null = null): SizeLine => ({
    source,
    result,
    tone,
    saving: bytes === null ? null : saving(t, bytes, info.sizeBytes),
    title,
  });
  if (length === null) return line("—", "muted", null);
  if (choice.mode !== "precise") {
    const bytes = copyBytes(info, length);
    if (bytes === null) return line("—", "muted", null);
    // Without its sound a little smaller: the audio's share is not measured.
    if (removesAudio(info, choice)) return line(w.copyMuted(formatBytes(bytes)), "est", w.copyMutedHow);
    return line(w.about(formatBytes(bytes)), "est", w.copyHow, bytes);
  }
  const e = est.entry;
  switch (e?.state) {
    case undefined:
    case "waiting":
      return est.paused ? line(w.afterQueue, "muted", t.convert.estimate.afterQueueWhy) : line(w.waiting, "muted", w.waitingWhy);
    case "running":
      return line(w.running(Math.floor(e.percent)), "busy", w.runningWhy);
    case "failed":
      return line(w.failed, "bad", say(t, e.error));
    case "done": {
      const how = e.whole ? w.wholeHow(e.encoder) : w.samplesHow(e.encoder);
      const range = !e.whole && e.high > e.low * 1.05 ? ` · ${t.convert.estimate.range(formatBytes(e.low), formatBytes(e.high))}` : "";
      return line(w.about(formatBytes(e.bytes)), "est", how + range, e.bytes);
    }
  }
}
