// Unified header live activity pill & floating notification popover: shows running progress, waiting
// items, and recently finished jobs (reveal in folder / cancel). One shared document listener in
// NotifyProvider avoids hidden mounted screens dismissing clicks inside the visible popover.

import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import type { QueueItem } from "../../lib/ipc";
import { type QueueState, useNow } from "../../lib/useQueue";
import { CheckIcon, StopIcon, WarningIcon } from "../editor/icons";
import { baseName, finishedLine, runningStats, waitingLine } from "../queue/queueView";
import { isOutsideContainers, lastFinishedOrder, notifyGroups, overallPercent, unseenOf } from "./notifyView";
import "./notify.css";

/** Waiting items listed at most (the rest: a count). */
const WAITING_LIMIT = 3;

interface NotifyState {
  queue: QueueState;
  openQueue: () => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The last `finishedOrder` the user has seen (the panel was open). */
  seenOrder: number;
  register: (el: HTMLDivElement) => () => void;
}

const NotifyContext = createContext<NotifyState | null>(null);

/** One per app (App.tsx): every screen's header shares what has been seen and whether it is open. */
export function NotifyProvider({ queue, openQueue, children }: { queue: QueueState; openQueue: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [seenOrder, setSeenOrder] = useState(0);
  const containers = useRef<Set<HTMLDivElement>>(new Set());
  const register = useCallback((el: HTMLDivElement) => {
    containers.current.add(el);
    return () => {
      containers.current.delete(el);
    };
  }, []);
  const last = lastFinishedOrder(queue.items);
  // While the panel is open, what finishes is seen.
  useEffect(() => {
    if (open) setSeenOrder((s) => Math.max(s, last));
  }, [open, last]);
  // One document listener for all mounted screens so hidden screens never treat clicks inside the
  // visible panel as outside clicks and unmount buttons before `click` fires.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (isOutsideContainers(containers.current, e.target as Node | null)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const value: NotifyState = { queue, openQueue, open, setOpen, seenOrder, register };
  return <NotifyContext.Provider value={value}>{children}</NotifyContext.Provider>;
}

/** Opens the notification popover after queuing an export so progress and cancel stay visible. */
export function useOpenNotify(): () => void {
  const setOpen = useContext(NotifyContext)?.setOpen;
  return useCallback(() => setOpen?.(true), [setOpen]);
}

/** Live Activity Pill placed on the right end of the workspace header. */
export function NotifyButton({ active = true }: { active?: boolean }) {
  const s = useContext(NotifyContext);
  const t = useT();
  const w = t.notify;
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => s?.setOpen(false), [s]);
  const register = s?.register;

  useEffect(() => {
    const el = ref.current;
    if (!el || !register) return;
    return register(el);
  }, [register]);

  if (!s) return null;
  const { items } = s.queue;
  const g = notifyGroups(items);
  const unseen = unseenOf(items, s.seenOrder);
  const percent = overallPercent(items);
  const running = g.running.length;
  const waiting = g.waiting.length;

  let dotTone = "idle";
  let text = w.idle;
  if (running > 0) {
    dotTone = "running";
    text = w.pillRunning(running, Math.round(percent ?? 0));
  } else if (waiting > 0) {
    dotTone = "running";
    text = w.pillWaiting(waiting);
  } else if (unseen.count > 0) {
    dotTone = unseen.failed ? "bad" : "ok";
    text = unseen.failed ? w.pillFailed(unseen.count) : w.pillDone(unseen.count);
  }

  return (
    <div className="ed-notify" ref={ref}>
      <button
        type="button"
        className="ed-activity-pill"
        aria-label={w.label(running + waiting, unseen.count)}
        aria-expanded={active && s.open}
        aria-haspopup="dialog"
        title={w.title}
        onClick={() => s.setOpen(!s.open)}
      >
        <span className={`ed-activity-dot ${dotTone}`} aria-hidden="true" />
        <span className="ed-activity-text tnum">{text}</span>
        {running > 0 && waiting > 0 && (
          <span className="ed-activity-extra tnum" aria-hidden="true">
            +{waiting}
          </span>
        )}
        {percent !== null && <span className="ed-activity-bar" style={{ width: `${percent}%` }} aria-hidden="true" />}
      </button>
      {active && s.open && <NotifyPanel items={items} queue={s.queue} onOpenQueue={() => (close(), s.openQueue())} />}
    </div>
  );
}

