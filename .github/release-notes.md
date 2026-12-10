맥 · 윈도우 · 우분투용 영상 자르기 · 구간 제거 · H.264 / H.265 / AV1 / WebM 변환기 Godseon Clip __VERSION__.
사용법은 [README](https://github.com/__REPO__#readme) ([English](https://github.com/__REPO__/blob/main/README.en.md)).

### 설치 파일 · Downloads

| OS | 파일 |
|---|---|
| macOS (Apple Silicon · Intel) | `GodseonClip-__VERSION__-macos-universal.dmg` |
| Windows 10 / 11 (x64) | **[Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK)** (MSIX — Microsoft 인증 · 서명) |
| Ubuntu 22.04 / 24.04 (x64) | `GodseonClip-__VERSION__-linux-amd64.deb` · `.AppImage` |

### 먼저 FFmpeg 6.0 이상을 설치하세요 · Install FFmpeg 6.0+ first

Godseon Clip은 FFmpeg를 포함하지 않습니다 — FFmpeg is not bundled.

| OS | |
|---|---|
| macOS | `brew install ffmpeg` |
| Windows | `winget install --id Gyan.FFmpeg -e` |
| Ubuntu 24.04 | `sudo apt install ffmpeg` |
| Ubuntu 22.04 | [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds/releases) linux64-gpl → 앱 설정의 ‘직접 경로 지정’ |

### 서명 · Code signing

- Windows: **[Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK) (MSIX)** 로 배포합니다 — Microsoft 인증 및 서명이 적용되며, 업데이트는 Store가 관리합니다. Windows 11 탐색기 우클릭 메뉴(`IExplorerCommand`)와 파일 연결을 포함합니다.
- macOS: 아직 공증 전입니다 (자체 서명) — 처음 열 때 막히면 시스템 설정 → 개인정보 보호 및 보안 → **그래도 열기**, 또는 `xattr -dr com.apple.quarantine "/Applications/Godseon Clip.app"`
- Ubuntu 빌드는 아직 실기기 검증 전입니다 — Ubuntu builds are not verified on real machines yet.

라이선스 · License: [MIT](https://github.com/__REPO__/blob/main/LICENSE)
