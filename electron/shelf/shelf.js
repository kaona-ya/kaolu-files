/* global shelf */
'use strict';

const at = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
let words = {};
let files = [];
let folded = false;

function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  const use = document.createElementNS(NS, 'use');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function size(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: v < 10 && i ? 1 : 0 }).format(v)} ${words[units[i]] || units[i]}`;
}

const name = (id, text) => {
  at(id).title = text;
  at(id).setAttribute('aria-label', text);
};

function row(f) {
  const el = document.createElement('div');
  el.className = 'row';
  el.draggable = true;
  el.dataset.id = f.id;
  el.title = f.name;
  const text = document.createElement('div');
  const title = document.createElement('b');
  const note = document.createElement('small');
  title.textContent = f.name;
  note.textContent = f.folder ? words.folder : size(f.size);
  text.append(title, note);
  const off = document.createElement('button');
  off.type = 'button';
  off.title = words.remove;
  off.setAttribute('aria-label', `${words.remove} ${f.name}`);
  off.append(icon('x'));
  off.addEventListener('click', () => shelf.remove(f.id));
  el.append(icon(f.folder ? 'folder' : /\.(png|jpe?g|webp|heic|heif|bmp|gif)$/i.test(f.name) ? 'image' : 'file'), text, off);
  el.addEventListener('dragstart', (e) => {
    e.preventDefault();
    shelf.drag([f.id]);
  });
  return el;
}

function show(state) {
  if (!state) return;
  ({ words, files, folded } = state);
  document.documentElement.lang = state.locale;
  document.documentElement.dir = state.dir;
  for (const [key, value] of Object.entries(state.look)) document.documentElement.style.setProperty(key, value);
  document.querySelectorAll('[data-word]').forEach((el) => (el.textContent = words[el.dataset.word]));
  at('count').textContent = files.length || '';
  at('list').replaceChildren(...files.map(row));
  at('list').hidden = folded || !files.length;
  at('empty').hidden = folded || files.length > 0;
  document.querySelector('footer').hidden = folded || !files.length;
  at('all').lastElementChild.textContent = words.dragAll.replace('{n}', files.length);
  at('fold').querySelector('use').setAttribute('href', folded ? '#i-down' : '#i-up');
  name('fold', folded ? words.unfold : words.fold);
  name('close', words.close);
  name('clear', words.empty);
}

at('fold').addEventListener('click', () => shelf.fold(!folded));
at('close').addEventListener('click', () => shelf.close());
at('clear').addEventListener('click', () => shelf.clear());
at('send').addEventListener('click', () => shelf.send());
at('all').addEventListener('dragstart', (e) => {
  e.preventDefault();
  shelf.drag(files.map((f) => f.id));
});

const over = (on) => at('shelf').classList.toggle('over', on);
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  over(true);
});
document.addEventListener('dragleave', (e) => !e.relatedTarget && over(false));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  over(false);
  if (e.dataTransfer.files.length) shelf.add([...e.dataTransfer.files]);
});

shelf.onState(show);
shelf.get().then(show);
