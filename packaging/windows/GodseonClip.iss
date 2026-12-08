; GodseonClip 윈도우 설치 파일 (Inno Setup 6)
; 먼저 `npm run tauri build -- --no-bundle` 로 만든 src-tauri\target\release\godseon-clip.exe 를
; build\windows\GodseonClip.exe 로, LICENSE 를 build\windows\LICENSE.txt 로 복사한 뒤 (GitHub Actions 가 한다):
;   iscc /DAppVersion=1.2.3 packaging\windows\GodseonClip.iss          (미리 릴리즈는 /DAppVersion=1.2.3-beta /DAppNumVersion=1.2.3)
; 관리자 권한 없이 사용자 폴더(%LOCALAPPDATA%\Programs\GodseonClip)에 설치한다. FFmpeg 는 넣지 않는다 (사용자 설치본을 앱이 찾는다).
; WebView2 런타임이 없으면 설치 마지막에 Microsoft 에서 부트스트래퍼를 받아 사용자 범위로 설치한다 (윈도우 11 · 최신 10 에는 이미 있다).
;
; /DSignUninstaller: 제거 프로그램을 밖에서 서명한다 (GitHub Actions 의 SignPath 서명 — GodseonPDF · GodseonSync 와 같은 방식).
; 서명 도구 없이 SignedUninstaller=yes 면 처음 컴파일은 build\uninst\uninst-<Inno 버전>-<해시>.e32 를 만들고 '서명 필요' 로 멈춘다
; → 그 파일을 서명해 두고 다시 컴파일하면 Inno Setup 이 서명을 확인해(서명만 빼면 원래와 같은지) 끼워 넣는다.
; 버전 정보가 바뀌면 해시도 바뀌어 릴리즈마다 새로 서명한다.
;
; 우클릭 → "GodseonClip으로 변환" ([Registry]): 영상 확장자마다 HKCU\Software\Classes\SystemFileAssociations\.<확장자>\shell 에
; 동사 GodseonClip.Convert 를 만든다 — 관리자 권한 없이, 파일 연결(기본 앱)은 건드리지 않고, 제거할 때 지운다.
; 명령은 "{app}\GodseonClip.exe" --convert "%1" — 탐색기는 고른 파일마다 앱을 따로 실행하고, 이미 떠 있는 앱이 받는다
; (tauri-plugin-single-instance). MultiSelectModel=Player 는 15개 넘게 골라도 메뉴가 숨지 않게. 윈도우 11 은 "더 많은 옵션 표시" 안.
; 확장자 목록은 convert::VIDEO_EXTENSIONS 와 같아야 한다 (Rust 테스트 quick::tests::the_installer_menu_covers_the_video_extensions).
; 휴대용 zip 에는 이 메뉴가 없다.
; 이 파일은 BOM 이 있는 UTF-8 이다 (한국어 안내 문구 때문 — BOM 을 지우면 한글이 깨진다).

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
; 윈도우 버전 정보는 숫자만 받는다: 태그가 1.1.0-beta 면 /DAppNumVersion=1.1.0 (Actions 가 넘긴다 — SignPath 에 넘기는 버전과 같게)
#ifndef AppNumVersion
  #define AppNumVersion AppVersion
#endif

