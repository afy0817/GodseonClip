// Shared 설정 프리셋 bar at the top of the editor's 내보내기 tab and the 일괄 변환 settings:
// pick a saved preset, star (★) any preset as the 대표 프리셋 for 우클릭 / 다음으로 열기 instant
// conversion, save (or overwrite), rename, or delete. Saved by Rust in settings.json (presets.rs).

import { useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import type { Preset } from "../../lib/ipc";
import { checkName, cleanName, optionLabel, quickNote, starButton } from "./presetView";
import type { Presets } from "./usePresets";
import "./presets.css";

type Editing = { mode: "save"; name: string } | { mode: "rename"; from: string; name: string } | { mode: "delete"; name: string } | null;

interface Props {
  /** The select's id (its label points at it). */
  id: string;
  presets: Presets;
  /** The saved preset matching the choices currently on screen; null: 직접 설정. */
  shown: string | null;
  /** Builds the Preset to save under `targetName` (receives existing preset when overwriting). */
  buildPreset: (existing: Preset | null) => Preset;
  onApply: (settings: Preset) => void;
  /** Optional filter: presets returning false are shown disabled as editor-only (on 일괄 변환). */
  canApply?: (settings: Preset) => boolean;
}

export function PresetBar({ id, presets, shown, buildPreset, onApply, canApply }: Props) {
  const t = useT();
  const w = t.presets;
  const list = presets.list ?? [];
  const star = starButton(shown, presets.quick);
  const note = presets.list !== null ? quickNote(t, list.length, presets.quick) : null;
  const [editing, setEditing] = useState<Editing>(null);
  const start = (e: Editing) => {
    presets.clearError();
    setEditing(e);
  };
  const done = (ok: boolean) => ok && setEditing(null);

  const typed = editing && editing.mode !== "delete" ? editing.name : "";
  const check = editing && editing.mode !== "delete" ? checkName(t, list, typed, editing.mode === "rename" ? editing.from : null) : null;
  const submit = async () => {
    if (!editing || !check || check.problem) return;
    const name = cleanName(typed);
    if (editing.mode === "save") {
      const existing = list.find((p) => p.name === name)?.settings ?? null;
      done(await presets.save(name, buildPreset(existing)));
    } else if (editing.mode === "rename") {
      done(await presets.rename(editing.from, name));
    }
  };

  return (
    <div className="ed-group pr" role="group" aria-label={w.title}>
      <label className="ed-label" htmlFor={id}>
        {w.title}
      </label>
      <div className="pr-row">
        <select
          id={id}
          className="pr-select"
          value={shown ?? ""}
          disabled={list.length === 0 || presets.busy}
          onChange={(e) => {
            const p = list.find((x) => x.name === e.target.value);
            if (p && (!canApply || canApply(p.settings))) {
              setEditing(null);
              onApply(p.settings);
            }
          }}
        >
          {shown === null && <option value="">{list.length === 0 ? w.none : w.custom}</option>}
          {list.map((p) => {
            const editorOnly = canApply ? !canApply(p.settings) : false;
            return (
              <option key={p.name} value={p.name} disabled={editorOnly}>
                {optionLabel(t, p.name, presets.quick, editorOnly)}
              </option>
            );
          })}
        </select>
        <button
          type="button"
          className={`ed-btn pr-star${star.pressed ? " on" : ""}`}
          aria-pressed={star.pressed}
          aria-label={star.pressed ? t.quick.unstar : t.quick.star}
          title={star.pressed ? t.quick.unstar : t.quick.star}
          disabled={star.disabled || presets.busy}
          onClick={() => {
            presets.clearError();
            void presets.setQuick(star.next);
          }}
        >
          {star.pressed ? "★" : "☆"}
        </button>
        <button
          type="button"
          className="ed-btn"
          aria-expanded={editing?.mode === "save"}
          disabled={presets.busy || presets.list === null}
          onClick={() => (editing?.mode === "save" ? setEditing(null) : start({ mode: "save", name: shown ?? "" }))}
        >
          {w.save}
        </button>
      </div>

      {editing === null && shown !== null && (
        <div className="pr-links">
          <button type="button" className="link small" onClick={() => start({ mode: "rename", from: shown, name: shown })}>
            {w.rename}
          </button>
          <button type="button" className="link small" onClick={() => start({ mode: "delete", name: shown })}>
            {w.delete}
          </button>
        </div>
      )}
      {editing === null && list.length === 0 && presets.list !== null && <span className="ed-help">{w.emptyHelp}</span>}
      {editing === null && note && <span className="ed-help pr-quick">{note}</span>}

      {editing && editing.mode !== "delete" && check && (
        <form
          className="pr-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            className="ed-input pr-input"
            autoFocus
            value={editing.name}
            maxLength={MAX_TYPED}
            aria-label={w.name}
            placeholder={w.name}
            aria-invalid={check.problem !== null && typed.trim() !== "" ? true : undefined}
            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setEditing(null);
              }
            }}
          />
          <button type="submit" className="ed-btn primary" disabled={check.problem !== null || presets.busy}>
            {editing.mode === "rename" ? w.renameDo : check.overwrites ? w.overwrite : w.saveDo}
          </button>
          <button type="button" className="ed-btn" onClick={() => setEditing(null)}>
            {w.cancel}
          </button>
        </form>
      )}
      {check?.problem && typed.trim() !== "" && <span className="ed-help pr-problem">{check.problem}</span>}
      {check?.overwrites && <span className="ed-help">{w.overwriteNote(cleanName(typed))}</span>}

      {editing?.mode === "delete" && (
        <div className="pr-ask" role="alert">
          <span>{w.deleteAsk(editing.name)}</span>
          <button type="button" className="ed-btn danger" disabled={presets.busy} onClick={async () => done(await presets.remove(editing.name))}>
            {w.deleteDo}
          </button>
          <button type="button" className="ed-btn" onClick={() => setEditing(null)}>
            {w.cancel}
          </button>
        </div>
      )}
      {presets.error && <p className="error small">{say(t, presets.error)}</p>}
    </div>
  );
}

/** A little over the name's limit, so typing past it shows why rather than stopping. */
const MAX_TYPED = 60;
