//! 우클릭 변환 (2026-11-30): a video file right-clicked in Windows Explorer or the macOS Finder →
//! "GodseonClip으로 변환" goes straight into the 작업 큐 with the 대표 프리셋 (★ — one 일괄 변환
//! preset, [`crate::presets::quick_convert`]), through the 일괄 변환's own path
//! ([`convert::queue_files`]: never over the original, `.part` first).
//!
//! The files come as `--convert <files…>` on the command line (Explorer starts the app once per
//! file; a start while the app runs hands its arguments over — tauri-plugin-single-instance) or from
//! the Finder service (`services.rs`). Each opens the small 변환 창 (window `quick`, 2026-11-30 user
//! request: "작은 창만 띄워서 바로 변환 후 확인만 하고 닫혔으면") instead of the main window; the
//! files wait in the [`Inbox`] until that window takes them (`take_quick_converts`, which finds
//! FFmpeg first when the app was started for them) — so files sent before a window is up are not
//! lost. It shows their progress and results and closes on 확인; an app started for them ends with it
//! ([`MainGate`]). Without a 대표 프리셋 it says so and can hand the files to the 일괄 변환 list
//! ([`QuickConvert::Listed`]).
//!
//! The menu entries themselves are the installer's (`packaging/windows/GodseonClip.iss` `[Registry]`)
//! and the bundle's (`Info.plist` `NSServices`, `macos/*.lproj/ServicesMenu.strings`).

use crate::command::ConvertOptions;
use crate::convert::{self, ConvertRequest, ConvertSettings, ConvertTask, Prepared, QueuedFile, RefusedFile};
use crate::encoders::{self, EncoderChoice, EncoderReport};
use crate::ffmpeg::FfmpegInfo;
use crate::msg::Msg;
use crate::presets::{ConvertPreset, Named};
use crate::probe::MediaInfo;
use crate::queue::Queue;
use serde::Serialize;
use std::ffi::OsStr;
use std::path::Path;
use std::sync::Mutex;

/// What the menu entries run: `GodseonClip --convert "<file>"` (more files may follow).
pub const CONVERT_FLAG: &str = "--convert";

/// The files after [`CONVERT_FLAG`] in a command line given as `std::env::args_os` gives it (the
/// program first). Relative paths are taken from `cwd` (the start's own folder); empty ones and a
/// repeated flag are left out. No flag: none (a plain start).
pub fn paths_from_args<S: AsRef<OsStr>>(args: impl IntoIterator<Item = S>, cwd: &Path) -> Vec<String> {
    let mut paths = Vec::new();
    let mut after_flag = false;
    for arg in args.into_iter().skip(1) {
        let arg = arg.as_ref();
        if arg == OsStr::new(CONVERT_FLAG) {
            after_flag = true;
            continue;
        }
        if !after_flag || arg.is_empty() {
            continue;
        }
        let path = Path::new(arg);
        let path = if path.is_absolute() { path.to_path_buf() } else { cwd.join(path) };
        paths.push(path.to_string_lossy().into_owned());
    }
    paths
}

/// Files sent from Explorer · Finder, kept until the UI takes them.
#[derive(Default)]
pub struct Inbox(Mutex<InboxState>);

#[derive(Default)]
struct InboxState {
    paths: Vec<String>,
    /// Some file came before the UI first asked: the app was started for them.
    at_launch: bool,
    asked: bool,
}

/// What the UI takes at once.
#[derive(Debug, Clone, PartialEq)]
pub struct Batch {
    pub paths: Vec<String>,
    /// The app was started for (some of) these files: the UI shows the 작업 큐 (else it opens the
    /// notification panel over what the user was doing).
    pub at_launch: bool,
}

impl Inbox {
    /// Keeps `paths` (each once, in order); true when one was not waiting already.
    pub fn push(&self, paths: impl IntoIterator<Item = String>) -> bool {
        let mut s = self.0.lock().unwrap();
        let before = s.paths.len();
        for p in paths {
            if !s.paths.contains(&p) {
                s.paths.push(p);
            }
        }
        let added = s.paths.len() > before;
        if added && !s.asked {
            s.at_launch = true;
        }
        added
    }

    /// Everything waiting (None: nothing). From the first call on, what comes is not "at launch".
    pub fn take(&self) -> Option<Batch> {
        let mut s = self.0.lock().unwrap();
        s.asked = true;
        let at_launch = std::mem::take(&mut s.at_launch);
        if s.paths.is_empty() {
            return None;
        }
        Some(Batch { paths: std::mem::take(&mut s.paths), at_launch })
    }

