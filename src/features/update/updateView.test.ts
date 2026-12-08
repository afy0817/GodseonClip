// 업데이트 확인: versions, GitHub's answer, what 받기 opens, the dot and the card's lines.

import assert from "node:assert/strict";
import { test } from "node:test";
import { en } from "../../lib/i18n/en.ts";
import { ko } from "../../lib/i18n/ko.ts";
import { clockOf, downloadUrl, isNewer, parseVersion, pendingUpdate, type Release, releaseOf, type UpdateCheck, updateLine } from "./updateView.ts";

const asset = (name: string) => ({ name, browser_download_url: `https://github.com/afy0817/GodseonClip/releases/download/v1.2.1/${name}` });

/** A trimmed `releases/latest` answer, as GitHub sends it. */
const github = {
  tag_name: "v1.2.1",
  html_url: "https://github.com/afy0817/GodseonClip/releases/tag/v1.2.1",
  draft: false,
  prerelease: false,
  published_at: "2026-12-03T06:30:50Z",
  assets: [
    asset("GodseonClip-1.2.1-linux-amd64.AppImage"),
    asset("GodseonClip-1.2.1-linux-amd64.deb"),
    asset("GodseonClip-1.2.1-macos-universal.dmg"),
    asset("GodseonClip-1.2.1-windows-portable.zip"),
    asset("GodseonClip-1.2.1-windows-setup.exe"),
  ],
};

test("versions: x.y.z, a v in front, a pre-release never newer than its release", () => {
  assert.deepEqual(parseVersion("v1.2.10"), [1, 2, 10]);
  assert.deepEqual(parseVersion(" 1.2.0 "), [1, 2, 0]);
  assert.deepEqual(parseVersion("1.3.0-beta.1"), [1, 3, 0]);
  assert.equal(parseVersion("1.2"), null);
  assert.equal(parseVersion("latest"), null);
  assert.equal(isNewer("1.2.1", "1.2.0"), true);
  assert.equal(isNewer("v1.10.0", "1.9.9"), true, "numbers, not text");
  assert.equal(isNewer("2.0.0", "1.99.99"), true);
  assert.equal(isNewer("1.2.0", "1.2.0"), false);
  assert.equal(isNewer("1.1.9", "1.2.0"), false, "an older release (a local build ahead of it)");
  assert.equal(isNewer("1.3.0-beta", "1.3.0"), false);
  assert.equal(isNewer("1.3.0", "1.3.0-beta"), true);
  assert.equal(isNewer("1.3.0-beta", "1.2.0"), true, "higher numbers win");
  assert.equal(isNewer("v1", "1.2.0"), false, "not a version");
});

test("GitHub's answer as a release; anything else is none", () => {
  const r = releaseOf(github);
  assert.ok(r);
  assert.deepEqual([r.version, r.tag, r.page, r.date, r.assets.length], ["1.2.1", "v1.2.1", github.html_url, "2026-12-03", 5]);
  assert.equal(releaseOf(null), null);
  assert.equal(releaseOf({ message: "API rate limit exceeded" }), null);
  assert.equal(releaseOf({ ...github, draft: true }), null);
  assert.equal(releaseOf({ ...github, tag_name: "nightly" }), null);
  assert.equal(releaseOf({ ...github, html_url: "https://example.com/x" }), null, "only GitHub pages");
  const odd = releaseOf({ ...github, published_at: undefined, assets: [{ name: "x", browser_download_url: "https://evil.example/x" }, "?"] });
  assert.deepEqual([odd?.date, odd?.assets], [null, []], "only GitHub downloads");
});

test("받기: this OS's installer, else the release page", () => {
  const r = releaseOf(github) as Release;
  assert.match(downloadUrl(r, "macos"), /GodseonClip-1\.2\.1-macos-universal\.dmg$/);
  assert.match(downloadUrl(r, "windows"), /GodseonClip-1\.2\.1-windows-setup\.exe$/);
  assert.equal(downloadUrl(r, "linux"), r.page, "deb or AppImage: the user picks");
  assert.equal(downloadUrl(r, undefined), r.page);
  assert.equal(downloadUrl({ ...r, assets: [] }, "macos"), r.page, "a release without the file");
});

test("the dot and the notice: a newer release the user did not skip", () => {
  const r = releaseOf(github) as Release;
  const done: UpdateCheck = { state: "done", release: r, at: 0 };
  assert.equal(pendingUpdate(done, "1.2.0", null), r);
  assert.equal(pendingUpdate(done, "1.2.0", "1.2.1"), null, "skipped");
  assert.equal(pendingUpdate(done, "1.2.0", "1.2.0"), r, "an older skip does not hide a newer one");
  assert.equal(pendingUpdate(done, "1.2.1", null), null, "up to date");
  assert.equal(pendingUpdate({ state: "done", release: null, at: 0 }, "1.2.0", null), null);
  assert.equal(pendingUpdate({ state: "checking" }, "1.2.0", null), null);
  assert.equal(pendingUpdate({ state: "failed", detail: "HTTP 403", at: 0 }, "1.2.0", null), null);
});

test("the settings card's lines", () => {
  const r = releaseOf(github) as Release;
  const at = new Date(2026, 11, 3, 9, 5).getTime();
  assert.equal(clockOf(at), "09:05");
  const idleOff = updateLine(ko, { state: "idle" }, "1.2.0", null, false);
  assert.deepEqual([idleOff.tone, idleOff.title, idleOff.detail], ["muted", "Godseon Clip 1.2.0", ko.update.notChecked]);
  assert.equal(updateLine(ko, { state: "checking" }, "1.2.0", null, true).detail, "새 버전을 확인하는 중…");
  const failed = updateLine(ko, { state: "failed", detail: "HTTP 403", at }, "1.2.0", null, true);
  assert.deepEqual([failed.tone, failed.detail], ["bad", "확인하지 못했습니다 (HTTP 403) — 인터넷 연결을 확인하고 다시 시도하세요."]);
  const latest = updateLine(ko, { state: "done", release: r, at }, "1.2.1", null, true);
  assert.deepEqual([latest.tone, latest.title, latest.detail, latest.release], ["ok", "Godseon Clip 1.2.1 — 최신 버전입니다", "09:05에 GitHub 릴리즈에서 확인", null]);
  const none = updateLine(ko, { state: "done", release: null, at }, "1.2.0", null, true);
  assert.equal(none.tone, "ok", "no release yet: nothing newer");
  const fresh = updateLine(ko, { state: "done", release: r, at }, "1.2.0", null, true);
  assert.deepEqual([fresh.tone, fresh.title, fresh.detail, fresh.release?.version, fresh.skipped], ["new", "새 버전 1.2.1", "지금 쓰는 버전 1.2.0 · 2026-12-03 공개", "1.2.1", false]);
  const skipped = updateLine(ko, { state: "done", release: r, at }, "1.2.0", "1.2.1", true);
  assert.deepEqual([skipped.tone, skipped.skipped, skipped.detail], ["muted", true, "지금 쓰는 버전 1.2.0 · 2026-12-03 공개 · 건너뛴 버전이라 알림을 띄우지 않습니다"]);
});

test("English", () => {
  const r = releaseOf(github) as Release;
  const fresh = updateLine(en, { state: "done", release: r, at: 0 }, "1.2.0", null, true);
  assert.deepEqual([fresh.title, fresh.detail], ["New version 1.2.1", "You have 1.2.0 · released 2026-12-03"]);
  assert.equal(en.update.noticeTitle("1.2.1"), "New version Godseon Clip 1.2.1");
});
