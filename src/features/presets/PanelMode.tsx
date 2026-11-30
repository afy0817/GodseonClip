// 간편 · 고급 (2026-11-30): the switch in the title bar of the editor's 내보내기 tab and of the 일괄
// 변환 settings, the mode remembered in settings.json (settings.rs `PanelModes`), and the 목적 cards
// 간편 shows (targets.ts).

import { useCallback, useEffect, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { api, type PanelMode, type PresetKind } from "../../lib/ipc";
import type { TargetId } from "./targets";
import "./presets.css";

/** The mode of one screen: as last picked (간편 the first time); picking saves it for the next start. */
export function usePanelMode(screen: PresetKind): [PanelMode, (mode: PanelMode) => void] {
  const [mode, setMode] = useState<PanelMode>("simple");
  useEffect(() => {
    let alive = true;
    api
      .panelModes()
      .then((m) => alive && setMode(m[screen]))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [screen]);
  const change = useCallback(
    (next: PanelMode) => {
      setMode(next);
      // Not saved (no config folder): it holds for this run.
      void api.setPanelMode(screen, next).catch(() => {});
    },
    [screen],
  );
  return [mode, change];
}

export function PanelModeSwitch({ mode, onMode }: { mode: PanelMode; onMode: (mode: PanelMode) => void }) {
  const t = useT();
  const w = t.panelMode;
  return (
    <div className="pm-switch" role="group" aria-label={w.label}>
      <button type="button" aria-pressed={mode === "simple"} title={w.simpleTitle} onClick={() => onMode("simple")}>
        {w.simple}
      </button>
      <button type="button" aria-pressed={mode === "advanced"} title={w.advancedTitle} onClick={() => onMode("advanced")}>
        {w.advanced}
      </button>
    </div>
  );
}

interface CardsProps {
  ids: TargetId[];
  /** The card the settings are; null: set in 고급 to something else. */
  current: TargetId | null;
  /** Why a card cannot be picked now (null: it can). */
  block: (id: TargetId) => string | null;
  onPick: (id: TargetId) => void;
}

/** 간편: what the result is for, two cards a row; the picked card's longer line under them. */
export function TargetCards({ ids, current, block, onPick }: CardsProps) {
  const t = useT();
  const w = t.targets;
  const why = current ? block(current) : null;
  return (
    <div className="ed-group" role="group" aria-label={w.title}>
      <span className="ed-label">{w.title}</span>
      <div className="pm-cards">
        {ids.map((id) => {
          const blocked = block(id);
          return (
            <button key={id} type="button" aria-pressed={current === id} disabled={blocked !== null} title={blocked ?? w[id].detail} onClick={() => onPick(id)}>
              <b>{w[id].title}</b>
              <span>{w[id].spec}</span>
            </button>
          );
        })}
      </div>
      <span className={why ? "ed-help pr-problem" : "ed-help"}>{why ?? (current ? w[current].detail : w.custom)}</span>
    </div>
  );
}
