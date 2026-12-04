// 설정 프리셋 (presets.rs): one shared list of presets across the editor's 내보내기 tab, 일괄 변환
// and 우클릭 / 다음으로 열기 즉시 변환. Pure, no IPC (`pnpm run test:ts` runs it: imports are types
// or `.ts` modules). Rust decides what is saved; these translate each screen's choices and explain.

import type { ConvertCodec, Msg, Named, Preset, Resolution } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import type { ConvertChoice } from "../convert/convertView.ts";
import { containersFor } from "../convert/convertView.ts";
import type { ExportChoice } from "../editor/exportOptions.ts";
import { speedValue } from "../editor/speed.ts";

/** Same as presets::MAX_NAME_CHARS · MAX_PRESETS. */
export const MAX_NAME_CHARS = 40;
export const MAX_PRESETS = 60;

const EXPORT_KEYS = ["mode", "codec", "quality", "frameRate", "gifRate", "gifShort", "removeAudio", "videoShort", "tenBit", "speed"] as const;
const CONVERT_KEYS = ["codec", "encoder", "quality", "container", "resolution", "frameRate", "speed", "audio", "tenBit", "skipSame", "outputDir", "suffix"] as const;

function resolutionToShort(r: Resolution): number | null {
  if (r === "p1080") return 1080;
  if (r === "p720") return 720;
  return null;
}

function shortToResolution(short: number | null): Resolution | null {
  if (short === null) return "source";
  if (short === 1080) return "p1080";
  if (short === 720) return "p720";
  return null;
}

/** True when `p` can be applied to the 일괄 변환 screen (`precise` + H.264/H.265/AV1/VP9 + standard resolution). */
export function convertSupportsPreset(p: Preset): boolean {
  if (p.mode !== "precise") return false;
  if (p.codec !== "h264" && p.codec !== "hevc" && p.codec !== "av1" && p.codec !== "vp9") return false;
  return shortToResolution(p.videoShort) !== null;
}

/** Builds a unified preset from the editor's current choices, keeping convert-only fields when overwriting `base`. */
export function presetFromExport(c: ExportChoice, base?: Preset | null): Preset {
  const codec = c.mode === "lossless" ? "source" : c.codec;
  const sameCodec = base && base.codec === codec;
  return {
    mode: c.mode,
    codec,
    quality: c.quality,
    videoShort: c.videoShort,
    frameRate: c.frameRate,
    speed: speedValue(c.speed),
    tenBit: c.tenBit,
    audio: c.removeAudio ? "none" : base && base.audio !== "none" ? base.audio : "copyOrAac",
    gifRate: c.gifRate,
    gifShort: c.gifShort,
    encoder: sameCodec ? base.encoder : null,
    container: sameCodec ? base.container : null,
    skipSame: sameCodec ? base.skipSame : false,
    outputDir: base ? base.outputDir : null,
    suffix: sameCodec ? base.suffix : null,
  };
}

/** Applies a unified preset to the editor's 내보내기 tab. */
export function exportChoiceOf(p: Preset): ExportChoice {
  return {
    mode: p.mode,
    codec: p.mode === "lossless" ? "source" : p.codec,
    quality: p.quality,
    frameRate: p.frameRate,
    gifRate: p.gifRate ?? 15,
    gifShort: p.gifShort ?? 360,
    removeAudio: p.audio === "none",
    videoShort: p.videoShort,
    tenBit: p.tenBit,
    speed: speedValue(p.speed),
  };
}

/** Builds a unified preset from the 일괄 변환 screen's current choices, keeping GIF fields when overwriting `base`. */
export function presetFromConvert(c: ConvertChoice, base?: Preset | null): Preset {
  return {
    mode: "precise",
    codec: c.codec,
    quality: c.quality,
    videoShort: resolutionToShort(c.resolution),
    frameRate: c.frameRate,
    speed: speedValue(c.speed),
    tenBit: c.tenBit,
    audio: c.audio,
    gifRate: base?.gifRate ?? 15,
    gifShort: base?.gifShort ?? 360,
    encoder: c.encoder,
    container: c.container,
    skipSame: c.skipSame,
    outputDir: c.outputDir,
    suffix: c.suffix,
  };
}

