//! 설정 프리셋: one shared list of named presets for the editor's 내보내기 tab, the 일괄 변환
//! screen and 우클릭 / 다음으로 열기 즉시 변환 ([`crate::quick`]), kept in settings.json. Rust
//! decides what is saved — the names and the values the UI may send — and each screen applies the
//! settings it supports.
//!
//! In the file each preset is `{"kind": "preset", "name": …, "settings": {…}}` in the order saved
//! (saving over a name keeps its place). Legacy `"export"` and `"convert"` entries from older
//! versions are read as unified presets automatically; entries this version cannot read (written by
//! a newer one) are left out of the list but kept in the file as they are.
//!
//! One preset can be the 대표 프리셋 (★, `quickConvertPreset` in the file): what a file sent from
//! Explorer · Finder · Ubuntu is converted with immediately. It is kept by name, so renaming that
//! preset renames the 대표 and deleting it leaves none.

use crate::command::{self, AudioChoice, Container, OutputCodec, Quality, Resolution, VideoCodec};
use crate::export::ExportMode;
use crate::msg::Msg;
use crate::settings::Settings;
use serde::{Deserialize, Serialize};

/// Maximum number of saved presets.
pub const MAX_PRESETS: usize = 60;
pub const MAX_NAME_CHARS: usize = 40;

/// Screen identifiers for settings that stay per-screen (간편 · 고급 panel mode).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PresetKind {
    /// The editor's 내보내기 tab.
    Export,
    /// The 일괄 변환 screen's settings.
    Convert,
}

fn default_mode() -> ExportMode {
    ExportMode::Precise
}

fn default_audio() -> AudioChoice {
    AudioChoice::CopyOrAac
}

/// One unified preset used across the editor's 내보내기 tab, 일괄 변환 and 우클릭 / 다음으로 열기
/// 즉시 변환.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    /// Editor mode: lossless or precise (일괄 변환 always re-encodes).
    #[serde(default = "default_mode")]
    pub mode: ExportMode,
    /// Output codec (`source` and `gif` are used by the editor and quick convert; 일괄 변환 uses
    /// `h264`, `hevc`, `av1`, `vp9`).
    pub codec: OutputCodec,
    pub quality: Quality,
    /// Video short-side cap (None = source, 1080 = 1080p, 720 = 720p).
    #[serde(default)]
    pub video_short: Option<u32>,
    /// Video frame-rate cap (1–120, None = source).
    #[serde(default)]
    pub frame_rate: Option<u32>,
    /// Playback speed multiplier (0.25–8×, None = 1×).
    #[serde(default)]
    pub speed: Option<f64>,
    #[serde(default)]
    pub ten_bit: bool,
    /// Audio choice (`none` = 소리 제거 in both editor and convert).
    #[serde(default = "default_audio")]
    pub audio: AudioChoice,
    /// GIF frame-rate cap (1–50, None = source up to 50).
    #[serde(default)]
    pub gif_rate: Option<u32>,
    /// GIF short-side cap (16–8192, None = source).
    #[serde(default)]
    pub gif_short: Option<u32>,
    /// Preferred encoder for 일괄 변환 / 즉시 변환 (None = "자동").
    #[serde(default)]
    pub encoder: Option<String>,
    /// Container for 일괄 변환 / 즉시 변환 (None = codec default: WebM for VP9, MP4 otherwise).
    #[serde(default)]
    pub container: Option<Container>,
    /// Skip files already encoded in the target codec (일괄 변환 / 즉시 변환).
    #[serde(default)]
    pub skip_same: bool,
    /// Output directory for 일괄 변환 / 즉시 변환 (None = next to each original).
    #[serde(default)]
    pub output_dir: Option<String>,
    /// Output filename suffix for 일괄 변환 / 즉시 변환 (None = codec default `_h265` …).
    #[serde(default)]
    pub suffix: Option<String>,
}

