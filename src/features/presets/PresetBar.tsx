// 설정 프리셋 at the top of the editor's 내보내기 tab and of the 일괄 변환 settings: pick a saved
// set (it replaces the choices at once), save the choices on screen under a name (over one of
// that name), rename or delete the one on screen. Saved by Rust in settings.json (presets.rs).
// On the 일괄 변환 screen (`starrable`) a ★ makes the preset on screen the 대표 프리셋: what
// 우클릭 → GodseonClip으로 변환 in Explorer · Finder converts with (quick.rs).

import { useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import { checkName, cleanName, matching, optionLabel, quickNote, starButton } from "./presetView";
import type { Presets } from "./usePresets";
import "./presets.css";

type Editing = { mode: "save"; name: string } | { mode: "rename"; from: string; name: string } | { mode: "delete"; name: string } | null;

interface Props<T> {
  /** The select's id (its label points at it). */
  id: string;
  presets: Presets<T>;
  /** The choices on screen, as a preset. */
  current: T;
  same: (a: T, b: T) => boolean;
  onApply: (settings: T) => void;
  /** Shows the ★ (대표 프리셋) — the 일괄 변환 presets. */
  starrable?: boolean;
}

export function PresetBar<T>({ id, presets, current, same, onApply, starrable = false }: Props<T>) {
  const t = useT();
  const w = t.presets;
  const list = presets.list ?? [];
  const shown = matching(list, current, same);
  const star = starButton(shown, presets.quick);
  const note = starrable && presets.list !== null ? quickNote(t, list.length, presets.quick) : null;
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
    if (editing.mode === "save") done(await presets.save(name, current));
    else if (editing.mode === "rename") done(await presets.rename(editing.from, name));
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
            if (p) {
              setEditing(null);
              onApply(p.settings);
            }
          }}
        >
          {shown === null && <option value="">{list.length === 0 ? w.none : w.custom}</option>}
          {list.map((p) => (
            <option key={p.name} value={p.name}>
              {starrable ? optionLabel(t, p.name, presets.quick) : p.name}
            </option>
          ))}
        </select>
        {starrable && (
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
        )}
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
            // The bar was opened to type a name.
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
