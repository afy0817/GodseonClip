import {
  memo,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useT } from "../../lib/i18n/I18n";
import { say } from "../../lib/i18n/text";
import type { MediaInfo, ThumbnailStrip } from "../../lib/ipc";
import { formatTime } from "../../lib/time";
import type { Marks } from "./CutSection";
import { grabEdge, type Range, rangeIndexAt } from "./cutList";
import type { EditorMode } from "./exportOptions";
import { formatClock } from "./format";
import { dragHandleTime, grabHandle, type TrimEdge, type TrimRange } from "./trimHandles";
import { useTimelineData } from "./useTimelineData";
import { WaveCanvas } from "./WaveCanvas";

interface Props {
  info: MediaInfo;
  keyframes: number[];
  now: number;
  range: TrimRange | null;
  onSeek: (t: number) => void;
  onTrimDrag: (edge: TrimEdge, t: number) => void;
  mode: EditorMode;
  cuts: Range[];
  selected: number | null;
  marks: Marks;
  onCutSelect: (index: number | null) => void;
  onCutDrag: (index: number, edge: TrimEdge, t: number) => void;
  onCutDragEnd: (index: number) => void;
  masks: TrimRange[];
  maskSel: number | null;
  onMaskSelect: (index: number) => void;
  onMaskTime: (index: number, edge: TrimEdge, t: number) => void;
  overlays: (TrimRange & { image?: boolean })[];
  overlaySel: number | null;
  onOverlaySelect: (index: number) => void;
  onOverlayTime: (index: number, edge: TrimEdge, t: number) => void;
}

const THUMB_HEIGHT = 48;
const MAX_ZOOM = 10;
const MIN_VIEW_WIDTH = 1 / MAX_ZOOM;
const HANDLE_HIT_PX = 8;

type Gesture =
  | { kind: "scrub" }
  | { kind: "handle"; edge: TrimEdge | null; x0: number }
  | { kind: "cut-edge"; index: number; edge: TrimEdge | null; x0: number };

interface Viewport {
  /** Normalized left edge of visible window (0..1). */
  start: number;
  /** Normalized width of visible window (1/MAX_ZOOM..1). */
  width: number;
}

function clampView(start: number, width: number): Viewport {
  const w = Math.max(MIN_VIEW_WIDTH, Math.min(1, width));
  const s = Math.max(0, Math.min(1 - w, start));
  return { start: s, width: w };
}

function formatShortClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  const d = Math.floor((clamped - Math.floor(clamped)) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${d}`;
}

/**
 * Zoomable timeline with synchronized mask/PIP lanes and a bottom viewport navigator slider
 * (pan by dragging the thumb, zoom by dragging either edge handle, horizontal wheel pan, and Fit reset).
 */
export function Timeline(props: Props) {
  const { info, keyframes, now, range, onSeek, onTrimDrag, mode, cuts, selected, marks } = props;
  const { onCutSelect, onCutDrag, onCutDragEnd } = props;
  const dict = useT();
  const w = dict.timeline;
  const cutMode = mode === "cut";
  const duration = info.duration > 0 ? info.duration : 1;
  const v = info.video;
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const viewWidthPx = useElementWidth(viewportRef);
  const [view, setView] = useState<Viewport>({ start: 0, width: 1 });
  const zoom = 1 / view.width;
  const data = useTimelineData(info, () => timelineSize(viewportRef.current, info), zoom);
  const gesture = useRef<Gesture | null>(null);
  const [dragging, setDragging] = useState(false);
  const frame = useRef<{ x: number; raf: number } | null>(null);

  const timeAt = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / Math.max(1, r.width)) * duration));
  };

  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current.raf);
    },
    [],
  );

  // Follow playhead when zoomed in (except while the user is dragging on the track).
  useEffect(() => {
    if (view.width >= 0.999 || gesture.current) return;
    const f = Math.max(0, Math.min(1, now / duration));
    const margin = view.width * 0.08;
    if (f < view.start + margin || f > view.start + view.width - margin) {
      setView((cur) => clampView(f - cur.width / 2, cur.width));
    }
  }, [now, duration, view.width, view.start]);

  // Horizontal wheel panning over the zoomed timeline viewport.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (delta === 0) return;
      setView((cur) => {
        if (cur.width >= 0.999) return cur;
        e.preventDefault();
        return clampView(cur.start + (delta / Math.max(200, el.clientWidth)) * cur.width, cur.width);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const changeZoom = useCallback(
    (nextZoom: number) => {
      const z = Math.max(1, Math.min(MAX_ZOOM, nextZoom));
      const newW = 1 / z;
      setView((cur) => {
        const ph = Math.max(0, Math.min(1, now / duration));
        const inView = ph >= cur.start && ph <= cur.start + cur.width;
        const anchor = inView ? ph : cur.start + cur.width / 2;
        const rel = (anchor - cur.start) / cur.width;
        return clampView(anchor - rel * newW, newW);
      });
    },
    [now, duration],
  );

  const apply = (x: number, g: Gesture) => {
    if (g.kind === "scrub") {
      onSeek(timeAt(x));
      return;
    }
    if (g.kind === "cut-edge") {
      const r = cuts[g.index];
      if (!r) return;
      if (!g.edge) {
        if (Math.abs(x - g.x0) < 1) return;
        g.edge = x < g.x0 ? "start" : "end";
      }
      onCutDrag(g.index, g.edge, dragHandleTime(g.edge, timeAt(x), r, duration, v));
      return;
    }
    if (!range) return;
    if (!g.edge) {
      if (Math.abs(x - g.x0) < 1) return;
      g.edge = x < g.x0 ? "start" : "end";
    }
    onTrimDrag(g.edge, dragHandleTime(g.edge, timeAt(x), range, duration, v));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    const r = el.getBoundingClientRect();
    const px = (t: number) => (t / duration) * r.width;
    if (cutMode) {
      const edge = grabEdge(e.clientX - r.left, cuts.map((c) => ({ start: px(c.start), end: px(c.end) })), HANDLE_HIT_PX);
      if (edge) {
        const g: Gesture = { kind: "cut-edge", index: edge.index, edge: edge.edge === "either" ? null : edge.edge, x0: e.clientX };
        gesture.current = g;
        setDragging(true);
        onCutSelect(edge.index);
        if (g.edge) onCutDrag(edge.index, g.edge, g.edge === "start" ? cuts[edge.index].start : cuts[edge.index].end);
        return;
      }
      onCutSelect(rangeIndexAt(cuts, timeAt(e.clientX)));
      gesture.current = { kind: "scrub" };
      onSeek(timeAt(e.clientX));
      return;
    }
    const grabbed = range ? grabHandle(e.clientX - r.left, px(range.start), px(range.end), HANDLE_HIT_PX) : null;
    if (range && grabbed) {
      const edge = grabbed === "either" ? null : grabbed;
      gesture.current = { kind: "handle", edge, x0: e.clientX };
      setDragging(true);
      if (edge) onTrimDrag(edge, edge === "start" ? range.start : range.end);
      return;
    }
    gesture.current = { kind: "scrub" };
    onSeek(timeAt(e.clientX));
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    if (frame.current) {
      frame.current.x = e.clientX;
      return;
    }
    const pending = { x: e.clientX, raf: 0 };
    pending.raf = requestAnimationFrame(() => {
      frame.current = null;
      apply(pending.x, g);
    });
    frame.current = pending;
  };

  const endGesture = () => {
    const g = gesture.current;
    if (!g) return;
    if (frame.current) {
      cancelAnimationFrame(frame.current.raf);
      const x = frame.current.x;
      frame.current = null;
      apply(x, g);
    }
    gesture.current = null;
    setDragging(false);
    if (g.kind === "cut-edge") onCutDragEnd(g.index);
  };

  const pct = (t: number) => `${(Math.max(0, Math.min(duration, t)) / duration) * 100}%`;
  const t0 = view.start * duration;
  const t1 = (view.start + view.width) * duration;
  const rulerCount = Math.max(4, Math.min(8, Math.floor((viewWidthPx || 640) / 110)));
  const rulerMarks = Array.from({ length: rulerCount + 1 }, (_, i) => t0 + ((t1 - t0) * i) / rulerCount);
  const trackStyle = { width: `${zoom * 100}%`, transform: `translateX(${-view.start * 100}%)` };

  const status = [
    data.busy ? w.busy : null,
    !v ? w.noVideo : keyframes.length === 0 ? w.noKeyframes : null,
    info.audio.length === 0 ? w.noAudio : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="ed-timeline" aria-label={w.title}>
      <div className="ed-tl-head">
        <div className="ed-legend">
          <span className="ed-tl-title">{w.title}</span>
          {cutMode ? (
            <span className="ed-legend-item">
              <span className="ed-swatch cut" />
              {w.removed}
            </span>
          ) : (
            <span className="ed-legend-item">
              <span className="ed-swatch keep" />
              {w.kept}
            </span>
          )}
          <span className="ed-legend-item">
            <span className="ed-swatch keyframe" />
            {w.keyframe}
          </span>
          <span className="ed-legend-item">
            <span className="ed-swatch playhead" />
            {w.playhead}
          </span>
          {status && <span className="ed-legend-item muted">{status}</span>}
        </div>
        <div className="ed-tl-right">
          <span className="ed-tl-window mono">{w.viewRange(formatShortClock(t0), formatShortClock(t1))}</span>
          <label className="ed-zoom">
            <span>{w.zoom}</span>
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.1}
              value={Number(zoom.toFixed(1))}
              aria-valuetext={w.zoomValue(Number(zoom.toFixed(1)))}
              onChange={(e) => changeZoom(Number(e.target.value))}
            />
            <span className="ed-zoom-val mono">{zoom.toFixed(1)}×</span>
          </label>
        </div>
      </div>

      {/* Dynamic ruler synchronized with the visible viewport */}
      <div className="ed-ruler-bar mono" aria-hidden="true">
        {rulerMarks.map((tm, i) => (
          <span key={i}>{zoom > 2 ? formatShortClock(tm) : formatClock(tm)}</span>
        ))}
      </div>

      {/* Main Zoomable Track */}
      <div ref={viewportRef} className="ed-tl-viewport">
        <div
          ref={trackRef}
          style={trackStyle}
          className={dragging ? "ed-track handle-drag" : "ed-track"}
          role="slider"
          tabIndex={0}
          aria-label={w.trackLabel}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-valuenow={now}
          aria-valuetext={formatTime(now)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onLostPointerCapture={endGesture}
          onKeyDown={(e) => {
            if (e.key === "Home") {
              e.preventDefault();
              onSeek(0);
            } else if (e.key === "End") {
              e.preventDefault();
              onSeek(duration);
            }
          }}
        >
          <KeyframeTicks keyframes={keyframes} duration={duration} />
          <Thumbs strip={data.strip} duration={duration} />
          <WaveCanvas wave={data.wave} duration={duration} className="ed-wave" />
          {cutMode && <CutRanges cuts={cuts} selected={selected} marks={marks} duration={duration} />}
          {!cutMode && range && (
            <>
              <div className="ed-dim" style={{ left: 0, width: pct(range.start) }} />
              <div className="ed-dim" style={{ left: pct(range.end), right: 0 }} />
              <div className="ed-keep" style={{ left: pct(range.start), width: pct(range.end - range.start) }} />
              <div className="ed-handle" style={{ left: pct(range.start) }} />
              <div className="ed-handle" style={{ left: pct(range.end) }} />
              <RangeTags range={range} duration={duration} trackPx={(viewWidthPx || 640) * zoom} />
            </>
          )}
          <div className="ed-playhead" style={{ left: pct(now) }} />
        </div>
      </div>

      {/* Vertically aligned effect lanes (floating corner badges, synchronized zoom/pan) */}
      {props.masks.length > 0 && (
        <RangeLane
          title={dict.masks.lane}
          label={dict.masks.laneLabel}
          tag={(i) => `#${i + 1}`}
          trackStyle={trackStyle}
          masks={props.masks}
          selected={props.maskSel}
          now={now}
          duration={duration}
          video={v}
          onSelect={props.onMaskSelect}
          onTime={props.onMaskTime}
        />
      )}
      {props.overlays.length > 0 && (
        <RangeLane
          variant="overlay"
          title={dict.overlays.lane}
          label={dict.overlays.laneLabel}
          tag={(i) => `${props.overlays[i]?.image ? "▣" : "▶"} ${i + 1}`}
          trackStyle={trackStyle}
          masks={props.overlays}
          selected={props.overlaySel}
          now={now}
          duration={duration}
          video={v}
          onSelect={props.onOverlaySelect}
          onTime={props.onOverlayTime}
        />
      )}

      {/* Bottom Viewport Navigator Slider (pan + left/right zoom handles + minimap) */}
      <TimelineNavigator
        view={view}
        onChange={setView}
        duration={duration}
        now={now}
        cutMode={cutMode}
        range={range}
        cuts={cuts}
      />

      {data.thumbError && <p className="error small">{w.thumbError(say(dict, data.thumbError))}</p>}
      {data.waveError && <p className="error small">{w.waveError(say(dict, data.waveError))}</p>}
    </section>
  );
}

