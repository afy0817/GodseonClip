// 우클릭 변환's small 변환 창 (window `quick`, 2026-11-30 user request "작은 창만 띄워서 바로 변환
// 후 확인만 하고 닫혔으면"): Rust opens it for files right-clicked in Explorer · Finder → "GodseonClip
// 으로 변환" instead of the main window. It takes them (queued with the 대표 프리셋 — quick.rs), shows
// each file as its queue item goes, and closes on 확인; an app started for it ends with it, and
// whatever still runs when it closes is canceled (lib.rs `quick_window_closed`).

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import { api, type Msg, onQuickConvert, toMsg } from "../../lib/ipc";
import { useQueue } from "../../lib/useQueue";
import { CheckIcon, WarningIcon } from "../editor/icons";
import { addBatch, EMPTY_SESSION, type QuickButton, quickButtons, quickHeading, quickPercent, quickPhase, quickRows, type QuickSession } from "./quickView";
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
          const r = await api.takeQuickConverts();
          if (r && alive) {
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
  const [session, setSession] = useState<QuickSession>(EMPTY_SESSION);
  const { taking, error } = useTake(setSession);

  const rows = useMemo(() => quickRows(t, session, queue.items), [t, session, queue.items]);
  const phase = quickPhase(session, queue.items, taking, error);
  const heading = quickHeading(t, session, phase, rows, error);
  const buttons = quickButtons(phase, session, rows);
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
  const run: Record<QuickButton, () => void> = {
    cancel,
    reveal,
    toList: () => void api.quickToConvertList(session.listed),
    openApp: () => void api.quickOpenMain(),
    close,
    ok: close,
  };
  const label: Record<QuickButton, string> = {
    cancel: w.cancel,
    reveal: w.reveal,
    toList: w.toList,
    openApp: w.openApp,
    close: w.close,
    ok: w.ok,
  };
  const main = buttons[buttons.length - 1];

  // Return or Escape closes it once nothing runs (a dialog's habit).
  useEffect(() => {
    if (phase === "running" || phase === "starting") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || (e.key === "Enter" && main === "ok")) void api.closeQuickWindow();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase, main]);

  return (
    <div className={`qw ${phase}`}>
      <header className="qw-head">
        <span className="qw-mark" aria-hidden="true">
          {phase === "finished" && !rows.some((r) => r.tone === "bad") ? <CheckIcon /> : phase === "failed" || phase === "noPreset" ? <WarningIcon /> : null}
        </span>
        <div>
          <h1>{heading.title}</h1>
          {heading.sub && <p>{heading.sub}</p>}
        </div>
      </header>
      <div className="qw-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${phase === "starting" ? 0 : percent}%` }} />
      </div>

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
          <button key={b} type="button" className={`ed-btn${b === main && b !== "cancel" ? " primary" : ""}`} onClick={run[b]} autoFocus={b === main && phase === "finished"}>
            {label[b]}
          </button>
        ))}
      </footer>
    </div>
  );
}
