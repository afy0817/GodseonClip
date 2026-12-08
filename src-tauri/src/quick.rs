//! 우클릭 변환 · 다음으로 열기: files sent from Windows Explorer, macOS Finder or Linux file
//! managers come in three modes ([`LaunchMode`]):
//! - `Convert` (`--convert <files…>` or the macOS Finder service `quickConvert`): opens the small
//!   변환 창 (`quick`) and immediately converts with the 대표 프리셋 (★, [`crate::presets::quick_convert`]),
//!   or lets the user pick a preset when none is starred.
//! - `Choose` (bare file arguments on Windows / Linux "Open With", or macOS `RunEvent::Opened` /
//!   Dock drop): opens the small window offering both **편집기에서 열기** (or 일괄 변환에서 열기)
//!   and **즉시 변환** with any saved preset (defaulting to the ★ 대표 프리셋).
//! - `Open` (`--open <files…>`, Windows right-click "GodseonClip에서 열기"): opens the main window
//!   straight into the editor (1 file) or 일괄 변환 list (multiple files or a folder).
//!
//! Files wait in [`Inbox`] until the small window takes them (`take_quick_converts`) so files sent
//! before the window is ready are never lost. An app started only for the small window hides the
//! main window ([`MainGate`]) and exits when the small window closes, unless the user opens the
//! main window (편집기에서 열기, 일괄 변환에서 열기, Dock click, or plain second launch).

use crate::command::{AudioChoice, ConvertOptions, OutputCodec, Resolution};
use crate::convert::{self, ConvertRequest, ConvertSettings, ConvertTask, Prepared as ConvertPrepared, QueuedFile, RefusedFile};
use crate::effects::Effects;
use crate::encoders::{self, EncoderChoice, EncoderReport};
use crate::export::{self, Edit, ExportMode, ExportRequest, ExportTask};
use crate::ffmpeg::FfmpegInfo;
use crate::msg::Msg;
use crate::presets::{Named, Preset};
use crate::probe::MediaInfo;
use crate::queue::Queue;
use serde::Serialize;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Right-click "GodseonClip으로 변환": `GodseonClip --convert "<file>"`.
pub const CONVERT_FLAG: &str = "--convert";
/// Right-click "GodseonClip에서 열기": `GodseonClip --open "<file>"`.
pub const OPEN_FLAG: &str = "--open";

/// What an external file launch asked the app to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LaunchMode {
    Convert,
    Open,
    Choose,
}

/// What was parsed from a launch's command line (None: a plain start with no files).
#[derive(Debug, Clone, PartialEq)]
pub struct LaunchRequest {
    pub mode: LaunchMode,
    pub paths: Vec<String>,
}

/// Converts a CLI path argument (or `file://` URL) to an absolute path string using `cwd`.
fn resolve_arg_path(arg: &OsStr, cwd: &Path) -> Option<String> {
    if arg.is_empty() {
        return None;
    }
    if let Some(text) = arg.to_str() {
        if text.starts_with("file://") {
            if let Ok(url) = tauri::Url::parse(text) {
                if let Ok(path) = url.to_file_path() {
                    return Some(path.to_string_lossy().into_owned());
                }
            }
        }
    }
    let path = Path::new(arg);
    let path = if path.is_absolute() { path.to_path_buf() } else { cwd.join(path) };
    Some(path.to_string_lossy().into_owned())
}

/// Parses command-line arguments (`std::env::args_os`, program first) into a [`LaunchRequest`].
/// - `--convert <files…>` → [`LaunchMode::Convert`]
/// - `--open <files…>` → [`LaunchMode::Open`]
/// - bare paths (Windows / Linux "Open With") → [`LaunchMode::Choose`] (unknown leading `-…`
///   flags such as macOS `-psn_0_12345` are ignored unless after `--`).
/// Returns `None` for a plain start without files.
pub fn launch_from_args<S: AsRef<OsStr>>(args: impl IntoIterator<Item = S>, cwd: &Path) -> Option<LaunchRequest> {
    let mut mode: Option<LaunchMode> = None;
    let mut paths = Vec::new();
    let mut after_double_dash = false;

    for arg in args.into_iter().skip(1) {
        let arg = arg.as_ref();
        if arg.is_empty() {
            continue;
        }
        if !after_double_dash {
            if arg == OsStr::new("--") {
                after_double_dash = true;
                continue;
            }
            if arg == OsStr::new(CONVERT_FLAG) {
                if mode != Some(LaunchMode::Convert) {
                    paths.clear();
                }
                mode = Some(LaunchMode::Convert);
                continue;
            }
            if arg == OsStr::new(OPEN_FLAG) {
                if mode != Some(LaunchMode::Open) {
                    paths.clear();
                }
                mode = Some(LaunchMode::Open);
                continue;
            }
            if mode.is_none() && arg.to_str().is_some_and(|s| s.starts_with('-')) {
                continue;
            }
        }
        if let Some(p) = resolve_arg_path(arg, cwd) {
            if !paths.contains(&p) {
                paths.push(p);
            }
        }
    }

    if paths.is_empty() {
        return None;
    }
    Some(LaunchRequest { mode: mode.unwrap_or(LaunchMode::Choose), paths })
}

/// The mode of a batch waiting for the small `quick` window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuickMode {
    Convert,
    Choose,
}

/// Files sent from Explorer · Finder · Linux file managers, kept until the small window takes them.
#[derive(Default)]
pub struct Inbox(Mutex<InboxState>);

#[derive(Default)]
struct InboxState {
    batches: Vec<QueuedBatch>,
    asked: bool,
}

struct QueuedBatch {
    mode: QuickMode,
    paths: Vec<String>,
    at_launch: bool,
}

/// What the small window takes at once.
#[derive(Debug, Clone, PartialEq)]
pub struct Batch {
    pub mode: QuickMode,
    pub paths: Vec<String>,
    /// The app was started for (some of) these files.
    pub at_launch: bool,
}

