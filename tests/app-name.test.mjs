// The app changed its name; what installed copies, the update service and the stores rely on did not.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(read('package.json'));
const main = read('electron/main.cjs');
const nsis = read('scripts/build-windows-installer.mjs');
const brand = JSON.parse(read('electron/brand.json'));
const tracked = (...paths) => execFileSync('git', ['ls-files', ...paths], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);

test('the names of the suite, written once', () => {
  assert.equal(brand.brandName, 'Kaolu');
  assert.equal(brand.suiteName, 'Kaolu Suite');
  assert.equal(brand.accountId, 'Kaolu ID');
  assert.equal(brand.accountName, 'Kaolu Account');
  assert.equal(brand.accountNameFr, 'Compte Kaolu');
  assert.deepEqual(Object.values(brand.apps), ['Kaolu Player', 'Kaolu Voice', 'Kaolu Lab', 'Kaolu Cam', 'Kaolu Files', 'Kaolu Capture', 'Kaolu Ring']);
  assert.equal(brand.appName, brand.apps.files);
  assert.equal(brand.publisher, 'Kaonaya');
  assert.deepEqual([brand.appSlug, brand.urlScheme], ['kaolu-files', 'kaolufiles']);
});

test('files that cannot read the brand config carry the same name', () => {
  const name = brand.appName;
  assert.equal(pkg.build.productName, name);
  assert.equal(pkg.build.appx.displayName, name);
  assert.equal(pkg.build.nsis.shortcutName, name);
  for (const target of ['appx', 'nsis', 'mac', 'linux']) assert.ok(pkg.build[target].artifactName.startsWith(`${name}_`), target);
  assert.equal(pkg.build.linux.executableName, brand.appSlug);
  assert.equal(pkg.build.deb.packageName, brand.appSlug);
  assert.ok(read('capacitor.config.ts').includes(`appName: '${name}'`));
  assert.ok(read('index.html').includes(`<title>${name}</title>`));
  // Taskbar and Task Manager show the file description: the name alone.
  assert.match(nsis, /FileDescription: APP_NAME,/);
  assert.equal(JSON.parse(read('public/manifest.webmanifest')).name, name);
  assert.match(read('ios/App/App/Info.plist'), new RegExp(`<key>CFBundleDisplayName</key>\\s*<string>${name}</string>`));
  assert.ok(read('ios/App/App/fr.lproj/InfoPlist.strings').includes(`"CFBundleDisplayName" = "${name}";`));
  assert.ok(read('android/app/src/main/res/values/strings.xml').includes(`<string name="app_name">${name}</string>`));
  assert.equal(JSON.parse(read('extension/manifest.json')).short_name, name);
  for (const file of ['extension/popup.js', 'extension/background.js']) assert.ok(read(file).includes(`const APP_NAME = '${name}';`), file);
  for (const locale of fs.readdirSync(new URL('extension/_locales/', root))) {
    assert.ok(read(`extension/_locales/${locale}/messages.json`).includes(name), locale);
  }
});

test('the earlier packages are replaced by the Linux one', () => {
  for (const earlier of ['kaona-pdf', 'kao-files']) {
    for (const rule of ['replaces', 'conflicts', 'provides']) assert.ok(pkg.build.deb.fpm.includes(`--${rule}=${earlier}`), `${rule} ${earlier}`);
  }
});

test('no earlier name of the suite in what the user sees', () => {
  const files = tracked('src', 'extension', 'electron', 'scripts', 'ios', 'android', 'index.html', 'public/manifest.webmanifest', 'package.json', 'capacitor.config.ts', 'README.md', 'SECURITY.md')
    .filter((f) => /\.(tsx?|m?js|cjs|json|html|webmanifest|css|swift|java|xml|plist|strings|py|sh|md)$/.test(f))
    // Shared with the other apps, byte for byte
    .filter((f) => f !== 'electron/window-security.cjs' && !f.startsWith('electron/lan/'));
  // Names of earlier versions the code still has to recognize
  const known = ['electron/data-migration.cjs', 'electron/main.cjs', 'electron/brand.json', 'scripts/build-windows-installer.mjs'];
  for (const f of files) {
    const text = read(f);
    if (!known.includes(f)) {
      const kaona = text.match(/Kaona[ -]?(Files|PDF|ID|Suite|Flow|Speech|Capture|Wheel|Player|Lens|Frame|Studio)\b(?!\.)/gi) || [];
      assert.deepEqual(kaona.filter((h) => /[ -]/.test(h) && !/^kaona-/.test(h)), [], f);
      assert.deepEqual(text.match(/(?<!--(?:replaces|conflicts|provides)=)\bKao\b.{0,12}/gi) || [], [], f);
    }
    // One l, one space: never "KaoLu", never "KaoluPlayer"
    assert.deepEqual(text.match(/KaoLu|Kaolu(Player|Voice|Lab|Cam|Files|Capture|Ring|ID)\b|Kaolu (Clip|Wheel)\b/g) || [], [], f);
  }
});