impl Preset {
    /// The video codec when this preset can run through 일괄 변환 (`precise` + H.264/H.265/AV1/VP9).
    pub fn convert_codec(&self) -> Option<VideoCodec> {
        if self.mode != ExportMode::Precise {
            return None;
        }
        match self.codec {
            OutputCodec::H264 => Some(VideoCodec::H264),
            OutputCodec::Hevc => Some(VideoCodec::Hevc),
            OutputCodec::Av1 => Some(VideoCodec::Av1),
            OutputCodec::Vp9 => Some(VideoCodec::Vp9),
            OutputCodec::Source | OutputCodec::Gif => None,
        }
    }

    /// The container 일괄 변환 / 즉시 변환 uses for a convert-capable preset.
    pub fn effective_container(&self) -> Option<Container> {
        let codec = self.convert_codec()?;
        Some(self.container.filter(|c| c.holds(codec)).unwrap_or_else(|| Container::default_for(codec)))
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Named<T> {
    pub name: String,
    pub settings: T,
}

/// What the UI lists, in the order saved.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetList {
    pub presets: Vec<Named<Preset>>,
    /// The 대표 프리셋 (★): one of `presets`; None when unset or unreadable here.
    pub quick_convert: Option<String>,
}

/// Legacy editor preset shape from v1.2–v1.3.1.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyExportPreset {
    mode: ExportMode,
    codec: OutputCodec,
    quality: Quality,
    #[serde(default)]
    frame_rate: Option<u32>,
    #[serde(default)]
    gif_rate: Option<u32>,
    #[serde(default)]
    gif_short: Option<u32>,
    #[serde(default)]
    remove_audio: bool,
    #[serde(default)]
    video_short: Option<u32>,
    #[serde(default)]
    ten_bit: bool,
    #[serde(default)]
    speed: Option<f64>,
}

impl From<LegacyExportPreset> for Preset {
    fn from(p: LegacyExportPreset) -> Self {
        Preset {
            mode: p.mode,
            codec: p.codec,
            quality: p.quality,
            video_short: p.video_short,
            frame_rate: p.frame_rate,
            speed: p.speed,
            ten_bit: p.ten_bit,
            audio: if p.remove_audio { AudioChoice::None } else { AudioChoice::CopyOrAac },
            gif_rate: p.gif_rate,
            gif_short: p.gif_short,
            encoder: None,
            container: None,
            skip_same: false,
            output_dir: None,
            suffix: None,
        }
    }
}

/// Legacy convert preset shape from v1.2–v1.3.1.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyConvertPreset {
    codec: VideoCodec,
    encoder: Option<String>,
    quality: Quality,
    container: Container,
    resolution: Resolution,
    #[serde(default)]
    frame_rate: Option<u32>,
    #[serde(default)]
    speed: Option<f64>,
    audio: AudioChoice,
    ten_bit: bool,
    skip_same: bool,
    output_dir: Option<String>,
    suffix: Option<String>,
}

impl From<LegacyConvertPreset> for Preset {
    fn from(p: LegacyConvertPreset) -> Self {
        let codec = match p.codec {
            VideoCodec::H264 => OutputCodec::H264,
            VideoCodec::Hevc => OutputCodec::Hevc,
            VideoCodec::Av1 => OutputCodec::Av1,
            VideoCodec::Vp9 => OutputCodec::Vp9,
            VideoCodec::Gif => OutputCodec::Gif,
        };
        Preset {
            mode: ExportMode::Precise,
            codec,
            quality: p.quality,
            video_short: p.resolution.short_side(),
            frame_rate: p.frame_rate,
            speed: p.speed,
            ten_bit: p.ten_bit,
            audio: p.audio,
            gif_rate: Some(15),
            gif_short: Some(360),
            encoder: p.encoder,
            container: Some(p.container),
            skip_same: p.skip_same,
            output_dir: p.output_dir,
            suffix: p.suffix,
        }
    }
}

/// One preset entry as `settings.json` holds it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Stored {
    kind: String,
    name: String,
    settings: serde_json::Value,
}

const STORED_KIND: &str = "preset";

fn stored(v: &serde_json::Value) -> Option<Stored> {
    serde_json::from_value(v.clone()).ok()
}

fn is_known_kind(kind: &str) -> bool {
    matches!(kind, STORED_KIND | "export" | "convert")
}