impl Inbox {
    /// Keeps `paths` under `mode` (each once, in order). Consecutive pushes of the same mode merge
    /// into one batch (e.g. Windows Explorer launching once per selected file). Returns true when at
    /// least one new path was queued.
    pub fn push(&self, mode: QuickMode, paths: impl IntoIterator<Item = String>) -> bool {
        let mut s = self.0.lock().unwrap();
        let incoming: Vec<String> = paths.into_iter().collect();
        if incoming.is_empty() {
            return false;
        }
        let at_launch = !s.asked;
        if let Some(last) = s.batches.last_mut().filter(|b| b.mode == mode) {
            let before = last.paths.len();
            for p in incoming {
                if !last.paths.contains(&p) {
                    last.paths.push(p);
                }
            }
            let added = last.paths.len() > before;
            if added && at_launch {
                last.at_launch = true;
            }
            return added;
        }
        let mut unique = Vec::new();
        for p in incoming {
            if !unique.contains(&p) {
                unique.push(p);
            }
        }
        if unique.is_empty() {
            return false;
        }
        s.batches.push(QueuedBatch { mode, paths: unique, at_launch });
        true
    }

    /// Takes the next waiting batch (None: nothing). From the first call on, new pushes are not "at launch".
    pub fn take(&self) -> Option<Batch> {
        let mut s = self.0.lock().unwrap();
        s.asked = true;
        if s.batches.is_empty() {
            return None;
        }
        let b = s.batches.remove(0);
        Some(Batch { mode: b.mode, paths: b.paths, at_launch: b.at_launch })
    }

    /// Batches wait to be taken.
    pub fn has_waiting(&self) -> bool {
        !self.0.lock().unwrap().batches.is_empty()
    }

    /// Puts a batch back in front (e.g. the UI could not process it yet).
    pub fn put_back(&self, batch: Batch) {
        let mut s = self.0.lock().unwrap();
        if let Some(first) = s.batches.first_mut().filter(|b| b.mode == batch.mode) {
            let later = std::mem::replace(&mut first.paths, batch.paths);
            first.at_launch |= batch.at_launch;
            for p in later {
                if !first.paths.contains(&p) {
                    first.paths.push(p);
                }
            }
        } else {
            s.batches.insert(0, QueuedBatch { mode: batch.mode, paths: batch.paths, at_launch: batch.at_launch });
        }
    }
}

/// When the main window shows (it starts hidden, `tauri.conf.json`): once its UI has rendered — no
/// white flash —, unless the app was started for files sent from Explorer · Finder · Linux. Then
/// only the small window shows, and the main window waits for the Dock, a plain second start,
/// "편집기에서 열기" or "일괄 변환에서 열기" ([`MainGate::show`]); closing the small window then
/// ends the app.
#[derive(Debug, Default)]
pub struct MainGate {
    ui_ready: bool,
    shown: bool,
    started_for_files: bool,
}

impl MainGate {
    /// Files came from the OS before the main window showed: the app was started for them.
    pub fn files_came(&mut self) {
        if !self.shown && !self.ui_ready {
            self.started_for_files = true;
        }
    }

    /// The main window's UI rendered. True: show the window now.
    pub fn ui_ready(&mut self) -> bool {
        self.ui_ready = true;
        self.show_on_start()
    }

    /// The UI did not say it rendered in time. True: show the window anyway.
    pub fn timed_out(&mut self) -> bool {
        self.show_on_start()
    }

    fn show_on_start(&mut self) -> bool {
        if self.shown || self.started_for_files {
            return false;
        }
        self.shown = true;
        true
    }

    /// The user asked for the main window (Dock, a plain second start, 편집기 / 일괄 변환에서 열기).
    pub fn show(&mut self) {
        self.shown = true;
    }

    /// The main window has shown in this run: closing the small window leaves the app running.
    pub fn shown(&self) -> bool {
        self.shown
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
enum QuickWindowState {
    #[default]
    Closed,
    Opening,
    Open,
    Closing,
}

/// What [`QuickWindowGate::request_open`] asks the caller to do.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenAction {
    /// Start building the single `quick` window (`Closed` -> `Opening`).
    Create,
    /// Already open: bring it to the front.
    Show,
    /// Already opening or closing (if closing, marked to reopen on `Destroyed`).
    Wait,
}

/// What [`QuickWindowGate::opened`] asks the caller to do after `WebviewWindowBuilder::build`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenedAction {
    /// Window built and now `Open`: bring to the front and notify the UI.
    Ready,
    /// Close was requested while building: close the new window now.
    CloseNow,
    /// Build failed; state returned to `Closed`.
    Failed,
}

/// What [`QuickWindowGate::destroyed`] asks the caller to do on `WindowEvent::Destroyed`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DestroyedAction {
    /// Files arrived while closing (or remain waiting in [`Inbox`]): spawn a fresh window.
    Reopen,
    /// Stay closed (and exit the app if the main window was never shown).
    Done,
}

/// Serializes creating, closing and reopening the single `quick` window so two concurrent
/// `WebviewWindowBuilder::new(_, "quick", ...)` calls never pass Tauri's `prepare_window` together
/// and collide in wry's `WEBVIEW_STATE["quick"]` map.
#[derive(Debug, Default)]
pub struct QuickWindowGate {
    state: QuickWindowState,
    reopen: bool,
}

impl QuickWindowGate {
    pub fn request_open(&mut self) -> OpenAction {
        match self.state {
            QuickWindowState::Closed => {
                self.state = QuickWindowState::Opening;
                self.reopen = false;
                OpenAction::Create
            }
            QuickWindowState::Opening => OpenAction::Wait,
            QuickWindowState::Open => OpenAction::Show,
            QuickWindowState::Closing => {
                self.reopen = true;
                OpenAction::Wait
            }
        }
    }

    pub fn opened(&mut self, ok: bool) -> OpenedAction {
        if !ok {
            self.state = QuickWindowState::Closed;
            self.reopen = false;
            return OpenedAction::Failed;
        }
        match self.state {
            QuickWindowState::Closing => OpenedAction::CloseNow,
            _ => {
                self.state = QuickWindowState::Open;
                OpenedAction::Ready
            }
        }
    }

