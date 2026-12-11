import { useT } from "../lib/i18n/I18n";
import { say } from "../lib/i18n/text";
import type { EncoderReport, Msg } from "../lib/ipc";
import { type ColumnDef, useColumnResize } from "../lib/useColumnResize";

interface Props {
  enabled: boolean;
  busy: boolean;
  report: EncoderReport | null;
  error: Msg | null;
  onRun: () => void;
}

const CODEC: Record<string, string> = { hevc: "H.265", av1: "AV1", h264: "H.264" };

const ENC_COLUMNS: readonly ColumnDef[] = [
  { key: "encoder", defaultWidth: 180, minWidth: 110 },
  { key: "codec", defaultWidth: 80, minWidth: 64 },
  { key: "kind", defaultWidth: 96, minWidth: 70 },
  { key: "result", defaultWidth: 112, minWidth: 84 },
  { key: "time", defaultWidth: 84, minWidth: 64 },
  { key: "error", defaultWidth: null, minWidth: 140 },
];

export function EncoderPanel({ enabled, busy, report, error, onRun }: Props) {
  const t = useT();
  const w = t.diag.encoders;
  const cols = useColumnResize(ENC_COLUMNS);

  const renderResizer = (key: string) => (
    <div
      className={cols.activeKey === key ? "col-resizer active" : "col-resizer"}
      role="separator"
      aria-orientation="vertical"
      title={t.convertScreen.colResizeTitle}
      onPointerDown={(e) => cols.startResize(key, e)}
      onDoubleClick={() => cols.resetColumn(key)}
    />
  );

  return (
    <section className="panel" aria-labelledby="enc-title">
      <div className="panel-head">
        <h2 id="enc-title">{w.title}</h2>
        <button type="button" className="btn" onClick={onRun} disabled={!enabled || busy}>
          {busy ? w.running : report ? t.setup.checkAgain : w.start}
        </button>
      </div>
      <p className="muted small">{w.sub}</p>
      {error && <p className="error">{say(t, error)}</p>}
      {report && (
        <>
          <p>
            {w.preferred} — H.265: <strong className="mono">{report.preferredHevc ?? w.none}</strong> · AV1:{" "}
            <strong className="mono">{report.preferredAv1 ?? w.none}</strong>
          </p>
          <div className="table-wrap">
            <table className="data data-resizable" style={{ minWidth: `${cols.totalMinWidth}px` }}>
              <colgroup>
                {ENC_COLUMNS.map((c) => {
                  const width = cols.widths[c.key];
                  return <col key={c.key} style={width !== null ? { width: `${width}px` } : undefined} />;
                })}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="cv-th-text">{w.col.encoder}</span>
                    {renderResizer("encoder")}
                  </th>
                  <th scope="col">
                    <span className="cv-th-text">{w.col.codec}</span>
                    {renderResizer("codec")}
                  </th>
                  <th scope="col">
                    <span className="cv-th-text">{w.col.kind}</span>
                    {renderResizer("kind")}
                  </th>
                  <th scope="col">
                    <span className="cv-th-text">{w.col.result}</span>
                    {renderResizer("result")}
                  </th>
                  <th scope="col" className="num">
                    <span className="cv-th-text">{w.col.time}</span>
                    {renderResizer("time")}
                  </th>
                  <th scope="col">
                    <span className="cv-th-text">{w.col.error}</span>
                    {renderResizer("error")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.tests.map((r) => (
                  <tr key={r.name}>
                    <th scope="row" className="mono" title={r.name}>
                      {r.name}
                    </th>
                    <td>{CODEC[r.codec] ?? r.codec}</td>
                    <td>{r.hardware ? w.hardware : "CPU"}</td>
                    <td className={r.ok ? "ok-text" : "warn-text"}>{r.ok ? w.ok : w.failed}</td>
                    <td className="num mono">{r.millis}ms</td>
                    <td className="small muted" title={r.error ? say(t, r.error) : undefined}>
                      {r.error ? say(t, r.error) : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.tests.length === 0 && <p className="muted">{w.noneToTest}</p>}
        </>
      )}
    </section>
  );
}
