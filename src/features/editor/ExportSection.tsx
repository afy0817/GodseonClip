import { useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import type { MediaInfo, Msg, OutputCodec, PanelMode, QueueItem, VideoStream } from "../../lib/ipc";
import type { Messages } from "../../lib/i18n/ko.ts";
import { NumberField } from "./EffectsSection";
import {
  type EditorMode,
  encoderFor,
  encoderLine,
  type ExportChoice,
  holdsTenBit,
  missingEncoderText,
  predictedExportName,
  qualities,
  saveNote,
  targetCodec,
  wantsTenBit,
} from "./exportOptions";
import { type ExportEstimate, sizeLine } from "./exportSize";
import { codecLabel } from "./format";
import { clampRate, effectiveRate, GIF_MAX_FRAME_RATE, gifSizeButtons, MAX_FRAME_RATE, rateButtons, rateNote, rateText, videoSizeButtons } from "./frameRate";
import { SpeedGroup } from "./SpeedGroup";
import { scaledDuration, speedValue } from "./speed";
import { formatTime } from "../../lib/time";
import type { ExportEncodersState } from "./useExportEncoders";
import { PresetBar } from "../presets/PresetBar";
import { exportChoiceOf, matchingExport, presetFromExport } from "../presets/presetView";
import { usePresets } from "../presets/usePresets";
import { PanelModeSwitch, TargetCards } from "../presets/PanelMode";
import { applyExportTarget, EXPORT_TARGETS, type ExportCardContext, exportTargetBlock, exportTargetOf } from "../presets/targets";

export interface ExportProps {
  info: MediaInfo | null;
  choice: ExportChoice;
  onChoice: (c: ExportChoice) => void;
  /** 화면 효과 are on: the export is 정밀 (무손실 would turn them off). */
  effectsOn: boolean;
  /** The result's size with 화면 효과 (정밀); null: the source's. */
  picture: [number, number] | null;
  /** The picture's size after the 화면 효과 (the upright source's without them): what GIF 크기 makes smaller. */
  shown: [number, number] | null;
  /** 구간 제거 is named `_cut` (lossless: pieces joined by stream copy). */
  editor: EditorMode;
  encoders: ExportEncodersState;
  /** Playing length of the result; null while the range is invalid. */
  length: number | null;
  /** 정밀: the test encode of the result (크기). */
  estimate: ExportEstimate;
  /** The range is the whole file (a conversion: no `_trim` in the name). */
  whole: boolean;
  canExport: boolean;
  /** The queue item of this file's last export (its progress is in the header's notifications). */
  item: QueueItem | null;
  /** The export is being planned and queued. */
  starting: boolean;
  error: Msg | null;
  onExport: () => void;
  /** 간편 (목적 cards) · 고급 (every setting and the presets). */
  panelMode: PanelMode;
  onPanelMode: (mode: PanelMode) => void;
  /** What decides which 목적 cards can be picked now. */
  cards: ExportCardContext;
}

/**
 * Export: 간편 — a 목적 card (targets.ts) sets what suits it — or 고급: lossless stream copy, or
 * precise re-encoding to the same codec, H.264, H.265, AV1, VP9 (WebM) or a GIF (canvas
 * Editor.dc.html), with 프레임레이트, 해상도 · 10비트 (or GIF 크기) when re-encoding, and the presets. The choices scroll with the
 * panel; what the result will be and 내보내기 are its fixed foot (`ExportFooter`, the same props).
 * 내보내기 adds a 작업 큐 item — its progress, cancel and result are in the header's notification
 * center (features/notify) — and pressing it again while the item runs adds another one.
 */
export function ExportSection(props: ExportProps) {
  const { info, choice, onChoice, editor, encoders } = props;
  const t = useT();
  const w = t.exportPanel;
  const presets = usePresets();
  const v = info?.video ?? null;
  const cut = editor === "cut";
  const precise = choice.mode === "precise";
  const gif = choice.codec === "gif";
  const simple = props.panelMode === "simple";

  const set = (patch: Partial<ExportChoice>) => onChoice({ ...choice, ...patch });
  // Re-encoding codecs need 정밀; going back to lossless keeps the source codec (as in the mockup).
  const pickCodec = (codec: OutputCodec) => set(codec === "source" ? { codec } : { codec, mode: "precise" });
  // Known after the first encoder test: a codec with no working encoder cannot be picked.
  const unavailable = (codec: OutputCodec): string | null => {
    if (!encoders.encoders || !v) return null;
    const target = targetCodec(codec, v.codec);
    return encoderFor(encoders.encoders, target) ? null : missingEncoderText(t, target);
  };
  const line = info ? encoderLine(t, info, choice, encoders.encoders) : null;
  // A GIF needs no encoder test: its line is there at once.
  const codecHelp = !precise
    ? w.codecHint
    : gif
      ? (line ?? "")
      : encoders.loading && !encoders.encoders
        ? w.checkingEncoders
        : encoders.error
          ? say(t, encoders.error)
          : (line ?? "");
  const codecs: { value: OutputCodec; label: string; use: string }[] = [
    { value: "h264", label: "H.264", use: w.h264Use },
    { value: "hevc", label: "H.265", use: "HEVC" },
    { value: "av1", label: "AV1", use: w.royaltyFree },
    { value: "vp9", label: "VP9", use: "WebM" },
  ];

  return (
    <div className="ed-section">
      <div className="ed-section-head pm-head">
        <h2 className="ed-h3">{w.title}</h2>
        <PanelModeSwitch mode={props.panelMode} onMode={props.onPanelMode} />
      </div>

      {simple ? (
        <TargetCards
          ids={EXPORT_TARGETS}
          current={exportTargetOf(choice)}
          block={(id) => exportTargetBlock(t, id, props.cards)}
          onPick={(id) => onChoice(applyExportTarget(choice, id))}
        />
      ) : (
        <>
          <PresetBar
            id="ed-export-preset"
            presets={presets}
            shown={matchingExport(presets.list ?? [], choice)}
            buildPreset={(base) => presetFromExport(choice, base)}
            onApply={(p) => onChoice(exportChoiceOf(p))}
          />

          <div className="ed-group" role="group" aria-label={w.mode}>
            <span className="ed-label">{w.mode}</span>
            <div className="ed-seg">
              <button type="button" aria-pressed={!precise} onClick={() => set({ mode: "lossless", codec: "source" })}>
                <b>{w.lossless}</b>
                <span>{w.losslessUse}</span>
              </button>
              <button
                type="button"
                aria-pressed={precise}
                disabled={!v}
                title={!v && info ? w.noVideoTitle : undefined}
                onClick={() => set({ mode: "precise" })}
              >
                <b>{w.precise}</b>
                <span>{w.preciseUse}</span>
              </button>
            </div>
          </div>

          <div className="ed-group" role="group" aria-label={w.codec}>
            <span className="ed-label">{w.codec}</span>
            <div className="ed-seg codecs grid3">
              <button type="button" aria-pressed={choice.codec === "source"} onClick={() => pickCodec("source")}>
                <b>{w.keepCodec}</b>
                <span>{v ? codecLabel(precise ? targetCodec("source", v.codec) : v.codec) : t.queueView.streamCopy}</span>
              </button>
              {codecs.map((c) => {
                const why = unavailable(c.value);
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={choice.codec === c.value}
                    disabled={!v || why !== null}
                    title={why ?? undefined}
                    onClick={() => pickCodec(c.value)}
                  >
                    <b>{c.label}</b>
                    <span>{c.use}</span>
                  </button>
                );
              })}
              <button type="button" aria-pressed={gif} disabled={!v} onClick={() => pickCodec("gif")}>
                <b>GIF</b>
                <span>{w.gifUse}</span>
              </button>
            </div>
            <span className="ed-help">
              {codecHelp}
              {cut && !v && info ? w.noVideoCut : null}
            </span>
            {precise && props.effectsOn && <span className="ed-help">{w.effectsPrecise}</span>}
          </div>

          {precise && (
            <div className="ed-group" role="group" aria-label={w.quality}>
              <span className="ed-label">{w.quality}</span>
              <div className="ed-seg">
                {qualities(t).map((q) => (
                  <button key={q.value} type="button" aria-pressed={choice.quality === q.value} onClick={() => set({ quality: q.value })}>
                    <b>{q.label}</b>
                    <span>{q.use}</span>
                  </button>
                ))}
              </div>
              {gif && <span className="ed-help">{w.gifQuality[choice.quality]}</span>}
            </div>
          )}

          {precise && v && (
            <SpeedGroup
              t={t}
              speed={choice.speed}
              onSpeed={(speed) => set({ speed })}
              lengthText={props.length !== null ? formatTime(scaledDuration(props.length, choice.speed)) : null}
              withAudio={!gif && !choice.removeAudio && (info?.audio.length ?? 0) > 0}
            />
          )}

          {/* A video and a GIF keep their own rate: 직접's typing does not carry over either. */}
          {precise && v && <FrameRateGroup key={gif ? "gif" : "video"} t={t} v={v} choice={choice} set={set} />}

          {precise && !gif && props.shown && <VideoSizeGroup t={t} shown={props.shown} short={choice.videoShort} onShort={(videoShort) => set({ videoShort })} />}

          {precise && info && choice.codec !== "source" && holdsTenBit(choice.codec) && (
            <TenBitGroup t={t} info={info} on={choice.tenBit} onChange={(tenBit) => set({ tenBit })} />
          )}

          {precise && gif && props.shown && <GifSizeGroup t={t} shown={props.shown} short={choice.gifShort} onShort={(gifShort) => set({ gifShort })} />}

          {/* A GIF has no sound: its foot says so. */}
          {!gif && <AudioGroup t={t} info={info} remove={choice.removeAudio} onRemove={(removeAudio) => set({ removeAudio })} />}
        </>
      )}
    </div>
  );
}

