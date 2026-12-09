// 업데이트 확인 (2026-11-30, user request "github 기반으로 업데이트 체크"): one request to GitHub's
// `releases/latest` when the app starts (켤 때 새 버전 확인, on by default — off on the settings
// screen) or on 지금 확인. A newer release puts a dot on the header's settings button, a notice over
// the screen (start only) and 받기 · 릴리즈 노트 · 이 버전 건너뛰기 on the settings screen's card.
// 받기 opens the installer in the browser; installing in the app is not done (stage 2).

import { openUrl } from "@tauri-apps/plugin-opener";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { api, type UpdateSettings } from "../../lib/ipc";
import { CheckIcon, WarningIcon } from "../editor/icons";
import { downloadUrl, LATEST_API, pendingUpdate, type Release, releaseOf, type UpdateCheck, updateLine } from "./updateView";
import "./update.css";

interface UpdateState {
  settings: UpdateSettings | null;
  check: UpdateCheck;
  os: string | undefined;
  managedByStore: boolean;
  /** A newer release the user did not skip. */
  pending: Release | null;
  checkNow: () => void;
  setAuto: (auto: boolean) => void;
  skip: (version: string | null) => void;
}

const UpdateContext = createContext<UpdateState | null>(null);

/** `releases/latest`, or null when the repository has none; throws with a short reason. */
async function fetchLatest(): Promise<Release | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  try {
    const res = await fetch(LATEST_API, { headers: { Accept: "application/vnd.github+json" }, cache: "no-store", signal: abort.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return releaseOf(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/** One per app (App.tsx): checks at start when 켤 때 확인 is on, and holds the result for every screen. */
export function UpdateProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UpdateSettings | null>(null);
  const [check, setCheck] = useState<UpdateCheck>({ state: "idle" });
  const [os, setOs] = useState<string | undefined>(undefined);
  const [managedByStore, setManagedByStore] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const running = useRef(false);

  const run = useCallback(async (atStart: boolean) => {
    if (running.current) return;
    running.current = true;
    setCheck({ state: "checking" });
    try {
      const release = await fetchLatest();
      setCheck({ state: "done", release, at: Date.now() });
      if (atStart) setNoticeOpen(true);
    } catch (e) {
      const detail = e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : String(e);
      setCheck({ state: "failed", detail, at: Date.now() });
    } finally {
      running.current = false;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api
      .platformInfo()
      .then((p) => {
        if (!alive) return;
        setOs(p.os);
        setManagedByStore(p.managedByStore);
        if (p.managedByStore) return;
        api
          .updateSettings()
          .then((s) => {
            if (!alive) return;
            setSettings(s);
            if (s.auto) void run(true);
          })
          .catch(() => {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [run]);

  const save = useCallback((change: Promise<UpdateSettings>) => {
    change.then(setSettings).catch(() => {});
  }, []);

  const pending = !managedByStore && settings ? pendingUpdate(check, settings.current, settings.skipped) : null;
  const value: UpdateState = {
    settings,
    check,
    os,
    managedByStore,
    pending,
    checkNow: () => {
      if (!managedByStore) void run(false);
    },
    setAuto: (auto) => save(api.setUpdateCheck(auto)),
    skip: (version) => save(api.skipUpdate(version)),
  };
  return (
    <UpdateContext.Provider value={value}>
      {children}
      {!managedByStore && noticeOpen && pending && (
        <UpdateNotice release={pending} os={os} onSkip={() => value.skip(pending.version)} onClose={() => setNoticeOpen(false)} />
      )}
    </UpdateContext.Provider>
  );
}

/** The header's settings button: a newer release waits (its dot and label). */
export function usePendingUpdate(): Release | null {
  return useContext(UpdateContext)?.pending ?? null;
}

/** Over the screen's bottom right after the start check found a newer release. */
function UpdateNotice({ release, os, onSkip, onClose }: { release: Release; os: string | undefined; onSkip: () => void; onClose: () => void }) {
  const t = useT();
  const w = t.update;
  return (
    <div className="up-notice" role="status" aria-live="polite">
      <div className="up-notice-head">
        <b>{w.noticeTitle(release.version)}</b>
        <button type="button" className="link small" onClick={onClose}>
          {w.close}
        </button>
      </div>
      <p>{w.downloadHelp}</p>
      <div className="up-notice-actions">
        <button
          type="button"
          className="ed-btn"
          onClick={() => {
            onSkip();
            onClose();
          }}
        >
          {w.skip}
        </button>
        <button type="button" className="ed-btn" onClick={() => void openUrl(release.page)}>
          {w.notes}
        </button>
        <button type="button" className="ed-btn primary" onClick={() => void openUrl(downloadUrl(release, os))}>
          {w.download}
        </button>
      </div>
    </div>
  );
}

/** The settings screen's 앱 업데이트 card. */
export function UpdateCard() {
  const s = useContext(UpdateContext);
  const t = useT();
  const w = t.update;
  if (!s || s.managedByStore || !s.settings) return null;
  const { settings, check, os } = s;
  const line = updateLine(t, check, settings.current, settings.skipped, settings.auto);
  const r = line.release;
  return (
    <section className={`st-card up-card ${line.tone}`} aria-label={w.label}>
      <div className="st-card-head">
        <span className={`st-mark ${line.tone === "bad" || line.tone === "new" ? "warn" : "ok"}`} aria-hidden="true">
          {line.tone === "bad" || line.tone === "new" ? <WarningIcon /> : <CheckIcon />}
        </span>
        <div className="st-card-text">
          <span className="st-eyebrow">{w.label}</span>
          <h2>{line.title}</h2>
          <p>{line.detail}</p>
        </div>
        <div className="st-card-actions">
          {r && (
            <button type="button" className="ed-btn primary" onClick={() => void openUrl(downloadUrl(r, os))}>
              {w.download}
            </button>
          )}
          {r && (
            <button type="button" className="ed-btn" onClick={() => void openUrl(r.page)}>
              {w.notes}
            </button>
          )}
          <button type="button" className="ed-btn" disabled={check.state === "checking"} onClick={s.checkNow}>
            {w.checkNow}
          </button>
        </div>
      </div>
      <div className="up-card-foot">
        <label className="up-auto">
          <input type="checkbox" checked={settings.auto} onChange={(e) => s.setAuto(e.target.checked)} />
          <span>
            <b>{w.auto}</b>
            <span>{w.autoHelp}</span>
          </span>
        </label>
        {r && (
          <button type="button" className="link small" onClick={() => s.skip(line.skipped ? null : r.version)}>
            {line.skipped ? w.unskip : w.skip}
          </button>
        )}
      </div>
      {r && <p className="up-help">{w.downloadHelp}</p>}
    </section>
  );
}
