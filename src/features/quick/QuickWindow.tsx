// 우클릭 변환 · 다음으로 열기's small window (window `quick`):
// - On OS "Open With" (다음으로 열기 / 연결 프로그램 / 다른 프로그램으로 열기) or right-click convert
//   without a ★ preset: lets the user either open in the editor (or 일괄 변환 list) or convert
//   immediately with any saved preset (defaulting to ★).
// - On right-click "GodseonClip으로 변환" with a ★ preset (or after clicking 즉시 변환): shows
//   live conversion progress per file and closes on 확인. An app started only for this window ends
//   when it closes (lib.rs `quick_window_closed`).

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import { api, type Msg, onQuickConvert, toMsg } from "../../lib/ipc";
import { useQueue } from "../../lib/useQueue";
import { CheckIcon, WarningIcon } from "../editor/icons";
import { optionLabel } from "../presets/presetView";
import { usePresets } from "../presets/usePresets";
import {
  addBatch,
  EMPTY_SESSION,
  pickPreset,
  type QuickButton,
  quickButtons,
  quickHeading,
  quickPercent,
  quickPhase,
  quickRows,
  type QuickSession,
} from "./quickView";
import "../editor/editor.css";
import "./quick.css";

/** Takes what Rust holds now and on each `quick-convert`, one request at a time. */
function useTake(onBatch: (s: (prev: QuickSession) => QuickSession) => void) {
  const [taking, setTaking] = useState(true);
  const [error, setError] = useState<Msg | null>(null);
  useEffect(() => {
    let alive = true;
    let running = false;
    let again = false;
    const take = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      setTaking(true);
      try {
        do {
          again = false;
          while (alive) {
            const r = await api.takeQuickConverts();
            if (!r || !alive) break;
            setError(null);
            onBatch((s) => addBatch(s, r));
          }
        } while (again && alive);
      } catch (e) {
        if (alive) setError(toMsg(e));
      } finally {
        running = false;
        if (alive) setTaking(false);
      }
    };
    void take();
    const unlisten = onQuickConvert(() => void take());
    return () => {
      alive = false;
      void unlisten.then((f) => f());
    };
  }, [onBatch]);
  return { taking, error };
}

export function QuickWindow() {
  const t = useT();
  const w = t.quickWindow;
  const queue = useQueue();
  const presets = usePresets();
  const [session, setSession] = useState<QuickSession>(EMPTY_SESSION);
  const { taking, error } = useTake(setSession);
  const [pickedPreset, setPickedPreset] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState<Msg | null>(null);

  const presetList = presets.list ?? [];
  const selectedPreset = pickPreset(presetList, presets.quick, pickedPreset);
  const hasPreset = selectedPreset !== null;

  const busy = taking || converting;
  const rows = useMemo(() => quickRows(t, session, queue.items), [t, session, queue.items]);
  const phase = quickPhase(session, queue.items, busy, error);
  const heading = quickHeading(t, session, phase, rows, error);
  const buttons = quickButtons(phase, session, rows, hasPreset);
  const percent = quickPercent(rows);

  const close = () => void api.closeQuickWindow();
  const cancel = () => {
    const live = new Set(queue.items.filter((i) => i.state === "waiting" || i.state === "running").map((i) => i.id));
    session.ids.filter((id) => live.has(id)).forEach((id) => queue.actions.cancel(id));
  };
  const reveal = () => {
    const done = queue.items.find((i) => session.ids.includes(i.id) && i.state === "done");
    if (done) void revealItemInDir(done.output);
  };
  const convertNow = async () => {
    if (!selectedPreset || session.pending.length === 0 || converting) return;
    setConverting(true);
    setConvertError(null);
    try {
      const r = await api.startQuickConvert(session.pending, selectedPreset);
      setSession((s) => addBatch(s, r));
    } catch (e) {
      setConvertError(toMsg(e));
    } finally {
      setConverting(false);
    }
  };

  const run: Record<QuickButton, () => void> = {
    cancel,
    reveal,
    toEditor: () => {
      if (session.pending[0]) void api.quickToEditor(session.pending[0]);
    },
    toList: () => void api.quickToConvertList(session.pending),
    convertNow: () => void convertNow(),
    openApp: () => void api.quickOpenMain(),
    close,
    ok: close,
  };
  const label: Record<QuickButton, string> = {
    cancel: w.cancel,
    reveal: w.reveal,
    toEditor: w.toEditor,
    toList: w.toList,
    convertNow: w.convertNow,
    openApp: w.openApp,
    close: w.close,
    ok: w.ok,
  };
  const main = buttons[buttons.length - 1];
  const isNoPreset = phase === "choose" && session.pendingReason === "noPreset";

  // Return closes once finished; Escape closes whenever nothing is running.
  useEffect(() => {
    if (phase === "running" || phase === "starting") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "Enter" && main === "ok")) void api.closeQuickWindow();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase, main]);

  return (
    <div className={`qw ${phase}${isNoPreset ? " noPreset" : ""}`}>
      <header className="qw-head">
        <span className="qw-mark" aria-hidden="true">
          {phase === "finished" && !rows.some((r) => r.tone === "bad") ? <CheckIcon /> : phase === "failed" || isNoPreset ? <WarningIcon /> : null}
        </span>
        <div>
          <h1>{heading.title}</h1>
          {heading.sub && <p>{heading.sub}</p>}
        </div>
      </header>
      <div className="qw-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${phase === "starting" || phase === "choose" ? 0 : percent}%` }} />
      </div>

      {phase === "choose" && (
        <div className="qw-preset">
          {presets.list !== null && presetList.length > 0 ? (
            <>
              <label className="ed-label" htmlFor="qw-preset-select">
                {w.choosePresetLabel}
              </label>
              <select
                id="qw-preset-select"
                className="qw-select"
                value={selectedPreset ?? ""}
                onChange={(e) => {
                  setConvertError(null);
                  setPickedPreset(e.target.value);
                }}
              >
                {presetList.map((p) => (
                  <option key={p.name} value={p.name}>
                    {optionLabel(t, p.name, presets.quick)}
                  </option>
                ))}
              </select>
            </>
          ) : presets.list !== null ? (
            <p className="qw-preset-empty">{w.chooseNoPresets}</p>
          ) : null}
          {convertError && (
            <p className="qw-err">
              <span>{say(t, convertError)}</span>
              {convertError.code === "ffmpegNotReady" && (
                <button type="button" className="link small" onClick={run.openApp}>
                  {w.openApp}
                </button>
              )}
            </p>
          )}
        </div>
      )}

      {rows.length > 0 ? (
        <ul className="qw-rows">
          {rows.map((r) => (
            <li key={r.key} className={r.tone}>
              <b title={r.name}>{r.name}</b>
              <span title={r.detail}>{r.detail}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="qw-empty">{phase === "starting" ? w.startingWhy : ""}</p>
      )}
      {session.notices.length > 0 && (
        <ul className="qw-notes">
          {session.notices.map((n, i) => (
            <li key={i}>{say(t, n)}</li>
          ))}
        </ul>
      )}

      <footer className="qw-foot">
        {buttons.map((b) => (
          <button
            key={b}
            type="button"
            className={`ed-btn${b === main && b !== "cancel" ? " primary" : ""}`}
            onClick={run[b]}
            autoFocus={b === main && (phase === "finished" || phase === "choose")}
          >
            {label[b]}
          </button>
        ))}
      </footer>
    </div>
  );
}
