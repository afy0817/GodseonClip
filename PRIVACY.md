# Godseon Clip 개인정보처리방침

시행일: 2026-12-09

Godseon Clip은 영상 자르기 · 구간 제거 · H.264 / H.265 / AV1 / WebM 변환을 하는 데스크톱 프로그램입니다.

## 네트워크로 보내는 정보

- Godseon Clip은 **영상 · 파일 · 사용 정보를 네트워크로 보내지 않습니다.** 영상은 그 컴퓨터에 설치된 FFmpeg로만 처리되고, 개발자나 다른 서버로 보내지 않습니다.
- 사용 통계, 광고, 분석 · 추적 도구, 오류 보고 전송이 없습니다.
- **업데이트 확인 (macOS · Linux):** 앱을 켤 때 GitHub(`api.github.com`)에 이 저장소의 최신 릴리즈 정보를 한 번 묻습니다 (설정 화면의 ‘지금 확인’을 누를 때도). Windows(Microsoft Store · MSIX) 배포본은 업데이트를 Microsoft Store가 관리하므로 GitHub으로 요청을 보내지 않습니다. 보내는 것은 그 요청 하나뿐이고 — 인터넷 요청에 늘 따라가는 IP 주소 등은 GitHub이 받습니다 — 앱 버전 · 파일 · 사용 정보는 넣지 않습니다. 설정 화면의 ‘켤 때 새 버전 확인’을 끄면 켤 때는 묻지 않습니다. 새 버전의 ‘받기’ · ‘릴리즈 노트’는 누를 때만 기본 브라우저로 GitHub 페이지를 엽니다.
- 설정 화면의 설치 안내 링크(예: brew.sh, FFmpeg 빌드 페이지)는 누를 때만 기본 브라우저로 열립니다.

## 컴퓨터에 저장하는 정보

- 설정(직접 지정한 FFmpeg 경로, 동시 작업 수, 언어, 프리셋, 업데이트 확인 여부 · 건너뛴 버전)은 그 컴퓨터의 앱 설정 폴더 `settings.json`에만 저장됩니다.
- 미리보기용 프록시 영상과 예상 크기 시험 파일은 그 컴퓨터의 앱 캐시 폴더에만 만들어집니다 (예상 크기 시험 파일은 재자마자 지움).
- 결과 영상은 사용자가 고른 폴더(기본은 원본과 같은 폴더)에 새 파일로 저장되고, 원본 파일은 바꾸지 않습니다.

## 바뀌는 경우

이 문서가 바뀌면 이 저장소의 `PRIVACY.md`를 고치고 시행일을 바꿉니다.

## 문의

GitHub 저장소의 Issues로 문의하세요.

---

## Privacy Policy (English)

Effective: 2026-12-09

Godseon Clip is a desktop program for trimming, cutting out and converting video to H.264 / H.265 / AV1 / WebM.

- **No video, file or usage information is sent over the network.** Video is processed only by the FFmpeg installed on your computer and is never sent to the developer or any other server.
- No usage statistics, advertising, analytics, tracking or crash reporting.
- **Update check (macOS & Linux):** when the app starts it asks GitHub (`api.github.com`) once for this repository's latest release (also when you press Check now in the settings screen). The Windows (Microsoft Store / MSIX) build does not send update requests to GitHub because Microsoft Store manages updates. That one request is all — GitHub receives what every web request carries, such as your IP address — and no app version, file or usage information is put in it. Turn off “Check for a new version at start” in the settings screen and it doesn't ask at start. A new version's Download and Release notes open the GitHub page in your default browser only when you click them.
- Install-guide links in the settings screen (e.g. brew.sh, FFmpeg build pages) open in your default browser only when you click them.
- Settings (a chosen FFmpeg path, parallel jobs, language, presets, whether to check for updates and a skipped version) are stored only in `settings.json` in the app's config folder on that computer. Preview proxies and size-estimate test files stay in the app's cache folder (test files are deleted right after measuring). Results are saved as new files in the folder you choose; originals are never changed.
- **Contact**: GitHub Issues of this repository.
