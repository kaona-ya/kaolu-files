import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { rcedit } from 'rcedit';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';
import { checkFfmpegBundle, ffmpegToShip } from './ffmpeg-bundle.mjs';
import { APP_NAME, BRAND, BRAND_NAME } from './brand.mjs';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');
const { windowsKeys } = require('../electron/file-menu.cjs');
const ResEdit = require('resedit');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const releaseDir = path.join(root, 'release');
const unpackedDir = path.join(releaseDir, 'win-unpacked');
const appResourcesDir = path.join(unpackedDir, 'resources', 'app');
const appAsarPath = path.join(unpackedDir, 'resources', 'app.asar');
// `--no-installer` stops after release/win-unpacked (no NSIS setup written)
const skipInstaller = process.argv.includes('--no-installer');
// licenses/<dir> copied into the app (same list as package.json "build.files")
const SHIPPED_LICENSE_DIRS = ['fonts', 'tesseract', 'pdfjs-cmaps'];

/**
 * Embeds the expected hash of resources/app.asar in the executable, as Electron reads it on
 * Windows when the EnableEmbeddedAsarIntegrityValidation fuse is on: resource type "INTEGRITY",
 * name "ELECTRONASAR", content [{ file, alg, value }] where value is the SHA-256 (hex) of the
 * ASAR header string. Same layout as @electron/packager (same code as Kaolu Ring).
 */
function embedAsarIntegrity(exePath, asarPath) {
  const headerHash = crypto
    .createHash('sha256')
    .update(asar.getRawHeader(asarPath).headerString)
    .digest('hex');
  const integrityList = [{ file: 'resources\\app.asar', alg: 'SHA256', value: headerHash }];

  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath));
  const res = ResEdit.NtExecutableResource.from(exe);
  const versionInfo = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const languages = versionInfo.length > 0 ? versionInfo[0].getAllLanguagesForStringValues() : [];
  if (languages.length !== 1) {
    throw new Error(
      `embedAsarIntegrity: expected exactly one VersionInfo language, found ${languages.length}`
    );
  }
  res.entries = res.entries.filter((e) => !(e.type === 'INTEGRITY' && e.id === 'ELECTRONASAR'));
  res.entries.push({
    type: 'INTEGRITY',
    id: 'ELECTRONASAR',
    bin: Buffer.from(JSON.stringify(integrityList), 'utf-8'),
    lang: languages[0].lang,
    codepage: languages[0].codepage,
  });
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  return headerHash;
}
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
const iconIco = path.join(root, 'build', 'icon.ico');

/**
 * Uninstall lines for exactly the files this installer writes: one `Delete` per file, then one
 * non-recursive `RMDir` per folder, deepest first. The user may have picked a folder that holds
 * other files, so no wildcard and no recursive delete (same approach as Kaolu Ring and Create).
 */