    /// Files wait to be taken.
    pub fn has_waiting(&self) -> bool {
        !self.0.lock().unwrap().paths.is_empty()
    }

    /// Puts a batch back in front (the UI could not take it yet).
    pub fn put_back(&self, batch: Batch) {
        let mut s = self.0.lock().unwrap();
        let later = std::mem::replace(&mut s.paths, batch.paths);
        s.at_launch |= batch.at_launch;
        for p in later {
            if !s.paths.contains(&p) {
                s.paths.push(p);
            }
        }
    }
}

/// When the main window shows (it starts hidden, `tauri.conf.json`): once its UI has rendered — no
/// white flash —, unless the app was started for files sent from Explorer · Finder. Then only the
/// small 변환 창 shows, and the main window waits for the Dock, a plain second start or "일괄
/// 변환에서 열기" ([`MainGate::show`]); closing the small window then ends the app.
#[derive(Debug, Default)]
pub struct MainGate {
    ui_ready: bool,
    shown: bool,
    started_for_files: bool,
}

impl MainGate {
    /// Files came from Explorer · Finder: before the main window showed, the app was started for them.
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

    /// The user asked for the main window (Dock, a plain second start, 일괄 변환에서 열기).
    pub fn show(&mut self) {
        self.shown = true;
    }

    /// The main window has shown in this run: closing the small window leaves the app running.
    pub fn shown(&self) -> bool {
        self.shown
    }
}

/// What became of one batch (`take_quick_converts`, `src/lib/ipc.ts` `QuickConvert`).
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum QuickConvert {
    /// Converted with the 대표 프리셋 `preset`: an item per file, or why a file did not go in.
    Queued { preset: String, at_launch: bool, queued: Vec<QueuedFile>, refused: Vec<RefusedFile>, notices: Vec<Msg> },
    /// No 대표 프리셋: the UI puts the files on the 일괄 변환 list and says how to pick one.
    Listed { at_launch: bool, paths: Vec<String> },
}

/// The 일괄 변환 settings a preset stands for, as the convert screen sends them
/// (`convertView.ts` `toSettings`): no name ending of its own is the codec's (`_h265` …).
pub fn settings_of(p: &ConvertPreset) -> ConvertSettings {
    ConvertSettings {
        options: ConvertOptions {
            codec: p.codec,
            container: p.container,
            resolution: p.resolution,
            audio: p.audio,
            ten_bit: p.ten_bit,
            frame_rate: p.frame_rate,
            speed: p.speed,
        },
        encoder: p.encoder.clone(),
        quality: p.quality,
        output_dir: p.output_dir.clone(),
        suffix: p.suffix.clone().unwrap_or_else(|| convert::default_suffix(p.codec).to_string()),
    }
}

/// The encoder: the preset's, or "자동" when this computer's test no longer has it (as the convert
/// screen falls back when the preset is picked).
pub fn pick_encoder(report: &EncoderReport, settings: &ConvertSettings) -> Result<EncoderChoice, Msg> {
    let codec = settings.options.codec;
    match encoders::pick(report, codec, settings.encoder.as_deref()) {
        Err(Msg::ChosenEncoderUnavailable { .. }) => encoders::pick(report, codec, None),
        picked => picked,
    }
}

/// Why `info` is left out under the preset's "같은 코덱 건너뛰기" (the convert screen's row says the same).
pub fn skipped(p: &ConvertPreset, info: &MediaInfo) -> Option<Msg> {
    let video = info.video.as_ref()?;
    (p.skip_same && video.codec == encoders::codec_name(p.codec)).then_some(Msg::AlreadyInCodec { codec: p.codec })
}

/// Every file refused for the same reason (a setting that holds for all of them).
fn refuse_all(paths: &[String], why: &Msg) -> Vec<RefusedFile> {
    paths.iter().map(|p| RefusedFile { path: p.clone(), error: why.clone() }).collect()
}

