<p align="center"><img src="docs/images/icon.png" width="112" alt="Godseon Clip icon"></p>

<h1 align="center">Godseon Clip</h1>

<p align="center">Video trim · cut out · H.264 / H.265 / AV1 / WebM converter for macOS, Windows and Ubuntu</p>

<p align="center"><a href="README.md">한국어</a> · <b>English</b></p>

![Godseon Clip editor (English UI)](docs/images/english.png)

Godseon Clip is a desktop app that **trims video losslessly in seconds** or **cuts it frame-accurately and shrinks it to H.264 · H.265 · AV1 · WebM (VP9) or makes a GIF** (Precise). Picture effects (crop · rotate · output size · mosaic · blur · picture in picture), batch conversion with estimated sizes, a job queue, and converting straight from a right-click in Explorer or the Finder. It never overwrites the original file.

- Tauri 2 + React 19 / TypeScript + Rust
- Video is processed by **the FFmpeg 6.0+ you install** (not bundled — see [below](#before-you-start-install-ffmpeg))
- UI in Korean and English

> **Status:** built and verified on macOS (Apple Silicon) and Windows 11. macOS and Ubuntu downloads are on [Releases](../../releases), and Windows is distributed via **[Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK) (MSIX)** (GitHub Actions builds all three OSes on every `v*` tag and automatically submits stable tags to Microsoft Store; macOS is self-signed without notarization, Ubuntu is not verified on real machines yet). On macOS and Ubuntu the app checks GitHub releases at start (can be turned off); on Windows (MSIX), updates are managed by the Microsoft Store.
>
> The screenshots below show the Korean UI except the one above; button names are given in English in the text. The videos and logo in them are synthetic demo clips.

## Contents

- [Features at a glance](#features-at-a-glance)
- [Before you start: install FFmpeg](#before-you-start-install-ffmpeg)
- [Build · run](#build--run)
- [How to use](#how-to-use)
  - [1. Open a file](#1-open-a-file)
  - [2. Trim](#2-trim)
  - [3. Cut out](#3-cut-out)
  - [4. GIF · frame rate](#4-gif--frame-rate)
  - [5. Picture effects — crop · rotate · output size](#5-picture-effects--crop--rotate--output-size)
  - [6. Mosaic · blur](#6-mosaic--blur)
  - [7. PIP — video · logo](#7-pip--video--logo)
  - [8. Batch convert + estimated size](#8-batch-convert--estimated-size)
  - [9. Queue · notifications](#9-queue--notifications)
  - [10. Settings · About](#10-settings--about)
  - [11. Korean / English](#11-korean--english)
  - [12. Right-click & Open With](#12-right-click--open-with)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Originals and output files](#originals-and-output-files)
- [Development](#development)
- [License](#license)

## Features at a glance

| Feature | What it does |
|---|---|
| Trim | Keep one part (IN / OUT). Lossless copies streams in seconds at keyframes; Precise re-encodes frame-accurately |
| Cut out | Mark several parts to remove and join the rest (drop ads, mistakes) |
| Codecs | Original (stream copy) · H.264 · H.265 · AV1 · VP9 (WebM, Opus sound) · GIF, quality presets High / Balanced / Small, resolution cap · 10-bit |
| Simple · Advanced | Simple: “What's it for?” cards (As it is · Messaging · social · Small file · WebM for the web · GIF · Archive quality); Advanced: every setting + your own presets (saved under a name) |
| Estimated size | Under the editor panel: original → estimated result size and savings (Precise test-encodes with the same settings) |
| GIF | The trimmed part as an animated GIF — frame rate (15 fps by default) · size (360p by default) · a 256-color palette made for the clip, picture effects included |
| Playback speed | 0.5× · 1× · 1.5× · 2× · 4× · Custom (0.25×–8×) in Precise exports (GIF included) and batch conversions, with pitch-preserved audio speed matching |
| Frame rate | Bring Precise exports and batch conversions down to 60 · 30 · 24 fps and so on (never above the original) |
| Remove sound | Export without an audio track — Lossless and Precise, Trim and Cut out alike |
| Hardware encoding | VideoToolbox (macOS) · NVENC · QSV · AMF (Windows) · VAAPI (Linux), falls back to a CPU encoder on failure |
| Picture effects | Crop (fixed ratios) · 90° rotation · mirror / upside down · output size (1080p · 720p · 480p · custom) |
| Mosaic · blur | Up to 20 boxes, each with its kind · strength · time range |
| Picture in picture · logo | Up to 4 videos or images (PNG transparency too): position · size · opacity · time · mixed sound |
| Batch convert | Files and folders (with subfolders) to H.264 · H.265 · AV1 · VP9 at once, with estimated sizes, savings, and draggable column widths |
| Right-click convert | Right-click videos in Explorer or the Finder → “Convert with Godseon Clip” → a small window converts them with the ★ starred preset (Windows · macOS) |
| Queue | Exports and conversions all go to one queue, 1–4 parallel jobs, reorder · cancel · restart · FFmpeg log |
| Preview | Thumbnail · waveform · keyframe timeline with 1–10× zoom and viewport navigator slider; files the web view can't play (MKV on macOS…) get a 540p proxy automatically |

## Before you start: install FFmpeg

Godseon Clip **does not ship FFmpeg.** This keeps GPL encoders such as x265 and HEVC patent terms out of the app's distribution. Instead it finds the `ffmpeg` · `ffprobe` installed on your computer (6.0 or newer — libavcodec 60+). If none usable is found at first start, the app opens on its settings screen with install instructions.

| OS | Install command |
|---|---|
| macOS | `brew install ffmpeg` (install [Homebrew](https://brew.sh) first if you don't have it) |
| Windows | `winget install --id Gyan.FFmpeg -e` (or `scoop install ffmpeg`, `choco install ffmpeg`) |
| Ubuntu 24.04 | `sudo apt install ffmpeg` |
| Ubuntu 22.04 | The apt version (4.4) is too old → get the linux64-gpl build from [BtbN/FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds/releases) and pick `bin/ffmpeg` with “Set the Path Yourself” in the app settings |

- macOS: an app opened from Finder doesn't know the terminal's PATH, so `/opt/homebrew/bin` (Apple Silicon) and `/usr/local/bin` (Intel) are checked directly. Hardware encoding is H.265 only; AV1 runs on the CPU (SVT-AV1).
- Windows: NVENC · QSV · AMF need an up-to-date graphics driver. AV1 hardware encoding needs an RTX 40 · Intel Arc · Radeon RX 7000 or newer GPU.
- Ubuntu: for hardware encoding (optional) install `intel-media-va-driver-non-free` (Intel) or `mesa-va-drivers` (AMD).

## Build · run

### Installers

Download the file for your OS from [Releases](../../releases). [Install FFmpeg](#before-you-start-install-ffmpeg) first.

| OS | File | Install |
|---|---|---|
| macOS (Apple Silicon · Intel) | `GodseonClip-<version>-macos-universal.dmg` | Open it and drag the app to Applications. It isn't notarized yet: if the first launch is blocked, use System Settings › Privacy & Security › **Open Anyway** (or `xattr -dr com.apple.quarantine "/Applications/Godseon Clip.app"`) |
| Windows 10 / 11 (x64) | **[Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK)** (MSIX) | Install from the Microsoft Store (certified and signed by Microsoft, automatic Store updates, Windows 11 Explorer `IExplorerCommand` context menu and file associations) |
| Ubuntu 22.04 / 24.04 (x64) | `GodseonClip-<version>-linux-amd64.deb` · `.AppImage` | `sudo apt install ./GodseonClip-*.deb` |

### Build from source

**You need:** [Node.js](https://nodejs.org) 24 (the TS tests use Node's built-in type stripping) · [Rust](https://rustup.rs) stable · the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) (Xcode Command Line Tools on macOS, WebView2 · MSVC on Windows, webkit2gtk etc. on Ubuntu) · FFmpeg 6.0+

```bash
pnpm install
pnpm run tauri dev                             # run in development mode (the first run builds Rust for a few minutes)
pnpm run tauri build                           # release build (src-tauri/target/release/bundle/)
pnpm run tauri build --debug --bundles app     # quick macOS debug .app only
```

## How to use

The left rail switches between **Edit · Batch · Queue · Settings**. The single top header holds **Open File**, the current filename (hover for resolution · codec · size · keyframe details), the **Editing / Result** toggle, and the live **Activity** pill (notifications).

The editor's right inspector has five tabs — **Range · Picture · Mask · PIP | Export** — with counts or indicator dots whenever a tab holds settings. Picking or dragging a range or box on the picture or timeline switches to its tab automatically, and the export summary (**Configure**), estimated size, output filename, and **Export** button stay pinned in the bottom dock.

### 1. Open a file

Click **Open File** in the header, or drop a video from Finder or Explorer onto the window. Anything FFmpeg reads works — MP4 · MOV · MKV · WebM and more.

- Hover over the filename (or its `i` icon) in the header to inspect resolution, frame rate, video/audio codecs, file size, duration, and keyframe count in a popover.
- The timeline under the player shows **thumbnails · audio waveform · keyframes**. Use the **Zoom (1–10×)** slider to inspect frames closely, and pan smoothly with the **Viewport** navigator slider below the timeline (or click **Fit** to reset to 1×).
- Files the web view can't play directly (MKV on macOS and so on) get a 540p proxy for playback automatically. Exports always use the original.

### 2. Trim

![Trim: IN / OUT → Precise · H.265 → Export](docs/images/trim.gif)

1. **Trim** is selected by default in the right inspector's **Range** tab. Click the timeline or play, and press <kbd>I</kbd> where the part to keep starts and <kbd>O</kbd> where it ends. You can also drag the IN · OUT handles on the timeline or type start and end times directly in the **Range** tab. <kbd>←</kbd> <kbd>→</kbd> move one frame, <kbd>Shift</kbd>+<kbd>←</kbd> <kbd>→</kbd> one second.
2. Pick a mode in the right inspector's **Export** tab (or click **Configure** in the bottom dock).
   - **Lossless** — copies the streams without re-encoding. Even 4K × 10 minutes takes about a second, but the start snaps to a keyframe. MP4 · MOV get an edit list so playback starts at the IN frame.
   - **Precise** — cuts exactly from the IN frame to the frame just before OUT, and re-encodes.
   **Simple · Advanced** in the tab header: Simple sets things up from one “What's it for?” card (As it is · Messaging · social · Small file · WebM for the web · GIF · Archive quality); Advanced shows every setting below and saves the current ones as a **Preset** under a name — pick, rename, delete (the last mode is remembered).
3. Video codec: **Original** (stream copy) · **H.264** · **H.265** · **AV1** · **VP9** (WebM, Opus sound) · **GIF** ([below](#4-gif--frame-rate)). Choosing any codec but Original or turning on a picture effect switches the mode to Precise. Precise also has a **Resolution** cap (Original · 1080p · 720p, never upscaled) and **10-bit** (H.265 · AV1 · VP9). Quality is **High** (for keeping) · **Balanced** (default) · **Small** (for sharing) — values tuned with VMAF so every encoder gives the same quality. Precise can also adjust **Speed** (0.5× · 1× · 1.5× · 2× · 4× · Custom 0.25×–8×, keeping audio pitch) and bring the **Frame rate** down. **Sound** is Keep / Remove — Remove saves the result without an audio track (Lossless and Precise alike; sound from a PIP video isn't mixed in either).
4. The bottom export dock shows the original → estimated result size and savings (Lossless: by the length kept; Precise: three 10-second parts of the result test-encoded with the same settings).
5. **Export** adds a job to the queue, and you can open another file right away. The result is saved next to the original as `name_trim_h265.mp4` and so on.

### 3. Cut out

![Cut out: removing the ad scene](docs/images/cut.gif)

Switch to **Cut out** inside the right inspector's **Range** tab to mark several parts to remove.

1. Press <kbd>I</kbd> where a part to remove starts and <kbd>O</kbd> where it ends (or type start and end times in the **Range** tab), then press <kbd>A</kbd> (or click **Add Part to Remove**). Parts to remove are hatched on the timeline.
2. Drag a part's edges on the timeline to adjust it, or select a part to edit its start and end directly in the selected-range card in the **Range** tab. Pick a part in the list to jump to its start, and press <kbd>Delete</kbd> to remove it. Overlapping parts are merged automatically.
3. The summary inside the tab shows original · removed · result lengths. A Precise export cuts every kept part frame-accurately and joins them. Lossless works too, but a short part with no keyframe inside can't be removed, and kept parts may start at the keyframe before — the panel tells you the difference beforehand.

### 4. GIF · frame rate

Pick **GIF** as the video codec in Trim or Cut out and the chosen part is saved as an animated GIF (`name_trim.gif` · `name_cut.gif`, `name.gif` for the whole file). The mode switches to Precise, there is no sound, and picture effects (crop · rotate · mosaic · picture in picture …) come along.

- **Frame rate** — Original · 25 · 15 (default) · 10 · Custom (1–50 fps). A GIF stores frame lengths in hundredths of a second, and browsers play frames shorter than 2/100 s slowly, so it goes up to 50 fps (Original keeps the original's rate, 50 above that).
- **GIF size** — Original · 480p · 360p (default) · 240p (short side, never enlarged), made from the picture after the picture effects' output size. A larger size and frame rate make the file much bigger.
- **Quality** — High (256 colors · smooth dithering) · Balanced (256 colors · only changed areas rewritten) · Small (128 colors · pattern dithering).
- Two FFmpeg runs — first a palette made for this clip, then the frames — so even a long GIF needs little memory (the original is read twice).

Precise exports to H.264 · H.265 · AV1 can bring the **Frame rate** down too — Original · 60 · 30 · 24 · Custom (1–120 fps) — and batch convert's advanced settings have the same **Frame rate** (Keep original · bring down to 60 · 30 · 24 fps). It never goes above the original (30 on a 60 fps video gives 30 fps, a 25 fps video stays as it is), and every frame of the result is the original's frame on screen at that moment — the result still starts on the IN frame and the sound stays in sync.

### 5. Picture effects — crop · rotate · output size

![Crop 9:16 → move the box → Result view](docs/images/effects.gif)

The right inspector's **Picture** tab. Turning on an effect switches the export to Precise (picking Lossless turns effects off; the box you drew is remembered).

- **Crop** — turning it on puts a box on the picture. Drag the box to move it and its corner · edge handles to resize. Ratios: Free · 16:9 · 9:16 · 1:1 · 4:3, or type X · Y · Width · Height (kept even).
- **Rotate · flip** — 90° left / right, Mirror, Upside down.
- **Output size** — Original · 1080p · 720p · 480p (short side, never enlarged) or Custom W × H with Fit (black bars) / Fill (edges cut) / Stretch.
- The **Editing / Result** toggle in the top header previews exactly what will be exported.

### 6. Mosaic · blur

![Mosaic box → strength → blur](docs/images/mask.gif)

For faces, license plates, personal details and anything else to hide.

1. **Add a box to hide** in the right inspector's **Mask** tab puts a box in the middle of the picture (up to 20). Drag it into place and resize it with the handles.
2. Pick each box's kind (**Mosaic** squares / **Blur** soft) and **Strength** (1–100, relative to the picture's short side so it looks the same at any resolution).
3. **Start · End** hide it only in that range. Use the panel's “Playhead” buttons, or drag the ends on the timeline's **Hide** lane. Trimming or cutting out keeps the boxes on the right result times.

The editing view previews it close to the real result.

### 7. PIP — video · logo

![PIP video position · size · opacity · sound, and a logo image](docs/images/pip.gif)

Lay up to 4 other videos (picture in picture) or images (logo · watermark, PNG transparency too) over the picture.

1. Click **Add PIP** in the right inspector's **PIP** tab and pick a file; it lands at the bottom right.
2. Move it with the five **Position** presets (↖ ↗ ● ↙ ↘) or by dragging, and resize it from a corner (its own ratio is kept). Set its **Opacity**.
3. Set **Start · End** and, for a video, its **PIP video start offset**. A video shorter than its range disappears when it ends. It can also be dragged on the timeline's **PIP** lane.
4. A video's sound is off by default; **Mix its sound** adds it at the chosen **Volume** for that range only (not when the export removes the sound).
5. PIP items stay upright in the result even when the picture is rotated or flipped.

### 8. Batch convert + estimated size

![Batch convert: estimated sizes → Start Converting → Queue](docs/images/convert.gif)

![Batch convert screen](docs/images/convert.png)

**Batch** in the left rail converts many files to H.264 · H.265 · AV1 · VP9 at once.

1. **Add Files · Add Folders**, or drop them. Folders are searched for videos including subfolders (up to 1000). Drag any table column divider to resize columns (double-click to reset).
2. Set things up on the right. **Simple** is one of four cards (Messaging · social · Small file · WebM for the web · Archive quality); **Advanced** sets output codec (H.264 · H.265 · AV1 · VP9) · encoder (Auto = hardware first, CPU if it fails · or a specific one) · quality · container (MP4 · MKV · MOV for H.264 · H.265, MP4 · MKV · WebM for AV1, WebM · MKV for VP9) · resolution (scale down to 1080 / 720 short side) · speed (0.5× · 1× · 1.5× · 2× · 4× · Custom 0.25×–8×) · frame rate (bring down to 60 / 30 / 24 fps) · audio · 10-bit · skip files already in the output codec · save location · name ending (`_h264` · `_h265` · `_av1` · `_vp9` by default), and saves them as a **Preset**. The **★** next to a preset makes it the starred preset that [Right-click & Open With](#12-right-click--open-with) uses.
3. The **Est. size** column fills in file by file: three 10-second parts (at 1/6 · 1/2 · 5/6) are test-encoded with the same settings (the whole file if it's 45 s or shorter), and the total below shows the savings. Tests pause while the queue runs and run again when settings change.
4. **Start Converting** makes one queue job per file, and each row's status follows its job.

### 9. Queue · notifications

![Queue](docs/images/queue.png)

Editor exports and batch conversions all go to **Queue** in the left rail.

- Running card: progress · elapsed · time left · speed · fps · estimated size, **Cancel**, **FFmpeg Log**.
- Waiting list: ↑ moves a job up, × removes it, **Cancel All Waiting**. **Parallel jobs** 1–4 (kept for the next start).
- Done · History: **Show in Folder**; failed or canceled jobs can **Restart** (failed ones also show their log).
- Quitting with running or waiting jobs asks first; quitting cancels them all and cleans up temporary files.

The **Activity** button at the right end of the header opens the live notifications popover — running, waiting and just-finished jobs from any screen.

<img src="docs/images/notify.png" width="700" alt="Notifications panel">

### 10. Settings · About

![FFmpeg settings](docs/images/setup.png)

Click **Settings** at the bottom of the left rail to open the 2-column settings view.

- **FFmpeg Engine** — found FFmpeg version · location · install source · detected features (libx264 · libx265 · SVT-AV1 · Opus · hardware encoders actually tested), **Set the Path Yourself** (verified and saved for future starts, falling back to automatic search if missing or below 6.0), per-OS install instructions (macOS · Windows · Ubuntu tabs) and **Check Again**.
- **General · Language** — switch UI language (System · 한국어 · English) immediately without restarting.
- **App Updates** — compares this version with the latest GitHub release. With a new one: **Download** (this OS's installer in your browser — on Linux, the release page) · **Release notes** · **Skip this version**; the settings icon gets a dot and a notice shows at the bottom at start. Turn off **Check for a new version at start** and it only asks when you press **Check now** (one request to GitHub — [Privacy policy](PRIVACY.md)). Hidden automatically on Microsoft Store (MSIX) installs where Store manages updates.
- **Diagnostics** — developer check screen (file info · playback support · encoders · lossless trim).
- **About** — current version · license · developer · copyright · GitHub repository · release notes · bug reports · privacy policy.

### 11. Korean / English

Pick System · 한국어 · English under **General · Language** in Settings. It changes at once without a restart — even error messages already on screen switch language. The default follows the OS language (English unless Korean comes first).

### 12. Right-click & Open With

Open videos straight in the editor or convert them immediately from Finder, Explorer, or Ubuntu Files (macOS · Windows · Ubuntu).

1. Save your settings as a **Preset** in either **Editor › Export tab › Advanced** or **Batch › Advanced** (both screens share the same preset list), and click **★** to make it the starred preset.
2. **Open With → Godseon Clip** (or drop files onto the Dock icon on macOS):
   - Opens a small window where you can either **Open in Editor** (**Open in Batch convert** for multiple files) or **Convert now** with any saved preset (defaulting to ★).
3. **Right-click → Convert with Godseon Clip** (converts immediately with the ★ preset without asking):
   - macOS: near the bottom of the right-click menu (under **Services** if there are other services). Shows up once the app has been opened.
   - Windows: installing from the [Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK) (MSIX) registers the Windows 11 top-level Explorer context menu **Godseon Clip** (**Convert with Godseon Clip** · **Open in Godseon Clip**) and **Open With** file associations. Uninstalling removes them cleanly.
   - Ubuntu: the `.deb` package registers both **Godseon Clip** and **Convert with Godseon Clip** under **Open With** (CLI `--convert` / `--open` also work).
4. During conversion, the small window shows per-file progress, result name · size, and **Show in Folder**. **OK** closes it (and quits the app if it was launched only for this). **Cancel** or closing the window cancels remaining work.

Without a starred preset, the small window lets you pick any saved preset to convert now, or hand the files to **Open in Editor** / **Open in Batch convert**.

## Keyboard shortcuts

In the editor (when no text field has focus):

| Key | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause |
| <kbd>←</kbd> / <kbd>→</kbd> | One frame back / forward |
| <kbd>Shift</kbd>+<kbd>←</kbd> / <kbd>→</kbd> | One second back / forward |
| <kbd>I</kbd> / <kbd>O</kbd> | Set IN / OUT (in Cut out: start / end of a part to remove) |
| <kbd>A</kbd> | Add the marked part as a part to remove (Cut out) |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selected part to remove (Cut out) |

They also work with a non-Latin keyboard layout active (the key in the same place).

## Originals and output files

- The original file is **never overwritten.** Results are written as `name.part.ext` and renamed only on success; failed or canceled jobs delete the `.part`.
- If the name is taken, a number such as `(1)` · `(2)` is added.
- H.265 in MP4 · MOV is tagged `hvc1` so Apple devices play it.

## Development

```bash
pnpm run test:rust    # Rust unit tests (no FFmpeg needed)
pnpm run test:ts      # TS pure-function tests (Node's built-in runner)
pnpm run build        # TypeScript check + front-end build
pnpm run test:ffmpeg  # integration tests that need a real FFmpeg 6.0+
```

Integration tests with another FFmpeg: `GODSEON_FFMPEG=/path/to/ffmpeg pnpm run test:ffmpeg`

| Path | Role |
|---|---|
| `src/App.tsx` | App shell — editor · batch convert · queue · FFmpeg settings · diagnostics |
| `src/features/editor/` | Editor (player · timeline · trim · cut out · picture effects · mosaic · PiP · export) |
| `src/features/convert/` · `queue/` · `setup/` · `notify/` | Batch convert · queue · FFmpeg settings · notifications |
| `src/lib/i18n/` | Korean / English dictionaries |
| `src-tauri/src/plan.rs` | Keep list — the shared model behind trim and cut out |
| `src-tauri/src/effects.rs` | Picture effect layer (crop · rotate · size · mosaic · PiP) |
| `src-tauri/src/command.rs` | The only place FFmpeg arguments are built (argument arrays, no shell) |
| `src-tauri/src/queue.rs` · `jobs.rs` | Queue · running · progress · cancel · `.part` handling |

Progress, decisions and known gaps are in [docs/PROGRESS.md](docs/PROGRESS.md) (Korean).

### Windows distribution (Microsoft Store · MSIX)

- Every stable `v*` tag builds `GodseonClip.exe` and the Windows 11 Explorer COM extension (`src-tauri/shell-ext`, `godseon_clip_shell_ext.dll`), packs them with `packaging/windows/AppxManifest.xml` into `.msix`, archives the `msix-windows` workflow artifact, and automatically submits the package to the [Microsoft Store](https://apps.microsoft.com/detail/9PJ9QQ82CXCK) (Product ID `9PJ9QQ82CXCK`) via `msstore-cli`.
- When running as a packaged MSIX app (`GetCurrentPackageFullName`), the in-app GitHub update check and notice are automatically hidden. See [Privacy policy](PRIVACY.md).

## License

[MIT](LICENSE). Open source components included: [Tauri](https://tauri.app) (MIT / Apache-2.0), [React](https://react.dev) (MIT), and other Rust · npm dependencies (MIT / Apache-2.0 and similar — `src-tauri/Cargo.lock`, `pnpm-lock.yaml`).

FFmpeg is not included in Godseon Clip and has its own licenses (LGPL / GPL). Patent terms for H.265 (HEVC) output are for the user to check.
