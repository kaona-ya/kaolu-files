'use strict';

// The actions of Kaolu Files in the right-click menu of the file manager. This module only builds
// the plan (registry keys on Windows, Quick Actions on macOS) and reads the command line that a
// chosen action starts; main.cjs applies the plan.

const path = require('node:path');

const ACTIONS = ['compress', 'merge', 'convert', 'protect', 'send', 'shelf'];
const PDF = ['pdf'];
const IMAGES = ['png', 'jpg', 'jpeg', 'webp', 'heic', 'heif', 'bmp'];
const VIDEOS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi'];
const SOUNDS = ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'opus', 'wma', 'aiff'];
const PAPERS = ['docx', 'odt', 'xlsx', 'csv', 'pptx', 'key', 'epub', 'fb2', 'cbz', 'md', 'txt', 'html'];
const KINDS = {
  pdf: { exts: PDF, actions: ACTIONS },
  image: { exts: IMAGES, actions: ACTIONS },
  video: { exts: VIDEOS, actions: ['compress', 'convert', 'send', 'shelf'] },
  sound: { exts: SOUNDS, actions: ['convert', 'send', 'shelf'] },
  paper: { exts: PAPERS, actions: ['convert', 'send', 'shelf'] },
  other: { exts: [], actions: ['send', 'shelf'] },
};
const KNOWN = Object.values(KINDS).flatMap((k) => k.exts);

/** Only the actions that exist, in the menu's own order. */
const cleanActions = (list) => ACTIONS.filter((a) => Array.isArray(list) && list.includes(a));

const CLASSES = 'HKEY_CURRENT_USER\\Software\\Classes';
const VERB = 'kaolu-files';
/** Every key the menu may own: removed before each write, so an action switched off leaves nothing. */
const windowsKeys = () => [
  `${CLASSES}\\*\\shell\\${VERB}`,
  ...KNOWN.map((ext) => `${CLASSES}\\SystemFileAssociations\\.${ext}\\shell\\${VERB}`),
  ...Object.keys(KINDS).map((kind) => `${CLASSES}\\${VERB}.Menu.${kind}`),
];