/** Bottom overview range bar: drag thumb to pan, drag either edge to zoom, click track to jump. */
function TimelineNavigator({
  view,
  onChange,
  duration,
  now,
  cutMode,
  range,
  cuts,
}: {
  view: Viewport;
  onChange: (next: Viewport) => void;
  duration: number;
  now: number;
  cutMode: boolean;
  range: TrimRange | null;
  cuts: Range[];
}) {
  const w = useT().timeline;
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragMode, setDragMode] = useState<"move" | "left" | "right" | null>(null);
  const pct = (t: number) => `${(Math.max(0, Math.min(duration, t)) / duration) * 100}%`;

  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".ed-tl-nav-thumb")) return;
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const frac = (e.clientX - r.left) / Math.max(1, r.width);
    onChange(clampView(frac - view.width / 2, view.width));
  };

  const onThumbDown = (e: PointerEvent<HTMLElement>, mode: "move" | "left" | "right") => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = trackRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const startX = e.clientX;
    const origStart = view.start;
    const origEnd = view.start + view.width;
    setDragMode(mode);

    const onMove = (ev: globalThis.PointerEvent) => {
      const df = (ev.clientX - startX) / Math.max(1, r.width);
      if (mode === "move") {
        onChange(clampView(origStart + df, origEnd - origStart));
      } else if (mode === "left") {
        const nextStart = Math.max(0, Math.min(origEnd - MIN_VIEW_WIDTH, origStart + df));
        onChange(clampView(nextStart, origEnd - nextStart));
      } else {
        const nextEnd = Math.min(1, Math.max(origStart + MIN_VIEW_WIDTH, origEnd + df));
        onChange(clampView(origStart, nextEnd - origStart));
      }
    };
    const onUp = () => {
      setDragMode(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const zoomed = view.width < 0.999;

  return (
    <div className="ed-tl-nav" role="group" aria-label={w.panLabel}>
      <span className="ed-tl-nav-label">{w.panLabel}</span>
      <div ref={trackRef} className="ed-tl-nav-track" title={w.panHint} onPointerDown={onTrackDown}>
        {!cutMode && range && (
          <span
            className="ed-tl-nav-mini keep"
            style={{ left: pct(range.start), width: pct(range.end - range.start) }}
            aria-hidden="true"
          />
        )}
        {cutMode &&
          cuts.map((c, i) => (
            <span
              key={i}
              className="ed-tl-nav-mini cut"
              style={{ left: pct(c.start), width: pct(c.end - c.start) }}
              aria-hidden="true"
            />
          ))}
        <span className="ed-tl-nav-ph" style={{ left: pct(now) }} aria-hidden="true" />
        <div
          className={dragMode ? "ed-tl-nav-thumb dragging" : "ed-tl-nav-thumb"}
          style={{ left: `${view.start * 100}%`, width: `${view.width * 100}%` }}
          onPointerDown={(e) => onThumbDown(e, "move")}
        >
          <span className="ed-tl-nav-grip" onPointerDown={(e) => onThumbDown(e, "left")} />
          <span className="ed-tl-nav-grip" onPointerDown={(e) => onThumbDown(e, "right")} />
        </div>
      </div>
      <button
        type="button"
        className="ed-btn ghost xs"
        disabled={!zoomed}
        title={w.fitAllTitle}
        onClick={() => onChange({ start: 0, width: 1 })}
      >
        {w.fitAll}
      </button>
    </div>
  );
}

function RangeTags({ range, duration, trackPx }: { range: TrimRange; duration: number; trackPx: number }) {
  const inText = `IN ${formatTime(range.start)}`;
  const outText = `OUT ${formatTime(range.end)}`;
  const inX = (range.start / duration) * trackPx;
  const outX = (range.end / duration) * trackPx;
  const inW = tagWidth(inText);
  const outW = tagWidth(outText);
  const inSpan = inX + TAG_GAP + inW > trackPx ? [inX - TAG_GAP - inW, inX - TAG_GAP] : [inX + TAG_GAP, inX + TAG_GAP + inW];
  const outSpan = outX - TAG_GAP - outW < 0 ? [outX + TAG_GAP, outX + TAG_GAP + outW] : [outX - TAG_GAP - outW, outX - TAG_GAP];
  const low = inSpan[0] < outSpan[1] + 4 && outSpan[0] < inSpan[1] + 4;
  const place = (t: number, span: number[], x: number) =>
    span[0] > x
      ? { className: "after", style: { left: `${(t / duration) * 100}%` } }
      : { className: "before", style: { right: `${(1 - t / duration) * 100}%` } };
  const a = place(range.start, inSpan, inX);
  const b = place(range.end, outSpan, outX);
  return (
    <>
      <span className={`ed-tag mono ${a.className}`} style={a.style}>
        {inText}
      </span>
      <span className={`ed-tag mono ${b.className}${low ? " low" : ""}`} style={b.style}>
        {outText}
      </span>
    </>
  );
}

const TAG_GAP = 6;

function CutRanges({ cuts, selected, marks, duration }: { cuts: Range[]; selected: number | null; marks: Marks; duration: number }) {
  const pct = (t: number) => `${(Math.max(0, Math.min(duration, t)) / duration) * 100}%`;
  const { start: ms, end: me } = marks;
  return (
    <>
      {cuts.map((c, i) => (
        <div key={i} className={i === selected ? "ed-cut selected" : "ed-cut"} style={{ left: pct(c.start), width: pct(c.end - c.start) }}>
          <span className="ed-cut-tag">#{i + 1}</span>
        </div>
      ))}
      {ms !== null && me !== null ? (
        <div className="ed-mark-range" style={{ left: pct(ms), width: pct(me - ms) }} />
      ) : (
        (ms ?? me) !== null && <div className="ed-mark-line" style={{ left: pct((ms ?? me)!) }} />
      )}
      {ms !== null && (
        <span className="ed-tag mono mark after" style={{ left: pct(ms) }}>
          I {formatTime(ms)}
        </span>
      )}
      {me !== null && (
        <span className={`ed-tag mono mark before${ms !== null ? " low" : ""}`} style={{ right: `${(1 - Math.min(duration, me) / duration) * 100}%` }}>
          O {formatTime(me)}
        </span>
      )}
    </>
  );
}

function RangeLane({
  title,
  label,
  tag,
  variant,
  trackStyle,
  masks,
  selected,
  now,
  duration,
  video,
  onSelect,
  onTime,
}: {
  title: string;
  label: string;
  tag: (index: number) => string;
  variant?: string;
  trackStyle: { width: string; transform: string };
  masks: TrimRange[];
  selected: number | null;
  now: number;
  duration: number;
  video: MediaInfo["video"];
  onSelect: (index: number) => void;
  onTime: (index: number, edge: TrimEdge, t: number) => void;
}) {
  const drag = useRef<{ index: number; edge: TrimEdge } | null>(null);
  const pct = (t: number) => `${(Math.max(0, Math.min(duration, t)) / duration) * 100}%`;
  const timeAt = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / Math.max(1, r.width)) * duration));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (t: number) => (t / duration) * r.width;
    const x = e.clientX - r.left;
    if (selected !== null && masks[selected]) {
      const m = masks[selected];
      const edge = grabHandle(x, px(m.start), px(m.end), HANDLE_HIT_PX);
      if (edge) {
        el.setPointerCapture(e.pointerId);
        drag.current = { index: selected, edge: edge === "either" ? (x < px(m.start) ? "start" : "end") : edge };
        return;
      }
    }
    const t = timeAt(el, e.clientX);
    const under = masks.map((m, i) => (t >= m.start && t < m.end ? i : -1)).filter((i) => i >= 0);
    if (under.length === 0) return;
    const cur = selected !== null ? under.indexOf(selected) : -1;
    onSelect(cur >= 0 ? under[(cur + 1) % under.length] : under[0]);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !masks[d.index]) return;
    onTime(d.index, d.edge, dragHandleTime(d.edge, timeAt(e.currentTarget, e.clientX), masks[d.index], duration, video));
  };
  const end = () => {
    drag.current = null;
  };
  return (
    <div className={variant ? `ed-mask-lane ${variant}` : "ed-mask-lane"} role="group" aria-label={label}>
      <span className="ed-mask-lane-badge" aria-hidden="true">
        {title}
      </span>
      <div
        className="ed-mask-lane-inner"
        style={trackStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {masks.map((m, i) => (
          <span key={i} className={i === selected ? "ed-mask-bar selected" : "ed-mask-bar"} style={{ left: pct(m.start), width: pct(m.end - m.start) }}>
            {tag(i)}
          </span>
        ))}
        <span className="ed-mask-lane-now" style={{ left: pct(now) }} aria-hidden="true" />
      </div>
    </div>
  );
}

