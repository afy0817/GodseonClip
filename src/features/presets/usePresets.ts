import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Msg, type Named, onPresetsChanged, type Preset, type PresetList, toMsg } from "../../lib/ipc";

export interface Presets {
  /** Shared presets in the order saved; null until read. */
  list: Named<Preset>[] | null;
  /** The 대표 프리셋 (★): what 우클릭 · 다음으로 열기 즉시 변환 defaults to; null: none. */
  quick: string | null;
  /** A save · rename · delete · star is on its way. */
  busy: boolean;
  /** Why the last change (or the reading) failed. */
  error: Msg | null;
  clearError: () => void;
  /** Each resolves true once Rust saved the change. */
  save: (name: string, settings: Preset) => Promise<boolean>;
  rename: (from: string, to: string) => Promise<boolean>;
  remove: (name: string) => Promise<boolean>;
  /** Makes preset `name` the 대표 (null: none). */
  setQuick: (name: string | null) => Promise<boolean>;
}

/** Shared 설정 프리셋 list, read from Rust once and synced across screens/windows via `presets-changed`. */
export function usePresets(): Presets {
  const [list, setList] = useState<Named<Preset>[] | null>(null);
  const [quick, setQuickName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const alive = useRef(true);

  const take = useCallback((l: PresetList) => {
    setList(l.presets);
    setQuickName(l.quickConvert);
  }, []);

  useEffect(() => {
    alive.current = true;
    api
      .presets()
      .then((l) => alive.current && take(l))
      .catch((e) => {
        if (!alive.current) return;
        setList([]);
        setError(toMsg(e));
      });
    const unlisten = onPresetsChanged((l) => {
      if (alive.current) take(l);
    });
    return () => {
      alive.current = false;
      void unlisten.then((f) => f());
    };
  }, [take]);

  const run = useCallback(
    async (change: () => Promise<PresetList>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        const l = await change();
        if (alive.current) take(l);
        return true;
      } catch (e) {
        if (alive.current) setError(toMsg(e));
        return false;
      } finally {
        if (alive.current) setBusy(false);
      }
    },
    [take],
  );

  return {
    list,
    quick,
    busy,
    error,
    clearError: useCallback(() => setError(null), []),
    save: useCallback((name: string, settings: Preset) => run(() => api.savePreset(name, settings)), [run]),
    rename: useCallback((from: string, to: string) => run(() => api.renamePreset(from, to)), [run]),
    remove: useCallback((name: string) => run(() => api.deletePreset(name)), [run]),
    setQuick: useCallback((name: string | null) => run(() => api.setQuickPreset(name)), [run]),
  };
}