const regText = (v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * The .reg file of the menu. labels: { menu, compress, merge… }. With no action the file only
 * removes the keys. Windows starts the program once per file: main.cjs gathers them (createBatch).
 */
function windowsRegFile({ exePath, actions, labels }) {
  const on = cleanActions(actions);
  let out = 'Windows Registry Editor Version 5.00\r\n';
  for (const key of windowsKeys()) out += `\r\n[-${key}]\r\n`;
  const put = (key, values) => {
    out += `\r\n[${key}]\r\n${Object.entries(values)
      .map(([name, v]) => `${name === '@' ? '@' : regText(name)}=${regText(v)}`)
      .join('\r\n')}\r\n`;
  };
  for (const [kind, { exts, actions: possible }] of Object.entries(KINDS)) {
    const mine = on.filter((a) => possible.includes(a));
    if (!mine.length) continue;
    mine.forEach((action, i) => {
      const key = `${CLASSES}\\${VERB}.Menu.${kind}\\shell\\${i + 1}${action}`;
      put(key, { MUIVerb: labels[action], MultiSelectModel: 'Player' });
      put(`${key}\\command`, { '@': `"${exePath}" --tool=${action} "%1"` });
    });
    const parent = { MUIVerb: labels.menu, Icon: `"${exePath}",0`, MultiSelectModel: 'Player', ExtendedSubCommandsKey: `${VERB}.Menu.${kind}` };
    if (kind === 'other') put(`${CLASSES}\\*\\shell\\${VERB}`, { ...parent, AppliesTo: `NOT (${KNOWN.map((ext) => `System.FileExtension:=".${ext}"`).join(' OR ')})` });
    else for (const ext of exts) put(`${CLASSES}\\SystemFileAssociations\\.${ext}\\shell\\${VERB}`, parent);
  }
  return out;
}

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const MAC_TYPES = {
  compress: ['com.adobe.pdf', 'public.image', 'public.movie'],
  merge: ['com.adobe.pdf', 'public.image'],
  convert: ['com.adobe.pdf', 'public.image', 'public.movie', 'public.audio', 'public.content'],
  protect: ['com.adobe.pdf', 'public.image'],
  send: ['public.item'],
  shelf: ['public.item'],
};

/** The Quick Actions of the Finder: [{ folder, files: [{ name, text }] }], one bundle per action. */
function macQuickActions({ bundleId, actions, labels }) {
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n';
  return cleanActions(actions).map((action) => {
    const script = `/usr/bin/open -n -b '${bundleId}' --args --tool=${action} "$@"`;
    const types = MAC_TYPES[action].map((t) => `<string>${t}</string>`).join('');
    const info = `${head}<dict><key>NSServices</key><array><dict><key>NSMenuItem</key><dict><key>default</key><string>${xml(labels[action])}</string></dict><key>NSMessage</key><string>runWorkflowAsService</string><key>NSRequiredContext</key><dict><key>NSApplicationIdentifier</key><string>com.apple.finder</string></dict><key>NSSendFileTypes</key><array>${types}</array></dict></array></dict>\n</plist>\n`;
    const flow = `${head}<dict><key>AMApplicationVersion</key><string>2.10</string><key>AMDocumentVersion</key><string>2</string><key>actions</key><array><dict><key>action</key><dict><key>AMAccepts</key><dict><key>Container</key><string>List</string><key>Optional</key><true/><key>Types</key><array><string>com.apple.cocoa.string</string></array></dict><key>AMActionVersion</key><string>2.0.3</string><key>AMProvides</key><dict><key>Container</key><string>List</string><key>Types</key><array><string>com.apple.cocoa.string</string></array></dict><key>ActionBundlePath</key><string>/System/Library/Automator/Run Shell Script.action</string><key>ActionName</key><string>Run Shell Script</string><key>ActionParameters</key><dict><key>COMMAND_STRING</key><string>${xml(script)}</string><key>CheckedForUserDefaultShell</key><true/><key>inputMethod</key><integer>1</integer><key>shell</key><string>/bin/sh</string><key>source</key><string></string></dict><key>BundleIdentifier</key><string>com.apple.RunShellScript</string><key>CFBundleVersion</key><string>2.0.3</string><key>Class Name</key><string>RunShellScriptAction</string></dict></dict></array><key>connectors</key><dict/><key>workflowMetaData</key><dict><key>serviceInputTypeIdentifier</key><string>com.apple.Automator.fileSystemObject</string><key>serviceApplicationBundleID</key><string>com.apple.finder</string><key>serviceOutputTypeIdentifier</key><string>com.apple.Automator.nothing</string><key>workflowTypeIdentifier</key><string>com.apple.Automator.servicesMenu</string></dict></dict>\n</plist>\n`;
    return { folder: `kaolu-files-${action}.workflow`, files: [{ name: path.posix.join('Contents', 'Info.plist'), text: info }, { name: path.posix.join('Contents', 'document.wflow'), text: flow }] };
  });
}
const MAC_FOLDERS = ACTIONS.map((a) => `kaolu-files-${a}.workflow`);

/** { action, paths } when the command line comes from the menu, else null. */
function readMenuCommand(argv) {
  const list = (Array.isArray(argv) ? argv : []).slice(1).map((a) => String(a || ''));
  const at = list.findIndex((a) => a.startsWith('--tool='));
  if (at < 0) return null;
  const action = list[at].slice('--tool='.length);
  if (!ACTIONS.includes(action)) return null;
  const plain = (args) => args.filter((a) => a && !a.startsWith('-'));
  const after = plain(list.slice(at + 1));
  return { action, paths: after.length ? after : plain(list) };
}

/**
 * Gathers the files of one gesture. Windows starts the program once per chosen file, in no promised
 * order: they are handed over together once none has come for `waitMs`, sorted as the explorer does.
 */
function createBatch({ onReady, waitMs = 450, maxMs = 6000, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now }) {
  const open = new Map();
  const flush = (action) => {
    const b = open.get(action);
    if (!b) return;
    clearTimer(b.timer);
    open.delete(action);
    const paths = [...new Set(b.paths)];
    const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    onReady(action, b.calls > 1 ? paths.sort((x, y) => order.compare(x, y)) : paths);
  };
  return {
    push(action, paths) {
      const b = open.get(action) || { paths: [], calls: 0, since: now(), timer: null };
      open.set(action, b);
      b.paths.push(...paths);
      b.calls += 1;
      clearTimer(b.timer);
      b.timer = setTimer(() => flush(action), Math.max(0, Math.min(waitMs, b.since + maxMs - now())));
    },
  };
}

module.exports = { ACTIONS, KINDS, MAC_FOLDERS, cleanActions, windowsKeys, windowsRegFile, macQuickActions, readMenuCommand, createBatch };