function NotifyPanel({ items, queue, onOpenQueue }: { items: QueueItem[]; queue: QueueState; onOpenQueue: () => void }) {
  const t = useT();
  const w = t.notify;
  const g = notifyGroups(items);
  const now = useNow(g.running.length > 0);
  const empty = g.running.length + g.waiting.length + g.recent.length === 0;
  return (
    <div className="nt-panel" role="dialog" aria-label={w.title}>
      <div className="nt-head">
        <b>{w.title}</b>
        <button type="button" className="link small" onClick={onOpenQueue}>
          {t.exportPanel.seeQueue}
        </button>
      </div>
      <div className="nt-body">
        {empty && <p className="nt-empty">{w.empty}</p>}

        {g.running.length > 0 && (
          <div className="nt-sec">
            <div className="nt-group">{w.running}</div>
            {g.running.map((item) => {
              const percent = item.progress?.percent ?? 0;
              return (
                <div key={item.id} className="nt-item running">
                  <Names item={item} />
                  <div
                    className="q-bar"
                    role="progressbar"
                    aria-label={t.queue.progressLabel(item.info.sourceName)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(percent)}
                  >
                    <div style={{ width: `${percent}%` }} />
                  </div>
                  <div className="nt-row">
                    <span className="nt-stats mono">
                      {item.canceling ? t.convert.row.canceling : runningStats(t, item, now).map((st) => <span key={st}>{st}</span>)}
                    </span>
                    <button type="button" className="ed-btn danger sm" disabled={item.canceling} onClick={() => queue.actions.cancel(item.id)}>
                      {t.exportPanel.cancel}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {g.waiting.length > 0 && (
          <>
            {g.running.length > 0 && <hr className="insp-divider" />}
            <div className="nt-sec">
              <div className="nt-group">{w.waiting(g.waiting.length)}</div>
              {g.waiting.slice(0, WAITING_LIMIT).map((item) => (
                <div key={item.id} className="nt-item">
                  <Names item={item} />
                  <span className="nt-desc">{waitingLine(t, item)}</span>
                </div>
              ))}
              {g.waiting.length > WAITING_LIMIT && <p className="nt-more">{w.more(g.waiting.length - WAITING_LIMIT)}</p>}
            </div>
          </>
        )}

        {g.recent.length > 0 && (
          <>
            {(g.running.length > 0 || g.waiting.length > 0) && <hr className="insp-divider" />}
            <div className="nt-sec">
              <div className="nt-group">{w.recent}</div>
              {g.recent.map((item) => (
                <div key={item.id} className={`nt-item finished ${item.state}`}>
                  <div className="nt-row">
                    <span
                      className="nt-state"
                      aria-label={item.state === "done" ? t.convert.row.done : item.state === "failed" ? t.convert.row.failed : t.convert.row.canceled}
                    >
                      {item.state === "done" ? <CheckIcon /> : item.state === "failed" ? <WarningIcon /> : <StopIcon />}
                    </span>
                    <Names item={item} />
                    {item.state === "done" && (
                      <button type="button" className="ed-btn sm" onClick={() => void revealItemInDir(item.output)}>
                        {t.exportPanel.reveal}
                      </button>
                    )}
                  </div>
                  <span className="nt-desc">{finishedLine(t, item)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Names({ item }: { item: QueueItem }) {
  return (
    <div className="nt-names">
      <b title={item.info.source}>{item.info.sourceName}</b>
      <span className="q-arrow">→</span>
      <span className="mono" title={item.output}>
        {baseName(item.output)}
      </span>
    </div>
  );
}