/// Parses one stored entry if this version knows its kind and settings shape.
fn parse_stored(s: &Stored) -> Option<Preset> {
    match s.kind.as_str() {
        STORED_KIND => serde_json::from_value::<Preset>(s.settings.clone()).ok(),
        "export" => serde_json::from_value::<LegacyExportPreset>(s.settings.clone()).ok().map(Preset::from),
        "convert" => serde_json::from_value::<LegacyConvertPreset>(s.settings.clone()).ok().map(Preset::from),
        _ => None,
    }
}

struct ParsedEntry {
    index: usize,
    raw_kind: String,
    name: String,
    settings: Preset,
}

/// Every readable preset with its index in `settings.presets` and a unique display name.
/// Legacy files could hold an `"export"` and a `"convert"` preset of the same name: if one is the
/// saved `quickConvertPreset` (which always pointed to `"convert"`), that one keeps the bare name
/// and the duplicate gets a ` (2)` suffix so neither is lost.
fn readable_entries(settings: &Settings) -> Vec<ParsedEntry> {
    let mut entries: Vec<ParsedEntry> = settings
        .presets
        .iter()
        .enumerate()
        .filter_map(|(index, v)| {
            let s = stored(v)?;
            let preset = parse_stored(&s)?;
            Some(ParsedEntry { index, raw_kind: s.kind, name: s.name, settings: preset })
        })
        .collect();

    // Legacy quickConvertPreset pointed at `kind == "convert"`: if a legacy `export` ahead of it
    // has the same name, mark the convert entry as the primary owner of that name.
    let starred = settings.quick_convert_preset.as_deref();
    let starred_convert_idx = starred.and_then(|n| {
        entries
            .iter()
            .position(|e| e.name == n && e.raw_kind == "convert")
    });

    let mut used: Vec<String> = Vec::with_capacity(entries.len());
    if let Some(i) = starred_convert_idx {
        used.push(entries[i].name.clone());
    }
    for (pos, entry) in entries.iter_mut().enumerate() {
        if Some(pos) == starred_convert_idx {
            continue;
        }
        if used.contains(&entry.name) {
            let base = entry.name.clone();
            let mut n = 2usize;
            loop {
                let candidate = format!("{base} ({n})");
                if !used.contains(&candidate) {
                    entry.name = candidate;
                    break;
                }
                n += 1;
            }
        }
        used.push(entry.name.clone());
    }
    entries
}

/// Every preset this version can read, in the order saved.
pub fn list(settings: &Settings) -> PresetList {
    let presets: Vec<Named<Preset>> = readable_entries(settings)
        .into_iter()
        .map(|e| Named { name: e.name, settings: e.settings })
        .collect();
    let quick_convert = settings.quick_convert_preset.clone().filter(|n| presets.iter().any(|p| &p.name == n));
    PresetList { presets, quick_convert }
}

/// Looks up one preset by name; None when missing or unreadable here.
pub fn find(settings: &Settings, name: &str) -> Option<Named<Preset>> {
    list(settings).presets.into_iter().find(|p| p.name == name)
}

/// The 대표 프리셋 and its settings; None when none is set or the one named is not readable here.
pub fn quick_convert(settings: &Settings) -> Option<Named<Preset>> {
    let name = settings.quick_convert_preset.as_deref()?;
    find(settings, name)
}

/// Makes preset `name` the 대표 프리셋 (the one before it no longer is); None: none.
pub fn set_quick_convert(settings: &mut Settings, name: Option<&str>) -> Result<(), Msg> {
    if let Some(name) = name {
        if !list(settings).presets.iter().any(|p| p.name == name) {
            return Err(Msg::PresetNotFound { name: name.to_string() });
        }
    }
    settings.quick_convert_preset = name.map(str::to_string);
    Ok(())
}

/// The name as saved: control characters as spaces, trimmed, 1–[`MAX_NAME_CHARS`] characters.
pub fn clean_name(name: &str) -> Result<String, Msg> {
    let name: String = name.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let name = name.trim();
    if name.is_empty() {
        return Err(Msg::PresetNameEmpty);
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(Msg::PresetNameTooLong { max: MAX_NAME_CHARS });
    }
    Ok(name.to_string())
}

