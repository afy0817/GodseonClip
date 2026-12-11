// Editor workspace: single integrated header (open + hover file info popover + view toggle + live
// activity pill), stage, protected transport bar, zoomable timeline with viewport navigator slider,
// and 5-tab right inspector (range · picture · masks · PIP | export) with fixed Export Dock.

import { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { pickOverlayFile, pickVideoFile } from "../../lib/files";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import {
  api,
  type Crop,
  type Effects,
  type ExportRequest,
  type FfmpegInfo,
  isMovFamily,
  type Mask,
  type Msg,
  type Overlay,
  type OverlaySource,
  type ProbeResult,
  type QueueItem,
  toMsg,
  type VideoStream,
} from "../../lib/ipc";
import type { PlaybackStatus } from "../../lib/playback";
import { formatBytes, formatTime } from "../../lib/time";
import type { QueueState } from "../../lib/useQueue";
import { useOpenNotify } from "../notify/Notify";
import { usePanelMode } from "../presets/PanelMode";
import { CutSection, type Marks, NO_MARKS } from "./CutSection";
import { addRange, keepFromRemoved, minKeepLength, type Range, settle } from "./cutList";
import {
  isNone,
  MAX_MASKS,
  MAX_OVERLAYS,
  NO_EFFECTS,
  newMask,
  newOverlay,
  type Orientation,
  overlayAfterTurn,
  planEffects,
  sameOrientation,
  settled,
  uprightSize,
} from "./effects";
import { type EffectsNote, EffectsNoteBar, EffectsSection } from "./EffectsSection";
import { DEFAULT_EXPORT, type EditorMode, encoderFor, type ExportChoice, isWholeFile, removesAudio, requestOptions, targetCodec } from "./exportOptions";
import { ExportFooter, type ExportProps, ExportSection } from "./ExportSection";
import { codecLabel, containerLabel, frameStart, stepFrame, typedFrameStart } from "./format";
import { FolderIcon, InfoIcon } from "./icons";
import { losslessCutPreview } from "./losslessCut";
import { MaskSection } from "./MaskSection";
import { OverlaySection } from "./OverlaySection";
import { PanelTabs, tabId, tabPanelId } from "./PanelTabs";
import { type PanelTab, tabBadges } from "./panelView";
import { keyBelongsToTarget, REPEATING, type Shortcut, shortcutFor } from "./shortcuts";
import { type FfmpegState, Stage } from "./Stage";
import { Timeline } from "./Timeline";
import { TopBar } from "./TopBar";
import { Transport } from "./Transport";
import { losslessPreview, trimProblem } from "./trim";
import type { TrimEdge } from "./trimHandles";
import { TrimSection } from "./TrimSection";
import { useExportEncoders } from "./useExportEncoders";
import { useExportEstimate } from "./useExportEstimate";
import { useFileDrop } from "./useFileDrop";
import { usePlayer } from "./usePlayer";
import { useProxy } from "./useProxy";
import "./editor.css";

interface Props {
  active: boolean;
  ffmpeg: FfmpegState & { info: FfmpegInfo | null };
  mode: EditorMode;
  onMode: (m: EditorMode) => void;
  incoming?: { id: number; path: string } | null;
  queue: QueueState;
  onOpenSettings: () => void;
}

interface Cuts {
  removed: Range[];
  selected: number | null;
}

const NO_CUTS: Cuts = { removed: [], selected: null };
const DEFAULT_CUT_LENGTH = 5;

export function EditorScreen({ active, ffmpeg, mode, onMode, incoming, queue, onOpenSettings }: Props) {
  const t = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<Msg | null>(null);
  const [original, setOriginal] = useState<PlaybackStatus>({ state: "idle" });
  const [proxyStatus, setProxyStatus] = useState<PlaybackStatus>({ state: "idle" });
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [cuts, setCuts] = useState<Cuts>(NO_CUTS);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [exportChoice, setExportChoice] = useState<ExportChoice>(DEFAULT_EXPORT);
  const [panelMode, setPanelMode] = usePanelMode("export");
  const [effects, setEffects] = useState<Effects>(NO_EFFECTS);
  const [rememberedCrop, setRememberedCrop] = useState<Crop | null>(null);
  const [fxNote, setFxNote] = useState<EffectsNote>(null);
  const [stageView, setStageView] = useState<"edit" | "result">("edit");
  const [tab, setTab] = useState<PanelTab>("range");
  const [maskSel, setMaskSel] = useState<number | null>(null);
  const [rememberedMasks, setRememberedMasks] = useState<Mask[]>([]);
  const [overlaySel, setOverlaySel] = useState<number | null>(null);
  const [rememberedOverlays, setRememberedOverlays] = useState<Overlay[]>([]);
  const [rememberedTurn, setRememberedTurn] = useState<Orientation>(NO_EFFECTS);
  const [overlaySources, setOverlaySources] = useState<Record<string, OverlaySource>>({});
  const [addingOverlay, setAddingOverlay] = useState(false);
  const [overlayError, setOverlayError] = useState<Msg | null>(null);
  const [starting, setStarting] = useState(false);
  const [exportError, setExportError] = useState<Msg | null>(null);
  const [followedId, setFollowedId] = useState<number | null>(null);
  const [queued, setQueued] = useState<QueueItem | null>(null);
  const seenInQueue = useRef(false);
  const openNotify = useOpenNotify();
  const fromQueue = followedId === null ? undefined : queue.items.find((i) => i.id === followedId);
  if (fromQueue) seenInQueue.current = true;
  const followed = fromQueue ?? (!seenInQueue.current && queued?.id === followedId ? queued : null);

  const info = probe?.info ?? null;
  const v = info?.video ?? null;
  const duration = info?.duration ?? 0;
  const needsProxy = v !== null && (original.state === "error" || original.state === "audio-only");
  const proxy = useProxy(info, needsProxy);
  const onProxy = proxy.path !== null;
  const src = info ? convertFileSrc(proxy.path ?? info.path) : "";
  const player = usePlayer(videoRef, info, src);
  const { pause, seek } = player;

  useEffect(() => {
    setProxyStatus({ state: proxy.path ? "loading" : "idle" });
  }, [proxy.path]);

  useEffect(() => {
    if (!active) pause();
  }, [active, pause]);

  const canOpen = ffmpeg.ready && !opening;
  const dropBlocked = !ffmpeg.ready
    ? ffmpeg.locating
      ? t.editor.dropLocating
      : t.editor.dropNeedsFfmpeg
    : opening
      ? t.editor.dropOpening
      : null;

  const openPath = useCallback(
    async (path: string) => {
      setOpening(true);
      setOpenError(null);
      try {
        const r = await api.probeMedia(path);
        pause();
        if (r.info.path !== probe?.info.path) setOriginal({ state: "loading" });
        setRange({ start: 0, end: r.info.duration });
        setCuts(NO_CUTS);
        setMarks(NO_MARKS);
        setEffects(NO_EFFECTS);
        setRememberedCrop(null);
        setFxNote(null);
        setStageView("edit");
        setMaskSel(null);
        setRememberedMasks([]);
        setOverlaySel(null);
        setRememberedOverlays([]);
        setOverlayError(null);
        setExportError(null);
        setFollowedId(null);
        setQueued(null);
        setProbe(r);
      } catch (e) {
        setOpenError(toMsg(e));
      } finally {
        setOpening(false);
      }
    },
    [pause, probe?.info.path],
  );

  const openedId = useRef(0);
  useEffect(() => {
    if (!incoming || !ffmpeg.ready || incoming.id === openedId.current) return;
    openedId.current = incoming.id;
    void openPath(incoming.path);
  }, [incoming, ffmpeg.ready, openPath]);

  const busy = useRef(false);
  const once = async (run: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await run();
    } finally {
      busy.current = false;
    }
  };
  const open = () =>
    once(async () => {
      const path = await pickVideoFile(t);
      if (path) await openPath(path);
    });
  const dragged = useFileDrop(active, (paths) => {
    if (canOpen) void once(() => openPath(paths[0]));
  });

  const status = (el: HTMLVideoElement): PlaybackStatus =>
    el.videoWidth > 0 ? { state: "ok", width: el.videoWidth, height: el.videoHeight } : { state: "audio-only" };
  const setStatus = onProxy ? setProxyStatus : setOriginal;
  const onLoadedMetadata = (el: HTMLVideoElement) => {
    setStatus(status(el));
    player.restore();
  };
  const onError = (el: HTMLVideoElement) => {
    const code = el.error?.code ?? 0;
    setStatus({ state: "error", code });
  };

  const markIn = () => {
    const pos = frameStart(player.now, v);
    if (mode === "cut") setMarks((m) => ({ start: pos, end: m.end !== null && m.end > pos ? m.end : null }));
    else setRange((r) => ({ start: pos, end: pos >= r.end ? duration : r.end }));
  };
  const markOut = () => {
    const pos = Math.min(duration, frameStart(player.now, v));
    if (mode === "cut") setMarks((m) => ({ start: m.start !== null && m.start < pos ? m.start : null, end: pos }));
    else setRange((r) => ({ start: pos <= r.start ? 0 : r.start, end: pos }));
  };

  const editCutEdge = (index: number, edge: TrimEdge, value: number) => {
    const cur = cuts.removed[index];
    if (!cur) return;
    const snapped = edge === "start" ? typedFrameStart(value, v) : Math.min(duration, typedFrameStart(value, v));
    let next: Range;
    if (edge === "start") {
      const start = Math.max(0, Math.min(duration, snapped));
      next = start < cur.end ? { start, end: cur.end } : { start, end: Math.min(duration, stepFrame(start, 1, v)) };
    } else {
      const end = Math.max(0, Math.min(duration, snapped));
      next = end > cur.start ? { start: cur.start, end } : { start: Math.max(0, stepFrame(end, -1, v)), end };
    }
    setCuts((c) => {
      const updated = c.removed.map((r, i) => (i === index ? next : r));
      const { ranges, index: selected } = settle(updated, index, duration);
      return { removed: ranges, selected };
    });
  };

  const nextCut = info ? cutToAdd(marks, player.now, duration, v) : null;
  const addCut = () => {
    if (!nextCut) return;
    setCuts((c) => {
      const { ranges, index } = addRange(c.removed, nextCut.range, duration);
      return { removed: ranges, selected: index };
    });
    setMarks(NO_MARKS);
    setTab("range");
  };
  const deleteCut = (index: number | null) => {
    if (index === null) return;
    setCuts((c) => ({ removed: c.removed.filter((_, i) => i !== index), selected: null }));
  };
  const selectCut = (index: number | null, seekTo = false) => {
    setCuts((c) => ({ ...c, selected: index }));
    if (index !== null) setTab("range");
    if (seekTo && index !== null && cuts.removed[index]) {
      pause();
      seek(cuts.removed[index].start);
    }
  };
  const dragCut = useCallback(
    (index: number, edge: TrimEdge, pos: number) => {
      pause();
      setCuts((c) => ({
        removed: c.removed.map((r, i) => (i !== index ? r : edge === "start" ? { ...r, start: pos } : { ...r, end: pos })),
        selected: index,
      }));
      seek(pos);
    },
    [pause, seek],
  );
  const dragCutEnd = useCallback(
    (index: number) =>
      setCuts((c) => {
        const { ranges, index: selected } = settle(c.removed, index, duration);
        return { removed: ranges, selected };
      }),
    [duration],
  );

  const dragTrim = useCallback(
    (edge: TrimEdge, pos: number) => {
      pause();
      setRange((r) => (edge === "start" ? { ...r, start: pos } : { ...r, end: pos }));
      seek(pos);
    },
    [pause, seek],
  );

  const shortcuts = useRef<Record<Shortcut, () => void>>(null!);
  shortcuts.current = {
    markIn,
    markOut,
    prevFrame: () => player.stepFrames(-1),
    nextFrame: () => player.stepFrames(1),
    back1s: () => player.jump(-1),
    forward1s: () => player.jump(1),
    togglePlay: player.toggle,
    addRange: () => {
      if (mode === "cut") addCut();
    },
    deleteRange: () => {
      if (mode === "cut") deleteCut(cuts.selected);
    },
  };
  const hasFile = info !== null;
  useEffect(() => {
    if (!active || !hasFile) return;
    let spaceDown = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const s = shortcutFor(e);
      if (!s || keyBelongsToTarget(e.target as HTMLElement | null, s)) return;
      e.preventDefault();
      if (s === "togglePlay") spaceDown = true;
      if (e.repeat && !REPEATING.has(s)) return;
      shortcuts.current[s]();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (spaceDown && (e.code === "Space" || e.key === " ")) {
        spaceDown = false;
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [active, hasFile]);

  const cutMode = mode === "cut";
  const problem = info ? trimProblem(t, range.start, range.end, duration) : null;
  const lossless = probe && !problem ? losslessPreview(probe, range.start, range.end) : null;
  const keep = info && v ? keepFromRemoved(cuts.removed, duration, minKeepLength(v.fps)) : [];
  const choice: ExportChoice = !v ? DEFAULT_EXPORT : exportChoice;
  const precise = choice.mode === "precise";
  const losslessCut =
    cutMode && probe && v && !precise ? losslessCutPreview(keep, probe.keyframes, duration, isMovFamily(probe.info.formatName)) : null;
  const toPrecise = v ? () => setExportChoice((c) => ({ ...c, mode: "precise" })) : null;
  const effectsOn = v !== null && !isNone(effects);
  const planned = v ? planEffects(v, effects) : { plan: null, error: null };

  const changeEffects = (next: Effects) => {
    if (!v) return;
    let e = settled(v, next);
    if (!sameOrientation(effects, e) && e.overlays.length > 0) {
      const s = uprightSize(v);
      e = { ...e, overlays: e.overlays.map((o) => ({ ...o, ...overlayAfterTurn(o, s, effects, e) })) };
    }
    if (e.crop) setRememberedCrop(e.crop);
    setEffects(e);
    if (!isNone(e) && choice.mode === "lossless") {
      setExportChoice((c) => ({ ...c, mode: "precise" }));
      setFxNote("precise");
    } else if (fxNote === "off" || isNone(e)) setFxNote(null);
  };

  const masks = effects.masks;
  const setMasks = (next: Mask[]) => changeEffects({ ...effects, masks: next });
  const addMask = () => {
    if (!v || masks.length >= MAX_MASKS) return;
    setMasks([...masks, newMask(uprightSize(v), duration)]);
    setRememberedMasks([]);
    setMaskSel(masks.length);
  };
  const deleteMask = (i: number) => {
    setMasks(masks.filter((_, k) => k !== i));
    setMaskSel((s) => (s === null || s === i ? null : s > i ? s - 1 : s));
  };
  const changeMask = (i: number, patch: Partial<Mask>) => setMasks(masks.map((m, k) => (k === i ? { ...m, ...patch } : m)));
  const selectMask = (i: number | null) => {
    setMaskSel(i);
    if (i !== null) setTab("masks");
  };
  const restoreMasks = () => {
    setMasks(rememberedMasks);
    setRememberedMasks([]);
    setMaskSel(rememberedMasks.length > 0 ? 0 : null);
  };

  const overlays = effects.overlays;
  const setOverlays = (next: Overlay[]) => changeEffects({ ...effects, overlays: next });
  const addOverlay = async () => {
    if (!v || overlays.length >= MAX_OVERLAYS || addingOverlay) return;
    setOverlayError(null);
    const path = await pickOverlayFile(t);
    if (!path) return;
    setAddingOverlay(true);
    try {
      const source = await api.probeOverlay(path);
      setOverlaySources((m) => ({ ...m, [source.path]: source }));
      setOverlays([...overlays, newOverlay(uprightSize(v), effects, source, frameStart(player.now, v), duration)]);
      setRememberedOverlays([]);
      setOverlaySel(overlays.length);
    } catch (e) {
      setOverlayError(toMsg(e));
    } finally {
      setAddingOverlay(false);
    }
  };
  const deleteOverlay = (i: number) => {
    setOverlays(overlays.filter((_, k) => k !== i));
    setOverlaySel((s) => (s === null || s === i ? null : s > i ? s - 1 : s));
  };
  const changeOverlay = (i: number, patch: Partial<Overlay>) => setOverlays(overlays.map((o, k) => (k === i ? { ...o, ...patch } : o)));
  const selectOverlay = (i: number | null) => {
    setOverlaySel(i);
    if (i !== null) setTab("overlays");
  };
  const restoreOverlays = () => {
    const s = v ? uprightSize(v) : null;
    setOverlays(s ? rememberedOverlays.map((o) => ({ ...o, ...overlayAfterTurn(o, s, rememberedTurn, effects) })) : rememberedOverlays);
    setRememberedOverlays([]);
    setOverlaySel(rememberedOverlays.length > 0 ? 0 : null);
  };

  const changeChoice = (c: ExportChoice) => {
    if (c.mode === "lossless" && effectsOn) {
      if (masks.length > 0) setRememberedMasks(masks);
      if (overlays.length > 0) {
        setRememberedOverlays(overlays);
        setRememberedTurn({ turn: effects.turn, flipH: effects.flipH, flipV: effects.flipV });
      }
      setOverlaySel(null);
      setMaskSel(null);
      setEffects(NO_EFFECTS);
      setStageView("edit");
      setFxNote("off");
    } else if (c.mode !== choice.mode) setFxNote(null);
    setExportChoice(c);
  };

  const exportEncoders = useExportEncoders((panelMode === "simple" || (precise && choice.codec !== "gif")) && ffmpeg.ready, ffmpeg.path, active);
  const encoderReady = !precise || encoderFor(exportEncoders.encoders, targetCodec(choice.codec, v?.codec)) !== null;
  const editReady = cutMode
    ? v !== null && cuts.removed.length > 0 && keep.length > 0 && (losslessCut?.problem ?? null) === null
    : lossless !== null;
  const canExport = ffmpeg.ready && editReady && encoderReady && !starting && planned.error === null;
  const keptLength = keep.reduce((s, r) => s + r.end - r.start, 0);
  const resultLength = cutMode
    ? editReady
      ? (losslessCut?.length ?? keptLength)
      : null
    : problem
      ? null
      : precise
        ? range.end - range.start
        : (lossless?.length ?? null);
  const whole = !cutMode && isWholeFile(range.start, range.end, duration);
  const request: ExportRequest | null = info
    ? {
        path: info.path,
        edit: cutMode ? { kind: "cut", removed: cuts.removed } : { kind: "trim", start: range.start, end: range.end },
        ...requestOptions(choice),
        effects: precise ? effects : NO_EFFECTS,
      }
    : null;
  const estimate = useExportEstimate(active && ffmpeg.ready && precise && editReady && encoderReady && planned.error === null ? request : null);

  const runExport = async () => {
    if (!request || !editReady) return;
    setStarting(true);
    setExportError(null);
    try {
      const item = await api.queueExport(request);
      seenInQueue.current = false;
      setQueued(item);
      setFollowedId(item.id);
      openNotify();
    } catch (e) {
      setExportError(toMsg(e));
    } finally {
      setStarting(false);
    }
  };

  const exportProps: ExportProps = {
    info,
    choice,
    onChoice: changeChoice,
    effectsOn,
    picture: precise ? (planned.plan?.size ?? null) : null,
    shown: v ? (planned.plan?.size ?? uprightSize(v)) : null,
    editor: mode,
    encoders: exportEncoders,
    length: resultLength,
    estimate,
    whole,
    canExport,
    item: followed,
    starting,
    error: exportError,
    onExport: runExport,
    panelMode,
    onPanelMode: setPanelMode,
    onOpenExport: () => setTab("export"),
    cards: {
      hasVideo: v !== null,
      hasAudio: (info?.audio.length ?? 0) > 0,
      effectsOn,
      encoders: exportEncoders.encoders,
      opus: ffmpeg.info?.features.libopus ?? true,
    },
  };

  const badges = tabBadges(cutMode, cuts.removed.length, effects);
  const kfCount = probe?.keyframes.length ?? 0;
  const avgGop = kfCount > 1 && duration > 0 ? (duration / kfCount).toFixed(2) : null;

  return (
    <div className="ed ed-split">
      <TopBar
        active={active}
        left={
          <>
            <button type="button" className="ed-btn" onClick={open} disabled={!canOpen}>
              <FolderIcon />
              {opening ? t.editor.reading : t.editor.open}
            </button>
            {info && (
              <div className="ed-file-wrap" tabIndex={0} aria-label={t.editor.fileInfoLabel}>
                <span className="ed-file-name">{info.fileName}</span>
                <span className="ed-file-info-icon" aria-hidden="true">
                  <InfoIcon />
                </span>
                <div className="ed-file-pop" role="tooltip">
                  <div className="ed-file-pop-head">
                    <div className="ed-file-pop-title">
                      <b>{info.fileName}</b>
                      <span className="mono">{info.path}</span>
                    </div>
                    <span className={`ed-file-pop-badge${onProxy ? " proxy" : ""}`}>
                      {onProxy ? t.editor.playbackProxy : t.editor.playbackOriginal}
                    </span>
                  </div>
                  <dl className="ed-file-pop-dl">
                    <dt>{t.diag.media.container}</dt>
                    <dd className="mono">{containerLabel(info.fileName, info.formatName)}</dd>
                    <dt>{t.diag.media.video}</dt>
                    <dd className="mono">
                      {v
                        ? `${codecLabel(v.codec)} · ${v.width}×${v.height}${v.fps ? ` · ${v.fps.toFixed(3).replace(/\.?0+$/, "")}fps` : ""}${v.hdr ? " · HDR" : ""}`
                        : t.diag.media.none}
                    </dd>
                    <dt>{t.diag.media.audio}</dt>
                    <dd className="mono">
                      {info.audio.length > 0
                        ? `${codecLabel(info.audio[0].codec)}${info.audio[0].channels ? ` · ${info.audio[0].channels}ch` : ""}${info.audio.length > 1 ? ` (+${info.audio.length - 1})` : ""}`
                        : t.diag.media.none}
                    </dd>
                    <dt>{t.diag.media.lengthSize}</dt>
                    <dd className="mono">
                      {formatTime(info.duration)}
                      {info.sizeBytes != null ? ` · ${formatBytes(info.sizeBytes)}` : ""}
                    </dd>
                    {v && (
                      <>
                        <dt>{t.timeline.keyframe}</dt>
                        <dd className="mono">{t.diag.media.keyframes(kfCount, avgGop)}</dd>
                      </>
                    )}
                  </dl>
                </div>
              </div>
            )}
          </>
        }
        center={
          info && (
            <>
              {effectsOn && planned.plan && (
                <div className="ed-view-seg" role="group" aria-label={t.effects.view}>
                  <button type="button" aria-pressed={stageView === "edit"} onClick={() => setStageView("edit")}>
                    {t.effects.viewEdit}
                  </button>
                  <button type="button" aria-pressed={stageView === "result"} onClick={() => setStageView("result")}>
                    {t.effects.viewResult(planned.plan.size[0], planned.plan.size[1])}
                  </button>
                </div>
              )}
              {onProxy && <span className="ed-proxy-chip">{t.stage.proxyBadge}</span>}
            </>
          )
        }
      />

      <div className="ed-body">
        <main className="ed-main">
          {info && openError && <p className="error ed-inline-err">{say(t, openError)}</p>}
          <Stage
            videoRef={videoRef}
            info={info}
            src={src}
            onProxy={onProxy}
            original={original}
            proxyStatus={proxyStatus}
            proxy={proxy}
            player={player}
            ffmpeg={ffmpeg}
            opening={opening}
            openError={openError}
            canOpen={canOpen}
            drop={dragged && { paths: dragged, blocked: dropBlocked }}
            onOpen={open}
            onOpenSettings={onOpenSettings}
            onLoadedMetadata={onLoadedMetadata}
            onError={onError}
            fx={
              v
                ? {
                    effects,
                    plan: planned.plan,
                    view: stageView,
                    onCrop: (crop) => {
                      changeEffects({ ...effects, crop });
                      setTab("picture");
                    },
                    maskSel,
                    onMaskSelect: selectMask,
                    onMaskChange: (i, rect) => {
                      changeMask(i, rect);
                      setTab("masks");
                    },
                    sources: overlaySources,
                    overlaySel,
                    onOverlaySelect: selectOverlay,
                    onOverlayChange: (i, rect) => {
                      changeOverlay(i, rect);
                      setTab("overlays");
                    },
                  }
                : null
            }
          />
          <Transport
            player={player}
            duration={duration}
            enabled={!!info}
            mode={mode}
            resultLength={resultLength}
            onMarkIn={markIn}
            onMarkOut={markOut}
            onAdd={nextCut ? addCut : null}
          />
          {probe ? (
            <Timeline
              key={probe.info.path}
              info={probe.info}
              keyframes={probe.keyframes}
              now={player.now}
              range={problem ? null : range}
              onSeek={seek}
              onTrimDrag={dragTrim}
              mode={mode}
              cuts={cuts.removed}
              selected={cuts.selected}
              marks={marks}
              onCutSelect={selectCut}
              onCutDrag={dragCut}
              onCutDragEnd={dragCutEnd}
              masks={masks}
              maskSel={maskSel}
              onMaskSelect={selectMask}
              onMaskTime={(i, edge, pos) => {
                pause();
                changeMask(i, edge === "start" ? { start: pos } : { end: pos });
                setTab("masks");
                seek(pos);
              }}
              overlays={overlays.map((o) => ({ start: o.start, end: o.end, image: overlaySources[o.path]?.kind === "image" }))}
              overlaySel={overlaySel}
              onOverlaySelect={selectOverlay}
              onOverlayTime={(i, edge, pos) => {
                pause();
                changeOverlay(i, edge === "start" ? { start: pos } : { end: pos });
                setTab("overlays");
                seek(pos);
              }}
            />
          ) : (
            <section className="ed-timeline empty" aria-label={t.timeline.title}>
              <span className="ed-tl-title">{t.timeline.title}</span>
              <p className="muted small">{t.editor.timelineEmpty}</p>
            </section>
          )}
        </main>

        <aside className="ed-aside" aria-label={t.editor.aside}>
          <PanelTabs active={tab} badges={badges} onSelect={setTab} />
          {fxNote && <EffectsNoteBar note={fxNote} onClose={() => setFxNote(null)} />}

          <div className="ed-aside-scroll">
            <div id={tabPanelId("range")} role="tabpanel" aria-labelledby={tabId("range")} hidden={tab !== "range"}>
              <div className="ed-mode-wrap">
                <div className="ed-mode-seg" role="group" aria-label={t.editor.rangeMode}>
                  <button type="button" aria-pressed={!cutMode} onClick={() => onMode("trim")}>
                    {t.kind.trim}
                  </button>
                  <button type="button" aria-pressed={cutMode} onClick={() => onMode("cut")}>
                    {t.kind.cut}
                  </button>
                </div>
              </div>
              <hr className="insp-divider" />
              {cutMode ? (
                <CutSection
                  enabled={v !== null}
                  noVideo={info !== null && v === null}
                  duration={duration}
                  removed={cuts.removed}
                  keep={keep}
                  selected={cuts.selected}
                  marks={marks}
                  next={nextCut}
                  now={player.now}
                  onSelect={(i) => selectCut(i, true)}
                  onDelete={deleteCut}
                  onAdd={addCut}
                  onClearMarks={() => setMarks(NO_MARKS)}
                  onEditCut={editCutEdge}
                  lossless={losslessCut}
                  bFrames={(v?.hasBFrames ?? 0) > 0}
                  onPrecise={toPrecise}
                />
              ) : (
                <TrimSection
                  enabled={!!info}
                  duration={duration}
                  start={range.start}
                  end={range.end}
                  onStart={(pos) => setRange((r) => ({ ...r, start: typedFrameStart(pos, v) }))}
                  onEnd={(pos) => setRange((r) => ({ ...r, end: Math.min(duration, typedFrameStart(pos, v)) }))}
                  lossless={lossless}
                  problem={problem}
                  precise={precise}
                  bFrames={(v?.hasBFrames ?? 0) > 0}
                  onPrecise={toPrecise}
                />
              )}
            </div>

            <div id={tabPanelId("picture")} role="tabpanel" aria-labelledby={tabId("picture")} hidden={tab !== "picture"}>
              <EffectsSection video={v} hasFile={info !== null} effects={effects} remembered={rememberedCrop} planned={planned} onChange={changeEffects} />
            </div>

            <div id={tabPanelId("masks")} role="tabpanel" aria-labelledby={tabId("masks")} hidden={tab !== "masks"}>
              <MaskSection
                video={v}
                hasFile={info !== null}
                duration={duration}
                now={player.now}
                masks={masks}
                selected={maskSel}
                remembered={rememberedMasks.length}
                onAdd={addMask}
                onSelect={setMaskSel}
                onDelete={deleteMask}
                onChange={changeMask}
                onRestore={restoreMasks}
              />
            </div>

            <div id={tabPanelId("overlays")} role="tabpanel" aria-labelledby={tabId("overlays")} hidden={tab !== "overlays"}>
              <OverlaySection
                video={v}
                hasFile={info !== null}
                hasAudio={(info?.audio.length ?? 0) > 0}
                muted={removesAudio(info, choice)}
                duration={duration}
                now={player.now}
                overlays={overlays}
                orientation={effects}
                sources={overlaySources}
                selected={overlaySel}
                remembered={rememberedOverlays.length}
                adding={addingOverlay}
                error={overlayError}
                onAdd={() => void addOverlay()}
                onSelect={setOverlaySel}
                onDelete={deleteOverlay}
                onChange={changeOverlay}
                onRestore={restoreOverlays}
              />
            </div>

            <div id={tabPanelId("export")} role="tabpanel" aria-labelledby={tabId("export")} hidden={tab !== "export"}>
              <ExportSection {...exportProps} />
            </div>
          </div>

          <div className="ed-aside-foot">
            <ExportFooter {...exportProps} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function cutToAdd(marks: Marks, now: number, duration: number, v: VideoStream | null): { range: Range; fromMarks: boolean } | null {
  if (!(duration > 0)) return null;
  const p = Math.min(duration, frameStart(now, v));
  let start: number;
  let end: number;
  if (marks.start !== null && marks.end !== null) [start, end] = [marks.start, marks.end];
  else if (marks.start !== null) [start, end] = [marks.start, p > marks.start ? p : marks.start + DEFAULT_CUT_LENGTH];
  else if (marks.end !== null) [start, end] = [p < marks.end ? p : marks.end - DEFAULT_CUT_LENGTH, marks.end];
  else [start, end] = [p, p + DEFAULT_CUT_LENGTH];
  start = Math.max(0, frameStart(Math.max(0, start), v));
  end = end >= duration ? duration : frameStart(end, v);
  if (end - start < (stepFrame(start, 1, v) - start) * 0.999) return null;
  return { range: { start, end }, fromMarks: marks.start !== null || marks.end !== null };
}
