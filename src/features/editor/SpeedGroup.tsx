import { useEffect, useState } from "react";
import type { Messages } from "../../lib/i18n/ko.ts";
import { clampSpeed, MAX_SPEED, MIN_SPEED, speedButtons, speedLabel, speedNote, speedText, speedValue } from "./speed";

interface Props {
  t: Messages;
  speed: number | null;
  onSpeed: (speed: number | null) => void;
  /** Formatted result length after speed (e.g. "00:05.000"); null when not applicable (batch convert). */
  lengthText?: string | null;
  /** Whether the output carries audio adjusted to the same speed. */
  withAudio: boolean;
}

/** Speed selector: 0.5× · 1× · 1.5× · 2× · 4× · Custom (0.25×–8×), shared by editor export and batch convert. */
export function SpeedGroup({ t, speed, onSpeed, lengthText = null, withAudio }: Props) {
  const w = t.exportPanel;
  const [typing, setTyping] = useState(false);
  const b = speedButtons(speed, typing);
  const pick = (v: number) => {
    setTyping(false);
    onSpeed(speedValue(v));
  };
  return (
    <div className="ed-group" role="group" aria-label={w.speed}>
      <span className="ed-label">{w.speed}</span>
      <div className="ed-seg tight">
        {b.presets.map((p) => (
          <button key={p.value} type="button" aria-pressed={p.pressed} onClick={() => pick(p.value)}>
            {speedLabel(p.value)}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={b.customPressed}
          onClick={b.customPressed ? undefined : () => setTyping(true)}
        >
          {w.speedCustom}
        </button>
      </div>
      {b.customPressed && (
        <div className="ed-fx-size">
          <DecimalField
            label={w.speedField}
            value={b.start}
            onCommit={(n) => {
              const next = clampSpeed(n);
              onSpeed(next);
              if (next === null) setTyping(false);
            }}
          />
          <span aria-hidden="true">×</span>
        </div>
      )}
      <span className="ed-help">{speedNote(t, speed, lengthText, withAudio)}</span>
      {b.customPressed && <span className="ed-help">{w.speedRange(MIN_SPEED, MAX_SPEED)}</span>}
    </div>
  );
}

/** A decimal number typed; Enter or leaving the field commits it, Escape restores it. */
function DecimalField({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const formatted = speedText(value);
  const [draft, setDraft] = useState(formatted);
  useEffect(() => setDraft(formatted), [formatted]);
  const commit = () => {
    const n = Number.parseFloat(draft.replace(",", "."));
    if (Number.isFinite(n)) onCommit(n);
    else setDraft(formatted);
  };
  return (
    <label className="ed-fx-field">
      {label}
      <input
        type="text"
        inputMode="decimal"
        spellCheck={false}
        value={draft}
        onChange={(ev) => setDraft(ev.target.value)}
        onBlur={commit}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") commit();
          else if (ev.key === "Escape") setDraft(formatted);
        }}
      />
    </label>
  );
}
