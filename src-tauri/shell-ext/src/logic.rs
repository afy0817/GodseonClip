// Pure cross-platform logic for the Godseon Clip Explorer shell extension.
// Kept separate from Win32 COM bindings so unit tests run on macOS, Linux, and Windows.

pub const CLSID_ROOT_MENU_STR: &str = "9f6c2b54-4c9e-4b8a-9e6d-1a5c8d3e4f12";

pub const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "mkv", "webm", "avi", "wmv", "asf", "flv", "f4v", "ts", "m2ts", "mts", "m2t", "mpg", "mpeg",
    "vob", "3gp", "3g2", "ogv", "mxf", "dv", "divx",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MenuAction {
    Convert,
    Open,
}

impl MenuAction {
    pub fn flag(self) -> &'static str {
        match self {
            Self::Convert => "--convert",
            Self::Open => "--open",
        }
    }

    pub fn title(self, is_korean: bool) -> &'static str {
        match (self, is_korean) {
            (Self::Convert, true) => "Godseon Clip으로 변환",
            (Self::Convert, false) => "Convert with Godseon Clip",
            (Self::Open, true) => "Godseon Clip에서 열기",
            (Self::Open, false) => "Open in Godseon Clip",
        }
    }
}

pub fn root_title() -> &'static str {
    "Godseon Clip"
}

pub fn is_supported_video_path(path: &str) -> bool {
    let trimmed = path.trim();
    let Some((_, ext)) = trimmed.rsplit_once('.') else {
        return false;
    };
    if ext.contains('\\') || ext.contains('/') {
        return false;
    }
    VIDEO_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str())
}

pub fn quote_windows_arg(arg: &str) -> String {
    if !arg.is_empty() && !arg.chars().any(|c| c == ' ' || c == '\t' || c == '"') {
        return arg.to_string();
    }
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut backslashes = 0usize;
    for ch in arg.chars() {
        match ch {
            '\\' => backslashes += 1,
            '"' => {
                for _ in 0..(backslashes * 2 + 1) {
                    out.push('\\');
                }
                out.push('"');
                backslashes = 0;
            }
            _ => {
                for _ in 0..backslashes {
                    out.push('\\');
                }
                backslashes = 0;
                out.push(ch);
            }
        }
    }
    for _ in 0..(backslashes * 2) {
        out.push('\\');
    }
    out.push('"');
    out
}

pub fn build_command_line(exe_path: &str, action: MenuAction, paths: &[String]) -> Option<String> {
    if paths.is_empty() {
        return None;
    }
    let mut parts = Vec::with_capacity(paths.len() + 2);
    parts.push(quote_windows_arg(exe_path));
    parts.push(action.flag().to_string());
    for p in paths {
        if !p.trim().is_empty() {
            parts.push(quote_windows_arg(p));
        }
    }
    if parts.len() <= 2 {
        return None;
    }
    Some(parts.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn supports_all_video_extensions_case_insensitively() {
        for ext in VIDEO_EXTENSIONS {
            assert!(is_supported_video_path(&format!(r"C:\Videos\clip.{ext}")));
            assert!(is_supported_video_path(&format!(r"C:\Videos\CLIP.{}", ext.to_uppercase())));
        }
        assert!(!is_supported_video_path(r"C:\Docs\readme.txt"));
        assert!(!is_supported_video_path(r"C:\Videos\folder.mp4\readme"));
        assert!(!is_supported_video_path(r"C:\Videos\noext"));
    }

    #[test]
    fn quotes_windows_arguments_safely() {
        assert_eq!(quote_windows_arg("--convert"), "--convert");
        assert_eq!(
            quote_windows_arg(r"C:\Users\My Clips\demo 01.mp4"),
            r#""C:\Users\My Clips\demo 01.mp4""#
        );
        assert_eq!(
            quote_windows_arg(r#"C:\dir with space\"#),
            r#""C:\dir with space\\""#
        );
        assert_eq!(
            quote_windows_arg(r#"a "quoted" clip.mp4"#),
            r#""a \"quoted\" clip.mp4""#
        );
    }

    #[test]
    fn builds_command_line_for_convert_and_open() {
        let cmd = build_command_line(
            r"C:\Program Files\WindowsApps\GodseonClip\GodseonClip.exe",
            MenuAction::Convert,
            &[
                r"D:\media\a.mp4".to_string(),
                r"D:\my videos\b 1.mkv".to_string(),
            ],
        )
        .unwrap();
        assert_eq!(
            cmd,
            r#""C:\Program Files\WindowsApps\GodseonClip\GodseonClip.exe" --convert D:\media\a.mp4 "D:\my videos\b 1.mkv""#
        );
        assert_eq!(build_command_line("GodseonClip.exe", MenuAction::Open, &[]), None);
    }

    #[test]
    fn menu_titles_match_korean_and_english() {
        assert_eq!(root_title(), "Godseon Clip");
        assert_eq!(MenuAction::Convert.title(true), "Godseon Clip으로 변환");
        assert_eq!(MenuAction::Convert.title(false), "Convert with Godseon Clip");
        assert_eq!(MenuAction::Open.title(true), "Godseon Clip에서 열기");
        assert_eq!(MenuAction::Open.title(false), "Open in Godseon Clip");
    }
}