/** Applies a unified preset to the 일괄 변환 screen; null when the preset is editor-only (lossless / source / GIF). */
export function convertChoiceOf(p: Preset): ConvertChoice | null {
  if (!convertSupportsPreset(p)) return null;
  const codec = p.codec as ConvertCodec;
  const resolution = shortToResolution(p.videoShort)!;
  const allowed = containersFor(codec);
  const container = p.container && allowed.includes(p.container) ? p.container : allowed[0];
  return {
    codec,
    encoder: p.encoder,
    quality: p.quality,
    container,
    resolution,
    frameRate: p.frameRate,
    speed: speedValue(p.speed),
    audio: p.audio,
    tenBit: p.tenBit,
    skipSame: p.skipSame,
    outputDir: p.outputDir,
    suffix: p.suffix,
  };
}

export function sameExportChoice(a: ExportChoice, b: ExportChoice): boolean {
  const na: ExportChoice = { ...a, speed: speedValue(a.speed), codec: a.mode === "lossless" ? "source" : a.codec };
  const nb: ExportChoice = { ...b, speed: speedValue(b.speed), codec: b.mode === "lossless" ? "source" : b.codec };
  return EXPORT_KEYS.every((k) => na[k] === nb[k]);
}

export function sameConvertChoice(a: ConvertChoice, b: ConvertChoice): boolean {
  const na: ConvertChoice = { ...a, speed: speedValue(a.speed) };
  const nb: ConvertChoice = { ...b, speed: speedValue(b.speed) };
  return CONVERT_KEYS.every((k) => na[k] === nb[k]);
}

/** The first preset matching the editor's current choices; null: none (직접 설정). */
export function matchingExport(presets: Named<Preset>[], current: ExportChoice): string | null {
  return presets.find((p) => sameExportChoice(current, exportChoiceOf(p.settings)))?.name ?? null;
}

/** The first preset matching the 일괄 변환 screen's current choices; null: none (직접 설정). */
export function matchingConvert(presets: Named<Preset>[], current: ConvertChoice): string | null {
  return (
    presets.find((p) => {
      const c = convertChoiceOf(p.settings);
      return c !== null && sameConvertChoice(current, c);
    })?.name ?? null
  );
}

/** The name as Rust saves it (presets::clean_name): control characters as spaces, trimmed. */
export function cleanName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim();
}

export interface NameCheck {
  /** Why the name cannot be used; null: it can. */
  problem: string | null;
  /** Saving under it replaces that preset (a rename refuses it instead: `problem`). */
  overwrites: boolean;
}

/**
 * What saving (`renaming` null) or renaming preset `renaming` to `typed` would do, as Rust decides it
 * (presets::save · rename): an empty or too long name is refused; a name another preset has
 * replaces it on save and is refused on rename; a new name past the limit is refused.
 */
export function checkName<T>(t: Messages, presets: Named<T>[], typed: string, renaming: string | null): NameCheck {
  const name = cleanName(typed);
  const refuse = (m: Msg): NameCheck => ({ problem: say(t, m), overwrites: false });
  if (name === "") return refuse({ code: "presetNameEmpty" });
  if ([...name].length > MAX_NAME_CHARS) return refuse({ code: "presetNameTooLong", max: MAX_NAME_CHARS });
  const taken = presets.some((p) => p.name === name && p.name !== renaming);
  if (renaming !== null) return taken ? refuse({ code: "presetNameTaken", name }) : { problem: null, overwrites: false };
  if (!taken && presets.length >= MAX_PRESETS) return refuse({ code: "presetLimit", max: MAX_PRESETS });
  return { problem: null, overwrites: taken };
}

// ---------------------------------------------------------------------------------------------
// 대표 프리셋 (★): what 우클릭 → GodseonClip으로 변환 and 다음으로 열기 instant convert default to

export interface StarButton {
  /** The preset on screen is the 대표. */
  pressed: boolean;
  /** Nothing to star: the settings on screen are no saved preset. */
  disabled: boolean;
  /** What a click makes the 대표 (null: none). */
  next: string | null;
}

/** The ★ next to the preset select: stars the preset on screen, or unstars it when it is the 대표. */
export function starButton(shown: string | null, quick: string | null): StarButton {
  const pressed = shown !== null && shown === quick;
  return { pressed, disabled: shown === null, next: pressed ? null : shown };
}

/** A preset in the select: starred with ★, and marked editor-only when disabled on 일괄 변환. */
export function optionLabel(t: Messages, name: string, quick: string | null, editorOnly = false): string {
  const labeled = name === quick ? t.quick.starred(name) : name;
  return editorOnly ? t.presets.editorOnly(labeled) : labeled;
}

/** The line under the preset bar: which preset quick convert uses, or how to pick one; null with no preset saved. */
export function quickNote(t: Messages, count: number, quick: string | null): string | null {
  if (quick !== null) return t.quick.starNote(quick);
  return count > 0 ? t.quick.noStarNote : null;
}
