// Settings workspace: 2-column master-detail layout with 100%-width content pane.
// Categories: FFmpeg engine, General & Language, App Update (hidden on MS Store MSIX),
// System Diagnostics (embedded), and App Info (version, developer, copyright, single bottom GitHub link).

import { getVersion } from "@tauri-apps/api/app";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState } from "react";
import { DiagnosticsScreen } from "../../components/DiagnosticsScreen";
import { useLanguage, useT } from "../../lib/i18n/I18n";
import { LANGUAGE_HEADING, LANGUAGE_NAMES, say } from "../../lib/i18n/text";
import { api, type EncoderReport, type Lang, type LocateResult, type Msg, type PlatformInfo, toMsg } from "../../lib/ipc";
import { CheckIcon, GithubIcon, WarningIcon } from "../editor/icons";
import { TopBar } from "../editor/TopBar";
import { UpdateCard, usePendingUpdate, useUpdateMeta } from "../update/Update";
import {
  type Feature,
  type FfmpegActions,
  featureList,
  guideLine,
  installGuides,
  type Os,
  OS_LABELS,
  osOf,
  pathPlaceholder,
  savedLine,
  setupStatus,
  usableInfo,
} from "./setupView";
import "../editor/editor.css";
import "./setup.css";

interface Props {
  active: boolean;
  platform: PlatformInfo | null;
  locate: LocateResult | null;
  locating: boolean;
  ffmpegActions: FfmpegActions;
  onOpenEditor: () => void;
}

type SettingsTab = "ffmpeg" | "general" | "update" | "diag" | "about";

const OSES: Os[] = ["macos", "windows", "linux"];
const REPO_URL = "https://github.com/afy0817/GodseonClip";
const RELEASES_URL = `${REPO_URL}/releases`;
const ISSUES_URL = `${REPO_URL}/issues`;
const PRIVACY_URL = `${REPO_URL}/blob/main/PRIVACY.md`;

function FeatureMark({ tone }: { tone: Feature["tone"] }) {
  if (tone === "ok") return <CheckIcon />;
  if (tone === "warn") return <WarningIcon />;
  return (
    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {tone === "pending" ? <path d="M12 3a9 9 0 1 0 9 9" /> : <path d="M6 12h12" />}
    </svg>
  );
}

