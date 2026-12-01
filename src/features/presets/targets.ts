// 간편 (2026-11-30, the user's call): pick what the result is for — a 목적 card — and the settings
// that suit it are set; 고급 shows every setting (and the user's own presets). The cards are the
// app's own presets: each one sets only what it is about and keeps the rest (a GIF card leaves a
// video's frame rate as it was; a convert card leaves the folder and the name ending). Pure, no IPC
// (`npm run test:ts`).

import type { ExportEncoders, EncoderOptions, Msg } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import type { ConvertChoice } from "../convert/convertView.ts";
import type { ExportChoice } from "../editor/exportOptions.ts";
import { DEFAULT_GIF_RATE, DEFAULT_GIF_SHORT } from "../editor/frameRate.ts";

export type TargetId = "original" | "share" | "small" | "web" | "gif" | "archive";

/** The editor's cards, in the order shown (two columns). */
export const EXPORT_TARGETS: TargetId[] = ["original", "share", "small", "web", "gif", "archive"];
/** 일괄 변환 re-encodes every file and makes no GIF: its cards are the four in between. */
export const CONVERT_TARGETS: TargetId[] = ["share", "small", "web", "archive"];

const EXPORT_SETTINGS: Record<TargetId, Partial<ExportChoice>> = {
  original: { mode: "lossless", codec: "source", removeAudio: false },
  share: { mode: "precise", codec: "h264", quality: "balanced", frameRate: null, speed: null, videoShort: 1080, tenBit: false, removeAudio: false },
  small: { mode: "precise", codec: "hevc", quality: "small", frameRate: null, speed: null, videoShort: null, tenBit: false, removeAudio: false },
  web: { mode: "precise", codec: "vp9", quality: "balanced", frameRate: null, speed: null, videoShort: 1080, tenBit: false, removeAudio: false },
  gif: { mode: "precise", codec: "gif", quality: "balanced", speed: null, gifRate: DEFAULT_GIF_RATE, gifShort: DEFAULT_GIF_SHORT },
  archive: { mode: "precise", codec: "hevc", quality: "high", frameRate: null, speed: null, videoShort: null, tenBit: true, removeAudio: false },
};

const CONVERT_SETTINGS: Record<Exclude<TargetId, "original" | "gif">, Partial<ConvertChoice>> = {
  share: { codec: "h264", container: "mp4", resolution: "p1080", quality: "balanced", tenBit: false, frameRate: null, speed: null, audio: "copyOrAac", encoder: null },
  small: { codec: "hevc", container: "mp4", resolution: "source", quality: "small", tenBit: false, frameRate: null, speed: null, audio: "copyOrAac", encoder: null },
  web: { codec: "vp9", container: "webm", resolution: "p1080", quality: "balanced", tenBit: false, frameRate: null, speed: null, audio: "copyOrAac", encoder: null },
  archive: { codec: "hevc", container: "mp4", resolution: "source", quality: "high", tenBit: true, frameRate: null, speed: null, audio: "copyOrAac", encoder: null },
};

function convertSettings(id: TargetId): Partial<ConvertChoice> {
  if (id === "original" || id === "gif") throw new Error(`${id} is not a convert card`);
  return CONVERT_SETTINGS[id];
}

/** What the card makes of the panel's choices. */
export function applyExportTarget(choice: ExportChoice, id: TargetId): ExportChoice {
  return { ...choice, ...EXPORT_SETTINGS[id] };
}

export function applyConvertTarget(choice: ConvertChoice, id: TargetId): ConvertChoice {
  return { ...choice, ...convertSettings(id) };
}

function same<T extends object>(choice: T, settings: Partial<T>): boolean {
  return (Object.keys(settings) as (keyof T)[]).every((k) => choice[k] === settings[k]);
}

/** The card the choices are (null: set in 고급 to something no card is). */
export function exportTargetOf(choice: ExportChoice): TargetId | null {
  return EXPORT_TARGETS.find((id) => same(choice, EXPORT_SETTINGS[id])) ?? null;
}

export function convertTargetOf(choice: ConvertChoice): TargetId | null {
  return CONVERT_TARGETS.find((id) => same(choice, convertSettings(id))) ?? null;
}

/** What the editor knows when it shows the cards. */
export interface ExportCardContext {
  hasVideo: boolean;
  hasAudio: boolean;
  /** 화면 효과 are on: 원본 그대로 (stream copy) would take them off. */
  effectsOn: boolean;
  /** The encoder test's choices; null until known (nothing is refused before). */
  encoders: ExportEncoders | null;
  /** This FFmpeg has libopus (a WebM's sound). */
  opus: boolean;
}

/** Why the editor's card cannot be picked now; null: it can. */
export function exportTargetBlock(t: Messages, id: TargetId, ctx: ExportCardContext): string | null {
  if (id === "original") return ctx.effectsOn ? t.targets.effectsOn : null;
  if (!ctx.hasVideo) return t.exportPanel.noVideoTitle;
  const e = ctx.encoders;
  const missing = (codec: "h264" | "hevc" | "vp9") => (e && !e[codec] ? say(t, { code: "noEncoder", codec }) : null);
  switch (id) {
    case "share":
      return missing("h264");
    case "small":
    case "archive":
      return missing("hevc");
    case "web":
      return missing("vp9") ?? (ctx.hasAudio && !ctx.opus ? say(t, { code: "webmNeedsOpus" } as Msg) : null);
    case "gif":
      return null;
  }
}

/** Why the convert card cannot be picked now; null: it can. */
export function convertTargetBlock(t: Messages, id: TargetId, options: EncoderOptions | null, opus: boolean): string | null {
  const codec = convertSettings(id).codec!;
  if (options && !options.auto[codec]) return t.convert.encoder.noEncoder[codec];
  if (codec === "vp9" && !opus) return say(t, { code: "webmNeedsOpus" } as Msg);
  return null;
}