fn check_rate(rate: Option<u32>, max: u32) -> Result<(), Msg> {
    match rate {
        Some(r) if !(1..=max).contains(&r) => Err(Msg::FrameRateOutOfRange { min: 1, max }),
        _ => Ok(()),
    }
}

/// Validates a unified preset before saving.
pub fn check(p: &Preset) -> Result<(), Msg> {
    if p.mode == ExportMode::Lossless && p.codec != OutputCodec::Source {
        return Err(Msg::LosslessKeepsCodec);
    }
    check_rate(p.frame_rate, command::MAX_FRAME_RATE)?;
    check_rate(p.gif_rate, command::GIF_MAX_FRAME_RATE)?;
    match p.gif_short {
        Some(s) if !(16..=8192).contains(&s) => return Err(Msg::OutputSizeInvalid { min: 16, max: 8192 }),
        _ => {}
    }
    command::plan_video_scale([8192, 8192], p.video_short)?;
    command::plan_speed(p.speed)?;
    if let (Some(vc), Some(container)) = (p.convert_codec(), p.container) {
        command::check_convert_codec(vc, container)?;
    }
    if let Some(s) = &p.suffix {
        command::check_name_suffix(s)?;
    }
    Ok(())
}

fn known_count(settings: &Settings) -> usize {
    settings.presets.iter().filter_map(stored).filter(|s| is_known_kind(&s.kind)).count()
}

/// Saves `preset` as `name`: replaces an existing preset of that name in its place, else appends.
pub fn save(settings: &mut Settings, name: &str, preset: &Preset) -> Result<(), Msg> {
    check(preset)?;
    let name = clean_name(name)?;
    let entry = serde_json::to_value(Stored {
        kind: STORED_KIND.into(),
        name: name.clone(),
        settings: serde_json::to_value(preset).expect("a preset is plain JSON"),
    })
    .expect("a preset is plain JSON");

    let existing = readable_entries(settings).into_iter().find(|e| e.name == name).map(|e| e.index);
    match existing {
        Some(i) => settings.presets[i] = entry,
        None if known_count(settings) >= MAX_PRESETS => return Err(Msg::PresetLimit { max: MAX_PRESETS }),
        None => settings.presets.push(entry),
    }
    Ok(())
}

/// Renames `from` to `to` (in its place); `to` must not name another preset.
pub fn rename(settings: &mut Settings, from: &str, to: &str) -> Result<(), Msg> {
    let to = clean_name(to)?;
    let entries = readable_entries(settings);
    let current = entries.iter().find(|e| e.name == from).ok_or_else(|| Msg::PresetNotFound { name: from.to_string() })?;
    let i = current.index;
    let parsed = current.settings.clone();
    if to == from {
        return Ok(());
    }
    if entries.iter().any(|e| e.name == to) {
        return Err(Msg::PresetNameTaken { name: to });
    }
    if settings.quick_convert_preset.as_deref() == Some(from) {
        settings.quick_convert_preset = Some(to.clone());
    }
    // Rewrite in the unified format so legacy duplicate-resolved names stay consistent on disk.
    settings.presets[i] = serde_json::to_value(Stored {
        kind: STORED_KIND.into(),
        name: to,
        settings: serde_json::to_value(parsed).expect("a preset is plain JSON"),
    })
    .expect("a preset is plain JSON");
    Ok(())
}

