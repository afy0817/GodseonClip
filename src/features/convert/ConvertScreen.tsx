// 일괄 변환 workspace: files and folders in, resizable column table, bottom slim FFmpeg status,
// right-side 346px conversion inspector with Simple/Advanced switch and grouped dividers.

import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import { api, type ConvertQueued, type FfmpegInfo, type Msg, type QueueItem, toMsg } from "../../lib/ipc";
import { formatBytes } from "../../lib/time";
import { type ColumnDef, useColumnResize } from "../../lib/useColumnResize";
import { type QueueState } from "../../lib/useQueue";
import { qualities } from "../editor/exportOptions";
import { FolderIcon, PlusIcon, UploadIcon, WarningIcon } from "../editor/icons";
import { SpeedGroup } from "../editor/SpeedGroup";
import { speedValue } from "../editor/speed";
import type { FfmpegState } from "../editor/Stage";
import { TopBar } from "../editor/TopBar";
import { useFileDrop } from "../editor/useFileDrop";
import { PanelModeSwitch, TargetCards, usePanelMode } from "../presets/PanelMode";
import { PresetBar } from "../presets/PresetBar";
import { convertChoiceOf, convertSupportsPreset, matchingConvert, presetFromConvert } from "../presets/presetView";
import { applyConvertTarget, CONVERT_TARGETS, convertTargetBlock, convertTargetOf } from "../presets/targets";
import { usePresets } from "../presets/usePresets";
import { sourceLabel } from "../setup/setupView";
import {
  audioChoices,
  codecCell,
  codecs,
  type ConvertChoice,
  type ConvertCodec,
  CONVERT_EXTENSIONS,
  containersFor,
  DEFAULT_CONVERT,
  defaultSuffix,
  encoderInUse,
  encoderLabel,
  encoderNote,
  encodersFor,
  estimateCell,
  estimateLine,
  estimateSettingsKey,
  estimateTotals,
  frameRates,
  holdsTenBit,
  lengthCell,
  listHeading,
  listTotals,
  nameOf,
  noticeText,
  outputPattern,
  qualityNote,
  resolutions,
  rowStatus,
  sizeCell,
  suffixOf,
  suffixProblem,
  toSettings,
  totalsLine,
  withCodec,
} from "./convertView";
import { useConvertList } from "./useConvertList";
import { useEncoderOptions } from "./useEncoderOptions";
import { useEstimates } from "./useEstimates";
import "../editor/editor.css";
import "./convert.css";

interface Props {
  active: boolean;
  ffmpeg: FfmpegState & { info: FfmpegInfo | null };
  queue: QueueState;
  incoming: { id: number; paths: string[] } | null;
  onOpenQueue: () => void;
  onOpenSettings: () => void;
}

const CONTAINER_LABELS = { mp4: "MP4", mkv: "MKV", mov: "MOV", webm: "WebM" } as const;

const TABLE_COLUMNS: readonly ColumnDef[] = [
  { key: "check", defaultWidth: 44, minWidth: 44, resizable: false },
  { key: "file", defaultWidth: null, minWidth: 180, resizable: true },
  { key: "codec", defaultWidth: 96, minWidth: 76, resizable: true },
  { key: "size", defaultWidth: 132, minWidth: 108, resizable: true },
  { key: "length", defaultWidth: 74, minWidth: 62, resizable: true },
  { key: "bytes", defaultWidth: 82, minWidth: 68, resizable: true },
  { key: "estimate", defaultWidth: 106, minWidth: 84, resizable: true },
  { key: "state", defaultWidth: 128, minWidth: 96, resizable: true },
];