[Setup]
AppId={{EEDFCF4F-6B35-4CE9-9A4B-714E33397E65}
AppName=Godseon Clip
AppVersion={#AppVersion}
AppVerName=Godseon Clip {#AppVersion}
AppPublisher=afy0817
AppPublisherURL=https://github.com/afy0817/GodseonClip
AppSupportURL=https://github.com/afy0817/GodseonClip/issues
AppComments=영상 자르기 · 구간 제거 · 화면 효과 · H.264/H.265/AV1/WebM/GIF 변환기 (Video trim, cut, effects and converter)
DefaultDirName={localappdata}\Programs\GodseonClip
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\release
OutputBaseFilename=GodseonClip-{#AppVersion}-windows-setup
SetupIconFile=..\..\src-tauri\icons\icon.ico
UninstallDisplayIcon={app}\GodseonClip.exe
UninstallDisplayName=Godseon Clip
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; 우클릭 메뉴를 바꿨으니 설치 · 제거 뒤 탐색기에 알린다 (SHChangeNotify)
ChangesAssociations=yes
; 설치 파일 · 제거 프로그램의 버전 정보 (코드 서명이 제품 이름 · 버전을 확인한다)
VersionInfoVersion={#AppNumVersion}
VersionInfoTextVersion={#AppNumVersion}
VersionInfoProductName=Godseon Clip
VersionInfoProductVersion={#AppNumVersion}
VersionInfoProductTextVersion={#AppNumVersion}
VersionInfoCompany=afy0817
VersionInfoDescription=Godseon Clip Setup
VersionInfoCopyright=Copyright (c) 2026 afy0817. MIT License.
#ifdef SignUninstaller
SignedUninstaller=yes
SignedUninstallerDir=..\..\build\uninst
#endif

[Languages]
#ifexist AddBackslash(CompilerPath) + "Languages\Korean.isl"
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"
#endif
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
english.WebView2Failed=Godseon Clip needs the Microsoft Edge WebView2 Runtime, but it could not be installed automatically. Install it from https://developer.microsoft.com/microsoft-edge/webview2/ and start Godseon Clip again.
english.ConvertWith=Convert with Godseon Clip
english.OpenWith=Open in Godseon Clip
english.ShortcutComment=Video trim, cut, effects and H.264/H.265/AV1/WebM/GIF converter (GodseonClip)
#ifexist AddBackslash(CompilerPath) + "Languages\Korean.isl"
korean.ConvertWith=Godseon Clip으로 변환
korean.OpenWith=Godseon Clip에서 열기
korean.ShortcutComment=영상 자르기 · 구간 제거 · 화면 효과 · H.264/H.265/AV1/WebM/GIF 변환기 (GodseonClip)
korean.WebView2Failed=Godseon Clip을 실행하려면 Microsoft Edge WebView2 런타임이 필요한데 자동으로 설치하지 못했습니다. https://developer.microsoft.com/microsoft-edge/webview2/ 에서 설치한 뒤 Godseon Clip을 다시 실행하세요.
#endif

[Files]
Source: "..\..\build\windows\GodseonClip.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\..\build\windows\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion

[InstallDelete]
Type: files; Name: "{userprograms}\GodseonClip.lnk"

[Icons]
Name: "{userprograms}\Godseon Clip"; Filename: "{app}\GodseonClip.exe"; Comment: "{cm:ShortcutComment}"; AppUserModelID: "com.godseon.clip"

[Registry]
; 우클릭 → Godseon Clip으로 변환 / Godseon Clip에서 열기 + 연결 프로그램(다음으로 열기). 모두 HKCU, 제거할 때 지운다
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "Godseon Clip"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "{cm:ShortcutComment}"
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\GodseonClip.exe"; ValueType: string; ValueName: ""; ValueData: "{app}\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\GodseonClip.exe"; ValueType: string; ValueName: "Path"; ValueData: "{app}"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mp4\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mp4"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mp4"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mp4\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mp4\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m4v\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".m4v"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.m4v"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m4v\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m4v\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mov\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mov"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mov"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mov\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mov\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mkv\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mkv"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mkv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mkv\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mkv\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.webm\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".webm"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.webm"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.webm\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.webm\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.avi\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".avi"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.avi"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.avi\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.avi\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.wmv\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".wmv"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.wmv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.wmv\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.wmv\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.asf\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".asf"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.asf"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.asf\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.asf\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.flv\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".flv"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.flv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.flv\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.flv\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.f4v\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".f4v"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.f4v"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.f4v\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.f4v\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ts\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".ts"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.ts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.ts\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.ts\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2ts\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".m2ts"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.m2ts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m2ts\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m2ts\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mts\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mts"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mts"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mts\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mts\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.m2t\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".m2t"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.m2t"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m2t\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.m2t\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpg\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mpg"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mpg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mpg\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mpg\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mpeg\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mpeg"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mpeg"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mpeg\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mpeg\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.vob\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".vob"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.vob"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.vob\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.vob\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3gp\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".3gp"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.3gp"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.3gp\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.3gp\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.3g2\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".3g2"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.3g2"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.3g2\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.3g2\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.ogv\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".ogv"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.ogv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.ogv\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.ogv\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.mxf\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".mxf"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.mxf"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mxf\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.mxf\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dv\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".dv"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.dv"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.dv\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.dv\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:ConvertWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Convert"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Convert"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Convert\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --convert ""%1"""
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Open"; ValueType: string; ValueName: "MUIVerb"; ValueData: "{cm:OpenWith}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Open"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\GodseonClip.exe"",0"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Open"; ValueType: string; ValueName: "MultiSelectModel"; ValueData: "Player"
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.divx\shell\GodseonClip.Open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\GodseonClip.exe"" --open ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\GodseonClip.exe\SupportedTypes"; ValueType: string; ValueName: ".divx"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\.divx"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.divx\OpenWithList"; Flags: uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\.divx\OpenWithList\GodseonClip.exe"; Flags: uninsdeletekey

[Run]
Filename: "{app}\GodseonClip.exe"; Description: "{cm:LaunchProgram,Godseon Clip}"; Flags: nowait postinstall skipifsilent

[Code]
// WebView2 런타임 (Tauri 화면이 쓰는 Edge 엔진). 컴퓨터 전체 설치는 HKLM 의 WOW6432Node, 사용자 설치는 HKCU 에 pv(버전)가 있다
const
  WebView2Client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  WebView2Bootstrapper = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703';

function WebView2VersionAt(RootKey: Integer; SubKey: String): String;
var
  Version: String;
begin
  Version := '';
  if not RegQueryStringValue(RootKey, SubKey, 'pv', Version) then
    Version := '';
  Result := Version;
end;

function WebView2Installed: Boolean;
var
  Version: String;
begin
  Version := WebView2VersionAt(HKLM, 'SOFTWARE\WOW6432Node\' + WebView2Client);
  if (Version = '') or (Version = '0.0.0.0') then
    Version := WebView2VersionAt(HKCU, 'Software\' + WebView2Client);
  Result := (Version <> '') and (Version <> '0.0.0.0');
end;

procedure InstallWebView2;
var
  ResultCode: Integer;
begin
  try
    DownloadTemporaryFile(WebView2Bootstrapper, 'MicrosoftEdgeWebview2Setup.exe', '', nil);
    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ResultCode)
      or (ResultCode <> 0) then
      SuppressibleMsgBox(CustomMessage('WebView2Failed'), mbInformation, MB_OK, IDOK);
  except
    SuppressibleMsgBox(CustomMessage('WebView2Failed'), mbInformation, MB_OK, IDOK);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and not WebView2Installed then
    InstallWebView2;
end;