/** 해상도 of a video: 원본 · 1080p · 720p (the short side, never larger), from the picture the 화면 효과 made. */
function VideoSizeGroup({ t, shown, short, onShort }: { t: Messages; shown: [number, number]; short: number | null; onShort: (s: number | null) => void }) {
  const w = t.exportPanel;
  const b = videoSizeButtons(shown, short);
  return (
    <div className="ed-group" role="group" aria-label={w.videoSize}>
      <span className="ed-label">{w.videoSize}</span>
      <div className="ed-seg tight">
        <button type="button" aria-pressed={b.sourcePressed} onClick={() => onShort(null)}>
          {w.rateSource}
        </button>
        {b.presets.map((p) => (
          <button
            key={p.value}
            type="button"
            aria-pressed={p.pressed}
            disabled={p.disabled}
            title={p.disabled ? w.gifSizeTooBig(b.side, p.value) : undefined}
            onClick={() => onShort(p.value)}
          >
            {`${p.value}p`}
          </button>
        ))}
      </div>
      <span className="ed-help">{w.videoSizeNote(b.size[0], b.size[1])}</span>
    </div>
  );
}

/** 비트 깊이: as the source, or 10 bits for an 8-bit source too (H.265 · AV1 · VP9). A 10-bit source always stays 10-bit. */
function TenBitGroup({ t, info, on, onChange }: { t: Messages; info: MediaInfo; on: boolean; onChange: (on: boolean) => void }) {
  const w = t.exportPanel;
  const always = wantsTenBit(info);
  return (
    <div className="ed-group" role="group" aria-label={w.bitDepth}>
      <span className="ed-label">{w.bitDepth}</span>
      <div className="ed-seg tight">
        <button type="button" aria-pressed={!on && !always} disabled={always} onClick={() => onChange(false)}>
          {w.bitDepthSource}
        </button>
        <button type="button" aria-pressed={on || always} disabled={always} onClick={() => onChange(true)}>
          {w.tenBit}
        </button>
      </div>
      <span className="ed-help">{always ? w.tenBitAlways : w.tenBitNote}</span>
    </div>
  );
}

