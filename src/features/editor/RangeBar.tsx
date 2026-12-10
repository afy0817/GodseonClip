// Compact start/end time bar placed directly above the timeline.
// Trim mode: start (IN) / end (OUT) fields, result length, and validation or lossless keyframe notes.
// Cut mode: edits the selected removed range's start/end (with delete), or types the next I/O mark
// before adding it, alongside the original/removed/result length summary.

import { useEffect, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import { formatTime, parseTime } from "../../lib/time";
import type { Marks } from "./CutSection";
import { type Range, total } from "./cutList";
import type { EditorMode } from "./exportOptions";
import { CloseIcon, InfoIcon, TrashIcon } from "./icons";
import type { LosslessCutPreview } from "./losslessCut";
import type { LosslessPreview } from "./trim";

interface Props {
  mode: EditorMode;
  enabled: boolean;
  noVideo: boolean;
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
  removed: Range[];
  keep: Range[];
  selected: number | null;
  marks: Marks;
  losslessCut: LosslessCutPreview | null;
  onMarkStart: (t: number | null) => void;
  onMarkEnd: (t: number | null) => void;
  onClearMarks: () => void;
  onEditCut: (index: number, edge: "start" | "end", t: number) => void;
  onDeleteCut: (index: number) => void;
}

export function RangeBar(props: Props) {
  const { mode, enabled, noVideo, duration, start, end, onStart, onEnd, lossless, problem, precise, bFrames, onPrecise } = props;
  const { removed, keep, selected, marks, losslessCut, onMarkStart, onMarkEnd, onClearMarks, onEditCut, onDeleteCut } = props;
  const t = useT();
  const trimW = t.trim;
  const cutW = t.cut;
  const [badTime, setBadTime] = useState(false);

  useEffect(() => {
    setBadTime(false);
  }, [mode, start, end, selected, marks.start, marks.end]);

  if (mode === "cut") {
    const cutEnabled = enabled && !noVideo;
    const sel = selected !== null ? removed[selected] : undefined;
    const copied = losslessCut && removed.length > 0 && losslessCut.pieces.length > 0 ? losslessCut : null;
    const kept = copied ? copied.length : total(keep);
    const removedSec = Math.max(0, duration - kept);
    const marked = marks.start !== null || marks.end !== null;
    const removesAll = cutEnabled && removed.length > 0 && keep.length === 0;
    return (
      <div className="ed-range-bar" role="region" aria-label={cutW.title}>
        <div className="ed-range-row">
          <div className="ed-range-inputs">
            {sel && selected !== null ? (
              <>
                <span className="ed-cut-no">#{selected + 1}</span>
                <RangeTimeInput
                  label={t.masks.start}
                  value={sel.start}
                  max={duration}
                  enabled={cutEnabled}
                  onCommit={(v) => v !== null && onEditCut(selected, "start", v)}
                  onBadChange={setBadTime}
                />
                <span className="ed-range-arrow" aria-hidden="true">
                  →
                </span>
                <RangeTimeInput
                  label={t.masks.end}
                  value={sel.end}
                  max={duration}
                  enabled={cutEnabled}
                  onCommit={(v) => v !== null && onEditCut(selected, "end", v)}
                  onBadChange={setBadTime}
                />
                <button
                  type="button"
                  className="ed-range-icon"
                  aria-label={cutW.deleteLabel(selected + 1)}
                  title={cutW.deleteTitle}
                  onClick={() => onDeleteCut(selected)}
                >
                  <TrashIcon />
                </button>
              </>
            ) : (
              <>
                <RangeTimeInput
                  label={t.masks.start}
                  value={marks.start}
                  max={duration}
                  enabled={cutEnabled}
                  nullable
                  placeholder={cutW.noStart}
                  onCommit={onMarkStart}
                  onBadChange={setBadTime}
                />
                <span className="ed-range-arrow" aria-hidden="true">
                  →
                </span>
                <RangeTimeInput
                  label={t.masks.end}
                  value={marks.end}
                  max={duration}
                  enabled={cutEnabled}
                  nullable
                  placeholder={cutW.noEnd}
                  onCommit={onMarkEnd}
                  onBadChange={setBadTime}
                />
                {marked && (
                  <button
                    type="button"
                    className="ed-range-icon"
                    aria-label={cutW.clearMarks}
                    title={cutW.clearMarks}
                    onClick={onClearMarks}
                  >
                    <CloseIcon />
                  </button>
                )}
              </>
            )}
          </div>
          <div className="ed-range-meta mono">
            {cutEnabled && removed.length > 0 && (
              <span className="ed-range-cut">−{formatTime(removedSec)}</span>
            )}
            <span className="muted">{trimW.length}</span>
            <span className="ed-range-value">{cutEnabled ? formatTime(kept) : "—"}</span>
          </div>
        </div>
        {badTime && <p className="ed-range-warn warn-text small">{trimW.badTime}</p>}
        {noVideo && <p className="ed-range-warn warn-text small">{cutW.noVideo}</p>}
        {removesAll && <p className="ed-range-warn warn-text small">{say(t, { code: "removesEverything" })}</p>}
      </div>
    );
  }

  const pulled = !precise && lossless !== null && lossless.snapped !== null && lossless.pulledBy > 0.0005;
  const longEnd = !precise && lossless !== null && bFrames;
  const length = problem ? null : precise ? end - start : (lossless?.length ?? null);

  return (
    <div className="ed-range-bar" role="region" aria-label={trimW.title}>
      <div className="ed-range-row">
        <div className="ed-range-inputs">
          <RangeTimeInput
            label={trimW.start}
            value={start}
            max={duration}
            enabled={enabled}
            onCommit={(v) => v !== null && onStart(v)}
            onBadChange={setBadTime}
          />
          <span className="ed-range-arrow" aria-hidden="true">
            →
          </span>
          <RangeTimeInput
            label={trimW.end}
            value={end}
            max={duration}
            enabled={enabled}
            onCommit={(v) => v !== null && onEnd(v)}
            onBadChange={setBadTime}
          />
        </div>
        <div className="ed-range-meta">
          <span className="muted">{trimW.length}</span>
          <span className="mono ed-range-value">{length !== null ? formatTime(length) : "—"}</span>
        </div>
      </div>
      {badTime && <p className="ed-range-warn warn-text small">{trimW.badTime}</p>}
      {problem && <p className="ed-range-warn warn-text small">{problem}</p>}
      {(pulled || longEnd) && lossless && (
        <div className="ed-note ed-range-note">
          <InfoIcon />
          <div className="ed-range-note-body">
            {pulled &&
              (lossless.exactStart ? (
                <span>
                  {trimW.editList[0]}
                  <b className="mono">{formatTime(lossless.snapped!)}</b>
                  {trimW.editList[1]}
                </span>
              ) : (
                <span>
                  {trimW.pulled[0]}
                  <b className="mono">{formatTime(lossless.snapped!)}</b>
                  {trimW.pulled[1](lossless.pulledBy.toFixed(3))}
                </span>
              ))}
            {longEnd && <span>{trimW.bFrames}</span>}
            <button type="button" className="ed-link ed-range-link" disabled={!onPrecise} onClick={onPrecise ?? undefined}>
              {trimW.toPrecise}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface InputProps {
  label: string;
  value: number | null;
  max: number;
  enabled: boolean;
  nullable?: boolean;
  placeholder?: string;
  onCommit: (t: number | null) => void;
  onBadChange: (bad: boolean) => void;
}

function RangeTimeInput({ label, value, max, enabled, nullable = false, placeholder, onCommit, onBadChange }: InputProps) {
  const formatted = value !== null ? formatTime(value) : "";
  const [draft, setDraft] = useState(formatted);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    setDraft(value !== null ? formatTime(value) : "");
    setBad(false);
  }, [value]);

  const setInvalid = (next: boolean) => {
    setBad(next);
    onBadChange(next);
  };

  const commit = () => {
    if (nullable && draft.trim() === "") {
      setInvalid(false);
      if (value !== null) onCommit(null);
      return;
    }
    const parsed = parseTime(draft);
    if (parsed === null) {
      setInvalid(true);
      return;
    }
    const clamped = Math.max(0, Math.min(max, parsed));
    setInvalid(false);
    setDraft(formatTime(clamped));
    if (value === null || Math.abs(clamped - value) > 1e-6) onCommit(clamped);
  };

  return (
    <label className="ed-range-field">
      <span>{label}</span>
      <input
        type="text"
        className="ed-range-input"
        value={draft}
        placeholder={placeholder}
        disabled={!enabled}
        spellCheck={false}
        inputMode="decimal"
        aria-invalid={bad}
        onChange={(e) => {
          setDraft(e.target.value);
          if (bad) setInvalid(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") {
            setDraft(formatted);
            setInvalid(false);
          }
        }}
      />
    </label>
  );
}