pub fn delete(settings: &mut Settings, name: &str) -> Result<(), Msg> {
    let i = readable_entries(settings)
        .into_iter()
        .find(|e| e.name == name)
        .map(|e| e.index)
        .ok_or_else(|| Msg::PresetNotFound { name: name.to_string() })?;
    if settings.quick_convert_preset.as_deref() == Some(name) {
        settings.quick_convert_preset = None;
    }
    settings.presets.remove(i);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample(codec: OutputCodec, mode: ExportMode) -> Preset {
        Preset {
            mode,
            codec,
            quality: Quality::Balanced,
            video_short: None,
            frame_rate: None,
            speed: None,
            ten_bit: false,
            audio: AudioChoice::CopyOrAac,
            gif_rate: Some(15),
            gif_short: Some(360),
            encoder: None,
            container: None,
            skip_same: false,
            output_dir: None,
            suffix: None,
        }
    }

    fn av1_preset() -> Preset {
        Preset {
            mode: ExportMode::Precise,
            codec: OutputCodec::Av1,
            quality: Quality::Small,
            video_short: Some(720),
            frame_rate: Some(30),
            speed: None,
            ten_bit: true,
            audio: AudioChoice::Aac128,
            gif_rate: Some(15),
            gif_short: Some(360),
            encoder: None,
            container: Some(Container::Mkv),
            skip_same: true,
            output_dir: Some("/Users/나/변환 결과".into()),
            suffix: Some("_공유용".into()),
        }
    }

    /// Legacy `export` and `convert` entries from v1.2–v1.3.1 load cleanly into one unified list.
    #[test]
    fn legacy_export_and_convert_presets_load_into_one_list() {
        let legacy_export = json!({
            "kind": "export",
            "name": "1080p-1.5x",
            "settings": {
                "mode": "precise", "codec": "hevc", "quality": "small",
                "frameRate": 24, "gifRate": 15, "gifShort": 360,
                "removeAudio": true, "videoShort": 1080, "tenBit": false, "speed": 1.5
            }
        });
        let legacy_convert = json!({
            "kind": "convert",
            "name": "공유용",
            "settings": {
                "codec": "hevc", "encoder": "hevc_videotoolbox", "quality": "high",
                "container": "mov", "resolution": "p1080", "frameRate": null,
                "audio": "copyOrAac", "tenBit": false, "skipSame": true,
                "outputDir": null, "suffix": null
            }
        });
        let s = Settings { presets: vec![legacy_export, legacy_convert], quick_convert_preset: Some("공유용".into()), ..Settings::default() };
        let l = list(&s);
        assert_eq!(l.presets.len(), 2);
        assert_eq!(l.presets[0].name, "1080p-1.5x");
        assert_eq!(
            (l.presets[0].settings.codec, l.presets[0].settings.video_short, l.presets[0].settings.audio, l.presets[0].settings.speed, l.presets[0].settings.skip_same),
            (OutputCodec::Hevc, Some(1080), AudioChoice::None, Some(1.5), false)
        );
        assert_eq!(l.presets[1].name, "공유용");
        assert_eq!(
            (l.presets[1].settings.codec, l.presets[1].settings.video_short, l.presets[1].settings.container, l.presets[1].settings.encoder.as_deref(), l.presets[1].settings.skip_same),
            (OutputCodec::Hevc, Some(1080), Some(Container::Mov), Some("hevc_videotoolbox"), true)
        );
        assert_eq!(l.quick_convert.as_deref(), Some("공유용"));
    }

    /// Legacy duplicate names (one export, one convert) both stay readable, with the starred convert
    /// keeping the bare name.
    #[test]
    fn legacy_duplicate_names_both_survive() {
        let exp = json!({"kind": "export", "name": "공유용", "settings": {"mode": "precise", "codec": "gif", "quality": "small"}});
        let conv = json!({"kind": "convert", "name": "공유용", "settings": {"codec": "hevc", "encoder": null, "quality": "balanced", "container": "mp4", "resolution": "source", "audio": "copyOrAac", "tenBit": false, "skipSame": true, "outputDir": null, "suffix": null}});
        let s = Settings { presets: vec![exp, conv], quick_convert_preset: Some("공유용".into()), ..Settings::default() };
        let l = list(&s);
        assert_eq!(l.presets.iter().map(|p| (p.name.as_str(), p.settings.codec)).collect::<Vec<_>>(), [("공유용 (2)", OutputCodec::Gif), ("공유용", OutputCodec::Hevc)]);
        assert_eq!(quick_convert(&s).unwrap().settings.codec, OutputCodec::Hevc);
    }

    #[test]
    fn saves_lists_renames_and_deletes_in_order() {
        let mut s = Settings::default();
        let gif = sample(OutputCodec::Gif, ExportMode::Precise);
        save(&mut s, "  디스코드 GIF ", &gif).unwrap();
        save(&mut s, "빠르게", &sample(OutputCodec::Source, ExportMode::Lossless)).unwrap();
        save(&mut s, "공유용 AV1", &av1_preset()).unwrap();
        let l = list(&s);
        assert_eq!(l.presets.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["디스코드 GIF", "빠르게", "공유용 AV1"]);
        assert_eq!(l.presets[0].settings, gif);

        // Saving over a name keeps its place.
        let small = Preset { quality: Quality::Small, ..gif.clone() };
        save(&mut s, "디스코드 GIF", &small).unwrap();
        let l = list(&s);
        assert_eq!((l.presets.len(), &l.presets[0].settings), (3, &small));

        rename(&mut s, "빠르게", "원본 그대로").unwrap();
        assert_eq!(rename(&mut s, "원본 그대로", "디스코드 GIF"), Err(Msg::PresetNameTaken { name: "디스코드 GIF".into() }));
        assert_eq!(rename(&mut s, "없는 것", "x"), Err(Msg::PresetNotFound { name: "없는 것".into() }));
        rename(&mut s, "원본 그대로", "원본 그대로").unwrap();
        delete(&mut s, "디스코드 GIF").unwrap();
        let l = list(&s);
        assert_eq!(l.presets.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["원본 그대로", "공유용 AV1"]);
        assert_eq!(delete(&mut s, "디스코드 GIF"), Err(Msg::PresetNotFound { name: "디스코드 GIF".into() }));
    }

    #[test]
    fn names_and_settings_are_checked() {
        let mut s = Settings::default();
        let gif = sample(OutputCodec::Gif, ExportMode::Precise);
        assert_eq!(save(&mut s, " \n\t", &gif), Err(Msg::PresetNameEmpty));
        assert_eq!(save(&mut s, &"가".repeat(41), &gif), Err(Msg::PresetNameTooLong { max: 40 }));
        save(&mut s, &"가".repeat(40), &gif).unwrap();
        assert_eq!(clean_name("줄\n바꿈").unwrap(), "줄 바꿈");
        assert_eq!(save(&mut s, "x", &sample(OutputCodec::Hevc, ExportMode::Lossless)), Err(Msg::LosslessKeepsCodec));
        assert_eq!(save(&mut s, "x", &Preset { frame_rate: Some(121), ..gif.clone() }), Err(Msg::FrameRateOutOfRange { min: 1, max: 120 }));
        assert_eq!(save(&mut s, "x", &Preset { gif_rate: Some(60), ..gif.clone() }), Err(Msg::FrameRateOutOfRange { min: 1, max: 50 }));
        assert_eq!(
            save(&mut s, "x", &Preset { container: Some(Container::Mov), ..av1_preset() }),
            Err(Msg::CodecNotInContainer { codec: "AV1".into(), container: "MOV".into() })
        );
        assert_eq!(save(&mut s, "x", &Preset { suffix: Some("a/b".into()), ..av1_preset() }), command::check_name_suffix("a/b"));
        assert_eq!(list(&s).presets.len(), 1, "nothing refused was saved");

        for i in 1..MAX_PRESETS {
            save(&mut s, &format!("프리셋 {i}"), &gif).unwrap();
        }
        assert_eq!(save(&mut s, "하나 더", &gif), Err(Msg::PresetLimit { max: MAX_PRESETS }));
        save(&mut s, "프리셋 3", &gif).expect("saving over one is not one more");
    }

    /// Any preset (video or GIF or lossless) can be the 대표: renaming and deleting follow it.
    #[test]
    fn the_quick_convert_preset_follows_any_preset() {
        let mut s = Settings::default();
        save(&mut s, "공유용 AV1", &av1_preset()).unwrap();
        save(&mut s, "움짤 GIF", &sample(OutputCodec::Gif, ExportMode::Precise)).unwrap();
        assert_eq!((list(&s).quick_convert, quick_convert(&s)), (None, None));

        set_quick_convert(&mut s, Some("움짤 GIF")).unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("움짤 GIF"));
        assert_eq!(quick_convert(&s).unwrap().settings.codec, OutputCodec::Gif);
        assert_eq!(set_quick_convert(&mut s, Some("없는 것")), Err(Msg::PresetNotFound { name: "없는 것".into() }));
        assert_eq!(list(&s).quick_convert.as_deref(), Some("움짤 GIF"), "a refused pick keeps the 대표");

        set_quick_convert(&mut s, Some("공유용 AV1")).unwrap();
        assert_eq!(quick_convert(&s).unwrap().settings, av1_preset());

        // Saving over it keeps it the 대표 with the new settings.
        save(&mut s, "공유용 AV1", &Preset { quality: Quality::Balanced, ..av1_preset() }).unwrap();
        assert_eq!(quick_convert(&s).unwrap().settings.quality, Quality::Balanced);

        rename(&mut s, "공유용 AV1", "  친구에게 ").unwrap();
        assert_eq!((list(&s).quick_convert.as_deref(), s.quick_convert_preset.as_deref()), (Some("친구에게"), Some("친구에게")));
        rename(&mut s, "움짤 GIF", "작은 GIF").unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("친구에게"), "renaming another keeps it");
        delete(&mut s, "작은 GIF").unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("친구에게"), "deleting another keeps it");
        delete(&mut s, "친구에게").unwrap();
        assert_eq!((list(&s).quick_convert, s.quick_convert_preset.clone()), (None, None));

        save(&mut s, "다시", &av1_preset()).unwrap();
        set_quick_convert(&mut s, Some("다시")).unwrap();
        set_quick_convert(&mut s, None).unwrap();
        assert_eq!(s.quick_convert_preset, None);
        assert_eq!(serde_json::to_value(list(&s)).unwrap()["quickConvert"], json!(null));
    }

    /// A 대표 naming a preset this version cannot read is not listed and not used, and stays in the file.
    #[test]
    fn a_quick_convert_preset_it_cannot_read_is_kept() {
        let newer = json!({"kind":"convert","name":"새 코덱","settings":{"codec":"vvc"}});
        let mut s = Settings { presets: vec![newer], quick_convert_preset: Some("새 코덱".into()), ..Settings::default() };
        assert_eq!((list(&s).quick_convert, quick_convert(&s)), (None, None));
        save(&mut s, "다른 것", &av1_preset()).unwrap();
        assert_eq!(s.quick_convert_preset.as_deref(), Some("새 코덱"));
    }

    /// A preset this version cannot read is not listed, and stays in the file through other changes.
    #[test]
    fn keeps_presets_it_cannot_read() {
        let newer = json!({"kind":"preset","name":"새 버전","settings":{"mode":"precise","codec":"vvc","quality":"balanced"}});
        let other = json!({"kind":"timeline","name":"다른 것","settings":{}});
        let mut s = Settings { presets: vec![newer.clone(), other.clone()], ..Settings::default() };
        save(&mut s, "새 버전 아님", &sample(OutputCodec::Source, ExportMode::Lossless)).unwrap();
        assert_eq!(list(&s).presets.len(), 1);
        delete(&mut s, "새 버전 아님").unwrap();
        assert_eq!(s.presets, vec![newer, other]);
    }

    #[test]
    fn presets_keep_and_validate_speed() {
        let mut s = Settings::default();
        let mut p = sample(OutputCodec::Hevc, ExportMode::Precise);
        p.speed = Some(2.0);
        p.audio = AudioChoice::None;
        save(&mut s, "2배속 무음", &p).unwrap();
        let listed = list(&s);
        assert_eq!(listed.presets[0].settings.speed, Some(2.0));
        assert_eq!(listed.presets[0].settings.audio, AudioChoice::None);
        p.speed = Some(10.0);
        assert_eq!(save(&mut s, "잘못된 배속", &p).unwrap_err(), Msg::SpeedOutOfRange { min: 0.25, max: 8.0 });
        p.speed = Some(0.1);
        assert_eq!(save(&mut s, "잘못된 배속", &p).unwrap_err(), Msg::SpeedOutOfRange { min: 0.25, max: 8.0 });
    }
}
