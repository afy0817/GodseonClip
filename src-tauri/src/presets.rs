//! 설정 프리셋: named sets of the editor's 내보내기 choices (`ExportChoice` in exportOptions.ts) and
//! of the 일괄 변환 settings (`ConvertChoice` in convertView.ts), kept in settings.json so they are
//! there the next time the app starts. Rust decides what is saved — the names and the values the UI
//! may send — and the UI puts a preset's settings in place of its own choices.
//!
//! In the file each preset is `{"kind": "export" | "convert", "name": …, "settings": {…}}`, in the
//! order saved (saving over a name keeps its place). One this version cannot read (written by a
//! newer one) is left out of the list but kept in the file as it is.
//!
//! One 일괄 변환 preset can be the 대표 프리셋 (★, `quickConvertPreset` in the file): what a file sent
//! from Explorer · Finder is converted with ([`crate::quick`]). It is kept by name, so renaming that
//! preset renames the 대표 and deleting it leaves none.

use crate::command::{self, AudioChoice, Container, OutputCodec, Quality, Resolution, VideoCodec};
use crate::export::ExportMode;
use crate::msg::Msg;
use crate::settings::Settings;
use serde::{Deserialize, Serialize};

/// Per kind.
pub const MAX_PRESETS: usize = 30;
pub const MAX_NAME_CHARS: usize = 40;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PresetKind {
    /// The editor's 내보내기 tab.
    Export,
    /// The 일괄 변환 screen's settings.
    Convert,
}

/// The editor's 내보내기 choices: 방식 · 비디오 코덱 · 품질 · 프레임레이트 (a video's and a GIF's)
/// · GIF 크기 · 해상도 · 10비트 · 소리.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPreset {
    pub mode: ExportMode,
    pub codec: OutputCodec,
    pub quality: Quality,
    #[serde(default)]
    pub frame_rate: Option<u32>,
    #[serde(default)]
    pub gif_rate: Option<u32>,
    #[serde(default)]
    pub gif_short: Option<u32>,
    #[serde(default)]
    pub remove_audio: bool,
    #[serde(default)]
    pub video_short: Option<u32>,
    #[serde(default)]
    pub ten_bit: bool,
    #[serde(default)]
    pub speed: Option<f64>,
}

/// The 일괄 변환 settings, as the screen holds them (`suffix` None: the codec's own ending).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertPreset {
    pub codec: VideoCodec,
    /// None: "자동". An encoder this computer does not have is the screen's to fall back from.
    pub encoder: Option<String>,
    pub quality: Quality,
    pub container: Container,
    pub resolution: Resolution,
    #[serde(default)]
    pub frame_rate: Option<u32>,
    #[serde(default)]
    pub speed: Option<f64>,
    pub audio: AudioChoice,
    pub ten_bit: bool,
    pub skip_same: bool,
    /// None: next to each original.
    pub output_dir: Option<String>,
    pub suffix: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Named<T> {
    pub name: String,
    pub settings: T,
}

/// What the UI lists, per kind in the order saved.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetList {
    pub export: Vec<Named<ExportPreset>>,
    pub convert: Vec<Named<ConvertPreset>>,
    /// The 대표 프리셋 (one of `convert`); None: none, or the one named is not readable here.
    pub quick_convert: Option<String>,
}

/// One preset as the file holds it.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Stored {
    kind: PresetKind,
    name: String,
    settings: serde_json::Value,
}

fn stored(v: &serde_json::Value) -> Option<Stored> {
    serde_json::from_value(v.clone()).ok()
}

/// Every preset this version can read, per kind.
pub fn list(settings: &Settings) -> PresetList {
    let mut out = PresetList::default();
    for s in settings.presets.iter().filter_map(stored) {
        match s.kind {
            PresetKind::Export => {
                if let Ok(p) = serde_json::from_value::<ExportPreset>(s.settings) {
                    out.export.push(Named { name: s.name, settings: p });
                }
            }
            PresetKind::Convert => {
                if let Ok(p) = serde_json::from_value::<ConvertPreset>(s.settings) {
                    out.convert.push(Named { name: s.name, settings: p });
                }
            }
        }
    }
    out.quick_convert = settings.quick_convert_preset.clone().filter(|n| out.convert.iter().any(|p| &p.name == n));
    out
}

