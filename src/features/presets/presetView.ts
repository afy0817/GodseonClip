// 설정 프리셋 (presets.rs): the editor's 내보내기 choices and the 일괄 변환 settings as saved, which
// one the settings on screen are, and what a typed name will do. Pure, no IPC (`npm run test:ts`
// runs it: imports are types or `.ts` modules). Rust decides what is saved; these explain first.

import type { ConvertPreset, ExportPreset, Msg, Named } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { say } from "../../lib/i18n/text.ts";
import type { ConvertChoice } from "../convert/convertView.ts";
import { containersFor } from "../convert/convertView.ts";
import type { ExportChoice } from "../editor/exportOptions.ts";
import { speedValue } from "../editor/speed.ts";

/** Same as presets::MAX_NAME_CHARS · MAX_PRESETS. */
export const MAX_NAME_CHARS = 40;
export const MAX_PRESETS = 30;

const EXPORT_KEYS = ["mode", "codec", "quality", "frameRate", "gifRate", "gifShort", "removeAudio", "videoShort", "tenBit", "speed"] as const;
const CONVERT_KEYS = ["codec", "encoder", "quality", "container", "resolution", "frameRate", "speed", "audio", "tenBit", "skipSame", "outputDir", "suffix"] as const;

export function exportPresetOf(c: ExportChoice): ExportPreset {
  return {
    mode: c.mode,
    codec: c.codec,
    quality: c.quality,
    frameRate: c.frameRate,
    gifRate: c.gifRate,
    gifShort: c.gifShort,
    removeAudio: c.removeAudio,
    videoShort: c.videoShort,
    tenBit: c.tenBit,
    speed: speedValue(c.speed),
  };
}

/** A preset as the panel's choices: 무손실 keeps the codec (as the 방식 button does). */
export function exportChoiceOf(p: ExportPreset): ExportChoice {
  return { ...exportPresetOf(p), codec: p.mode === "lossless" ? "source" : p.codec };
}

export function convertPresetOf(c: ConvertChoice): ConvertPreset {
  return {
    codec: c.codec,
    encoder: c.encoder,
    quality: c.quality,
    container: c.container,
    resolution: c.resolution,
    frameRate: c.frameRate,
    speed: speedValue(c.speed),
    audio: c.audio,
    tenBit: c.tenBit,
    skipSame: c.skipSame,
    outputDir: c.outputDir,
    suffix: c.suffix,
  };
}

/** A preset as the screen's settings: a container the codec cannot go in becomes its first (as withCodec). */
export function convertChoiceOf(p: ConvertPreset): ConvertChoice {
  const c = convertPresetOf(p);
  return containersFor(c.codec).includes(c.container) ? c : { ...c, container: containersFor(c.codec)[0] };
}

export function sameExport(a: ExportPreset, b: ExportPreset): boolean {
  return EXPORT_KEYS.every((k) => a[k] === b[k]);
}

export function sameConvert(a: ConvertPreset, b: ConvertPreset): boolean {
  return CONVERT_KEYS.every((k) => a[k] === b[k]);
}

/** The first preset whose settings are the ones on screen; null: none (직접 설정). */
export function matching<T>(presets: Named<T>[], current: T, same: (a: T, b: T) => boolean): string | null {
  return presets.find((p) => same(p.settings, current))?.name ?? null;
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
// 대표 프리셋 (★, 일괄 변환 presets): what 우클릭 → GodseonClip으로 변환 converts with (quick.rs)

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

/** A preset in the select: the 대표 with its ★. */
export function optionLabel(t: Messages, name: string, quick: string | null): string {
  return name === quick ? t.quick.starred(name) : name;
}

/** The line under the 일괄 변환 preset bar: which preset a right-click uses, or how to pick one; null with no preset saved. */
export function quickNote(t: Messages, count: number, quick: string | null): string | null {
  if (quick !== null) return t.quick.starNote(quick);
  return count > 0 ? t.quick.noStarNote : null;
}
