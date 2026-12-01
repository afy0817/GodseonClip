// Playback speed (command::plan_speed): pure helpers for the export panel and batch convert screen.
// No runtime imports other than `.ts` modules so `npm run test:ts` runs this directly.

import type { Messages } from "../../lib/i18n/ko.ts";

/** command::MIN_SPEED · MAX_SPEED */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 8;

/** Preset buttons shown before Custom: 0.5× · 1× · 1.5× · 2× · 4×. */
export const SPEED_PRESETS = [0.5, 1, 1.5, 2, 4] as const;

/** Normalized speed: null for 1× (no change), otherwise the multiplier. */
export function speedValue(speed: number | null | undefined): number | null {
  if (speed === null || speed === undefined || !Number.isFinite(speed)) return null;
  if (Math.abs(speed - 1) < 1e-6) return null;
  return speed;
}

/** A typed speed: clamped to 0.25–8 and rounded to two decimal places; 1 returns null (1×). */
export function clampSpeed(n: number): number | null {
  const clamped = Math.max(MIN_SPEED, Math.min(MAX_SPEED, n));
  const rounded = Math.round(clamped * 100) / 100;
  return speedValue(rounded);
}

/** 2 → "2", 0.5 → "0.5", 1.25 → "1.25", 0.25 → "0.25". */
export function speedText(speed: number): string {
  return String(Number(speed.toFixed(2)));
}

/** "2×", "0.5×", "1.25×". */
export function speedLabel(speed: number): string {
  return `${speedText(speed)}×`;
}

/** Playing length after speed is applied. */
export function scaledDuration(duration: number, speed: number | null): number {
  const s = speedValue(speed);
  return s === null ? duration : duration / s;
}

export interface SpeedButton {
  value: number;
  pressed: boolean;
}

export interface SpeedButtons {
  presets: SpeedButton[];
  customPressed: boolean;
  /** Value shown in the custom field before typing commits a new one. */
  start: number;
}

/** Button states for 0.5× · 1× · 1.5× · 2× · 4× · Custom. Exactly one button is pressed. */
export function speedButtons(speed: number | null, typing: boolean): SpeedButtons {
  const normalized = speedValue(speed);
  const custom = typing || (normalized !== null && !(SPEED_PRESETS as readonly number[]).includes(normalized));
  return {
    presets: SPEED_PRESETS.map((value) => ({
      value,
      pressed: !custom && (value === 1 ? normalized === null : normalized === value),
    })),
    customPressed: custom,
    start: normalized ?? 1,
  };
}

/** Help line under the speed buttons. */
export function speedNote(t: Messages, speed: number | null, lengthText: string | null, withAudio: boolean): string {
  const w = t.exportPanel;
  const s = speedValue(speed);
  if (s === null) return w.speedNormal;
  return withAudio ? w.speedChangedAudio(speedText(s), lengthText) : w.speedChanged(speedText(s), lengthText);
}
