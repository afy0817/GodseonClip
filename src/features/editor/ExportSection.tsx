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
  effectsOn: boolean;
  picture: [number, number] | null;
  shown: [number, number] | null;
  editor: EditorMode;
  encoders: ExportEncodersState;
  length: number | null;
  estimate: ExportEstimate;
  whole: boolean;
  canExport: boolean;
  item: QueueItem | null;
  starting: boolean;
  error: Msg | null;
  onExport: () => void;
  panelMode: PanelMode;
  onPanelMode: (m: PanelMode) => void;
  onOpenExport?: () => void;
  cards: ExportCardContext;
}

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
  const pickCodec = (codec: OutputCodec) => set(codec === "source" ? { codec } : { codec, mode: "precise" });
  const unavailable = (codec: OutputCodec): string | null => {
    if (!encoders.encoders || !v) return null;
    const target = targetCodec(codec, v.codec);
    return encoderFor(encoders.encoders, target) ? null : missingEncoderText(t, target);
  };
  const line = info ? encoderLine(t, info, choice, encoders.encoders) : null;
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
      <div className="ed-sec-head-row">
        <div className="ed-sec-head">
          <h3>{w.title}</h3>
        </div>
        <PanelModeSwitch mode={props.panelMode} onMode={props.onPanelMode} />
      </div>

      <hr className="insp-divider" />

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

          <hr className="insp-divider" />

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
            <>
              <hr className="insp-divider" />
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
            </>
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

          {precise && v && <FrameRateGroup key={gif ? "gif" : "video"} t={t} v={v} choice={choice} set={set} />}

          {precise && ((!gif && props.shown) || (info && choice.codec !== "source" && holdsTenBit(choice.codec)) || (gif && props.shown)) && (
            <hr className="insp-divider" />
          )}

          {precise && !gif && props.shown && <VideoSizeGroup t={t} shown={props.shown} short={choice.videoShort} onShort={(videoShort) => set({ videoShort })} />}

          {precise && info && choice.codec !== "source" && holdsTenBit(choice.codec) && (
            <TenBitGroup t={t} info={info} on={choice.tenBit} onChange={(tenBit) => set({ tenBit })} />
          )}

          {precise && gif && props.shown && <GifSizeGroup t={t} shown={props.shown} short={choice.gifShort} onShort={(gifShort) => set({ gifShort })} />}

          {!gif && (
            <>
              <hr className="insp-divider" />
              <AudioGroup t={t} info={info} remove={choice.removeAudio} onRemove={(removeAudio) => set({ removeAudio })} />
            </>
          )}
        </>
      )}
    </div>
  );
}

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

/** Fixed Export Dock at the bottom of the inspector: summary spec link, size estimate, output name, CTA. */
export function ExportFooter(props: ExportProps) {
  const { info, choice, editor, length, whole, canExport, item, starting, error, onOpenExport } = props;
  const t = useT();
  const w = t.exportPanel;
  const precise = choice.mode === "precise";
  const name = info ? predictedExportName(info, choice, whole, editor) : "—";
  const note = info ? saveNote(t, info, choice, props.picture, props.shown) : precise ? w.saveNotePrecise : w.saveNoteLossless;
  const unfinished = item !== null && (item.state === "waiting" || item.state === "running");
  const size = info ? sizeLine(t, info, choice, length, props.estimate) : null;
  const stale = precise && props.estimate.stale && props.estimate.entry !== null;
  const codecText =
    choice.codec === "source"
      ? info?.video
        ? codecLabel(precise ? targetCodec("source", info.video.codec) : info.video.codec)
        : w.keepCodec
      : choice.codec === "gif"
        ? "GIF"
        : codecLabel(choice.codec);
  const specSummary = precise ? `${w.precise} · ${codecText} · ${t.quality[choice.quality].label}` : `${w.lossless} · ${codecText}`;

  return (
    <div className="ed-dock">
      {onOpenExport && (
        <button type="button" className="ed-dock-spec" title={w.openSettingsTitle} onClick={onOpenExport}>
          <span className="ed-dock-spec-main">{specSummary}</span>
          <span className="ed-dock-spec-act">{w.changeSettings} →</span>
        </button>
      )}
      {size && (
        <div className="ed-size">
          <span className="ed-size-line">
            <span className="mono ed-size-src">{size.source}</span>
            <span aria-hidden="true" className="ed-size-arrow">
              →
            </span>
            <span className={`ed-size-result ${size.tone}${stale ? " stale" : ""}`} title={size.title ?? undefined}>
              {size.result}
            </span>
          </span>
          {size.saving && <span className={`ed-size-saving${stale ? " stale" : ""}`}>{size.saving}</span>}
        </div>
      )}
      <div className="ed-save">
        <span className="mono ed-save-name" title={name}>
          {name}
        </span>
        <span className="ed-label" title={note}>
          {note}
        </span>
      </div>

      <button type="button" className="ed-export" disabled={!canExport || starting} onClick={props.onExport}>
        {starting ? w.queuing : w.export}
      </button>
      {unfinished && <span className="ed-help">{w.again}</span>}
      {error && <p className="error small">{say(t, error)}</p>}
    </div>
  );
}
