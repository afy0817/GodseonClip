// Trim section inside the inspector's 구간 tab: IN / OUT time inputs, result length, and lossless/precise notes.

import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { formatTime, parseTime } from "../../lib/time";
import { InfoIcon } from "./icons";
import type { LosslessPreview } from "./trim";

interface Props {
  enabled: boolean;
  duration: number;
  start: number;
  end: number;
  onStart: (t: number) => void;
  onEnd: (t: number) => void;
  lossless: LosslessPreview | null;
  problem: string | null;
  precise: boolean;
  bFrames: boolean;
  onPrecise: (() => void) | null;
}

export function TrimSection({ enabled, duration, start, end, onStart, onEnd, lossless, problem, precise, bFrames, onPrecise }: Props) {
  const t = useT();
  const w = t.trim;
  const pulled = !precise && lossless !== null && lossless.snapped !== null && lossless.pulledBy > 0.0005;
  const longEnd = !precise && lossless !== null && bFrames;
  const length = problem ? null : precise ? end - start : (lossless?.length ?? null);

  return (
    <div className="ed-section">
      <p className="ed-acc-sub muted">{w.sub}</p>

      <div className="ed-time-grid">
        <TimeField label={w.start} value={start} max={duration} enabled={enabled} onCommit={onStart} />
        <TimeField label={w.end} value={end} max={duration} enabled={enabled} onCommit={onEnd} />
      </div>

      <div className="ed-result-box">
        <span className="ed-label">{w.length}</span>
        <span className="mono ed-result-val">{enabled && length !== null ? formatTime(length) : "—"}</span>
      </div>

      {problem && <p className="warn-text small">{problem}</p>}

      {enabled && (precise || pulled || longEnd) && <hr className="insp-divider" />}

      {enabled && precise && (
        <div className="ed-note info">
          <InfoIcon />
          <div className="ed-note-body">
            <span>{w.precise}</span>
          </div>
        </div>
      )}

      {enabled && (pulled || longEnd) && lossless && (
        <div className="ed-note">
          <InfoIcon />
          <div className="ed-note-body">
            {pulled &&
              (lossless.exactStart ? (
                <span>
                  {w.editList[0]}
                  <b className="mono">{formatTime(lossless.snapped!)}</b>
                  {w.editList[1]}
                </span>
              ) : (
                <span>
                  {w.pulled[0]}
                  <b className="mono">{formatTime(lossless.snapped!)}</b>
                  {w.pulled[1](lossless.pulledBy.toFixed(3))}
                </span>
              ))}
            {longEnd && <span>{w.bFrames}</span>}
            <button type="button" className="ed-link" disabled={!onPrecise} onClick={onPrecise ?? undefined}>
              {w.toPrecise}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shared editable time field for TrimSection and CutSection. */
export function TimeField({
  label,
  value,
  max,
  enabled,
  nullable = false,
  placeholder,
  onCommit,
}: {
  label: string;
  value: number | null;
  max: number;
  enabled: boolean;
  nullable?: boolean;
  placeholder?: string;
  onCommit: (t: number) => void;
}) {
  const t = useT();
  const formatted = value !== null ? formatTime(value) : "";
  const [draft, setDraft] = useState(formatted);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    setDraft(value !== null ? formatTime(value) : "");
    setBad(false);
  }, [value]);

  const commit = () => {
    if (nullable && draft.trim() === "") {
      setBad(false);
      return;
    }
    const parsed = parseTime(draft);
    if (parsed === null) {
      setBad(true);
      return;
    }
    setBad(false);
    const clamped = Math.max(0, Math.min(max, parsed));
    setDraft(formatTime(clamped));
    if (value === null || Math.abs(clamped - value) > 1e-6) onCommit(clamped);
  };

  return (
    <label className="ed-field">
      <span>{label}</span>
      <input
        type="text"
        className="ed-input mono"
        value={draft}
        placeholder={placeholder}
        disabled={!enabled}
        spellCheck={false}
        inputMode="decimal"
        aria-invalid={bad}
        onChange={(e) => {
          setDraft(e.target.value);
          if (bad) setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") {
            setDraft(formatted);
            setBad(false);
          }
        }}
      />
      {bad && <span className="warn-text small">{t.trim.badTime}</span>}
    </label>
  );
}