/// Queues `batch` with the 대표 프리셋 `preset` as 변환 시작 would: folders become their video files
/// ([`convert::scan`]), a file in the preset's codec is skipped when the preset says so, the rest go
/// through [`convert::queue_files`] (`media` gives a file's probe, `estimated` a measured 예상 크기,
/// `wrap` the queue's info). `report` is the encoder test, asked for only when a file goes in.
#[allow(clippy::too_many_arguments)]
pub fn queue_batch<D: Clone + Serialize + Send + 'static>(
    queue: &Queue<D>,
    ff: &FfmpegInfo,
    report: impl FnOnce() -> EncoderReport,
    preset: &Named<ConvertPreset>,
    batch: Batch,
    media: impl Fn(&str) -> Result<MediaInfo, Msg>,
    estimated: impl Fn(&str, &Prepared) -> Option<u64>,
    wrap: impl Fn(ConvertTask) -> D,
) -> QuickConvert {
    let scan = convert::scan(&batch.paths.iter().map(std::path::PathBuf::from).collect::<Vec<_>>(), convert::SCAN_LIMIT);
    let mut refused = Vec::new();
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
    let settings = settings_of(&preset.settings);
    let mut queued = Vec::new();
    if !paths.is_empty() {
        match convert::check_settings(&settings).and_then(|()| pick_encoder(&report(), &settings)) {
            Err(why) => refused.extend(refuse_all(&paths, &why)),
            Ok(choice) => {
                let req = ConvertRequest { paths, settings };
                let out = convert::queue_files(queue, ff, &req, &choice, media, estimated, wrap);
                queued = out.queued;
                refused.extend(out.refused);
            }
        }
    }
    QuickConvert::Queued { preset: preset.name.clone(), at_launch: batch.at_launch, queued, refused, notices: scan.notices }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::command::{AudioChoice, Container, Quality, Resolution, VideoCodec};
    use std::path::PathBuf;

    #[test]
    fn files_come_after_the_flag() {
        let cwd = Path::new("/Users/나/내 영상");
        let args = |a: &[&str]| paths_from_args(a.iter().copied(), cwd);
        assert_eq!(args(&["/Applications/GodseonClip.app/Contents/MacOS/godseon-clip"]), Vec::<String>::new(), "a plain start");
        assert_eq!(args(&["GodseonClip.exe", "/영상/제주 여행.mp4"]), Vec::<String>::new(), "no flag, no files");
        assert_eq!(args(&["GodseonClip.exe", "--convert"]), Vec::<String>::new());
        // Relative paths are joined to the start's folder with the OS's own separator (Windows: `\`);
        // a path from the root stays as it is.
        let joined = |p: &str| cwd.join(p).to_string_lossy().into_owned();
        assert_eq!(
            args(&["GodseonClip.exe", "-psn_0_12345", "--convert", "/영상/제주 여행.mp4", "", "클립 01.MOV", "--convert", "하위/b.mkv"]),
            [joined("/영상/제주 여행.mp4"), joined("클립 01.MOV"), joined("하위/b.mkv")]
        );
        assert_eq!(joined("/영상/제주 여행.mp4"), "/영상/제주 여행.mp4");
        // `%1` of the registry entry comes as one argument, spaces and all (the OS takes the quotes off).
        let first = PathBuf::from("/").join("C 드라이브").join("내 영상").join("여행 01.mp4");
        assert_eq!(paths_from_args(["x", "--convert", first.to_str().unwrap()], cwd), [first.to_string_lossy()]);
        // The program's own name is never a file, even when it is the flag.
        assert_eq!(args(&["--convert", "a.mp4"]), Vec::<String>::new());
    }

    #[test]
    fn the_inbox_keeps_files_until_taken_and_knows_a_launch() {
        let inbox = Inbox::default();
        assert!(inbox.push(["/영상/a.mp4".to_string(), "/영상/b.mp4".to_string()]));
        // A second start of Explorer's (another file) and the same file again.
        assert!(inbox.push(["/영상/c.mp4".to_string(), "/영상/a.mp4".to_string()]));
        assert!(!inbox.push(["/영상/b.mp4".to_string()]), "nothing new");
        let first = inbox.take().unwrap();
        assert_eq!((first.paths, first.at_launch), (vec!["/영상/a.mp4".to_string(), "/영상/b.mp4".into(), "/영상/c.mp4".into()], true));
        assert_eq!(inbox.take(), None);

        // After the UI asked once, files come to a running app.
        assert!(inbox.push(["/영상/a.mp4".to_string()]), "taken before, so new again");
        let later = inbox.take().unwrap();
        assert_eq!((later.paths.len(), later.at_launch), (1, false));

        // The UI asked before anything came (an app started from the Dock), then a file came.
        let inbox = Inbox::default();
        assert_eq!(inbox.take(), None);
        inbox.push(["/영상/a.mp4".to_string()]);
        assert!(!inbox.take().unwrap().at_launch);

        // A batch put back stays in front of what came meanwhile, each file once.
        let inbox = Inbox::default();
        inbox.push(["/a.mp4".to_string()]);
        let b = inbox.take().unwrap();
        inbox.push(["/b.mp4".to_string(), "/a.mp4".to_string()]);
        inbox.put_back(b);
        assert_eq!(inbox.take().unwrap(), Batch { paths: vec!["/a.mp4".into(), "/b.mp4".into()], at_launch: true });
    }

    #[test]
    fn the_main_window_waits_when_the_app_was_started_for_files() {
        // A plain start: shown once the UI rendered, once.
        let mut g = MainGate::default();
        assert!(!g.shown());
        assert!(g.ui_ready());
        assert!(!g.timed_out() && !g.ui_ready() && g.shown());
        g.files_came();
        assert!(g.shown(), "files to a running app leave its main window as it is");

        // Started for files (Explorer's command line, the Finder service before the UI rendered).
        let mut g = MainGate::default();
        g.files_came();
        assert!(!g.ui_ready() && !g.timed_out() && !g.shown(), "only the small window");
        g.show();
        assert!(g.shown(), "the Dock or 일괄 변환에서 열기");

        // The UI never said it rendered: shown after the wait, unless started for files.
        let mut g = MainGate::default();
        assert!(g.timed_out() && g.shown());
        assert!(!g.ui_ready(), "not twice");

        // Files after the UI rendered come to a running app.
        let mut g = MainGate::default();
        g.ui_ready();
        g.files_came();
        assert!(g.shown());
    }

    fn preset(codec: VideoCodec, suffix: Option<&str>) -> ConvertPreset {
        ConvertPreset {
            codec,
            encoder: Some("hevc_videotoolbox".into()),
            quality: Quality::Small,
            container: Container::Mkv,
            resolution: Resolution::P720,
            frame_rate: Some(30),
            speed: None,
            audio: AudioChoice::Aac128,
            ten_bit: true,
            skip_same: true,
            output_dir: Some("/Users/나/변환 결과".into()),
            suffix: suffix.map(String::from),
        }
    }

    /// The settings 변환 시작 would send for the preset (convertView.ts `toSettings`).
    #[test]
    fn a_preset_becomes_the_convert_screens_settings() {
        let s = settings_of(&preset(VideoCodec::Hevc, None));
        assert_eq!(
            (s.options.codec, s.options.container, s.options.resolution, s.options.audio, s.options.ten_bit, s.options.frame_rate),
            (VideoCodec::Hevc, Container::Mkv, Resolution::P720, AudioChoice::Aac128, true, Some(30))
        );
        assert_eq!((s.encoder.as_deref(), s.quality, s.output_dir.as_deref()), (Some("hevc_videotoolbox"), Quality::Small, Some("/Users/나/변환 결과")));
        assert_eq!(s.suffix, "_h265", "the codec's own ending");
        for (codec, ending) in [(VideoCodec::H264, "_h264"), (VideoCodec::Av1, "_av1"), (VideoCodec::Vp9, "_vp9")] {
            assert_eq!(settings_of(&preset(codec, None)).suffix, ending);
        }
        assert_eq!(settings_of(&preset(VideoCodec::Hevc, Some(""))).suffix, "", "an empty ending is the preset's");
        assert_eq!(settings_of(&preset(VideoCodec::Hevc, Some(" 공유용"))).suffix, " 공유용");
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
        let s = settings_of(&preset(VideoCodec::Hevc, None));
        assert_eq!(pick_encoder(&here, &s).unwrap().name, "libx265", "VideoToolbox is not here: 자동");
        let mac = report(&[("hevc_videotoolbox", "hevc", true), ("libx265", "hevc", false)]);
        let auto = ConvertSettings { encoder: Some("libx265".into()), ..s.clone() };
        assert_eq!(pick_encoder(&mac, &auto).unwrap().name, "libx265", "the preset's own pick");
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
        let p = preset(VideoCodec::Hevc, None);
        assert_eq!(skipped(&p, &media("hevc")), Some(Msg::AlreadyInCodec { codec: VideoCodec::Hevc }));
        assert_eq!(skipped(&p, &media("h264")), None);
        assert_eq!(skipped(&ConvertPreset { skip_same: false, ..p.clone() }, &media("hevc")), None);
        assert_eq!(skipped(&preset(VideoCodec::Av1, None), &media("av1")), Some(Msg::AlreadyInCodec { codec: VideoCodec::Av1 }));
        let mut audio_only = media("h264");
        audio_only.video = None;
        assert_eq!(skipped(&p, &audio_only), None, "converting refuses it with its own reason");
    }

    /// The installer's right-click entry (Windows): every video extension a folder lists, each with
    /// its whole entry under HKCU, running `--convert "%1"`; removed on uninstall.
    #[test]
    fn the_installer_menu_covers_the_video_extensions() {
        let iss = include_str!("../../packaging/windows/GodseonClip.iss").replace("\r\n", "\n");
        let base = r#"Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\."#;
        let listed: Vec<&str> = iss
            .lines()
            .filter_map(|l| l.strip_prefix(base))
            .filter_map(|rest| rest.split_once(r#"\shell\GodseonClip.Convert\command""#))
            .map(|(ext, _)| ext)
            .collect();
        assert_eq!(listed, convert::VIDEO_EXTENSIONS, "the same extensions, in the same order");
        for ext in convert::VIDEO_EXTENSIONS {
            let key = format!(r"Software\Classes\SystemFileAssociations\.{ext}");
            let verb = format!(r"{key}\shell\GodseonClip.Convert");
            for line in [
                format!(r#"Root: HKCU; Subkey: "{key}"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "{key}\shell"; Flags: uninsdeletekeyifempty"#),
                format!(r#"Root: HKCU; Subkey: "{verb}"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{{cm:ConvertWith}}"; Flags: uninsdeletekey"#),
                format!(r#"Root: HKCU; Subkey: "{verb}"; ValueType: string; ValueName: "Icon"; ValueData: """{{app}}\GodseonClip.exe"",0""#),
                format!(r#"Root: HKCU; Subkey: "{verb}"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player""#),
                format!(
                    r#"Root: HKCU; Subkey: "{verb}\command"; ValueType: string; ValueName: ""; ValueData: """{{app}}\GodseonClip.exe"" {CONVERT_FLAG} ""%1""""#
                ),
            ] {
                assert!(iss.lines().any(|l| l == line), "missing: {line}");
            }
        }
        let registry: Vec<&str> =
            iss.split("\n[Registry]\n").nth(1).unwrap().split("\n[").next().unwrap().lines().filter(|l| l.starts_with("Root:")).collect();
        assert_eq!(registry.len(), 6 * convert::VIDEO_EXTENSIONS.len(), "nothing else in [Registry]");
        assert!(registry.iter().all(|l| l.starts_with("Root: HKCU; ")), "no administrator rights");
        for setting in ["PrivilegesRequired=lowest", "ChangesAssociations=yes", "english.ConvertWith=", "korean.ConvertWith="] {
            assert!(iss.lines().any(|l| l.starts_with(setting)), "{setting}");
        }
    }

    /// The Finder service (macOS): the message `services.rs` answers, the app's name as its port, the
    /// menu name in both languages, and file types that take every video extension a folder lists —
    /// Apple's own types (in public.movie) plus the ones the Info.plist declares.
    #[test]
    fn the_finder_service_covers_the_video_extensions() {
        let plist = include_str!("../Info.plist");
        let value = |key: &str| {
            plist.split(&format!("<key>{key}</key>")).nth(1).and_then(|r| r.split("</string>").next()).map(|r| r.trim().trim_start_matches("<string>"))
        };
        assert_eq!(value("NSMessage"), Some("quickConvert"));
        assert!(include_str!("services.rs").contains("#[unsafe(method(quickConvert:userData:error:))]"));
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(value("NSPortName"), conf["productName"].as_str(), "the bundle's name");
        assert_eq!(value("default"), Some("Convert with GodseonClip"));
        let send = plist.split("<key>NSSendFileTypes</key>").nth(1).unwrap().split("</array>").next().unwrap();
        assert!(send.contains("<string>public.movie</string>"));
        // Apple lists asf as audio-visual content, not as a movie.
        assert!(send.contains("<string>com.microsoft.advanced-systems-format</string>"));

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
        assert_eq!(plist.matches("<string>public.movie</string>").count(), 1 + 10, "each declared type is a movie");

        let files = &conf["bundle"]["macOS"]["files"];
        for (lang, name) in [("en", "Convert with GodseonClip"), ("ko", "GodseonClip으로 변환")] {
            let source = files[format!("Resources/{lang}.lproj/ServicesMenu.strings")].as_str().unwrap();
            let strings = std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join(source)).unwrap();
            assert!(strings.contains(&format!("\"Convert with GodseonClip\" = \"{name}\";")), "{lang}: {strings}");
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
        let l = QuickConvert::Listed { at_launch: false, paths: vec!["/영상/a.mp4".into()] };
        assert_eq!(serde_json::to_value(&l).unwrap(), serde_json::json!({"kind": "listed", "atLaunch": false, "paths": ["/영상/a.mp4"]}));
    }
}