/**
 * 소리: 유지 · 제거, for 무손실 and 정밀 alike. 제거 leaves every audio track out, PiP sound too. A
 * source without sound has nothing to take out (the choice stays for the next file).
 */
function AudioGroup({ t, info, remove, onRemove }: { t: Messages; info: MediaInfo | null; remove: boolean; onRemove: (r: boolean) => void }) {
  const w = t.exportPanel;
  const silent = info !== null && info.audio.length === 0;
  const removed = remove && !silent;
  return (
    <div className="ed-group" role="group" aria-label={w.audio}>
      <span className="ed-label">{w.audio}</span>
      <div className="ed-seg">
        <button type="button" aria-pressed={!removed} disabled={silent} onClick={() => onRemove(false)}>
          <b>{w.audioKeep}</b>
          <span>{w.audioKeepUse}</span>
        </button>
        <button type="button" aria-pressed={removed} disabled={silent} onClick={() => onRemove(true)}>
          <b>{w.audioRemove}</b>
          <span>{w.audioRemoveUse}</span>
        </button>
      </div>
      {silent ? <span className="ed-help">{w.audioNone}</span> : removed && <span className="ed-help">{w.audioRemoveNote}</span>}
    </div>
  );
}

/**
 * 프레임레이트: 원본 · a few caps · 직접 (a typed number). A video and a GIF keep their own choice
 * (a GIF wants far fewer frames). A cap at or above the source's rate does nothing, so its button is
 * off, as 출력 크기's presets that would enlarge are.
 */
