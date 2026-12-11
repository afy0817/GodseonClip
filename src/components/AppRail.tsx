// Single primary workspace navigation: 64px left rail with icons and short labels (no decorative top logo).

import { LayersIcon, QueueClockIcon, ScissorsIcon, SlidersIcon } from "../features/editor/icons";
import { usePendingUpdate } from "../features/update/Update";
import { useT } from "../lib/i18n/I18n";

export type WorkspaceView = "editor" | "convert" | "queue" | "setup";

interface Props {
  view: WorkspaceView;
  queueCount: number;
  onView: (v: WorkspaceView) => void;
}

export function AppRail({ view, queueCount, onView }: Props) {
  const t = useT();
  const r = t.rail;
  const update = usePendingUpdate();

  return (
    <nav className="app-rail" aria-label={r.nav}>
      <button
        type="button"
        className="app-rail-btn"
        aria-current={view === "editor" ? "page" : undefined}
        title={r.editor}
        onClick={() => onView("editor")}
      >
        <ScissorsIcon />
        <span className="app-rail-lbl">{r.editor}</span>
      </button>

      <button
        type="button"
        className="app-rail-btn"
        aria-current={view === "convert" ? "page" : undefined}
        title={t.topBar.convertTitle}
        onClick={() => onView("convert")}
      >
        <LayersIcon />
        <span className="app-rail-lbl">{r.convert}</span>
      </button>

      <button
        type="button"
        className="app-rail-btn"
        aria-current={view === "queue" ? "page" : undefined}
        aria-label={queueCount > 0 ? t.topBar.queueLabel(queueCount) : t.topBar.queue}
        title={t.topBar.queueTitle}
        onClick={() => onView("queue")}
      >
        <QueueClockIcon />
        <span className="app-rail-lbl">{r.queue}</span>
        {queueCount > 0 && (
          <span className="app-rail-badge" aria-hidden="true">
            {queueCount}
          </span>
        )}
      </button>

      <div className="app-rail-spacer" />

      <button
        type="button"
        className="app-rail-btn"
        aria-current={view === "setup" ? "page" : undefined}
        aria-label={update ? `${r.settings} · ${t.update.settingsDot}` : r.settings}
        title={update ? `${t.topBar.settingsTitle} · ${t.update.settingsDot}` : t.topBar.settingsTitle}
        onClick={() => onView("setup")}
      >
        <SlidersIcon />
        <span className="app-rail-lbl">{r.settings}</span>
        {update && <span className="app-rail-dot" aria-hidden="true" />}
      </button>
    </nav>
  );
}
