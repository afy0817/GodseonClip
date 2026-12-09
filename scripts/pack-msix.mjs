// Stages GodseonClip.exe, godseon_clip_shell_ext.dll, LICENSE.txt, MSIX assets, and AppxManifest.xml, then packs .msix.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function toMsixVersion(raw) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(raw ?? '').trim());
  if (!m) throw new Error(`Invalid semver for MSIX: ${raw}`);
  return `${m[1]}.${m[2]}.${m[3]}.0`;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function findMakeAppx() {
  if (process.env.MAKEAPPX && fs.existsSync(process.env.MAKEAPPX)) return process.env.MAKEAPPX;
  const kitsBin = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (!fs.existsSync(kitsBin)) throw new Error(`Windows Kits bin directory not found: ${kitsBin}`);
  const versions = fs
    .readdirSync(kitsBin)
    .filter((d) => /^10\./.test(d))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (let i = versions.length - 1; i >= 0; i--) {
    const candidate = path.join(kitsBin, versions[i], 'x64', 'makeappx.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('makeappx.exe not found under Windows Kits 10');
}

const stageOnly = process.argv.includes('--stage-only');
const version = process.env.VERSION || pkg.version;
const msixVersion = toMsixVersion(version);
const identityName = process.env.MSSTORE_IDENTITY_NAME || 'GodSeon.GodseonClip';
const publisher = process.env.MSSTORE_PUBLISHER || 'CN=FDAF052C-817C-4BBA-BD93-DF5BDCD10A92';
const publisherDisplayName = process.env.MSSTORE_PUBLISHER_DISPLAY_NAME || 'GodSeon';

const manifestTemplate = fs.readFileSync(path.join(rootDir, 'packaging', 'windows', 'AppxManifest.xml'), 'utf8');
const renderedManifest = manifestTemplate
  .replace(/__IDENTITY_NAME__/g, escapeXml(identityName))
  .replace(/__PUBLISHER__/g, escapeXml(publisher))
  .replace(/__PUBLISHER_DISPLAY_NAME__/g, escapeXml(publisherDisplayName))
  .replace(/__VERSION__/g, escapeXml(msixVersion));

const stageDir = path.join(rootDir, 'build', 'msix-stage');
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(path.join(stageDir, 'Assets'), { recursive: true });

if (!stageOnly) {
  const exeSrc = path.join(rootDir, 'src-tauri', 'target', 'release', 'godseon-clip.exe');
  const dllSrc = path.join(rootDir, 'src-tauri', 'shell-ext', 'target', 'release', 'godseon_clip_shell_ext.dll');
  if (!fs.existsSync(exeSrc)) throw new Error(`App binary not found: ${exeSrc}`);
  if (!fs.existsSync(dllSrc)) throw new Error(`Shell extension DLL not found: ${dllSrc}`);
  fs.copyFileSync(exeSrc, path.join(stageDir, 'GodseonClip.exe'));
  fs.copyFileSync(dllSrc, path.join(stageDir, 'godseon_clip_shell_ext.dll'));
  fs.copyFileSync(path.join(rootDir, 'LICENSE'), path.join(stageDir, 'LICENSE.txt'));
}

fs.cpSync(path.join(rootDir, 'packaging', 'windows', 'assets'), path.join(stageDir, 'Assets'), { recursive: true });
fs.writeFileSync(path.join(stageDir, 'AppxManifest.xml'), renderedManifest, 'utf8');

if (stageOnly) {
  console.log(`Staged MSIX manifest (${msixVersion}) at ${stageDir}`);
  process.exit(0);
}

const outDir = path.join(rootDir, 'release');
fs.mkdirSync(outDir, { recursive: true });
const outMsix = path.join(outDir, `GodseonClip-${version}-x64.msix`);
const makeAppx = findMakeAppx();
execFileSync(makeAppx, ['pack', '/v', '/o', '/d', stageDir, '/p', outMsix], { stdio: 'inherit' });
console.log(`Packed MSIX: ${outMsix}`);