    /// Marks the window closing. True when the caller should call `window.close()` right away.
    pub fn request_close(&mut self) -> bool {
        self.reopen = false;
        match self.state {
            QuickWindowState::Open => {
                self.state = QuickWindowState::Closing;
                true
            }
            QuickWindowState::Opening => {
                self.state = QuickWindowState::Closing;
                false
            }
            QuickWindowState::Closing | QuickWindowState::Closed => false,
        }
    }

    pub fn destroyed(&mut self, has_waiting: bool) -> DestroyedAction {
        let reopen = self.reopen || has_waiting;
        self.reopen = false;
        if reopen {
            self.state = QuickWindowState::Opening;
            DestroyedAction::Reopen
        } else {
            self.state = QuickWindowState::Closed;
            DestroyedAction::Done
        }
    }
}

/// Why the small window shows the choice view ([`QuickConvert::Choose`]).
#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ChooseReason {
    /// Opened via OS "Open With" (다음으로 열기 / 연결 프로그램 / 다른 프로그램으로 열기) or Dock drop.
    Open,
    /// Opened via right-click "GodseonClip으로 변환" with no 대표 프리셋 (★) starred.
    NoPreset,
}

/// What became of one batch (`take_quick_converts` / `start_quick_convert`, `src/lib/ipc.ts` `QuickConvert`).
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum QuickConvert {
    /// Converted with `preset`: an item per file, or why a file did not go in.
    Queued { preset: String, at_launch: bool, queued: Vec<QueuedFile>, refused: Vec<RefusedFile>, notices: Vec<Msg> },
    /// Waiting for the user to choose: open in editor / 일괄 변환, or convert now with a preset.
    Choose { reason: ChooseReason, at_launch: bool, paths: Vec<String>, can_edit: bool },
}

/// True when `paths` is a single non-directory path that can open directly in the editor.
pub fn can_open_in_editor(paths: &[String]) -> bool {
    matches!(paths, [one] if !Path::new(one).is_dir())
}

/// Time window to merge rapid `--open` invocations (Windows Explorer runs one process per selected file).
pub const OPEN_BURST_WINDOW: Duration = Duration::from_millis(600);

/// Where `--open` paths go in the main window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OpenTarget {
    Editor(String),
    ConvertList(Vec<String>),
}

/// Coalesces rapid `--open` calls into the 일괄 변환 list so Windows Explorer multi-select opens all
/// selected files together instead of overwriting the editor with only the last file.
#[derive(Debug)]
pub struct OpenCoalescer {
    window: Duration,
    last_at: Option<Instant>,
    paths: Vec<String>,
    sent_list: bool,
}

impl Default for OpenCoalescer {
    fn default() -> Self {
        Self::new(OPEN_BURST_WINDOW)
    }
}

impl OpenCoalescer {
    pub fn new(window: Duration) -> Self {
        Self { window, last_at: None, paths: Vec::new(), sent_list: false }
    }

    pub fn push(&mut self, paths: Vec<String>, now: Instant) -> Option<OpenTarget> {
        let mut incoming = Vec::new();
        for p in paths {
            if !p.is_empty() && !incoming.contains(&p) {
                incoming.push(p);
            }
        }
        if incoming.is_empty() {
            return None;
        }
        let in_burst = self.last_at.is_some_and(|t| now.saturating_duration_since(t) <= self.window);
        if !in_burst && can_open_in_editor(&incoming) {
            let one = incoming[0].clone();
            self.last_at = Some(now);
            self.paths = incoming;
            self.sent_list = false;
            return Some(OpenTarget::Editor(one));
        }
        if !in_burst {
            self.paths.clear();
            self.sent_list = false;
        }
        let mut added = Vec::new();
        for p in incoming {
            if !self.paths.contains(&p) {
                self.paths.push(p.clone());
                added.push(p);
            }
        }
        self.last_at = Some(now);
        if !self.sent_list {
            self.sent_list = true;
            Some(OpenTarget::ConvertList(self.paths.clone()))
        } else if !added.is_empty() {
            Some(OpenTarget::ConvertList(added))
        } else {
            None
        }
    }
}

/// Converts a unified [`Preset`] into 일괄 변환 [`ConvertSettings`] when it uses a convert-capable
/// codec (`precise` + H.264 / H.265 / AV1 / VP9) and a standard resolution (`source` / 1080p / 720p).
/// Returns `None` for lossless, `source` codec, `gif`, or custom short-side presets, which run
/// through [`export::prepare`] instead.
pub fn settings_of(p: &Preset) -> Option<ConvertSettings> {
    let codec = p.convert_codec()?;
    let container = p.effective_container()?;
    let resolution = Resolution::from_short_side(p.video_short)?;
    Some(ConvertSettings {
        options: ConvertOptions {
            codec,
            container,
            resolution,
            audio: p.audio,
            ten_bit: p.ten_bit,
            frame_rate: p.frame_rate,
            speed: p.speed,
        },
        encoder: p.encoder.clone(),
        quality: p.quality,
        output_dir: p.output_dir.clone(),
        suffix: p.suffix.clone().unwrap_or_else(|| convert::default_suffix(codec).to_string()),
    })
}

/// Builds a whole-file [`ExportRequest`] for a preset that runs through the editor export path
/// (lossless, `source` codec, GIF, or custom short-side resolution).
pub fn export_request_of(path: String, duration: f64, p: &Preset) -> ExportRequest {
    let gif = p.codec == OutputCodec::Gif;
    let lossless = p.mode == ExportMode::Lossless;
    ExportRequest {
        path,
        edit: Edit::Trim { start: 0.0, end: duration },
        mode: p.mode,
        codec: p.codec,
        quality: p.quality,
        effects: Effects::default(),
        frame_rate: if lossless { None } else if gif { p.gif_rate } else { p.frame_rate },
        gif_short: if gif { p.gif_short } else { None },
        remove_audio: !gif && p.audio == AudioChoice::None,
        video_short: if lossless || gif { None } else { p.video_short },
        ten_bit: p.ten_bit,
        speed: if lossless { None } else { p.speed },
    }
}

/// The encoder: the preset's, or "자동" when this computer's test no longer has it.
pub fn pick_encoder(report: &EncoderReport, settings: &ConvertSettings) -> Result<EncoderChoice, Msg> {
    let codec = settings.options.codec;
    match encoders::pick(report, codec, settings.encoder.as_deref()) {
        Err(Msg::ChosenEncoderUnavailable { .. }) => encoders::pick(report, codec, None),
        picked => picked,
    }
}