export function SetupScreen(props: Props) {
  const { active, platform, locate, locating, ffmpegActions, onOpenEditor } = props;
  const t = useT();
  const w = t.setup;
  const detected = osOf(platform?.os);
  const [section, setSection] = useState<SettingsTab>("ffmpeg");
  const [shownOs, setShownOs] = useState<Os | null>(null);
  const guideOs = shownOs ?? detected;
  const guide = installGuides(t)[guideOs];
  const [copied, setCopied] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const manualRef = useRef<HTMLInputElement>(null);

  const pendingUpdate = usePendingUpdate();
  const updateMeta = useUpdateMeta();
  const [appVersion, setAppVersion] = useState<string>("1.4.6");

  useEffect(() => {
    let alive = true;
    getVersion()
      .then((v) => {
        if (alive && v) setAppVersion(v);
      })
      .catch(() => {
        if (alive && updateMeta.currentVersion) setAppVersion(updateMeta.currentVersion);
      });
    return () => {
      alive = false;
    };
  }, [updateMeta.currentVersion]);

  useEffect(() => {
    if (updateMeta.managedByStore && section === "update") setSection("ffmpeg");
  }, [updateMeta.managedByStore, section]);

  const status = setupStatus(t, locate, locating);
  const info = usableInfo(locate);
  const ffmpegPath = info?.ffmpegPath ?? null;
  const saved = savedLine(t, locate);

  const [report, setReport] = useState<{ path: string; report: EncoderReport } | null>(null);
  const [reportError, setReportError] = useState<Msg | null>(null);
  const retest = useRef(false);
  useEffect(() => {
    if (!active || !ffmpegPath || locating) return;
    if (report?.path === ffmpegPath && !retest.current) return;
    const again = retest.current;
    retest.current = false;
    let alive = true;
    setReportError(null);
    (again ? api.testEncoders() : api.encoderResults())
      .then((r) => alive && setReport({ path: ffmpegPath, report: r }))
      .catch((e) => alive && setReportError(toMsg(e)));
    return () => {
      alive = false;
    };
  }, [active, ffmpegPath, locating, report]);
  const currentReport = report && report.path === ffmpegPath ? report.report : null;

  const checkAgain = () => {
    retest.current = true;
    setReport(null);
    ffmpegActions.locate();
  };

  const copy = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(command);
      setTimeout(() => setCopied((c) => (c === command ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  };

  const browse = async () => {
    const picked = await open({ multiple: false, directory: false, title: w.browseTitle });
    if (typeof picked === "string") {
      setCustom(picked);
      ffmpegActions.choose(picked);
    }
  };

  const toManual = () => {
    manualRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    manualRef.current?.focus({ preventScroll: true });
  };

  const versionTag = appVersion.startsWith("v") ? appVersion : `v${appVersion}`;

  return (
    <div className="ed st">
      <TopBar
        active={active}
        hideActivity
        left={<h1 className="st-top-title">{t.topBar.settings}</h1>}
        right={
          <button type="button" className="ed-btn primary" onClick={onOpenEditor}>
            {w.backToEditor}
          </button>
        }
      />

      <div className="st-layout">
        <nav className="st-nav" aria-label={w.nav.label}>
          <div className="st-nav-list">
            <button
              type="button"
              className={`st-nav-btn${section === "ffmpeg" ? " active" : ""}`}
              aria-current={section === "ffmpeg" ? "page" : undefined}
              onClick={() => setSection("ffmpeg")}
            >
              <span className={`st-nav-dot ${status.state === "ready" ? "ok" : status.state === "locating" ? "idle" : "bad"}`} aria-hidden="true" />
              <span>{w.nav.ffmpeg}</span>
            </button>
            <button
              type="button"
              className={`st-nav-btn${section === "general" ? " active" : ""}`}
              aria-current={section === "general" ? "page" : undefined}
              onClick={() => setSection("general")}
            >
              <span>{w.nav.general}</span>
            </button>
            {!updateMeta.managedByStore && (
              <button
                type="button"
                className={`st-nav-btn${section === "update" ? " active" : ""}`}
                aria-current={section === "update" ? "page" : undefined}
                onClick={() => setSection("update")}
              >
                <span>{w.nav.update}</span>
                {pendingUpdate && <span className="st-nav-dot warn" aria-label={t.update.settingsDot} />}
              </button>
            )}
            <button
              type="button"
              className={`st-nav-btn${section === "diag" ? " active" : ""}`}
              aria-current={section === "diag" ? "page" : undefined}
              onClick={() => setSection("diag")}
            >
              <span>{w.nav.diag}</span>
            </button>

            <hr className="insp-divider" />

            <button
              type="button"
              className={`st-nav-btn${section === "about" ? " active" : ""}`}
              aria-current={section === "about" ? "page" : undefined}
              onClick={() => setSection("about")}
            >
              <span>{w.nav.about}</span>
            </button>
          </div>

          <button type="button" className="st-nav-foot" onClick={() => setSection("about")}>
            <b className="mono">
              {w.about.title} {versionTag}
            </b>
            <span>© 2026 afy0817 · MIT</span>
          </button>
        </nav>

        <main className="st-content">
          {section === "ffmpeg" && (
            <div className="st-pane">
              {status.state === "ready" && info ? (
                <section className="st-card st-found" aria-label={w.statusLabel}>
                  <div className="st-card-head">
                    <span className="st-mark ok">
                      <CheckIcon />
                    </span>
                    <div className="st-card-text">
                      <h2>{status.title}</h2>
                      <p className="mono">{status.detail}</p>
                    </div>
                    <div className="st-card-actions">
                      <button type="button" className="ed-btn" disabled={locating} onClick={checkAgain}>
                        {locating ? w.searching : w.checkAgain}
                      </button>
                    </div>
                  </div>
                  <hr className="insp-divider" />
                  <ul className="st-features" aria-label={w.featuresLabel}>
                    {featureList(t, info, locate?.minVersion ?? "6.0", currentReport, detected).map((f) => (
                      <li key={f.name} className={f.tone} title={f.why ?? undefined}>
                        <FeatureMark tone={f.tone} />
                        <span>
                          {f.mono ? <code>{f.name}</code> : <span className="st-plain">{f.name}</span>}{" "}
                          <span className="st-what">— {f.what}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {reportError && <p className="error small">{w.testFailed(say(t, reportError))}</p>}
                </section>
              ) : status.state === "locating" ? (
                <section className="st-card" aria-label={w.statusLabel} aria-busy="true">
                  <div className="st-card-head">
                    <div className="st-card-text">
                      <h2>{status.title}</h2>
                      <p>{status.detail}</p>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="st-card st-missing" aria-label={w.statusLabel}>
                  <div className="st-card-head">
                    <span className="st-mark warn">
                      <WarningIcon />
                    </span>
                    <div className="st-card-text">
                      <h2>{status.title}</h2>
                      {status.problem && <p className="st-problem">{status.problem}</p>}
                      <p>{status.detail}</p>
                      {locate && locate.searched.length > 0 && (
                        <details className="st-searched">
                          <summary>{w.searched(locate.searched.length)}</summary>
                          <ul className="mono">
                            {locate.searched.map((s) => (
                              <li key={s}>{s}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                    <div className="st-card-actions">
                      <button type="button" className="ed-btn primary" disabled={locating} onClick={ffmpegActions.locate}>
                        {locating ? w.searching : w.installedSearch}
                      </button>
                      <button type="button" className="ed-btn" onClick={toManual}>
                        {w.manual}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {locate?.notices.map((n, i) => (
                <p key={i} className="st-notice" role="status">
                  {say(t, n)}
                </p>
              ))}

              <section className="st-card st-manual" aria-label={w.manual}>
                <div className="st-card-stack">
                  <h2>{w.manual}</h2>
                  <p className="st-dim">{w.manualSub}</p>
                </div>
                <div className="st-manual-row">
                  <input
                    ref={manualRef}
                    className="ed-input mono"
                    aria-label={w.pathLabel}
                    value={custom}
                    spellCheck={false}
                    placeholder={pathPlaceholder(detected)}
                    onChange={(e) => setCustom(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && custom.trim() && ffmpegActions.choose(custom)}
                  />
                  <button type="button" className="ed-btn" disabled={locating} onClick={() => void browse()}>
                    {w.browse}
                  </button>
                  <button type="button" className="ed-btn primary" disabled={locating || !custom.trim()} onClick={() => ffmpegActions.choose(custom)}>
                    {w.checkPath}
                  </button>
                </div>
                {saved.saved ? (
                  <div className="st-saved">
                    <p>
                      {w.savedPath} <code>{saved.saved}</code> — {saved.text}
                    </p>
                    <button type="button" className="ed-btn" disabled={locating} onClick={ffmpegActions.forget}>
                      {w.forget}
                    </button>
                  </div>
                ) : (
                  locate && <p className="st-dim small">{saved.text}</p>
                )}
              </section>

              <section className="st-card st-install" aria-label={w.install}>
                <div className="st-section-head">
                  <div>
                    <h2>{w.install}</h2>
                    <span className="st-dim">{guideLine(t, detected, guideOs)}</span>
                  </div>
                  <div className="ed-seg tight st-tabs" role="group" aria-label={w.os}>
                    {OSES.map((os) => (
                      <button key={os} type="button" aria-pressed={guideOs === os} onClick={() => setShownOs(os)}>
                        {OS_LABELS[os]}
                      </button>
                    ))}
                  </div>
                </div>
                <hr className="insp-divider" />
                <div className="st-guide">
                  {guide.heading && <h3>{guide.heading}</h3>}
                  <ol>
                    {guide.steps.map((step, i) => (
                      <li key={step.text}>
                        <span className="st-step">{i + 1}</span>
                        <div className="st-step-body">
                          <span>{step.text}</span>
                          {step.link && (
                            <button type="button" className="link" onClick={() => void openUrl(step.link!.url)}>
                              {step.link.label}
                            </button>
                          )}
                          {step.command && (
                            <div className="st-command">
                              <code>{step.command}</code>
                              <button type="button" className="ed-btn" onClick={() => void copy(step.command!)}>
                                {copied === step.command ? w.copied : w.copy}
                              </button>
                            </div>
                          )}
                          {step.more && <span className="st-dim small">{step.more}</span>}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {guide.caution && (
                    <div className="st-caution">
                      <h3>{guide.caution.title}</h3>
                      <p>{guide.caution.text}</p>
                      <button type="button" className="link" onClick={() => void openUrl(guide.caution!.link.url)}>
                        {guide.caution.link.label}
                      </button>
                    </div>
                  )}
                  {guide.note && <p className="st-guide-note">{guide.note}</p>}
                  <details className="st-why-details">
                    <summary>{w.why}</summary>
                    <p>{w.whyText}</p>
                  </details>
                </div>
              </section>
            </div>
          )}

          {section === "general" && (
            <div className="st-pane">
              <LanguagePicker />
            </div>
          )}

          {section === "update" && !updateMeta.managedByStore && (
            <div className="st-pane">
              <UpdateCard />
            </div>
          )}

          {section === "diag" && (
            <div className="st-pane">
              <DiagnosticsScreen embedded platform={platform} locate={locate} locating={locating} onOpenSetup={() => setSection("ffmpeg")} />
            </div>
          )}

          {section === "about" && (
            <div className="st-pane">
              <section className="st-card st-about" aria-label={w.nav.about}>
                <div className="st-about-head">
                  <div className="st-about-title-row">
                    <h2>{w.about.title}</h2>
                    <span className="st-badge-ver mono">{versionTag}</span>
                    <span className="st-badge-lic">{w.about.licenseName}</span>
                  </div>
                  <p className="st-dim">{w.about.subtitle}</p>
                </div>

                <hr className="insp-divider" />

                <dl className="st-about-dl">
                  <dt>{w.about.developer}</dt>
                  <dd>
                    <strong>{w.about.developerName}</strong> <span className="mono st-dim">(@afy0817)</span>
                  </dd>
                  <dt>{w.about.copyright}</dt>
                  <dd>{w.about.copyrightText}</dd>
                  <dt>{w.about.license}</dt>
                  <dd>{w.about.licenseName}</dd>
                  <dt>{w.about.privacy}</dt>
                  <dd>{w.about.privacyText}</dd>
                </dl>

                <hr className="insp-divider" />

                <div className="st-about-foot">
                  <div className="st-about-stack">
                    <span>Tauri 2</span>
                    <span>React 19</span>
                    <span>Rust</span>
                    <span>{w.about.ffmpegStack}</span>
                  </div>
                  <div className="st-about-links">
                    <button type="button" className="ed-btn" onClick={() => void openUrl(REPO_URL)}>
                      <GithubIcon />
                      {w.about.repo}
                    </button>
                    <button type="button" className="ed-btn" onClick={() => void openUrl(RELEASES_URL)}>
                      {w.about.releases}
                    </button>
                    <button type="button" className="ed-btn" onClick={() => void openUrl(ISSUES_URL)}>
                      {w.about.issues}
                    </button>
                    <button type="button" className="ed-btn" onClick={() => void openUrl(PRIVACY_URL)}>
                      {w.about.privacyLink}
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function LanguagePicker() {
  const t = useT();
  const lang = useLanguage();
  const options: { value: Lang | null; label: string; sub: string | null }[] = [
    { value: null, label: t.setup.language.system, sub: LANGUAGE_NAMES[lang.system] },
    { value: "ko", label: LANGUAGE_NAMES.ko, sub: null },
    { value: "en", label: LANGUAGE_NAMES.en, sub: null },
  ];
  return (
    <section className="st-card st-lang" aria-label={LANGUAGE_HEADING}>
      <div className="st-card-stack">
        <h2>{LANGUAGE_HEADING}</h2>
        <p className="st-dim">{t.setup.language.note}</p>
      </div>
      <div className="ed-seg st-lang-seg" role="group" aria-label={LANGUAGE_HEADING}>
        {options.map((o) => (
          <button key={o.value ?? "system"} type="button" aria-pressed={lang.setting === o.value} lang={o.value ?? undefined} onClick={() => lang.choose(o.value)}>
            <b>{o.label}</b>
            {o.sub && <span>{o.sub}</span>}
          </button>
        ))}
      </div>
      {lang.notice && <span className="warn-text small">{say(t, lang.notice)}</span>}
    </section>
  );
}
