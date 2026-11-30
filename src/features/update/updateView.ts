// 업데이트 확인 (2026-11-30, user request "github 기반으로 업데이트 체크"): the latest GitHub release
// against this app's version, what 받기 opens, and the lines the settings screen, the header dot
// and the notice show. Pure, no IPC (`npm run test:ts` runs it: imports are types or `.ts` modules).
// The request itself is in Update.tsx; installing stays the user's (받기 opens the installer).

import type { Messages } from "../../lib/i18n/ko.ts";

/** The releases the app's own workflow publishes (.github/workflows/release.yml). */
export const REPO = "afy0817/GodseonClip";
export const LATEST_API = `https://api.github.com/repos/${REPO}/releases/latest`;

export interface ReleaseAsset {
  name: string;
  url: string;
}

/** The latest published release (GitHub leaves drafts and pre-releases out of `releases/latest`). */
export interface Release {
  /** "1.2.1" — the tag without its `v`. */
  version: string;
  tag: string;
  /** The release page (notes and every file). */
  page: string;
  /** "2026-12-03"; null when GitHub did not say. */
  date: string | null;
  assets: ReleaseAsset[];
}

/** "v1.2.3" · "1.2.3" · "1.2.3-beta.1" → [1, 2, 3]; null when it is not x.y.z. */
export function parseVersion(s: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(s.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function isPre(s: string): boolean {
  return /^v?\d+\.\d+\.\d+-/.test(s.trim());
}

/** `latest` is a higher x.y.z than `current` (a pre-release of the same numbers is not). */
export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return !isPre(latest) && isPre(current);
}

/** GitHub's `releases/latest` answer as a Release; null for anything else (a draft, no x.y.z tag). */
export function releaseOf(json: unknown): Release | null {
  if (!json || typeof json !== "object") return null;
  const r = json as Record<string, unknown>;
  const tag = typeof r.tag_name === "string" ? r.tag_name : "";
  const page = typeof r.html_url === "string" ? r.html_url : "";
  if (!parseVersion(tag) || !page.startsWith("https://github.com/") || r.draft === true) return null;
  const assets = Array.isArray(r.assets)
    ? r.assets.flatMap((a): ReleaseAsset[] => {
        const x = a as Record<string, unknown>;
        const url = typeof x.browser_download_url === "string" ? x.browser_download_url : "";
        return typeof x.name === "string" && url.startsWith("https://github.com/") ? [{ name: x.name, url }] : [];
      })
    : [];
  const published = typeof r.published_at === "string" ? r.published_at.slice(0, 10) : "";
  return { version: tag.replace(/^v/, ""), tag, page, date: /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : null, assets };
}

/**
 * What 받기 opens: this OS's installer from the release (the file the workflow names
 * `-macos-universal.dmg` · `-windows-setup.exe`), else the release page — on Linux, or for a
 * portable zip, the user picks.
 */
export function downloadUrl(r: Release, os: string | undefined): string {
  const ending = os === "macos" ? "-macos-universal.dmg" : os === "windows" ? "-windows-setup.exe" : null;
  return (ending && r.assets.find((a) => a.name.endsWith(ending))?.url) || r.page;
}

/** One check this run. */
export type UpdateCheck =
  | { state: "idle" }
  | { state: "checking" }
  /** release null: the repository has no published release. */
  | { state: "done"; release: Release | null; at: number }
  | { state: "failed"; detail: string; at: number };

/** The header dot and the notice: a newer release, unless the user skipped that version. */
export function pendingUpdate(check: UpdateCheck, current: string, skipped: string | null): Release | null {
  if (check.state !== "done" || !check.release) return null;
  const r = check.release;
  return isNewer(r.version, current) && r.version !== skipped ? r : null;
}

/** "14:05" in local time. */
export function clockOf(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export type UpdateTone = "ok" | "new" | "busy" | "muted" | "bad";

export interface UpdateLine {
  tone: UpdateTone;
  title: string;
  detail: string;
  /** A newer release (skipped or not): 받기 · 릴리즈 노트 show. */
  release: Release | null;
  /** That release is the skipped version. */
  skipped: boolean;
}

/** The settings screen's 앱 업데이트 card. */
export function updateLine(t: Messages, check: UpdateCheck, current: string, skipped: string | null, auto: boolean): UpdateLine {
  const w = t.update;
  const none = { release: null, skipped: false };
  switch (check.state) {
    case "idle":
      return { ...none, tone: "muted", title: w.current(current), detail: auto ? w.checking : w.notChecked };
    case "checking":
      return { ...none, tone: "busy", title: w.current(current), detail: w.checking };
    case "failed":
      return { ...none, tone: "bad", title: w.current(current), detail: w.failed(check.detail) };
    case "done": {
      const r = check.release;
      if (r && isNewer(r.version, current)) {
        const isSkipped = r.version === skipped;
        const when = w.published(current, r.date);
        return { tone: isSkipped ? "muted" : "new", title: w.available(r.version), detail: isSkipped ? `${when} · ${w.skippedNote}` : when, release: r, skipped: isSkipped };
      }
      return { ...none, tone: "ok", title: w.latest(current), detail: w.checkedAt(clockOf(check.at)) };
    }
  }
}