test('the vendored sound kit names the brand of the suite', async () => {
  const { nameBrandInKitTexts } = await import('../src/utils/kitTexts.ts');
  const context = { KaonaSons: {} };
  context.globalThis = context;
  vm.runInNewContext(read('vendor/kaona-kit/1.3.0/kaona-sons-textes.js'), context);
  const kit = context.KaonaSons;
  assert.match(kit.textes('fr').own, /Kaona \{app\}/);
  nameBrandInKitTexts(kit);
  assert.equal(kit.textes.langues.length, 15);
  for (const language of kit.textes.langues) {
    assert.match(kit.textes(language).own, /Kaolu \{app\}/, language);
    assert.doesNotMatch(Object.values(kit.textes(language)).join(), /Kaona/, language);
  }
});

test('store and system identifiers did not change', () => {
  assert.equal(pkg.build.appId, 'fr.lucasmoreau.kaona.pdf');
  assert.equal(pkg.build.appx.identityName, 'Kaonaya.KaonaFiles');
  assert.equal(pkg.build.appx.applicationId, 'KaonaFiles');
  assert.match(read('capacitor.config.ts'), /appId: 'fr\.lucasmoreau\.kaona\.files'/);
  assert.match(read('android/app/build.gradle'), /applicationId "fr\.lucasmoreau\.kaona\.files"/);
  assert.equal(read('ios/App/App.xcodeproj/project.pbxproj').match(/PRODUCT_BUNDLE_IDENTIFIER = fr\.lucasmoreau\.kaona\.files;/g).length, 2);
});

test('the name behind the macOS and Linux keystore entry did not change', () => {
  // Electron names that entry after package.json "productName", else "name".
  assert.equal(pkg.name, 'kaona-pdf');
  assert.equal(pkg.productName, undefined);
  assert.doesNotMatch(main, /app\.setName\(/);
});

test('installed copies still find and accept the updates', () => {
  assert.match(main, /\/v1\/updates\/pdf\//);
  assert.equal(require_('../electron/update-checks.cjs').DOWNLOAD_PATH_PREFIX, '/v1/updates/pdf/files/');
  for (const src of [main, read('scripts/sign-update.mjs')]) assert.match(src, /'kaona-files-update:v2'/);
  const sign = read('scripts/sign-update.mjs');
  assert.match(sign, /toLowerCase\(\)\.includes\(APP_NAME\.toLowerCase\(\)\)/);
  const locals = [...read('scripts/publish-release.mjs').matchAll(/local: `([^`]+)`/g)];
  assert.ok(locals.length >= 4);
  for (const [, local] of locals) assert.ok(local.startsWith('${APP_NAME}_'), local);
});

test('the URL schemes of every version open the app', () => {
  const schemes = ['kaolufiles', 'kaofiles', 'kaona-pdf'];
  assert.deepEqual([brand.urlScheme, ...brand.earlierUrlSchemes], schemes);
  assert.deepEqual(pkg.build.protocols[0].schemes, schemes);
  assert.match(main, /URL_SCHEMES = \[BRAND\.urlScheme, \.\.\.BRAND\.earlierUrlSchemes\]/);
  assert.match(nsis, /URL_SCHEMES = \[BRAND\.urlScheme, \.\.\.BRAND\.earlierUrlSchemes\]/);
  assert.match(nsis, /eachLine\(URL_SCHEMES, schemeKeys\)/);
  assert.match(nsis, /eachLine\(URL_SCHEMES, \(scheme\) => `  DeleteRegKey HKCU/);
});

test('installed browser extensions still recognize the app, and the app\'s page every version of it', () => {
  assert.match(main, /app: 'Kaona PDF', paired/);
  assert.deepEqual(brand.earlierAppNames, ['Kao Files', 'Kaona Files', 'Kaona PDF']);
  assert.match(read('src/utils/browserExtensionBridge.ts'), /\[APP_NAME, \.\.\.EARLIER_APP_NAMES\]\.includes/);
});

test('the Windows setup closes and removes the earlier installs before writing its own entries', () => {
  const order = [
    'eachLine(EARLIER_SETUPS, closeEarlier)',
    'File /r "',
    'ReadRegStr $EarlierAutoLaunch',
    'eachLine(EARLIER_SETUPS, removeEarlier)',
    'eachLine(EARLIER_SETUPS, keepOpening)',
    'WriteRegStr HKCU "Software\\\\${APP_NAME}" "Install_Dir"',
    'Exec \'"$INSTDIR\\\\${APP_NAME}.exe"\'',
  ].map((s) => nsis.indexOf(s));
  assert.ok(order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])), order.join());
  assert.match(nsis, /StrCpy \$0 \$INSTDIR "" -\$\{APP_NAME\.length \+ 1\}\n\s+StrCmp \$0 "\\\\\$\{APP_NAME\}"/);
});

test('the Linux menu entry names the window class the app really uses', () => {
  const { build, desktopName } = JSON.parse(read('package.json'));
  assert.equal(build.linux.desktop.entry.StartupWMClass, build.linux.executableName);
  assert.equal(desktopName, `${build.linux.executableName}.desktop`);
});

test('the name the system keychain entry is filed under stays the same on Mac and Linux', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'kaona-pdf');
  assert.equal(pkg.productName, undefined);
  assert.doesNotMatch(main, /app\.setName\(|app\.name\s*=[^=]/);
});