/// Why `info` is left out under the preset's "같은 코덱 건너뛰기".
pub fn skipped(p: &Preset, info: &MediaInfo) -> Option<Msg> {
    let codec = p.convert_codec()?;
    let video = info.video.as_ref()?;
    (p.skip_same && video.codec == encoders::codec_name(codec)).then_some(Msg::AlreadyInCodec { codec })
}

/// Every file refused for the same reason (a setting that holds for all of them).
fn refuse_all(paths: &[String], why: &Msg) -> Vec<RefusedFile> {
    paths.iter().map(|p| RefusedFile { path: p.clone(), error: why.clone() }).collect()
}

/// Queues `batch` with `preset`: folders become their video files ([`convert::scan`]); convert-capable
/// presets go through [`convert::queue_files`] (honoring `skip_same`, `output_dir`, `suffix`,
/// `container`, `encoder`), while lossless · `source` codec · GIF presets go through whole-file
/// [`export::prepare`]. `report` is run at most once when an encoder test is needed.
#[allow(clippy::too_many_arguments)]
pub fn queue_batch<D: Clone + Serialize + Send + 'static>(
    queue: &Queue<D>,
    ff: &FfmpegInfo,
    report: impl FnOnce() -> EncoderReport,
    preset: &Named<Preset>,
    batch: Batch,
    media: impl Fn(&str) -> Result<MediaInfo, Msg>,
    estimated: impl Fn(&str, &ConvertPrepared) -> Option<u64>,
    wrap_convert: impl Fn(ConvertTask) -> D,
    wrap_export: impl Fn(ExportTask) -> D,
) -> QuickConvert {
    let scan = convert::scan(&batch.paths.iter().map(PathBuf::from).collect::<Vec<_>>(), convert::SCAN_LIMIT);
    let mut refused = Vec::new();
    let mut queued = Vec::new();

    if let Some(settings) = settings_of(&preset.settings) {
        let mut paths = Vec::new();
        for path in scan.files {
            match media(&path) {
                Err(error) => refused.push(RefusedFile { path, error }),
                Ok(info) => match skipped(&preset.settings, &info) {
                    Some(error) => refused.push(RefusedFile { path, error }),
                    None => paths.push(path),
                },
            }
        }
        if !paths.is_empty() {
            match convert::check_settings(&settings).and_then(|()| pick_encoder(&report(), &settings)) {
                Err(why) => refused.extend(refuse_all(&paths, &why)),
                Ok(choice) => {
                    let req = ConvertRequest { paths, settings };
                    let out = convert::queue_files(queue, ff, &req, &choice, media, estimated, wrap_convert);
                    queued = out.queued;
                    refused.extend(out.refused);
                }
            }
        }
    } else {
        let mut report_fn = Some(report);
        let mut cached_report: Option<EncoderReport> = None;
        for path in scan.files {
            let info = match media(&path) {
                Ok(info) => info,
                Err(error) => {
                    refused.push(RefusedFile { path, error });
                    continue;
                }
            };
            let req = export_request_of(path.clone(), info.duration, &preset.settings);
            let prepared = export::prepare(ff, &info, &[], &req, || {
                cached_report
                    .get_or_insert_with(|| report_fn.take().expect("called once")())
                    .clone()
            });
            match prepared.and_then(|p| queue.add(|taken| p.into_task(taken).map(|t| t.map_info(&wrap_export)))) {
                Ok(item) => queued.push(QueuedFile { path, id: item.id }),
                Err(error) => refused.push(RefusedFile { path, error }),
            }
        }
    }

    QuickConvert::Queued { preset: preset.name.clone(), at_launch: batch.at_launch, queued, refused, notices: scan.notices }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::command::{Container, Quality, VideoCodec};

    #[test]
    fn launch_arguments_pick_convert_open_or_choose() {
        let cwd = Path::new("/Users/나/내 영상");
        let run = |a: &[&str]| launch_from_args(a.iter().copied(), cwd);
        let joined = |p: &str| cwd.join(p).to_string_lossy().into_owned();

        assert_eq!(run(&["/Applications/GodseonClip.app/Contents/MacOS/godseon-clip"]), None, "a plain start");
        assert_eq!(run(&["GodseonClip", "-psn_0_12345"]), None, "macOS process serial number flag alone is a plain start");
        assert_eq!(run(&["GodseonClip.exe", "--convert"]), None);
        assert_eq!(run(&["GodseonClip.exe", "--open"]), None);

        // Bare file paths (Windows / Linux Open With) -> Choose.
        assert_eq!(
            run(&["GodseonClip.exe", "/영상/제주 여행.mp4", "클립 01.MOV"]),
            Some(LaunchRequest { mode: LaunchMode::Choose, paths: vec![joined("/영상/제주 여행.mp4"), joined("클립 01.MOV")] })
        );
        assert_eq!(
            run(&["GodseonClip", "-psn_0_12345", "--", "-weird.mp4"]),
            Some(LaunchRequest { mode: LaunchMode::Choose, paths: vec![joined("-weird.mp4")] })
        );

        // --convert -> Convert.
        assert_eq!(
            run(&["GodseonClip.exe", "-psn_0_12345", "--convert", "/영상/제주 여행.mp4", "", "클립 01.MOV", "--convert", "하위/b.mkv"]),
            Some(LaunchRequest {
                mode: LaunchMode::Convert,
                paths: vec![joined("/영상/제주 여행.mp4"), joined("클립 01.MOV"), joined("하위/b.mkv")],
            })
        );
        // --open -> Open.
        assert_eq!(
            run(&["GodseonClip.exe", "--open", "/영상/제주 여행.mp4"]),
            Some(LaunchRequest { mode: LaunchMode::Open, paths: vec![joined("/영상/제주 여행.mp4")] })
        );

        let first = PathBuf::from("/").join("C 드라이브").join("내 영상").join("여행 01.mp4");
        assert_eq!(
            launch_from_args(["x", "--convert", first.to_str().unwrap()], cwd),
            Some(LaunchRequest { mode: LaunchMode::Convert, paths: vec![first.to_string_lossy().into_owned()] })
        );
        // The program's own name is never a flag or file.
        assert_eq!(run(&["--convert"]), None);
    }

    #[test]
    fn the_inbox_keeps_files_per_mode_and_knows_a_launch() {
        let inbox = Inbox::default();
        assert!(inbox.push(QuickMode::Convert, ["/영상/a.mp4".to_string(), "/영상/b.mp4".to_string()]));
        assert!(inbox.push(QuickMode::Convert, ["/영상/c.mp4".to_string(), "/영상/a.mp4".to_string()]));
        assert!(!inbox.push(QuickMode::Convert, ["/영상/b.mp4".to_string()]), "nothing new");
        let first = inbox.take().unwrap();
        assert_eq!(
            first,
            Batch { mode: QuickMode::Convert, paths: vec!["/영상/a.mp4".into(), "/영상/b.mp4".into(), "/영상/c.mp4".into()], at_launch: true }
        );
        assert_eq!(inbox.take(), None);

        // After the UI asked once, files come to a running app; distinct modes stay separate batches.
        assert!(inbox.push(QuickMode::Choose, ["/영상/a.mp4".to_string()]));
        assert!(inbox.push(QuickMode::Convert, ["/영상/b.mp4".to_string()]));
        assert_eq!(inbox.take(), Some(Batch { mode: QuickMode::Choose, paths: vec!["/영상/a.mp4".into()], at_launch: false }));
        assert_eq!(inbox.take(), Some(Batch { mode: QuickMode::Convert, paths: vec!["/영상/b.mp4".into()], at_launch: false }));

        // Put back stays in front and merges with same-mode arrivals.
        let inbox = Inbox::default();
        inbox.push(QuickMode::Choose, ["/a.mp4".to_string()]);
        let b = inbox.take().unwrap();
        inbox.push(QuickMode::Choose, ["/b.mp4".to_string(), "/a.mp4".to_string()]);
        inbox.put_back(b);
        assert_eq!(inbox.take(), Some(Batch { mode: QuickMode::Choose, paths: vec!["/a.mp4".into(), "/b.mp4".into()], at_launch: true }));
    }

    #[test]
    fn the_main_window_waits_when_the_app_was_started_for_files() {
        let mut g = MainGate::default();
        assert!(!g.shown());
        assert!(g.ui_ready());
        assert!(!g.timed_out() && !g.ui_ready() && g.shown());
        g.files_came();
        assert!(g.shown());

        let mut g = MainGate::default();
        g.files_came();
        assert!(!g.ui_ready() && !g.timed_out() && !g.shown());
        g.show();
        assert!(g.shown());

        let mut g = MainGate::default();
        assert!(g.timed_out() && g.shown());
        assert!(!g.ui_ready());

        let mut g = MainGate::default();
        g.ui_ready();
        g.files_came();
        assert!(g.shown());
    }

    #[test]
    fn open_coalescer_switches_rapid_single_opens_to_convert_list() {
        let mut c = OpenCoalescer::new(Duration::from_millis(600));
        let t0 = Instant::now();
        assert_eq!(c.push(vec!["/영상/a.mp4".into()], t0), Some(OpenTarget::Editor("/영상/a.mp4".into())));
        assert_eq!(
            c.push(vec!["/영상/b.mp4".into()], t0 + Duration::from_millis(80)),
            Some(OpenTarget::ConvertList(vec!["/영상/a.mp4".into(), "/영상/b.mp4".into()]))
        );
        assert_eq!(
            c.push(vec!["/영상/c.mp4".into()], t0 + Duration::from_millis(160)),
            Some(OpenTarget::ConvertList(vec!["/영상/c.mp4".into()]))
        );
        assert_eq!(c.push(vec!["/영상/a.mp4".into()], t0 + Duration::from_millis(200)), None);
        assert_eq!(
            c.push(vec!["/영상/d.mp4".into()], t0 + Duration::from_millis(900)),
            Some(OpenTarget::Editor("/영상/d.mp4".into()))
        );
        assert_eq!(
            c.push(vec!["/영상/e.mp4".into(), "/영상/f.mp4".into()], t0 + Duration::from_millis(1800)),
            Some(OpenTarget::ConvertList(vec!["/영상/e.mp4".into(), "/영상/f.mp4".into()]))
        );
    }

    #[test]
    fn quick_window_gate_never_creates_two_windows_and_reopens_after_close() {
        let mut g = QuickWindowGate::default();
        assert_eq!(g.request_open(), OpenAction::Create);
        // Concurrent requests while the first build runs wait instead of building a second window.
        assert_eq!(g.request_open(), OpenAction::Wait);
        assert_eq!(g.request_open(), OpenAction::Wait);
        assert_eq!(g.opened(true), OpenedAction::Ready);
        assert_eq!(g.request_open(), OpenAction::Show);

        // Files arriving while the window is closing wait for Destroyed, then reopen.
        assert!(g.request_close());
        assert!(!g.request_close());
        assert_eq!(g.request_open(), OpenAction::Wait);
        assert_eq!(g.destroyed(false), DestroyedAction::Reopen);
        assert_eq!(g.request_open(), OpenAction::Wait, "reopen already entered Opening");
        assert_eq!(g.opened(true), OpenedAction::Ready);

        // Files still waiting in Inbox when the user closes via OS close button also reopen.
        assert_eq!(g.destroyed(true), DestroyedAction::Reopen);
        assert_eq!(g.opened(true), OpenedAction::Ready);
        assert_eq!(g.destroyed(false), DestroyedAction::Done);
        assert_eq!(g.request_open(), OpenAction::Create);

        // Close requested while still Opening closes immediately once the build finishes.
        assert!(!g.request_close());
        assert_eq!(g.opened(true), OpenedAction::CloseNow);
        assert_eq!(g.destroyed(false), DestroyedAction::Done);

        // Build failure resets to Closed so the next request can try again.
        assert_eq!(g.request_open(), OpenAction::Create);
        assert_eq!(g.opened(false), OpenedAction::Failed);
        assert_eq!(g.request_open(), OpenAction::Create);
    }

    fn preset(codec: OutputCodec, suffix: Option<&str>) -> Preset {
        Preset {
            mode: ExportMode::Precise,
            codec,
            quality: Quality::Small,
            video_short: Some(720),
            frame_rate: Some(30),
            speed: None,
            ten_bit: true,
            audio: AudioChoice::Aac128,
            gif_rate: Some(15),
            gif_short: Some(360),
            encoder: Some("hevc_videotoolbox".into()),
            container: Some(Container::Mkv),
            skip_same: true,
            output_dir: Some("/Users/나/변환 결과".into()),
            suffix: suffix.map(String::from),
        }
    }

    #[test]
    fn a_preset_becomes_convert_settings_or_editor_export() {
        let s = settings_of(&preset(OutputCodec::Hevc, None)).unwrap();
        assert_eq!(
            (s.options.codec, s.options.container, s.options.resolution, s.options.audio, s.options.ten_bit, s.options.frame_rate),
            (VideoCodec::Hevc, Container::Mkv, crate::command::Resolution::P720, AudioChoice::Aac128, true, Some(30))
        );
        assert_eq!((s.encoder.as_deref(), s.quality, s.output_dir.as_deref()), (Some("hevc_videotoolbox"), Quality::Small, Some("/Users/나/변환 결과")));
        assert_eq!(s.suffix, "_h265");
        for (codec, ending) in [(OutputCodec::H264, "_h264"), (OutputCodec::Av1, "_av1"), (OutputCodec::Vp9, "_vp9")] {
            assert_eq!(settings_of(&preset(codec, None)).unwrap().suffix, ending);
        }
        assert_eq!(settings_of(&preset(OutputCodec::Hevc, Some(""))).unwrap().suffix, "");
        assert_eq!(settings_of(&preset(OutputCodec::Hevc, Some(" 공유용"))).unwrap().suffix, " 공유용");

        // GIF, source codec, lossless run via export_request_of instead of ConvertSettings.
        assert!(settings_of(&preset(OutputCodec::Gif, None)).is_none());
        assert!(settings_of(&preset(OutputCodec::Source, None)).is_none());
        assert!(settings_of(&Preset { mode: ExportMode::Lossless, codec: OutputCodec::Source, ..preset(OutputCodec::Source, None) }).is_none());

        let gif_req = export_request_of("/영상/a.mp4".into(), 5.0, &preset(OutputCodec::Gif, None));
        assert_eq!((gif_req.codec, gif_req.frame_rate, gif_req.gif_short, gif_req.video_short, gif_req.remove_audio), (OutputCodec::Gif, Some(15), Some(360), None, false));
        let mute_lossless = export_request_of(
            "/영상/a.mp4".into(),
            5.0,
            &Preset { mode: ExportMode::Lossless, codec: OutputCodec::Source, audio: AudioChoice::None, ..preset(OutputCodec::Source, None) },
        );
        assert_eq!((mute_lossless.mode, mute_lossless.remove_audio, mute_lossless.frame_rate, mute_lossless.speed), (ExportMode::Lossless, true, None, None));
    }

    fn report(names: &[(&str, &str, bool)]) -> EncoderReport {
        EncoderReport {
            tests: names
                .iter()
                .map(|(name, codec, hardware)| encoders::EncoderTest {
                    name: name.to_string(),
                    codec: codec.to_string(),
                    hardware: *hardware,
                    ok: true,
                    millis: 10,
                    error: None,
                })
                .collect(),
            preferred_hevc: None,
            preferred_av1: None,
        }
    }

    #[test]
    fn an_encoder_this_computer_lacks_becomes_auto() {
        let here = report(&[("libx265", "hevc", false)]);
        let s = settings_of(&preset(OutputCodec::Hevc, None)).unwrap();
        assert_eq!(pick_encoder(&here, &s).unwrap().name, "libx265");
        let mac = report(&[("hevc_videotoolbox", "hevc", true), ("libx265", "hevc", false)]);
        let auto = ConvertSettings { encoder: Some("libx265".into()), ..s.clone() };
        assert_eq!(pick_encoder(&mac, &auto).unwrap().name, "libx265");
        let none = report(&[("libsvtav1", "av1", false)]);
        assert_eq!(pick_encoder(&none, &s), Err(Msg::NoEncoder { codec: VideoCodec::Hevc }));
    }

    fn media(codec: &str) -> MediaInfo {
        MediaInfo {
            path: "/영상/a.mp4".into(),
            file_name: "a.mp4".into(),
            size_bytes: Some(10),
            duration: 3.0,
            format_name: "mov,mp4,m4a,3gp,3g2,mj2".into(),
            bit_rate: None,
            video: Some(crate::probe::VideoStream {
                index: 0,
                codec: codec.into(),
                profile: None,
                width: 1920,
                height: 1080,
                start_time: Some(0.0),
                has_b_frames: 0,
                fps: Some(30.0),
                avg_fps: Some(30.0),
                pix_fmt: Some("yuv420p".into()),
                color_primaries: None,
                color_transfer: None,
                color_space: None,
                hdr: false,
                rotation: None,
                vfr_suspect: false,
                frame_times: None,
            }),
            audio: vec![],
            subtitle_count: 0,
            other_count: 0,
        }
    }

    #[test]
    fn a_file_in_the_presets_codec_is_skipped_when_it_says_so() {
        let p = preset(OutputCodec::Hevc, None);
        assert_eq!(skipped(&p, &media("hevc")), Some(Msg::AlreadyInCodec { codec: VideoCodec::Hevc }));
        assert_eq!(skipped(&p, &media("h264")), None);
        assert_eq!(skipped(&Preset { skip_same: false, ..p.clone() }, &media("hevc")), None);
        assert_eq!(skipped(&preset(OutputCodec::Av1, None), &media("av1")), Some(Msg::AlreadyInCodec { codec: VideoCodec::Av1 }));
        assert_eq!(skipped(&preset(OutputCodec::Gif, None), &media("gif")), None);
        let mut audio_only = media("h264");
        audio_only.video = None;
        assert_eq!(skipped(&p, &audio_only), None);
    }

    /// Windows installer: right-click Convert + Open + Open With (Applications + OpenWithList), all
    /// under HKCU covering every extension in `convert::VIDEO_EXTENSIONS`, removed on uninstall.
    #[test]
    fn the_installer_menu_covers_the_video_extensions() {
        let iss = include_str!("../../packaging/windows/GodseonClip.iss").replace("\r\n", "\n");
        let base = r#"Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\."#;
        let listed_convert: Vec<&str> = iss
            .lines()
            .filter_map(|l| l.strip_prefix(base))
            .filter_map(|rest| rest.split_once(r#"\shell\GodseonClip.Convert\command""#))
            .map(|(ext, _)| ext)
            .collect();
        assert_eq!(listed_convert, convert::VIDEO_EXTENSIONS, "Convert extensions match");
        let listed_open: Vec<&str> = iss
            .lines()
            .filter_map(|l| l.strip_prefix(base))
            .filter_map(|rest| rest.split_once(r#"\shell\GodseonClip.Open\command""#))
            .map(|(ext, _)| ext)
            .collect();
        assert_eq!(listed_open, convert::VIDEO_EXTENSIONS, "Open extensions match");

        for app_line in [
            r#"Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "Godseon Clip"; Flags: uninsdeletekey"#,
            r#"Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "{cm:ShortcutComment}""#,
            r#"Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"",0""#,
            r#"Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" ""%1""""#,
            r#"Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\GodseonClip.exe"; ValueType: string; ValueName: ""; ValueData: "{app}\GodseonClip.exe"; Flags: uninsdeletekey"#,
            r#"Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\GodseonClip.exe"; ValueType: string; ValueName: "Path"; ValueData: "{app}""#,
        ] {
            assert!(iss.lines().any(|l| l == app_line), "missing: {app_line}");
        }

        for ext in convert::VIDEO_EXTENSIONS {
            let key = format!(r"Software\Classes\SystemFileAssociations\.{ext}");
            let convert_verb = format!(r"{key}\shell\GodseonClip.Convert");
            let open_verb = format!(r"{key}\shell\GodseonClip.Open");
            for line in [
                format!(r#"Root: HKCU; Subkey: "{key}"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "{key}\shell"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "{convert_verb}"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{{cm:ConvertWith}}"; Flags: uninsdeletekey"#),
                format!(r#"Root: HKCU; Subkey: "{convert_verb}"; ValueType: string; ValueName: "Icon"; ValueData: """{{app}}\GodseonClip.exe"",0""#),
                format!(r#"Root: HKCU; Subkey: "{convert_verb}"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player""#),
                format!(r#"Root: HKCU; Subkey: "{convert_verb}\command"; ValueType: string; ValueName: ""; ValueData: """{{app}}\GodseonClip.exe"" {CONVERT_FLAG} ""%1""""#),
                format!(r#"Root: HKCU; Subkey: "{open_verb}"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{{cm:OpenWith}}"; Flags: uninsdeletekey"#),
                format!(r#"Root: HKCU; Subkey: "{open_verb}"; ValueType: string; ValueName: "Icon"; ValueData: """{{app}}\GodseonClip.exe"",0""#),
                format!(r#"Root: HKCU; Subkey: "{open_verb}"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player""#),
                format!(r#"Root: HKCU; Subkey: "{open_verb}\command"; ValueType: string; ValueName: ""; ValueData: """{{app}}\GodseonClip.exe"" {OPEN_FLAG} ""%1""""#),
                format!(r#"Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".{ext}"; ValueData: """#),
                format!(r#"Root: HKCU; Subkey: "Software\Classes\.{ext}"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "Software\Classes\.{ext}\OpenWithList"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "Software\Classes\.{ext}\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey"#),
            ] {
                assert!(iss.lines().any(|l| l == line), "missing: {line}");
            }
        }
        let registry: Vec<&str> =
            iss.split("\n[Registry]\n").nth(1).unwrap().split("\n[").next().unwrap().lines().filter(|l| l.starts_with("Root:")).collect();
        assert_eq!(registry.len(), 6 + 14 * convert::VIDEO_EXTENSIONS.len(), "nothing else in [Registry]");
        assert!(registry.iter().all(|l| l.starts_with("Root: HKCU; ")), "no administrator rights");
        for setting in [
            "AppName=Godseon Clip",
            "AppComments=",
            "PrivilegesRequired=lowest",
            "ChangesAssociations=yes",
            r#"Type: files; Name: "{userprograms}\GodseonClip.lnk""#,
            r#"Name: "{userprograms}\Godseon Clip"; Filename: "{app}\GodseonClip.exe"; Comment: "{cm:ShortcutComment}"; AppUserModelID: "com.godseon.clip""#,
            "english.ConvertWith=",
            "korean.ConvertWith=",
            "english.OpenWith=",
            "korean.OpenWith=",
            "english.ShortcutComment=",
            "korean.ShortcutComment=",
        ] {
            assert!(iss.lines().any(|l| l.starts_with(setting)), "{setting}");
        }
    }

    /// macOS bundle: Finder service (`NSServices`), Open With (`CFBundleDocumentTypes` via
    /// `Info.plist`), imported UTIs covering all `VIDEO_EXTENSIONS`, and localized service names.
    #[test]
    fn the_finder_service_covers_the_video_extensions() {
        let plist = include_str!("../Info.plist");
        let value = |key: &str| {
            plist.split(&format!("<key>{key}</key>")).nth(1).and_then(|r| r.split("</string>").next()).map(|r| r.trim().trim_start_matches("<string>"))
        };
        assert_eq!(value("NSMessage"), Some("quickConvert"));
        assert!(include_str!("services.rs").contains("#[unsafe(method(quickConvert:userData:error:))]"));
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(value("CFBundleName"), Some("Godseon Clip"));
        assert_eq!(value("CFBundleDisplayName"), Some("Godseon Clip"));
        assert!(value("CFBundleGetInfoString").is_some_and(|s| s.starts_with("Godseon Clip")));
        assert!(plist.contains("<key>MDItemKeywords</key>"));
        assert!(plist.contains("<string>Godseon Clip</string>"));
        assert!(plist.contains("<string>갓선 클립</string>"));
        assert_eq!(value("NSPortName"), conf["productName"].as_str(), "the bundle's name");
        assert_eq!(value("default"), Some("Convert with Godseon Clip"));
        let send = plist.split("<key>NSSendFileTypes</key>").nth(1).unwrap().split("</array>").next().unwrap();
        assert!(send.contains("<string>public.movie</string>"));
        assert!(send.contains("<string>com.microsoft.advanced-systems-format</string>"));

        // Open With (CFBundleDocumentTypes): Alternate rank so default video players stay untouched.
        let doc_types = plist.split("<key>CFBundleDocumentTypes</key>").nth(1).expect("CFBundleDocumentTypes for macOS Open With");
        assert!(doc_types.contains("<key>LSHandlerRank</key>\n\t\t\t<string>Alternate</string>") || doc_types.contains("<string>Alternate</string>"));
        assert!(doc_types.contains("<string>public.movie</string>"));
        assert!(doc_types.contains("<string>com.microsoft.advanced-systems-format</string>"));

        const APPLE_MOVIES: [&str; 12] = ["mp4", "m4v", "mov", "avi", "ts", "m2ts", "mts", "mpg", "mpeg", "3gp", "3g2", "dv"];
        let declared: Vec<&str> = plist
            .split("<key>public.filename-extension</key>")
            .skip(1)
            .flat_map(|r| r.split("</array>").next().unwrap().split("<string>").skip(1).map(|s| s.split("</string>").next().unwrap()))
            .collect();
        let mut covered: Vec<&str> = APPLE_MOVIES.iter().copied().chain(declared.iter().copied()).collect();
        covered.sort_unstable();
        let mut wanted = convert::VIDEO_EXTENSIONS.to_vec();
        wanted.sort_unstable();
        assert_eq!(covered, wanted);
        assert_eq!(plist.matches("<string>public.movie</string>").count(), 2 + 10, "service + doc types + each declared type");

        let files = &conf["bundle"]["macOS"]["files"];
        for (lang, name) in [("en", "Convert with Godseon Clip"), ("ko", "Godseon Clip으로 변환")] {
            let source = files[format!("Resources/{lang}.lproj/ServicesMenu.strings")].as_str().unwrap();
            let strings = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(source)).unwrap();
            assert!(strings.contains(&format!("\"Convert with Godseon Clip\" = \"{name}\";")), "{lang}: {strings}");
        }
    }

    /// Ubuntu / Linux: `tauri.conf.json` `fileAssociations` cover every extension in
    /// `VIDEO_EXTENSIONS` (so `.desktop` gets `MimeType=` and `%F`), and the `.deb` includes the
    /// quick-convert `.desktop` entry (`NoDisplay=true`, `--convert %F`).
    #[test]
    fn the_linux_desktop_entries_cover_the_video_extensions() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let assocs = conf["bundle"]["fileAssociations"].as_array().expect("bundle.fileAssociations");
        let mut covered: Vec<&str> = assocs
            .iter()
            .flat_map(|a| a["ext"].as_array().unwrap().iter().map(|e| e.as_str().unwrap()))
            .collect();
        covered.sort_unstable();
        let mut wanted = convert::VIDEO_EXTENSIONS.to_vec();
        wanted.sort_unstable();
        assert_eq!(covered, wanted, "fileAssociations cover all VIDEO_EXTENSIONS");
        assert!(assocs.iter().all(|a| a["mimeType"].as_str().is_some_and(|m| !m.is_empty())), "every association has a MIME type");
        assert!(assocs.iter().all(|a| a["rank"].as_str() == Some("Alternate")), "never steals default player on macOS");

        let deb = &conf["bundle"]["linux"]["deb"];
        let main_template = deb["desktopTemplate"].as_str().expect("bundle.linux.deb.desktopTemplate");
        let main_desktop = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(main_template)).unwrap();
        assert!(main_desktop.contains("Exec=godseon-clip %F"));
        assert!(main_desktop.contains("Keywords="));
        let main_mime = main_desktop.lines().find(|l| l.starts_with("MimeType=")).unwrap();

        let deb_files = &deb["files"];
        let convert_desktop = deb_files["/usr/share/applications/godseon-clip-convert.desktop"].as_str().unwrap();
        let desktop = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(convert_desktop)).unwrap();
        assert!(desktop.contains("Exec=godseon-clip --convert %F"));
        assert!(desktop.contains("NoDisplay=true"));
        assert!(desktop.contains("Name=Convert with Godseon Clip"));
        assert!(desktop.contains("Name[ko]=Godseon Clip으로 변환"));
        let mime_line = desktop.lines().find(|l| l.starts_with("MimeType=")).unwrap();
        for a in assocs {
            let m = a["mimeType"].as_str().unwrap();
            assert!(main_mime.contains(&format!("{m};")), "main .desktop missing MIME {m}");
            assert!(mime_line.contains(&format!("{m};")), "convert .desktop missing MIME {m}");
        }
    }

    #[test]
    fn what_the_ui_gets() {
        let q = QuickConvert::Queued {
            preset: "공유용".into(),
            at_launch: true,
            queued: vec![QueuedFile { path: "/영상/a.mp4".into(), id: 3 }],
            refused: vec![RefusedFile { path: "/영상/b.mp4".into(), error: Msg::AlreadyInCodec { codec: VideoCodec::Hevc } }],
            notices: vec![],
        };
        assert_eq!(
            serde_json::to_value(&q).unwrap(),
            serde_json::json!({"kind": "queued", "preset": "공유용", "atLaunch": true, "queued": [{"path": "/영상/a.mp4", "id": 3}],
                "refused": [{"path": "/영상/b.mp4", "error": {"code": "alreadyInCodec", "codec": "hevc"}}], "notices": []})
        );
        let c = QuickConvert::Choose { reason: ChooseReason::Open, at_launch: false, paths: vec!["/영상/a.mp4".into()], can_edit: true };
        assert_eq!(
            serde_json::to_value(&c).unwrap(),
            serde_json::json!({"kind": "choose", "reason": "open", "atLaunch": false, "paths": ["/영상/a.mp4"], "canEdit": true})
        );
    }
}