function buildUninstallLines(rootDir) {
  const files = [];
  const dirs = [];
  const walk = (dir, rel) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const childRel = rel ? `${rel}\\${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs.push(childRel);
        walk(path.join(dir, entry.name), childRel);
      } else {
        files.push(childRel);
      }
    }
  };
  walk(rootDir, '');
  const nsisPath = (rel) => `$INSTDIR\\${rel}`.replace(/\$(?!INSTDIR\\)/g, '$$$$');
  dirs.sort((a, b) => b.split('\\').length - a.split('\\').length || b.localeCompare(a));
  return [
    ...files.map((rel) => `  Delete "${nsisPath(rel)}"`),
    ...dirs.map((rel) => `  RMDir "${nsisPath(rel)}"`),
  ].join('\n');
}

// Earlier names whose setup may still be installed next to this one, the most recent first.
// ("Kaona PDF" installs were already replaced in place by "Kaona Files".)
const EARLIER_SETUPS = BRAND.earlierAppNames.filter((name) => name !== 'Kaona PDF');
const DATA_DIR_NAMES = [APP_NAME, ...EARLIER_SETUPS];
const nsisVar = (name) => name.replace(/ /g, '');
const eachLine = (list, line) => list.map(line).join('\n');

/** .onInit: is there an install under this name, and which folder should the new one go next to? */
const findEarlier = (name) => {
  const id = nsisVar(name);
  const tail = name.length + 1; // "\\<name>"
  return `
      StrCpy $${id}Dir ""
      ReadRegStr $1 HKCU "Software\\${name}" "Install_Dir"
      StrCmp $1 "" ${id}_found
      IfFileExists "$1\\${name}.exe" 0 ${id}_found
        StrCpy $${id}Dir $1
        ; First setup under the new name, no folder asked for (/D): next to the earlier one, which
        ; the user may have chosen.
        ReadRegStr $2 HKCU "Software\\${APP_NAME}" "Install_Dir"
        StrCmp $2 "" 0 ${id}_found
        StrCmp $INSTDIR "$LOCALAPPDATA\\Programs\\${APP_NAME}" 0 ${id}_found
        StrCpy $2 $1 "" -${tail}
        StrCmp $2 "\\${name}" 0 ${id}_found
        StrCpy $2 $1 -${tail}
        StrCpy $INSTDIR "$2\\${APP_NAME}"
      ${id}_found:`;
};

/** Closes the app of an earlier install, before anything is written. */
const closeEarlier = (name) => {
  const id = nsisVar(name);
  return `
      StrCmp $${id}Dir "" ${id}_closed
        StrCpy $R8 "$${id}Dir\\${name}.exe"
        Call CloseRunningApp
      ${id}_closed:
      ; Read before any uninstaller runs: it removes this entry.
      ReadRegStr $${id}Open HKCU "Software\\Classes\\Applications\\${name}.exe\\shell\\open\\command" ""`;
};

/** Install under an earlier name: its own uninstaller removes the files it wrote, its shortcuts and its registry entries. */
const removeEarlier = (name) => {
  const id = nsisVar(name);
  return `
      StrCmp $${id}Dir "" ${id}_removed
      StrCmp $${id}Dir $INSTDIR ${id}_removed
        IfFileExists "$${id}Dir\\Uninstall ${name}.exe" 0 ${id}_entries
          ; _?= keeps it in place, so that ExecWait really waits; it cannot delete itself then.
          ExecWait '"$${id}Dir\\Uninstall ${name}.exe" /S _?=$${id}Dir'
          Delete "$${id}Dir\\Uninstall ${name}.exe"
          RMDir "$${id}Dir"
        ${id}_entries:
        ; What is left when that uninstaller was missing
        DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${name}"
        DeleteRegKey HKCU "Software\\${name}"
        DeleteRegValue HKCU "Software\\RegisteredApplications" "${name}"
        Delete "$DESKTOP\\${name}.lnk"
        Delete "$SMPROGRAMS\\${name}\\${name}.lnk"
        RMDir "$SMPROGRAMS\\${name}"
      ${id}_removed:`;
};

/** A file type the user bound to "<earlier name>.exe" itself keeps opening; not offered in "Open with". */
const keepOpening = (name) => {
  const id = nsisVar(name);
  const key = `Software\\Classes\\Applications\\${name}.exe`;
  return `
      StrCmp "$${id}Dir$${id}Open" "" ${id}_opens
        WriteRegStr HKCU "${key}" "NoOpenWith" ""
        WriteRegStr HKCU "${key}" "FriendlyAppName" "${APP_NAME}"
        WriteRegStr HKCU "${key}\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
        WriteRegStr HKCU "${key}\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'
      ${id}_opens:`;
};

const schemeKeys = (scheme) => `  WriteRegStr HKCU "Software\\Classes\\${scheme}" "" "URL:${APP_NAME} Protocol"
  WriteRegStr HKCU "Software\\Classes\\${scheme}" "URL Protocol" ""
  WriteRegStr HKCU "Software\\Classes\\${scheme}\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\${scheme}\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'`;
const URL_SCHEMES = [BRAND.urlScheme, ...BRAND.earlierUrlSchemes];

async function main() {
  console.log('1. Préparation de release/win-unpacked...');
  fs.rmSync(unpackedDir, { recursive: true, force: true });
  fs.mkdirSync(unpackedDir, { recursive: true });

  // Copy Electron runtime
  fs.cpSync(electronDist, unpackedDir, { recursive: true });

  // Remove default_app.asar so Electron loads our resources/app.asar directly
  const defaultAsar = path.join(unpackedDir, 'resources', 'default_app.asar');
  if (fs.existsSync(defaultAsar)) {
    fs.rmSync(defaultAsar, { force: true });
  }

  // Copy application bundle into resources/app
  fs.mkdirSync(appResourcesDir, { recursive: true });
  fs.cpSync(path.join(root, 'dist'), path.join(appResourcesDir, 'dist'), { recursive: true });
  fs.cpSync(path.join(root, 'electron'), path.join(appResourcesDir, 'electron'), { recursive: true });
  fs.mkdirSync(path.join(appResourcesDir, 'build'), { recursive: true });
  fs.copyFileSync(iconIco, path.join(appResourcesDir, 'build', 'icon.ico'));
  fs.copyFileSync(
    path.join(root, 'build', 'icon.png'),
    path.join(appResourcesDir, 'build', 'icon.png')
  );
  // Licences of the bundled fonts, OCR engine and CMaps, as in package.json "build.files"
  // (electron-builder targets): the files they cover ship in dist/.
  for (const dir of SHIPPED_LICENSE_DIRS) {
    fs.cpSync(path.join(root, 'licenses', dir), path.join(appResourcesDir, 'licenses', dir), { recursive: true });
  }
  for (const file of ['LICENSE.md', 'THIRD-PARTY-NOTICES.md']) {
    fs.copyFileSync(path.join(root, file), path.join(appResourcesDir, file));
  }

  // ffmpeg for the converter (LGPL build, `node scripts/fetch-ffmpeg.mjs`): resources/ffmpeg,
  // with its licences. LGPL v3: never ffmpeg.exe without them; checked again in the output.
  const ffmpegDir = path.join(root, 'vendor', 'ffmpeg');
  if (ffmpegToShip(ffmpegDir)) {
    const shipped = path.join(unpackedDir, 'resources', 'ffmpeg');
    fs.cpSync(ffmpegDir, shipped, { recursive: true });
    checkFfmpegBundle(shipped, 'release/win-unpacked/resources/ffmpeg');
  } else {
    console.warn('   --without-ffmpeg : le convertisseur utilisera le ffmpeg du PC, s’il y en a un.');
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const prodPkg = {
    name: pkg.name,
    productName: APP_NAME,
    version: pkg.version,
    description: pkg.description,
    author: pkg.author,
    main: 'electron/main.cjs',
  };
  fs.writeFileSync(
    path.join(appResourcesDir, 'package.json'),
    JSON.stringify(prodPkg, null, 2),
    'utf8'
  );

  // Pack the application into resources/app.asar (per-file hashes in the header) and drop the
  // plain directory: the shipped app is a single archive whose integrity Electron can check.
  await asar.createPackage(appResourcesDir, appAsarPath);
  fs.rmSync(appResourcesDir, { recursive: true, force: true });

  // Rename electron.exe -> Kaolu Files.exe and stamp official icon & metadata via rcedit
  const oldExe = path.join(unpackedDir, 'electron.exe');
  const newExe = path.join(unpackedDir, `${APP_NAME}.exe`);
  fs.renameSync(oldExe, newExe);

  console.log(`2. Application de l’icône officielle ${APP_NAME} sur ${APP_NAME}.exe...`);
  await rcedit(newExe, {
    icon: iconIco,
    'version-string': {
      ProductName: APP_NAME,
      FileDescription: APP_NAME,
      CompanyName: 'Kaonaya',
      LegalCopyright: 'Copyright © 2026 Lucas Moreau (Kaonaya)',
      OriginalFilename: `${APP_NAME}.exe`,
    },
    'file-version': pkg.version,
    'product-version': pkg.version,
  });

  // Expected hash of app.asar, embedded in the exe (after rcedit, before the fuses)
  const asarHeaderHash = embedAsarIntegrity(newExe, appAsarPath);
  console.log('   Intégrité app.asar (SHA-256 de l’en-tête) :', asarHeaderHash);

  // Electron fuses, on the shipped copy only (never on node_modules/electron, used by dev):
  //  - no ELECTRON_RUN_AS_NODE, NODE_OPTIONS or --inspect: the app cannot be turned into a
  //    generic Node.js runner;
  //  - the app is only ever loaded from resources/app.asar, and Electron refuses to start if
  //    the archive header no longer matches the hash embedded above (file contents are then
  //    checked block by block on read).
  await flipFuses(newExe, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  });

  // Compile Windows NSIS Setup Installer if makensis is present
  const makensisCandidates = [
    path.join(os.homedir(), 'AppData', 'Local', 'tauri', 'NSIS', 'makensis.exe'),
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
  ];
  const makensis = makensisCandidates.find((p) => fs.existsSync(p));

  const setupExePath = path.join(releaseDir, `${APP_NAME}_${pkg.version}_x64-setup.exe`);

  if (makensis && !skipInstaller) {
    console.log('3. Compilation de l’installeur Windows NSIS :', setupExePath);
    const nsiScriptPath = path.join(releaseDir, 'installer.nsi');
    const uninstallLines = buildUninstallLines(unpackedDir);
    const nsiContent = `
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "${APP_NAME}"
OutFile "${setupExePath.replace(/\\/g, '\\\\')}"
InstallDir "$LOCALAPPDATA\\Programs\\${APP_NAME}"
InstallDirRegKey HKCU "Software\\${APP_NAME}" "Install_Dir"
RequestExecutionLevel user

VIProductVersion "${pkg.version}.0"
VIAddVersionKey /LANG=0 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=0 "CompanyName" "Kaonaya"
VIAddVersionKey /LANG=0 "LegalCopyright" "Copyright © 2026 Lucas Moreau (Kaonaya)"
VIAddVersionKey /LANG=0 "FileDescription" "${APP_NAME} Setup"
VIAddVersionKey /LANG=0 "FileVersion" "${pkg.version}"
VIAddVersionKey /LANG=0 "ProductVersion" "${pkg.version}"

    !define MUI_ICON "${iconIco.replace(/\\/g, '\\\\')}"
    !define MUI_UNICON "${iconIco.replace(/\\/g, '\\\\')}"
    !define MUI_ABORTWARNING
    !define MUI_FINISHPAGE_RUN "$INSTDIR\\${APP_NAME}.exe"
    ; The app only starts if the user ticks this box, or after an update asked from the app
    ; itself (/REOPEN). No Run key; start at login is opt-in in the app's Settings.
    !define MUI_FINISHPAGE_RUN_NOTCHECKED


    !insertmacro MUI_PAGE_WELCOME
    !insertmacro MUI_PAGE_DIRECTORY
    !insertmacro MUI_PAGE_INSTFILES
    !insertmacro MUI_PAGE_FINISH

    !insertmacro MUI_UNPAGE_CONFIRM
    !insertmacro MUI_UNPAGE_INSTFILES

    ; English first = default fallback when OS language is not among the 15 supported locales
    !insertmacro MUI_LANGUAGE "English"
    !insertmacro MUI_LANGUAGE "French"
    !insertmacro MUI_LANGUAGE "Spanish"
    !insertmacro MUI_LANGUAGE "German"
    !insertmacro MUI_LANGUAGE "Italian"
    !insertmacro MUI_LANGUAGE "Portuguese"
    !insertmacro MUI_LANGUAGE "Dutch"
    !insertmacro MUI_LANGUAGE "Polish"
    !insertmacro MUI_LANGUAGE "Turkish"
    !insertmacro MUI_LANGUAGE "Russian"
    !insertmacro MUI_LANGUAGE "Arabic"
    !insertmacro MUI_LANGUAGE "Swedish"
    !insertmacro MUI_LANGUAGE "Japanese"
    !insertmacro MUI_LANGUAGE "Korean"
    !insertmacro MUI_LANGUAGE "SimpChinese"

    LangString CloseAppText \${LANG_ENGLISH} "${APP_NAME} is still open. Quit it from its icon near the clock, then click Retry."
    LangString CloseAppText \${LANG_FRENCH} "${APP_NAME} est encore ouverte. Quittez-la depuis son icône près de l'horloge, puis cliquez sur Réessayer."
    LangString CloseAppText \${LANG_SPANISH} "${APP_NAME} sigue abierta. Ciérrela desde su icono junto al reloj y haga clic en Reintentar."
    LangString CloseAppText \${LANG_GERMAN} "${APP_NAME} ist noch geöffnet. Beenden Sie die App über ihr Symbol neben der Uhr und klicken Sie auf Wiederholen."
    LangString CloseAppText \${LANG_ITALIAN} "${APP_NAME} è ancora aperta. Chiudila dall'icona vicino all'orologio, poi fai clic su Riprova."
    LangString CloseAppText \${LANG_PORTUGUESE} "O ${APP_NAME} ainda está aberto. Feche-o pelo ícone junto ao relógio e clique em Repetir."
    LangString CloseAppText \${LANG_DUTCH} "${APP_NAME} is nog open. Sluit de app via het pictogram bij de klok en klik op Opnieuw."
    LangString CloseAppText \${LANG_POLISH} "${APP_NAME} jest nadal otwarta. Zamknij ją, używając ikony obok zegara, i kliknij Ponów próbę."
    LangString CloseAppText \${LANG_TURKISH} "${APP_NAME} hâlâ açık. Saatin yanındaki simgesinden kapatın, ardından Yeniden Dene’ye tıklayın."
    LangString CloseAppText \${LANG_RUSSIAN} "${APP_NAME} ещё открыта. Закройте её через значок рядом с часами и нажмите «Повторить»."
    LangString CloseAppText \${LANG_ARABIC} "لا يزال ${APP_NAME} مفتوحًا. أغلقه من أيقونته بجوار الساعة، ثم انقر على إعادة المحاولة."
    LangString CloseAppText \${LANG_SWEDISH} "${APP_NAME} är fortfarande öppet. Avsluta appen via ikonen vid klockan och klicka på Försök igen."
    LangString CloseAppText \${LANG_JAPANESE} "${APP_NAME} がまだ開いています。時計の横のアイコンから終了し、「再試行」をクリックしてください。"
    LangString CloseAppText \${LANG_KOREAN} "${APP_NAME}가 아직 열려 있습니다. 시계 옆 아이콘에서 종료한 다음 다시 시도를 클릭하세요."
    LangString CloseAppText \${LANG_SIMPCHINESE} "${APP_NAME} 仍在运行。请从时钟旁的图标退出，然后点击“重试”。"

; The program file cannot be opened for writing while the app runs. The app is asked to quit through
; a file it watches (electron/windows-setup.cjs). Still open after 15 s: the user is asked to close
; it; in silent mode the setup stops, before it has replaced anything.
; $R8: program file. The request goes to every data folder the app may be running on.
!macro AskQuit NAME
  IfFileExists "$APPDATA\\\${NAME}\\*.*" 0 +4
    CreateDirectory "$APPDATA\\\${NAME}\\setup"
    FileOpen $R1 "$APPDATA\\\${NAME}\\setup\\quit-request" w
    FileClose $R1
!macroend
!macro ForgetQuit NAME
  Delete "$APPDATA\\\${NAME}\\setup\\quit-request"
!macroend
!macro CloseAppFunction UN
Function \${UN}CloseRunningApp
  IfFileExists "$R8" 0 close_done
  close_ask:
  StrCpy $R2 0
  close_try:
    ClearErrors
    FileOpen $R0 "$R8" a
    IfErrors 0 close_free
    IntCmp $R2 0 0 close_wait close_wait
${eachLine(DATA_DIR_NAMES, (name) => `      !insertmacro AskQuit "${name}"`)}
    close_wait:
    Sleep 500
    IntOp $R2 $R2 + 1
    IntCmp $R2 30 0 close_try 0
${eachLine(DATA_DIR_NAMES, (name) => `  !insertmacro ForgetQuit "${name}"`)}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(CloseAppText)" /SD IDCANCEL IDRETRY close_ask
  SetErrorLevel 2
  Abort
  close_free:
  FileClose $R0
${eachLine(DATA_DIR_NAMES, (name) => `  !insertmacro ForgetQuit "${name}"`)}
  ; The app's helper processes release their files.
  Sleep 800
  close_done:
FunctionEnd
!macroend
!insertmacro CloseAppFunction ""
!insertmacro CloseAppFunction "un."

    Var HasExplicitInstallLang
    ; Folder of an install under each earlier name ("" when there is none), and its "open" command
${eachLine(EARLIER_SETUPS, (name) => `    Var ${nsisVar(name)}Dir\n    Var ${nsisVar(name)}Open`)}
    Var EarlierAutoLaunch

    ; The install folder must be a dedicated "${APP_NAME}" folder:
    ; the upgrade step and the uninstaller only ever delete inside it.
    Function .onVerifyInstDir
      StrCpy $0 $INSTDIR "" -${APP_NAME.length + 1}
      StrCmp $0 "\\${APP_NAME}" +2
        Abort
    FunctionEnd

    Function .onInit
      StrCpy $HasExplicitInstallLang "0"
      ReadRegStr $0 HKCU "Software\\${APP_NAME}" "Install_Lang"
${eachLine(EARLIER_SETUPS, (name) => `      StrCmp $0 "" 0 +2
        ReadRegStr $0 HKCU "Software\\${name}" "Install_Lang"`)}
      StrCmp $0 "" check_silent 0
      StrCpy $LANGUAGE $0
      StrCpy $HasExplicitInstallLang "1"
      check_silent:
      ; No language picker: no LangDLL.dll written to %TEMP%, the installer
      ; follows the system language (English fallback).
${eachLine(EARLIER_SETUPS, findEarlier)}
    FunctionEnd

    Section "${APP_NAME}" SecMain
${eachLine(EARLIER_SETUPS, closeEarlier)}
      StrCpy $R8 "$INSTDIR\\${APP_NAME}.exe"
      Call CloseRunningApp
      SetOutPath "$INSTDIR"
      ; Older versions shipped the app as a plain folder: remove it when upgrading in place
      RMDir /r "$INSTDIR\\resources\\app"
      File /r "${unpackedDir.replace(/\\/g, '\\\\')}\\*.*"

      ; Installs under an earlier name are removed before the new entries are written below. User data is
      ; not touched: the app copies it at its first start (electron/data-migration.cjs).
      ReadRegStr $EarlierAutoLaunch HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "fr.lucasmoreau.kaona.pdf"
${eachLine(EARLIER_SETUPS, removeEarlier)}
      ; Start at login stays on when an earlier install had it on.
      StrCmp "${EARLIER_SETUPS.map((name) => `$${nsisVar(name)}Dir`).join('')}" "" earlier_login_done
      StrCmp $EarlierAutoLaunch "" earlier_login_done
        WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "fr.lucasmoreau.kaona.pdf" '"$INSTDIR\\${APP_NAME}.exe"'
      earlier_login_done:
${eachLine(EARLIER_SETUPS, keepOpening)}

      ; Legacy "Kaona PDF" entries (pre-rename, up to 2.4.3): drop them so only "${APP_NAME}" is
      ; listed. Each one is removed only when it is actually there (EnumRegKey and
      ; ReadRegStr set the error flag when the key or value is missing), so a clean install
      ; deletes nothing in the registry.
      ClearErrors
      EnumRegKey $0 HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Kaona PDF" 0
      IfErrors legacy_uninstall_done
        DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Kaona PDF"
      legacy_uninstall_done:
      ClearErrors
      EnumRegKey $0 HKCU "Software\\Kaona PDF" 0
      IfErrors legacy_settings_done
        DeleteRegKey HKCU "Software\\Kaona PDF"
      legacy_settings_done:
      ClearErrors
      ReadRegStr $0 HKCU "Software\\RegisteredApplications" "Kaona PDF"
      IfErrors legacy_registered_done
        DeleteRegValue HKCU "Software\\RegisteredApplications" "Kaona PDF"
      legacy_registered_done:
      ClearErrors
      IfFileExists "$DESKTOP\\Kaona PDF.lnk" 0 legacy_desktop_done
        Delete "$DESKTOP\\Kaona PDF.lnk"
      legacy_desktop_done:
      IfFileExists "$SMPROGRAMS\\Kaona PDF\\*.*" 0 legacy_menu_done
        Delete "$SMPROGRAMS\\Kaona PDF\\Kaona PDF.lnk"
        RMDir "$SMPROGRAMS\\Kaona PDF"
      legacy_menu_done:

      WriteRegStr HKCU "Software\\${APP_NAME}" "Install_Dir" "$INSTDIR"
      StrCmp $HasExplicitInstallLang "1" 0 skip_install_lang
      WriteRegStr HKCU "Software\\${APP_NAME}" "Install_Lang" "$LANGUAGE"
      skip_install_lang:
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayIcon" "$INSTDIR\\${APP_NAME}.exe"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "DisplayVersion" "${pkg.version}"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "Publisher" "Kaonaya"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "UninstallString" '"$INSTDIR\\Uninstall ${APP_NAME}.exe"'
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "NoModify" 1
  WriteRegDWORD HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}" "NoRepair" 1

  ; Localized File Associations for .md, .markdown, .mdx and .pdf
  StrCpy $1 "Open with ${APP_NAME}"
  StrCmp $LANGUAGE "1036" 0 +2
  StrCpy $1 "Ouvrir avec ${APP_NAME}"

  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown" "" "${BRAND_NAME} Markdown Document"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown" "FriendlyTypeName" "${BRAND_NAME} Markdown Document"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown\\shell\\open" "" "$1"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown\\shell\\open" "Icon" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Markdown\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'

  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document" "" "${APP_NAME} Document"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document" "FriendlyTypeName" "${APP_NAME} Document"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document\\shell\\open" "" "$1"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document\\shell\\open" "Icon" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Document\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'

  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote" "" "Apple Keynote Presentation"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote" "FriendlyTypeName" "Apple Keynote Presentation"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote\\shell\\open" "" "$1"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote\\shell\\open" "Icon" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\KaonaPDF.Keynote\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'

  WriteRegStr HKCU "Software\\Classes\\.md" "" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\Classes\\.md\\OpenWithProgids" "KaonaPDF.Markdown" ""
  WriteRegStr HKCU "Software\\Classes\\.markdown" "" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\Classes\\.markdown\\OpenWithProgids" "KaonaPDF.Markdown" ""
  WriteRegStr HKCU "Software\\Classes\\.mdx" "" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\Classes\\.mdx\\OpenWithProgids" "KaonaPDF.Markdown" ""
  WriteRegStr HKCU "Software\\Classes\\.pdf\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.key" "" "KaonaPDF.Keynote"
  WriteRegStr HKCU "Software\\Classes\\.key\\OpenWithProgids" "KaonaPDF.Keynote" ""
  WriteRegStr HKCU "Software\\Classes\\.pptx\\OpenWithProgids" "KaonaPDF.Keynote" ""
  WriteRegStr HKCU "Software\\Classes\\.docx\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.odt\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.xlsx\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.csv\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.epub\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.fb2\\OpenWithProgids" "KaonaPDF.Document" ""
  WriteRegStr HKCU "Software\\Classes\\.cbz\\OpenWithProgids" "KaonaPDF.Document" ""

  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe" "FriendlyAppName" "${APP_NAME}"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\DefaultIcon" "" "$INSTDIR\\${APP_NAME}.exe,0"
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\shell\\open\\command" "" '"$INSTDIR\\${APP_NAME}.exe" "%1"'
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".md" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".markdown" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".mdx" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".pdf" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".epub" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".fb2" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".cbz" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".key" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".pptx" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".docx" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".odt" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".xlsx" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".csv" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".html" ""
  WriteRegStr HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe\\SupportedTypes" ".txt" ""

  ; The current scheme, then the earlier ones: installed browser extensions still use kaona-pdf
${eachLine(URL_SCHEMES, schemeKeys)}

  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities" "ApplicationName" "${APP_NAME}"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities" "ApplicationDescription" "${APP_NAME}, PDF, EPUB, Keynote, Office & Markdown Studio"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".md" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".markdown" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".mdx" "KaonaPDF.Markdown"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".pdf" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".epub" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".fb2" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".cbz" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".key" "KaonaPDF.Keynote"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".pptx" "KaonaPDF.Keynote"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".docx" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".odt" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".xlsx" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\${APP_NAME}\\Capabilities\\FileAssociations" ".csv" "KaonaPDF.Document"
  WriteRegStr HKCU "Software\\RegisteredApplications" "${APP_NAME}" "Software\\${APP_NAME}\\Capabilities"

  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'

  WriteUninstaller "$INSTDIR\\Uninstall ${APP_NAME}.exe"

  CreateDirectory "$SMPROGRAMS\\${APP_NAME}"
  CreateShortcut "$SMPROGRAMS\\${APP_NAME}\\${APP_NAME}.lnk" "$INSTDIR\\${APP_NAME}.exe" "" "$INSTDIR\\${APP_NAME}.exe" 0
  CreateShortcut "$DESKTOP\\${APP_NAME}.lnk" "$INSTDIR\\${APP_NAME}.exe" "" "$INSTDIR\\${APP_NAME}.exe" 0

  ; Update asked from the app: it opens again once everything is in place.
  ClearErrors
  \${GetOptions} "$CMDLINE" "/REOPEN" $0
  IfErrors reopen_done
    Exec '"$INSTDIR\\${APP_NAME}.exe"'
  reopen_done:
SectionEnd

Section "Uninstall"
  StrCpy $R8 "$INSTDIR\\${APP_NAME}.exe"
  Call un.CloseRunningApp
  Delete "$DESKTOP\\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\\${APP_NAME}\\${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\\${APP_NAME}"
  ; Only the files this installer wrote; folders are removed only once empty
${uninstallLines}
  Delete "$INSTDIR\\Uninstall ${APP_NAME}.exe"
  RMDir "$INSTDIR"
  ; Start-at-login value the app writes when the user turns it on (named after its AppUserModelId)
  DeleteRegValue HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Run" "fr.lucasmoreau.kaona.pdf"
  ; File associations and protocol written by the installer and by the app itself
  DeleteRegValue HKCU "Software\\Classes\\.md\\OpenWithProgids" "KaonaPDF.Markdown"
  DeleteRegValue HKCU "Software\\Classes\\.markdown\\OpenWithProgids" "KaonaPDF.Markdown"
  DeleteRegValue HKCU "Software\\Classes\\.mdx\\OpenWithProgids" "KaonaPDF.Markdown"
  DeleteRegValue HKCU "Software\\Classes\\.pdf\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.key\\OpenWithProgids" "KaonaPDF.Keynote"
  DeleteRegValue HKCU "Software\\Classes\\.pptx\\OpenWithProgids" "KaonaPDF.Keynote"
  DeleteRegValue HKCU "Software\\Classes\\.docx\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.odt\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.xlsx\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.csv\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.epub\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.fb2\\OpenWithProgids" "KaonaPDF.Document"
  DeleteRegValue HKCU "Software\\Classes\\.cbz\\OpenWithProgids" "KaonaPDF.Document"
  ReadRegStr $0 HKCU "Software\\Classes\\.md" ""
  StrCmp $0 "KaonaPDF.Markdown" 0 +2
    DeleteRegValue HKCU "Software\\Classes\\.md" ""
  ReadRegStr $0 HKCU "Software\\Classes\\.markdown" ""
  StrCmp $0 "KaonaPDF.Markdown" 0 +2
    DeleteRegValue HKCU "Software\\Classes\\.markdown" ""
  ReadRegStr $0 HKCU "Software\\Classes\\.mdx" ""
  StrCmp $0 "KaonaPDF.Markdown" 0 +2
    DeleteRegValue HKCU "Software\\Classes\\.mdx" ""
  ReadRegStr $0 HKCU "Software\\Classes\\.key" ""
  StrCmp $0 "KaonaPDF.Keynote" 0 +2
    DeleteRegValue HKCU "Software\\Classes\\.key" ""
  DeleteRegKey HKCU "Software\\Classes\\KaonaPDF.Markdown"
  DeleteRegKey HKCU "Software\\Classes\\KaonaPDF.Document"
  DeleteRegKey HKCU "Software\\Classes\\KaonaPDF.Keynote"
${eachLine(windowsKeys(), (key) => `  DeleteRegKey HKCU "${key.replace('HKEY_CURRENT_USER\\', '')}"`)}
${eachLine(URL_SCHEMES, (scheme) => `  DeleteRegKey HKCU "Software\\Classes\\${scheme}"`)}
${eachLine(EARLIER_SETUPS, (name) => `  DeleteRegKey HKCU "Software\\Classes\\Applications\\${name}.exe"`)}
  DeleteRegKey HKCU "Software\\Classes\\Applications\\${APP_NAME}.exe"
  DeleteRegValue HKCU "Software\\RegisteredApplications" "${APP_NAME}"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_NAME}"
  DeleteRegKey HKCU "Software\\${APP_NAME}"
SectionEnd
`;
    fs.writeFileSync(nsiScriptPath, '﻿' + nsiContent, 'utf8'); // BOM: makensis reads UTF-8 (©) correctly
    execFileSync(makensis, ['/V2', nsiScriptPath], { stdio: 'inherit' });
    console.log('✓ Installeur Windows créé avec succès :', setupExePath);
  }

  console.log('✓ Application autonome créée :', newExe);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