/// The 대표 프리셋 and its settings; None when none is set or the one named is not readable here.
pub fn quick_convert(settings: &Settings) -> Option<Named<ConvertPreset>> {
    let name = settings.quick_convert_preset.as_deref()?;
    list(settings).convert.into_iter().find(|p| p.name == name)
}

/// Makes the 일괄 변환 preset `name` the 대표 프리셋 (the one before it no longer is); None: none.
pub fn set_quick_convert(settings: &mut Settings, name: Option<&str>) -> Result<(), Msg> {
    if let Some(name) = name {
        if !list(settings).convert.iter().any(|p| p.name == name) {
            return Err(Msg::PresetNotFound { name: name.to_string() });
        }
    }
    settings.quick_convert_preset = name.map(str::to_string);
    Ok(())
}

/// The 대표 프리셋 is the 일괄 변환 preset `name`.
fn is_quick(settings: &Settings, kind: PresetKind, name: &str) -> bool {
    kind == PresetKind::Convert && settings.quick_convert_preset.as_deref() == Some(name)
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

/// What the editor could send: 무손실 keeps the codec and the frame rate, rates in their ranges.
pub fn check_export(p: &ExportPreset) -> Result<(), Msg> {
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
    command::plan_speed(p.speed).map(|_| ())
}

/// What the convert screen could send: H.265 or AV1 in a container that holds it, a rate in range, a
/// name ending it can use.
pub fn check_convert(p: &ConvertPreset) -> Result<(), Msg> {
    command::check_convert_codec(p.codec, p.container)?;
    check_rate(p.frame_rate, command::MAX_FRAME_RATE)?;
    command::plan_speed(p.speed)?;
    match &p.suffix {
        Some(s) => command::check_name_suffix(s),
        None => Ok(()),
    }
}

/// Where preset `name` of `kind` is in the file.
fn position(settings: &Settings, kind: PresetKind, name: &str) -> Option<usize> {
    settings.presets.iter().position(|v| stored(v).is_some_and(|s| s.kind == kind && s.name == name))
}

fn count(settings: &Settings, kind: PresetKind) -> usize {
    settings.presets.iter().filter_map(stored).filter(|s| s.kind == kind).count()
}

/// Saves `value` (an [`ExportPreset`] or a [`ConvertPreset`], checked) as `name`: over the preset of
/// that name (in its place), else after the others.
fn save(settings: &mut Settings, kind: PresetKind, name: &str, value: serde_json::Value) -> Result<(), Msg> {
    let name = clean_name(name)?;
    let entry = serde_json::to_value(Stored { kind, name: name.clone(), settings: value }).expect("a preset is plain JSON");
    match position(settings, kind, &name) {
        Some(i) => settings.presets[i] = entry,
        None if count(settings, kind) >= MAX_PRESETS => return Err(Msg::PresetLimit { max: MAX_PRESETS }),
        None => settings.presets.push(entry),
    }
    Ok(())
}

pub fn save_export(settings: &mut Settings, name: &str, preset: &ExportPreset) -> Result<(), Msg> {
    check_export(preset)?;
    save(settings, PresetKind::Export, name, serde_json::to_value(preset).expect("plain JSON"))
}

pub fn save_convert(settings: &mut Settings, name: &str, preset: &ConvertPreset) -> Result<(), Msg> {
    check_convert(preset)?;
    save(settings, PresetKind::Convert, name, serde_json::to_value(preset).expect("plain JSON"))
}

/// Renames `from` to `to` (in its place); `to` must not name another preset of the kind.
pub fn rename(settings: &mut Settings, kind: PresetKind, from: &str, to: &str) -> Result<(), Msg> {
    let to = clean_name(to)?;
    let i = position(settings, kind, from).ok_or_else(|| Msg::PresetNotFound { name: from.to_string() })?;
    if to == from {
        return Ok(());
    }
    if position(settings, kind, &to).is_some() {
        return Err(Msg::PresetNameTaken { name: to });
    }
    if is_quick(settings, kind, from) {
        settings.quick_convert_preset = Some(to.clone());
    }
    if let Some(obj) = settings.presets[i].as_object_mut() {
        obj.insert("name".into(), serde_json::Value::String(to));
    }
    Ok(())
}

pub fn delete(settings: &mut Settings, kind: PresetKind, name: &str) -> Result<(), Msg> {
    let i = position(settings, kind, name).ok_or_else(|| Msg::PresetNotFound { name: name.to_string() })?;
    if is_quick(settings, kind, name) {
        settings.quick_convert_preset = None;
    }
    settings.presets.remove(i);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn export(codec: OutputCodec, mode: ExportMode) -> ExportPreset {
        ExportPreset {
            mode,
            codec,
            quality: Quality::Balanced,
            frame_rate: None,
            gif_rate: Some(15),
            gif_short: Some(360),
            remove_audio: false,
            video_short: None,
            ten_bit: false,
            speed: None,
        }
    }

    fn convert() -> ConvertPreset {
        ConvertPreset {
            codec: VideoCodec::Av1,
            encoder: None,
            quality: Quality::Small,
            container: Container::Mkv,
            resolution: Resolution::P720,
            frame_rate: Some(30),
            speed: None,
            audio: AudioChoice::Aac128,
            ten_bit: true,
            skip_same: true,
            output_dir: Some("/Users/나/변환 결과".into()),
            suffix: Some("_공유용".into()),
        }
    }

    /// The shapes `src/lib/ipc.ts` sends, and back.
    #[test]
    fn presets_from_the_ui() {
        let e: ExportPreset =
            serde_json::from_value(json!({"mode":"precise","codec":"gif","quality":"small","frameRate":null,"gifRate":10,"gifShort":240,"removeAudio":false}))
                .unwrap();
        assert_eq!((e.codec, e.gif_rate, e.gif_short), (OutputCodec::Gif, Some(10), Some(240)));
        let c: ConvertPreset = serde_json::from_value(json!({"codec":"hevc","encoder":"hevc_videotoolbox","quality":"high","container":"mov",
            "resolution":"p1080","frameRate":null,"audio":"copyOrAac","tenBit":false,"skipSame":true,"outputDir":null,"suffix":null}))
        .unwrap();
        assert_eq!((c.codec, c.encoder.as_deref(), c.suffix), (VideoCodec::Hevc, Some("hevc_videotoolbox"), None));
        assert_eq!(serde_json::to_value(&convert()).unwrap()["skipSame"], json!(true));
    }

    #[test]
    fn saves_lists_renames_and_deletes_in_order() {
        let mut s = Settings::default();
        let gif = export(OutputCodec::Gif, ExportMode::Precise);
        save_export(&mut s, "  디스코드 GIF ", &gif).unwrap();
        save_export(&mut s, "빠르게", &export(OutputCodec::Source, ExportMode::Lossless)).unwrap();
        save_convert(&mut s, "공유용 AV1", &convert()).unwrap();
        // The same name in the other kind is another preset.
        save_convert(&mut s, "빠르게", &convert()).unwrap();
        let l = list(&s);
        assert_eq!(l.export.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["디스코드 GIF", "빠르게"]);
        assert_eq!(l.convert.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["공유용 AV1", "빠르게"]);
        assert_eq!(l.export[0].settings, gif);

        // Saving over a name keeps its place.
        let small = ExportPreset { quality: Quality::Small, ..gif.clone() };
        save_export(&mut s, "디스코드 GIF", &small).unwrap();
        let l = list(&s);
        assert_eq!((l.export.len(), &l.export[0].settings), (2, &small));

        rename(&mut s, PresetKind::Export, "빠르게", "원본 그대로").unwrap();
        assert_eq!(rename(&mut s, PresetKind::Export, "원본 그대로", "디스코드 GIF"), Err(Msg::PresetNameTaken { name: "디스코드 GIF".into() }));
        assert_eq!(rename(&mut s, PresetKind::Export, "없는 것", "x"), Err(Msg::PresetNotFound { name: "없는 것".into() }));
        rename(&mut s, PresetKind::Export, "원본 그대로", "원본 그대로").unwrap();
        delete(&mut s, PresetKind::Export, "디스코드 GIF").unwrap();
        let l = list(&s);
        assert_eq!(l.export.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["원본 그대로"]);
        assert_eq!(l.convert.len(), 2, "the convert presets stay");
        assert_eq!(delete(&mut s, PresetKind::Convert, "디스코드 GIF"), Err(Msg::PresetNotFound { name: "디스코드 GIF".into() }));
    }

    #[test]
    fn names_and_settings_are_checked() {
        let mut s = Settings::default();
        let gif = export(OutputCodec::Gif, ExportMode::Precise);
        assert_eq!(save_export(&mut s, " \n\t", &gif), Err(Msg::PresetNameEmpty));
        assert_eq!(save_export(&mut s, &"가".repeat(41), &gif), Err(Msg::PresetNameTooLong { max: 40 }));
        save_export(&mut s, &"가".repeat(40), &gif).unwrap();
        assert_eq!(clean_name("줄\n바꿈").unwrap(), "줄 바꿈");
        assert_eq!(save_export(&mut s, "x", &export(OutputCodec::Hevc, ExportMode::Lossless)), Err(Msg::LosslessKeepsCodec));
        assert_eq!(save_export(&mut s, "x", &ExportPreset { frame_rate: Some(121), ..gif.clone() }), Err(Msg::FrameRateOutOfRange { min: 1, max: 120 }));
        assert_eq!(save_export(&mut s, "x", &ExportPreset { gif_rate: Some(60), ..gif.clone() }), Err(Msg::FrameRateOutOfRange { min: 1, max: 50 }));
        assert_eq!(save_convert(&mut s, "x", &ConvertPreset { codec: VideoCodec::Gif, ..convert() }), Err(Msg::ConvertCodecUnsupported));
        assert_eq!(
            save_convert(&mut s, "x", &ConvertPreset { container: Container::Mov, ..convert() }),
            Err(Msg::CodecNotInContainer { codec: "AV1".into(), container: "MOV".into() })
        );
        assert_eq!(save_convert(&mut s, "x", &ConvertPreset { suffix: Some("a/b".into()), ..convert() }), command::check_name_suffix("a/b"));
        assert_eq!(list(&s).export.len(), 1, "nothing refused was saved");

        for i in 1..MAX_PRESETS {
            save_export(&mut s, &format!("프리셋 {i}"), &gif).unwrap();
        }
        assert_eq!(save_export(&mut s, "하나 더", &gif), Err(Msg::PresetLimit { max: MAX_PRESETS }));
        save_export(&mut s, "프리셋 3", &gif).expect("saving over one is not one more");
        save_convert(&mut s, "변환은 따로", &convert()).expect("the limit is per kind");
    }

    /// One 일괄 변환 preset is the 대표: setting another replaces it, renaming and deleting that preset
    /// follow it, the other kind's preset of the same name does not touch it.
    #[test]
    fn the_quick_convert_preset_follows_its_preset() {
        let mut s = Settings::default();
        save_convert(&mut s, "공유용 AV1", &convert()).unwrap();
        save_convert(&mut s, "보관용", &ConvertPreset { quality: Quality::High, ..convert() }).unwrap();
        save_export(&mut s, "공유용 AV1", &export(OutputCodec::Gif, ExportMode::Precise)).unwrap();
        assert_eq!((list(&s).quick_convert, quick_convert(&s)), (None, None));

        set_quick_convert(&mut s, Some("공유용 AV1")).unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("공유용 AV1"));
        assert_eq!(quick_convert(&s).map(|p| p.settings), Some(convert()));
        assert_eq!(set_quick_convert(&mut s, Some("없는 것")), Err(Msg::PresetNotFound { name: "없는 것".into() }));
        assert_eq!(list(&s).quick_convert.as_deref(), Some("공유용 AV1"), "a refused pick keeps the 대표");
        set_quick_convert(&mut s, Some("보관용")).unwrap();
        assert_eq!(quick_convert(&s).map(|p| p.settings.quality), Some(Quality::High), "only one is the 대표");
        set_quick_convert(&mut s, Some("공유용 AV1")).unwrap();

        // Saving over it keeps it the 대표 with the new settings.
        save_convert(&mut s, "공유용 AV1", &ConvertPreset { quality: Quality::Balanced, ..convert() }).unwrap();
        assert_eq!(quick_convert(&s).map(|p| p.settings.quality), Some(Quality::Balanced));

        // The export preset of the same name is another preset.
        rename(&mut s, PresetKind::Export, "공유용 AV1", "GIF").unwrap();
        delete(&mut s, PresetKind::Export, "GIF").unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("공유용 AV1"));

        rename(&mut s, PresetKind::Convert, "공유용 AV1", "  친구에게 ").unwrap();
        assert_eq!((list(&s).quick_convert.as_deref(), s.quick_convert_preset.as_deref()), (Some("친구에게"), Some("친구에게")));
        rename(&mut s, PresetKind::Convert, "보관용", "보관용 H.265").unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("친구에게"), "renaming another keeps it");
        delete(&mut s, PresetKind::Convert, "보관용 H.265").unwrap();
        assert_eq!(list(&s).quick_convert.as_deref(), Some("친구에게"), "deleting another keeps it");
        delete(&mut s, PresetKind::Convert, "친구에게").unwrap();
        assert_eq!((list(&s).quick_convert, s.quick_convert_preset.clone()), (None, None));

        save_convert(&mut s, "다시", &convert()).unwrap();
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
        save_convert(&mut s, "다른 것", &convert()).unwrap();
        assert_eq!(s.quick_convert_preset.as_deref(), Some("새 코덱"));
    }

    /// A preset this version cannot read is not listed, and stays in the file through other changes.
    #[test]
    fn keeps_presets_it_cannot_read() {
        let newer = json!({"kind":"export","name":"새 버전","settings":{"mode":"precise","codec":"vvc","quality":"balanced"}});
        let other = json!({"kind":"timeline","name":"다른 것","settings":{}});
        let mut s = Settings { presets: vec![newer.clone(), other.clone()], ..Settings::default() };
        save_export(&mut s, "새 버전 아님", &export(OutputCodec::Source, ExportMode::Lossless)).unwrap();
        assert_eq!(list(&s).export.len(), 1);
        delete(&mut s, PresetKind::Export, "새 버전 아님").unwrap();
        assert_eq!(s.presets, vec![newer, other]);
    }

    #[test]
    fn presets_keep_and_validate_speed() {
        let mut s = Settings::default();
        let mut ep = export(OutputCodec::Hevc, ExportMode::Precise);
        ep.speed = Some(2.0);
        save_export(&mut s, "2배속 내보내기", &ep).unwrap();
        let mut cp = convert();
        cp.speed = Some(0.5);
        save_convert(&mut s, "슬로우 변환", &cp).unwrap();
        let listed = list(&s);
        assert_eq!(listed.export[0].settings.speed, Some(2.0));
        assert_eq!(listed.convert[0].settings.speed, Some(0.5));
        ep.speed = Some(10.0);
        assert_eq!(save_export(&mut s, "잘못된 배속", &ep).unwrap_err(), Msg::SpeedOutOfRange { min: 0.25, max: 8.0 });
        cp.speed = Some(0.1);
        assert_eq!(save_convert(&mut s, "잘못된 배속", &cp).unwrap_err(), Msg::SpeedOutOfRange { min: 0.25, max: 8.0 });
    }
}