function FrameRateGroup({ t, v, choice, set }: { t: Messages; v: VideoStream; choice: ExportChoice; set: (p: Partial<ExportChoice>) => void }) {
  const w = t.exportPanel;
  const gif = choice.codec === "gif";
  const [typing, setTyping] = useState(false);
  const rate = gif ? choice.gifRate : choice.frameRate;
  const setRate = (r: number | null) => set(gif ? { gifRate: r } : { frameRate: r });
  const speed = speedValue(choice.speed);
  const b = rateButtons(v, rate, gif, typing, speed);
  const source = effectiveRate(v, speed);
  const pick = (r: number | null) => {
    setTyping(false);
    setRate(r);
  };
  return (
    <div className="ed-group" role="group" aria-label={w.frameRate}>
      <span className="ed-label">{w.frameRate}</span>
      <div className="ed-seg tight">
        <button type="button" aria-pressed={b.sourcePressed} onClick={() => pick(null)}>
          {w.rateSource}
        </button>
        {b.presets.map((p) => (
          <button
            key={p.value}
            type="button"
            aria-pressed={p.pressed}
            disabled={p.disabled}
            title={p.disabled && source !== null ? w.rateTooHigh(rateText(source)) : undefined}
            onClick={() => pick(p.value)}
          >
            {p.value}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={b.customPressed}
          onClick={
            b.customPressed
              ? undefined
              : () => {
                  setTyping(true);
                  setRate(b.start);
                }
          }
        >
          {w.rateCustom}
        </button>
      </div>
      {b.customPressed && (
        <div className="ed-fx-size">
          <NumberField label={w.rateField} value={rate ?? b.start} onCommit={(n) => setRate(clampRate(n, gif))} />
          <span aria-hidden="true">fps</span>
        </div>
      )}
      <span className="ed-help">{rateNote(t, v, rate, gif, speed)}</span>
      {b.customPressed && <span className="ed-help">{w.rateRange(1, gif ? GIF_MAX_FRAME_RATE : MAX_FRAME_RATE)}</span>}
    </div>
  );
}

/** GIF 크기: 원본 · short side 480 / 360 / 240 (never larger), from the picture the 화면 효과 made. */
function GifSizeGroup({ t, shown, short, onShort }: { t: Messages; shown: [number, number]; short: number | null; onShort: (s: number | null) => void }) {
  const w = t.exportPanel;
  const b = gifSizeButtons(shown, short);
  return (
    <div className="ed-group" role="group" aria-label={w.gifSize}>
      <span className="ed-label">{w.gifSize}</span>
      <div className="ed-seg tight">
        <button type="button" aria-pressed={b.sourcePressed} onClick={() => onShort(null)}>
          {w.rateSource}
        </button>
        {b.presets.map((p) => (
          <button
            key={p.value}
            type="button"
            aria-pressed={p.pressed}
            disabled={p.disabled}
            title={p.disabled ? w.gifSizeTooBig(b.side, p.value) : undefined}
            onClick={() => onShort(p.value)}
          >
            {`${p.value}p`}
          </button>
        ))}
      </div>
      <span className="ed-help">{w.gifSizeNote(b.size[0], b.size[1])}</span>
    </div>
  );
}

/** The panel's fixed foot: the original's size and the result's (크기), the result's name and what to expect, 내보내기. */
export function ExportFooter(props: ExportProps) {
  const { info, choice, editor, length, whole, canExport, item, starting, error } = props;
  const t = useT();
  const w = t.exportPanel;
  const precise = choice.mode === "precise";
  const name = info ? predictedExportName(info, choice, whole, editor) : "—";
  const note = info ? saveNote(t, info, choice, props.picture, props.shown) : precise ? w.saveNotePrecise : w.saveNoteLossless;
  const unfinished = item !== null && (item.state === "waiting" || item.state === "running");
  const size = info ? sizeLine(t, info, choice, length, props.estimate) : null;
  // The result's size of settings no longer shown: dimmed until the new one comes.
  const stale = precise && props.estimate.stale && props.estimate.entry !== null;
  return (
    <>
      {size && (
        <div className="ed-size">
          <span className="ed-label">{t.exportSize.label}</span>
          <span className="ed-size-line">
            <span className="mono">{size.source}</span>
            <span aria-hidden="true" className="ed-size-arrow">
              →
            </span>
            <span className={`ed-size-result ${size.tone}${stale ? " stale" : ""}`} title={size.title ?? undefined}>
              {size.result}
            </span>
            {size.saving && <span className={`ed-size-saving${stale ? " stale" : ""}`}>{size.saving}</span>}
          </span>
        </div>
      )}
      <div className="ed-save">
        <span className="ed-label">{w.saveTo}</span>
        <span className="mono ed-save-name">{name}</span>
        <span className="ed-label">{note}</span>
      </div>

      <button type="button" className="ed-export" disabled={!canExport || starting} onClick={props.onExport}>
        {starting ? w.queuing : w.export}
      </button>
      {unfinished && <span className="ed-help">{w.again}</span>}
      {error && <p className="error small">{say(t, error)}</p>}
    </>
  );
}
