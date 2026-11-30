import { useCallback, useEffect, useRef, useState } from "react";
import { api, type EstimateEntry, type ExportRequest, onEstimateChanged, onEstimatePaused, toMsg } from "../../lib/ipc";
import type { ExportEstimate } from "./exportSize";

/** The settings and the edit must stay put this long before the test is asked for again (an edit drags). */
const SETTLE_MS = 800;

/**
 * 예상 크기 of the editor's 정밀 내보내기 (the panel's foot): `req` — or null (무손실, another screen,
 * an edit that cannot be exported yet), which stops the editor's test at once — is asked for once it
 * stays put; Rust tries it before the 일괄 변환 files and sends the progress and the result as
 * events (estimate.rs). Events of another request (another key) are left out. One request at a time
 * — the first one may wait seconds for the encoder test — so Rust always ends with the last one.
 */
export function useExportEstimate(req: ExportRequest | null): ExportEstimate {
  const [entry, setEntry] = useState<EstimateEntry | null>(null);
  const [paused, setPaused] = useState(false);
  // The request (as JSON) whose reply `entry` holds.
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const key = req ? JSON.stringify(req) : null;
  const latest = useRef(req);
  latest.current = req;

  useEffect(() => {
    let alive = true;
    let unlisten: Array<() => void> = [];
    Promise.all([
      onEstimateChanged((e) => setEntry((cur) => (cur && cur.path === e.path && cur.key === e.key ? e : cur))),
      onEstimatePaused(setPaused),
    ]).then((fns) => {
      if (alive) unlisten = fns;
      else fns.forEach((f) => f());
    });
    return () => {
      alive = false;
      unlisten.forEach((f) => f());
    };
  }, []);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const inFlight = useRef(false);
  const next = useRef<{ req: ExportRequest | null; key: string | null } | null>(null);
  // What Rust was asked for last (null: nothing, or the stop).
  const asked = useRef<string | null>(null);
  const send = useCallback((r: ExportRequest | null, k: string | null) => {
    if (inFlight.current) {
      next.current = { req: r, key: k };
      return;
    }
    inFlight.current = true;
    asked.current = k;
    api
      .estimateExport(r)
      .then((snap) => {
        if (!alive.current || next.current) return;
        setEntry(snap.entries[0] ?? null);
        setPaused(snap.paused);
        setAppliedKey(k);
      })
      .catch((e) => {
        if (!alive.current || next.current || !r) return;
        // Not planned (FFmpeg gone, the file not opened): said like a failed test.
        setEntry({ path: r.path, key: "", state: "failed", error: toMsg(e) });
        setAppliedKey(k);
      })
      .finally(() => {
        inFlight.current = false;
        const queued = next.current;
        next.current = null;
        if (queued && alive.current) send(queued.req, queued.key);
      });
  }, []);

  useEffect(() => {
    if (key === null) {
      // Stop at once; nothing to stop when nothing was asked.
      if (asked.current !== null) send(null, null);
      setEntry(null);
      setAppliedKey(null);
      return;
    }
    const timer = setTimeout(() => send(latest.current, key), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [key, send]);

  // Leaving the editor for good: its test stops.
  useEffect(
    () => () => {
      if (asked.current !== null) void api.estimateExport(null).catch(() => {});
    },
    [],
  );

  return { entry: key === null ? null : entry, paused, stale: key !== null && appliedKey !== key };
}