export function ConvertScreen({ active, ffmpeg, queue, incoming, onOpenQueue, onOpenSettings }: Props) {
  const t = useT();
  const w = t.convertScreen;
  const list = useConvertList();
  const [choice, setChoice] = useState<ConvertChoice>(DEFAULT_CONVERT);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [starting, setStarting] = useState(false);
  const [started, setStarted] = useState<ConvertQueued | null>(null);
  const [startError, setStartError] = useState<Msg | null>(null);
  const encoders = useEncoderOptions(active, ffmpeg.ready ? ffmpeg.path : null);
  const presets = usePresets();
  const [panelMode, setPanelMode] = usePanelMode("convert");
  const cols = useColumnResize(TABLE_COLUMNS);
  const set = (patch: Partial<ConvertChoice>) => setChoice((c) => ({ ...c, ...patch }));

  const [quickListed, setQuickListed] = useState<number | null>(null);
  const listedId = useRef(0);
  const addList = list.add;
  useEffect(() => {
    if (!incoming || !ffmpeg.ready || incoming.id === listedId.current) return;
    listedId.current = incoming.id;
    void addList(incoming.paths);
    setQuickListed(incoming.paths.length);
  }, [incoming, ffmpeg.ready, addList]);

  useEffect(() => {
    if (choice.encoder && encoders.options && !encodersFor(encoders.options, choice.codec).some((e) => e.name === choice.encoder)) {
      set({ encoder: null });
    }
  }, [encoders.options, choice.encoder, choice.codec]);

  const items = useMemo(() => new Map<number, QueueItem>(queue.items.map((i) => [i.id, i])), [queue.items]);
  const statuses = list.rows.map((r) => rowStatus(t, r, choice, r.itemId === null ? undefined : items.get(r.itemId)));
  const totals = listTotals(list.rows, statuses);
  const heading = listHeading(t, list.rows.length, totals, choice.codec);
  const selectable = list.rows.filter((_, i) => statuses[i].selectable);
  const allChecked = selectable.length > 0 && selectable.every((r) => r.checked);
  const included = list.rows.filter((_, i) => statuses[i].included).map((r) => r.path);
  const estimates = useEstimates(ffmpeg.ready, included, toSettings(choice), estimateSettingsKey(choice));
  const estimate = estimateLine(t, estimateTotals(list.rows, statuses, estimates.entries), estimates.paused);

  const canAdd = ffmpeg.ready && !list.adding;
  const dragged = useFileDrop(active && canAdd, (paths) => void list.add(paths));

  const webmWithoutOpus = !ffmpeg.info?.features.libopus;
  const suffixWhy = suffixProblem(t, suffixOf(choice));
  const missingCodec = (codec: ConvertCodec) => encoders.options !== null && encoders.options.auto[codec] === null;
  const inUse = encoderInUse(encoders.options, choice);
  const blocked: string | null = !ffmpeg.ready
    ? w.blockedNoFfmpeg
    : suffixWhy
      ? w.blockedSuffix(suffixWhy)
      : choice.container === "webm" && webmWithoutOpus
        ? w.blockedOpus
        : encoders.options && !inUse
          ? w.blockedEncoder
          : null;

  const addFiles = async () => {
    const picked = await open({
      multiple: true,
      directory: false,
      title: w.addFilesTitle,
      filters: [{ name: t.files.videoFilter, extensions: CONVERT_EXTENSIONS }],
    });
    if (picked) await list.add(Array.isArray(picked) ? picked : [picked]);
  };
  const addFolders = async () => {
    const picked = await open({ multiple: true, directory: true, title: w.addFoldersTitle });
    if (picked) await list.add(Array.isArray(picked) ? picked : [picked]);
  };
  const pickOutputDir = async () => {
    const picked = await open({ multiple: false, directory: true, title: w.outputDirTitle, defaultPath: choice.outputDir ?? undefined });
    if (typeof picked === "string") set({ outputDir: picked });
  };

  const start = async () => {
    const paths = list.rows.filter((_, i) => statuses[i].included).map((r) => r.path);
    if (paths.length === 0) return;
    setStarting(true);
    setStartError(null);
    setStarted(null);
    try {
      const r = await api.queueConvert({ paths, settings: toSettings(choice) });
      list.markQueued(r.queued);
      setStarted(r);
    } catch (e) {
      setStartError(toMsg(e));
    } finally {
      setStarting(false);
    }
  };

  const renderResizer = (key: string) => (
    <div
      className={`col-resizer${cols.activeKey === key ? " active" : ""}`}
      title={w.colResizeTitle}
      onPointerDown={(e) => cols.startResize(key, e)}
      onDoubleClick={() => cols.resetColumn(key)}
    />
  );

  return (
    <div className="ed ed-split cv">
      <TopBar
        active={active}
        left={
          <div className="cv-top-title">
            <h1>{heading.title}</h1>
            <span className="cv-top-sub">
              {heading.sub}
              {list.adding ? ` · ${w.adding}` : ""}
            </span>
          </div>
        }
        right={
          <div className="cv-top-actions">
            <button type="button" className="ed-btn" disabled={!canAdd} onClick={() => void addFiles()}>
              <PlusIcon />
              {w.addFiles}
            </button>
            <button type="button" className="ed-btn" disabled={!canAdd} onClick={() => void addFolders()}>
              <FolderIcon />
              {w.addFolders}
            </button>
            <button type="button" className="ed-btn" disabled={list.rows.length === 0} onClick={list.clear}>
              {w.clear}
            </button>
          </div>
        }
      />

      <div className="ed-body">
        <main className="ed-main cv-main">
          {!ffmpeg.ready && !ffmpeg.locating && (
            <div className="cv-banner bad" role="alert">
              <WarningIcon />
              <div>
                <b>{w.ffmpegMissing}</b>
                <span>{ffmpeg.problem ? say(t, ffmpeg.problem) : w.dropNeedsFfmpeg}</span>
              </div>
              <button type="button" className="ed-btn" onClick={onOpenSettings}>
                {t.stage.openSettings}
              </button>
            </div>
          )}

          {list.notices.length > 0 && (
            <div className="cv-banner" role="status">
              <ul>
                {list.notices.map((n, i) => (
                  <li key={i}>{noticeText(t, n)}</li>
                ))}
              </ul>
              <button type="button" className="link small" onClick={list.dismissNotices}>
                {w.close}
              </button>
            </div>
          )}

          {quickListed !== null && (
            <div className="cv-banner info" role="status">
              <div>
                <b>{t.quick.listed(quickListed)}</b>
                <p>{t.quick.listedWhy}</p>
              </div>
              <div className="cv-quick-actions">
                {panelMode === "simple" && (
                  <button type="button" className="ed-btn" onClick={() => setPanelMode("advanced")}>
                    {t.quick.toAdvanced}
                  </button>
                )}
                <button type="button" className="link small" onClick={() => setQuickListed(null)}>
                  {w.close}
                </button>
              </div>
            </div>
          )}

          <div className="cv-content">
            {list.rows.length === 0 ? (
              <div className={`cv-empty-drop${dragged ? " over" : ""}${!ffmpeg.ready ? " blocked" : ""}`}>
                <span className="cv-empty-icon">
                  <UploadIcon />
                </span>
                <b>{dragged ? w.dropOver(dragged.length === 1 ? nameOf(dragged[0]) : null, dragged.length) : w.dropTitle}</b>
                <span>{!ffmpeg.ready ? (ffmpeg.locating ? w.dropLocating : w.dropNeedsFfmpeg) : w.dropSub}</span>
                <div className="cv-empty-actions">
                  <button type="button" className="ed-btn primary" disabled={!canAdd} onClick={() => void addFiles()}>
                    <PlusIcon />
                    {w.addFiles}
                  </button>
                  <button type="button" className="ed-btn" disabled={!canAdd} onClick={() => void addFolders()}>
                    <FolderIcon />
                    {w.addFolders}
                  </button>
                </div>
              </div>
            ) : (
              <div className="cv-table-wrap">
                <table className="cv-table" style={{ minWidth: `${cols.totalMinWidth}px` }}>
                  <colgroup>
                    {TABLE_COLUMNS.map((c) => {
                      const width = cols.widths[c.key];
                      return <col key={c.key} style={width !== null ? { width: `${width}px` } : { minWidth: `${c.minWidth}px` }} />;
                    })}
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className="cv-th-check">
                        <label className="cv-check">
                          <input
                            type="checkbox"
                            aria-label={w.selectAll}
                            checked={allChecked}
                            disabled={selectable.length === 0}
                            onChange={() => list.setChecked(selectable.map((r) => r.path), !allChecked)}
                          />
                        </label>
                      </th>
                      <th scope="col">
                        <span className="cv-th-text">{w.col.file}</span>
                        {renderResizer("file")}
                      </th>
                      <th scope="col">
                        <span className="cv-th-text">{w.col.codec}</span>
                        {renderResizer("codec")}
                      </th>
                      <th scope="col">
                        <span className="cv-th-text">{w.col.size}</span>
                        {renderResizer("size")}
                      </th>
                      <th scope="col" className="num">
                        <span className="cv-th-text">{w.col.length}</span>
                        {renderResizer("length")}
                      </th>
                      <th scope="col" className="num">
                        <span className="cv-th-text">{w.col.bytes}</span>
                        {renderResizer("bytes")}
                      </th>
                      <th scope="col" className="num">
                        <span className="cv-th-text">{w.col.estimate}</span>
                        {renderResizer("estimate")}
                      </th>
                      <th scope="col">
                        <span className="cv-th-text">{w.col.state}</span>
                        {renderResizer("state")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.rows.map((row, i) => {
                      const st = statuses[i];
                      const info = row.probe.state === "ready" ? row.probe.info : null;
                      const item = row.itemId === null ? undefined : items.get(row.itemId);
                      const est = estimateCell(t, st, estimates.entries.get(row.path), estimates.paused, item);
                      return (
                        <tr key={row.path} className={st.included ? "on" : undefined}>
                          <td>
                            <label className="cv-check">
                              <input
                                type="checkbox"
                                aria-label={w.convertRow(row.name)}
                                checked={st.included}
                                disabled={!st.selectable}
                                onChange={() => list.toggle(row.path)}
                              />
                            </label>
                          </td>
                          <td className="cv-name" title={row.path}>
                            <b>{row.name}</b>
                            {st.notes.length > 0 && <span>{st.notes.join(" · ")}</span>}
                          </td>
                          <td className="cv-dim" title={info ? codecCell(t, info) : undefined}>
                            {info ? <span className="cv-codec-pill">{codecCell(t, info)}</span> : "—"}
                          </td>
                          <td className="mono cv-dim" title={info ? sizeCell(info) : undefined}>
                            {info ? sizeCell(info) : "—"}
                          </td>
                          <td className="mono num">{info ? lengthCell(info) : "—"}</td>
                          <td className="mono num">{info ? formatBytes(info.sizeBytes) : "—"}</td>
                          <td className={`num cv-est ${est.tone}${estimates.stale ? " stale" : ""}`} title={est.title ?? undefined}>
                            {est.text}
                          </td>
                          <td>
                            <span className={`cv-state ${st.tone}`} title={st.why ?? undefined}>
                              {st.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {dragged && list.rows.length > 0 && (
              <div className="cv-drop-overlay" role="status">
                <UploadIcon />
                <b>{w.dropOver(dragged.length === 1 ? nameOf(dragged[0]) : null, dragged.length)}</b>
                <span>{w.dropSub}</span>
              </div>
            )}
          </div>

          <footer className="cv-statusbar">
            <span className="cv-status-hint" title={w.foot}>
              {w.resizeFoot}
              {estimates.error && <span className="error"> · {w.estimateError(say(t, estimates.error))}</span>}
            </span>
            <button type="button" className="cv-ffmpeg-pill" onClick={onOpenSettings} title={ffmpeg.path ?? undefined}>
              <span className={`cv-ffmpeg-dot${ffmpeg.ready ? " ok" : " bad"}`} aria-hidden="true" />
              <span>
                {ffmpeg.info
                  ? `FFmpeg ${ffmpeg.info.release ?? ffmpeg.info.version} · ${sourceLabel(t, ffmpeg.info.source)}`
                  : ffmpeg.locating
                    ? w.ffmpegLocating
                    : w.ffmpegMissing}
              </span>
            </button>
          </footer>
        </main>

        <aside className="ed-aside cv-aside" aria-label={w.settings}>
          <div className="ed-aside-scroll">
            <div className="ed-section">
              <div className="ed-sec-head-row">
                <div className="ed-sec-head">
                  <h3>{w.settings}</h3>
                </div>
                <PanelModeSwitch mode={panelMode} onMode={setPanelMode} />
              </div>

              <hr className="insp-divider" />

              {panelMode === "simple" ? (
                <TargetCards
                  ids={CONVERT_TARGETS}
                  current={convertTargetOf(choice)}
                  block={(id) => convertTargetBlock(t, id, encoders.options, !webmWithoutOpus)}
                  onPick={(id) => setChoice((c) => applyConvertTarget(c, id))}
                />
              ) : (
                <>
                  <PresetBar
                    id="cv-preset"
                    presets={presets}
                    shown={matchingConvert(presets.list ?? [], choice)}
                    buildPreset={(base) => presetFromConvert(choice, base)}
                    onApply={(p) => {
                      const next = convertChoiceOf(p);
                      if (next) setChoice(next);
                    }}
                    canApply={convertSupportsPreset}
                  />

                  <hr className="insp-divider" />

                  <div className="ed-group" role="group" aria-label={w.outputCodec}>
                    <span className="ed-label">{w.outputCodec}</span>
                    <div className="ed-seg grid2">
                      {codecs(t).map((c) => {
                        const missing = missingCodec(c.value);
                        return (
                          <button
                            key={c.value}
                            type="button"
                            aria-pressed={choice.codec === c.value}
                            disabled={missing}
                            title={missing ? w.noEncoderFor(c.label) : undefined}
                            onClick={() => setChoice((x) => withCodec(x, c.value))}
                          >
                            <b>{c.label}</b>
                            <span>{c.use}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="ed-group">
                    <div className="cv-row">
                      <label className="ed-label" htmlFor="cv-encoder">
                        {w.encoder}
                      </label>
                      <button type="button" className="link small" disabled={!ffmpeg.ready || encoders.loading} onClick={encoders.retest}>
                        {w.retest}
                      </button>
                    </div>
                    <select
                      id="cv-encoder"
                      className="cv-select"
                      value={choice.encoder ?? ""}
                      disabled={!encoders.options}
                      onChange={(e) => set({ encoder: e.target.value || null })}
                    >
                      <option value="">
                        {encoders.options?.auto[choice.codec] ? w.autoWith(encoderLabel(t, encoders.options.auto[choice.codec]!)) : w.auto}
                      </option>
                      {encodersFor(encoders.options, choice.codec).map((e) => (
                        <option key={e.name} value={e.name}>
                          {encoderLabel(t, e)}
                        </option>
                      ))}
                    </select>
                    <span className="ed-help">
                      {encoders.loading
                        ? t.exportPanel.checkingEncoders
                        : encoders.error
                          ? say(t, encoders.error)
                          : encoderNote(t, encoders.options, choice)}
                    </span>
                  </div>

                  <hr className="insp-divider" />

                  <div className="ed-group" role="group" aria-label={t.exportPanel.quality}>
                    <span className="ed-label">{t.exportPanel.quality}</span>
                    <div className="ed-seg">
                      {qualities(t).map((q) => (
                        <button key={q.value} type="button" aria-pressed={choice.quality === q.value} onClick={() => set({ quality: q.value })}>
                          <b>{q.label}</b>
                          <span>{q.use}</span>
                        </button>
                      ))}
                    </div>
                    <span className="ed-help">{qualityNote(t, choice.quality)}</span>
                  </div>

                  <hr className="insp-divider" />

                  <div className="ed-group">
                    <button type="button" className="cv-adv-toggle" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((s) => !s)}>
                      <span>{w.advanced}</span>
                      <span className="cv-adv-state">{showAdvanced ? w.collapse : w.expand}</span>
                    </button>
                    {showAdvanced && (
                      <div className="cv-adv">
                        <div className="cv-grid">
                          <div className="ed-group">
                            <label className="ed-label" htmlFor="cv-container">
                              {w.container}
                            </label>
                            <select
                              id="cv-container"
                              className="cv-select"
                              value={choice.container}
                              onChange={(e) => set({ container: e.target.value as ConvertChoice["container"] })}
                            >
                              {containersFor(choice.codec).map((c) => (
                                <option key={c} value={c} disabled={c === "webm" && webmWithoutOpus}>
                                  {CONTAINER_LABELS[c]}
                                  {c === "webm" && webmWithoutOpus ? ` ${w.noLibopus}` : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="ed-group">
                            <label className="ed-label" htmlFor="cv-resolution">
                              {w.resolution}
                            </label>
                            <select
                              id="cv-resolution"
                              className="cv-select"
                              value={choice.resolution}
                              onChange={(e) => set({ resolution: e.target.value as ConvertChoice["resolution"] })}
                            >
                              {resolutions(t).map((r) => (
                                <option key={r.value} value={r.value}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <SpeedGroup t={t} speed={choice.speed} onSpeed={(speed) => set({ speed })} withAudio={choice.audio !== "none"} />
                        <div className="ed-group">
                          <label className="ed-label" htmlFor="cv-frame-rate">
                            {w.frameRate}
                          </label>
                          <select
                            id="cv-frame-rate"
                            className="cv-select"
                            value={choice.frameRate === null ? "" : String(choice.frameRate)}
                            onChange={(e) => set({ frameRate: e.target.value === "" ? null : Number(e.target.value) })}
                          >
                            {frameRates(t, choice.frameRate).map((r) => (
                              <option key={r.label} value={r.value === null ? "" : String(r.value)}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                          <span className="ed-help">{w.frameRateHelp}</span>
                        </div>
                        <div className="ed-group">
                          <label className="ed-label" htmlFor="cv-audio">
                            {w.audio}
                          </label>
                          <select
                            id="cv-audio"
                            className="cv-select"
                            value={choice.audio}
                            onChange={(e) => set({ audio: e.target.value as ConvertChoice["audio"] })}
                          >
                            {audioChoices(t).map((a) => (
                              <option key={a.value} value={a.value}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                          <span className="ed-help">
                            {choice.audio === "none"
                              ? t.exportPanel.audioRemoveNote
                              : speedValue(choice.speed) !== null
                                ? w.audioSpeed
                                : choice.container === "webm"
                                  ? w.audioWebm
                                  : w.audioCopy}
                          </span>
                        </div>
                        <div className="cv-checks">
                          <label>
                            <input
                              type="checkbox"
                              checked={choice.tenBit && holdsTenBit(choice.codec)}
                              disabled={!holdsTenBit(choice.codec)}
                              onChange={() => set({ tenBit: !choice.tenBit })}
                            />
                            <span>
                              {t.queueView.tenBit} <span className="ed-help">· {w.tenBitAuto}</span>
                            </span>
                          </label>
                          <label>
                            <input type="checkbox" checked={choice.skipSame} onChange={() => set({ skipSame: !choice.skipSame })} />
                            <span>{w.skipSame}</span>
                          </label>
                        </div>
                        {choice.codec === "hevc" && choice.container !== "mkv" && (
                          <span className="ed-help">{w.hvc1(CONTAINER_LABELS[choice.container])}</span>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              <hr className="insp-divider" />

              <div className="ed-save cv-save">
                <div className="cv-row">
                  <span className="ed-label">{choice.outputDir ? w.saveChosen : w.saveNext}</span>
                  <span className="cv-save-actions">
                    {choice.outputDir && (
                      <button type="button" className="link small" onClick={() => set({ outputDir: null })}>
                        {w.toOriginalFolder}
                      </button>
                    )}
                    <button type="button" className="link small" onClick={() => void pickOutputDir()}>
                      {w.change}
                    </button>
                  </span>
                </div>
                {choice.outputDir && (
                  <span className="mono cv-path" title={choice.outputDir}>
                    {choice.outputDir}
                  </span>
                )}
                <label className="cv-name-rule">
                  <span className="mono">{t.convert.namePlaceholder}</span>
                  <input
                    className="ed-input mono"
                    aria-label={w.suffix}
                    aria-invalid={suffixWhy !== null}
                    value={suffixOf(choice)}
                    placeholder={w.suffixEmpty}
                    spellCheck={false}
                    onChange={(e) => set({ suffix: e.target.value === defaultSuffix(choice.codec) ? null : e.target.value })}
                  />
                  <span className="mono">.{choice.container}</span>
                </label>
                <span className={suffixWhy ? "error small" : "ed-help"}>{suffixWhy ?? w.nameRule(outputPattern(t, choice))}</span>
              </div>
            </div>
          </div>

          <div className="ed-aside-foot cv-start">
            <div className="cv-totals">
              <span className="cv-total">{totalsLine(t, totals)}</span>
              {estimate && (
                <span className={`cv-est-total${estimate.saving ? " mono" : ""}${estimates.stale ? " stale" : ""}`}>
                  {estimate.text}
                  {estimate.saving && <span className="cv-saving"> ({estimate.saving})</span>}
                </span>
              )}
            </div>
            {estimate?.note && <span className="ed-help">{estimate.note}</span>}
            <button
              type="button"
              className="ed-export"
              disabled={totals.count === 0 || starting || blocked !== null}
              title={blocked ?? undefined}
              onClick={() => void start()}
            >
              {starting ? t.exportPanel.queuing : w.start(totals.count)}
            </button>
            {blocked && totals.count > 0 && <span className="ed-help">{blocked}</span>}
            {started && started.queued.length > 0 && (
              <p className="ed-help cv-queued-note">
                {w.queued(started.queued.length)}{" "}
                <button type="button" className="link small" onClick={onOpenQueue}>
                  {t.exportPanel.seeQueue}
                </button>
              </p>
            )}
            {started && started.refused.length > 0 && (
              <div className="error small">
                {w.refused(started.refused.length)}
                <ul className="cv-refused">
                  {started.refused.map((r) => (
                    <li key={r.path}>
                      <b>{nameOf(r.path)}</b> — {say(t, r.error)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {startError && <p className="error small">{say(t, startError)}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