function tagWidth(text: string): number {
  return text.length * 6.8 + 12;
}

const KeyframeTicks = memo(function KeyframeTicks({ keyframes, duration }: { keyframes: number[]; duration: number }) {
  const d = useMemo(
    () =>
      keyframes
        .filter((k) => k >= 0 && k <= duration)
        .map((k) => `M${k.toFixed(4)} 0V8`)
        .join(""),
    [keyframes, duration],
  );
  return (
    <svg className="ed-keyframes" viewBox={`0 0 ${duration} 8`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" shapeRendering="crispEdges" />
    </svg>
  );
});

const Thumbs = memo(function Thumbs({ strip, duration }: { strip: ThumbnailStrip | null; duration: number }) {
  const pct = (t: number) => `${(t / duration) * 100}%`;
  return (
    <div className="ed-thumbs" aria-hidden="true">
      {strip?.images.map((src, k) => (
        <img
          key={k}
          src={src}
          alt=""
          draggable={false}
          style={{ left: pct(strip.start + k * strip.interval), width: pct(strip.interval) }}
        />
      ))}
    </div>
  );
});

function timelineSize(view: HTMLElement | null, info: MediaInfo) {
  const width = view?.clientWidth || 900;
  const dpr = window.devicePixelRatio || 1;
  const v = info.video;
  let aspect = v && v.width > 0 && v.height > 0 ? v.width / v.height : 16 / 9;
  if (v?.rotation && Math.abs(v.rotation) % 180 === 90) aspect = 1 / aspect;
  const tileWidth = THUMB_HEIGHT * Math.min(3, Math.max(0.4, aspect));
  return {
    tiles: Math.max(4, Math.min(60, Math.round(width / tileWidth))),
    height: Math.min(360, Math.round(THUMB_HEIGHT * dpr)),
    buckets: Math.max(200, Math.min(20_000, Math.round(width * dpr * MAX_ZOOM))),
  };
}

function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
