// App shell: 64px left workspace rail (single primary entry point) + four mounted workspaces
// (Editor, Batch Convert, Queue, Settings with embedded Diagnostics & About). The window starts
// hidden and shows once rendered (`mainUiReady`).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppRail, type WorkspaceView } from "./components/AppRail";
import { ConvertScreen } from "./features/convert/ConvertScreen";
import { EditorScreen } from "./features/editor/EditorScreen";
import type { EditorMode } from "./features/editor/exportOptions";
import { NotifyProvider } from "./features/notify/Notify";
import { QueueScreen } from "./features/queue/QueueScreen";
import { activeCount } from "./features/queue/queueView";
import { useQuickList, useQuickOpen } from "./features/quick/useQuickList";
import { SetupScreen } from "./features/setup/SetupScreen";
import type { FfmpegActions } from "./features/setup/setupView";
import { UpdateProvider } from "./features/update/Update";
import { api, toMsg, type LocateResult, type PlatformInfo } from "./lib/ipc";
import { useQueue } from "./lib/useQueue";

export default function App() {
  const [view, setView] = useState<WorkspaceView>("editor");
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [locate, setLocate] = useState<LocateResult | null>(null);
  const [locating, setLocating] = useState(true);
  // Trim / Cut mode stays inside the Editor workspace (switched from the Range inspector tab).
  const [mode, setMode] = useState<EditorMode>("trim");
  const queue = useQueue();
  const openQueue = useCallback(() => setView("queue"), []);
  const openSettings = useCallback(() => setView("setup"), []);
  // Files handed from Open With / right-click Open.
  const [incoming, setIncoming] = useState<{ id: number; path: string } | null>(null);
  const [incomingBatch, setIncomingBatch] = useState<{ id: number; paths: string[] } | null>(null);
  useQuickList((paths) => {
    setIncomingBatch((prev) => ({ id: (prev?.id ?? 0) + 1, paths }));
    setView("convert");
  });
  useQuickOpen((path) => {
    setIncoming((prev) => ({ id: (prev?.id ?? 0) + 1, path }));
    setView("editor");
  });
  const started = useRef(false);

  const run = useCallback(async (request: () => Promise<LocateResult>) => {
    setLocating(true);
    let usable = false;
    try {
      const r = await request();
      usable = !!r.info?.meetsMinimum;
      setLocate(r);
    } catch (e) {
      setLocate((prev) => ({
        found: false,
        info: null,
        searched: [],
        problem: toMsg(e),
        minVersion: "6.0",
        savedPath: prev?.savedPath ?? null,
        notices: [],
      }));
    } finally {
      setLocating(false);
      // No usable FFmpeg at start: open Settings (FFmpeg install guide / manual path).
      if (!started.current) {
        started.current = true;
        if (!usable) setView((v) => (v === "editor" ? "setup" : v));
      }
    }
  }, []);

  const ffmpegActions = useMemo<FfmpegActions>(
    () => ({
      locate: () => void run(api.locateFfmpeg),
      choose: (path) => void run(() => api.chooseFfmpegPath(path)),
      forget: () => void run(api.forgetFfmpegPath),
    }),
    [run],
  );

  // Rendered: show the hidden window (unless started only for the quick window).
  useEffect(() => {
    void api.mainUiReady().catch(() => {});
  }, []);

  useEffect(() => {
    api.platformInfo().then(setPlatform).catch(() => setPlatform(null));
    ffmpegActions.locate();
  }, [ffmpegActions]);

  const ffmpeg = {
    ready: !!locate?.info?.meetsMinimum,
    locating,
    problem: locate?.problem ?? null,
    notices: locate?.notices ?? [],
    path: locate?.info?.ffmpegPath ?? null,
  };
  const queueCount = activeCount(queue.items);

  return (
    <UpdateProvider>
      <NotifyProvider queue={queue} openQueue={openQueue}>
        <div className="app-viewport">
          <div className="app-shell">
            <AppRail view={view} queueCount={queueCount} onView={setView} />
            <div className="app-workspace-host">
              <div className="app-workspace-slot" hidden={view !== "editor"}>
                <EditorScreen
                  active={view === "editor"}
                  ffmpeg={{ ...ffmpeg, info: ffmpeg.ready ? (locate?.info ?? null) : null }}
                  mode={mode}
                  onMode={setMode}
                  incoming={incoming}
                  queue={queue}
                  onOpenSettings={openSettings}
                />
              </div>
              <div className="app-workspace-slot" hidden={view !== "convert"}>
                <ConvertScreen
                  active={view === "convert"}
                  ffmpeg={{ ...ffmpeg, info: ffmpeg.ready ? (locate?.info ?? null) : null }}
                  queue={queue}
                  incoming={incomingBatch}
                  onOpenQueue={openQueue}
                  onOpenSettings={openSettings}
                />
              </div>
              <div className="app-workspace-slot" hidden={view !== "queue"}>
                <QueueScreen active={view === "queue"} queue={queue} />
              </div>
              <div className="app-workspace-slot" hidden={view !== "setup"}>
                <SetupScreen
                  active={view === "setup"}
                  platform={platform}
                  locate={locate}
                  locating={locating}
                  ffmpegActions={ffmpegActions}
                  onOpenEditor={() => setView("editor")}
                />
              </div>
            </div>
          </div>
        </div>
      </NotifyProvider>
    </UpdateProvider>
  );
}
