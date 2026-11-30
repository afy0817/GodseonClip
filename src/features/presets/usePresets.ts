import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ConvertPreset, type ExportPreset, type Msg, type Named, type PresetKind, type PresetList, toMsg } from "../../lib/ipc";

type SettingsOf<K extends PresetKind> = K extends "export" ? ExportPreset : ConvertPreset;

export interface Presets<T> {
  /** This kind's presets in the order saved; null until read. */
  list: Named<T>[] | null;
  /** The 대표 프리셋 (★, 일괄 변환 presets only): what 우클릭 → GodseonClip으로 변환 uses; null: none. */
  quick: string | null;
  /** A save · rename · delete is on its way. */
  busy: boolean;
  /** Why the last one (or the reading) failed. */
  error: Msg | null;
  clearError: () => void;
  /** Each resolves true once Rust saved the change. */
  save: (name: string, settings: T) => Promise<boolean>;
  rename: (from: string, to: string) => Promise<boolean>;
  remove: (name: string) => Promise<boolean>;
  /** Makes preset `name` the 대표 (null: none). */
  setQuick: (name: string | null) => Promise<boolean>;
}

/** 설정 프리셋 of one kind, read from Rust once and kept as each change replies. */
export function usePresets<K extends PresetKind>(kind: K): Presets<SettingsOf<K>> {
  type T = SettingsOf<K>;
  const [list, setList] = useState<Named<T>[] | null>(null);
  const [quick, setQuickName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const alive = useRef(true);
  const of = useCallback((l: PresetList) => (kind === "export" ? l.export : l.convert) as Named<T>[], [kind]);
  const take = useCallback(
    (l: PresetList) => {
      setList(of(l));
      setQuickName(kind === "convert" ? l.quickConvert : null);
    },
    [kind, of],
  );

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
    return () => {
      alive.current = false;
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
    save: useCallback(
      (name: string, settings: T) =>
        run(() => (kind === "export" ? api.saveExportPreset(name, settings as ExportPreset) : api.saveConvertPreset(name, settings as ConvertPreset))),
      [kind, run],
    ),
    rename: useCallback((from: string, to: string) => run(() => api.renamePreset(kind, from, to)), [kind, run]),
    remove: useCallback((name: string) => run(() => api.deletePreset(kind, name)), [kind, run]),
    setQuick: useCallback((name: string | null) => run(() => api.setQuickPreset(name)), [run]),
  };
}
