// Diagnostics (Phase 0 verification): embeddable inside Settings -> System Diagnostics tab.

import { useEffect, useMemo, useState } from "react";
import { EncoderPanel } from "./EncoderPanel";
import { MediaPanel } from "./MediaPanel";
import { ReportPanel } from "./ReportPanel";
import { TrimPanel } from "./TrimPanel";
import { sourceLabel } from "../features/setup/setupView";
import { useT } from "../lib/i18n/I18n";
import { say } from "../lib/i18n/text";
import { api, type EncoderReport, type LocateResult, type Msg, type PlatformInfo, type ProbeResult, toMsg } from "../lib/ipc";
import { codecMatrix, hasFrameCallback, type PlaybackStatus } from "../lib/playback";

interface Props {
  platform: PlatformInfo | null;
  locate: LocateResult | null;
  locating: boolean;
  onOpenSetup: () => void;
  embedded?: boolean;
}

export function DiagnosticsScreen({ platform, locate, locating, onOpenSetup, embedded = false }: Props) {
  const t = useT();
  const w = t.diag;
  const [encoders, setEncoders] = useState<EncoderReport | null>(null);
  const [encBusy, setEncBusy] = useState(false);
  const [encError, setEncError] = useState<Msg | null>(null);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeError, setProbeError] = useState<Msg | null>(null);
  const [playback, setPlayback] = useState<PlaybackStatus>({ state: "idle" });
  const [trim, setTrim] = useState<string | null>(null);
  const [proxyNote, setProxyNote] = useState<string | null>(null);
  const [timelineNote, setTimelineNote] = useState<string | null>(null);
  const matrix = useMemo(codecMatrix, []);
  const frameCallback = useMemo(hasFrameCallback, []);

  const info = locate?.info ?? null;
  const ready = !!info?.meetsMinimum;
  const ffmpegPath = ready ? info!.ffmpegPath : null;
  useEffect(() => setEncoders(null), [ffmpegPath]);

  const runEncoders = async () => {
    setEncBusy(true);
    setEncError(null);
    try {
      setEncoders(await api.testEncoders());
    } catch (e) {
      setEncError(toMsg(e));
    } finally {
      setEncBusy(false);
    }
  };

  const openFile = async (path: string) => {
    setProbeBusy(true);
    setProbeError(null);
    setTrim(null);
    try {
      setProbe(await api.probeMedia(path));
    } catch (e) {
      setProbe(null);
      setPlayback({ state: "idle" });
      setProbeError(toMsg(e));
    } finally {
      setProbeBusy(false);
    }
  };

  const body = (
    <div className="st-diag-stack">
      <p className="intro">{w.intro}</p>
      <section className="panel" aria-labelledby="ffmpeg-title">
        <div className="panel-head">
          <h2 id="ffmpeg-title">1 · FFmpeg</h2>
          <button type="button" className="btn" onClick={onOpenSetup}>
            {w.toSetup}
          </button>
        </div>
        <p className={ready ? "ok-text" : "warn-text"} role="status">
          {locating && !ready
            ? t.setup.searching
            : ready && info
              ? w.ffmpegReady(
                  `FFmpeg ${info.release ?? info.version} · ${sourceLabel(t, info.source)} · libavcodec ${info.libavcodecMajor ?? "?"}`,
                  locate?.minVersion ?? "6.0",
                )
              : w.ffmpegMissing(locate?.problem ? say(t, locate.problem) : "")}
        </p>
        {ready && info && (
          <p className="mono small muted">
            {info.ffmpegPath} · ffprobe {info.ffprobePath}
          </p>
        )}
      </section>
      <EncoderPanel enabled={ready} busy={encBusy} report={encoders} error={encError} onRun={runEncoders} />
      <MediaPanel
        enabled={ready}
        busy={probeBusy}
        probe={probe}
        error={probeError}
        playback={playback}
        matrix={matrix}
        frameCallback={frameCallback}
        onOpen={openFile}
        onPlayback={setPlayback}
        onProxyNote={setProxyNote}
        onTimelineNote={setTimelineNote}
      />
      <TrimPanel enabled={ready} probe={probe} onFinished={setTrim} />
      <ReportPanel
        platform={platform}
        locate={locate}
        encoders={encoders}
        probe={probe}
        playback={playback}
        matrix={matrix}
        frameCallback={frameCallback}
        trim={trim}
        proxy={proxyNote}
        timeline={timelineNote}
      />
    </div>
  );

  if (embedded) return body;

  return (
    <div className="app">
      <main className="content">{body}</main>
    </div>
  );
}
