'use strict';

// Écrire par-dessus ou à côté des fichiers de la personne sans jamais rien détruire : un fichier
// temporaire dans le même dossier, puis un renommage. Aucune dépendance.

const fs = require('fs');
const path = require('path');

function tempPathNextTo(target) {
  return path.join(path.dirname(target), `.kaona_tmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
}

/**
 * Retire un fichier temporaire ; s'il est tenu par un autre programme, réessaie un peu plus tard.
 * Seulement pour ces noms uniques : plus tard, un autre nom peut désigner le fichier de quelqu'un.
 */
function removeTemp(tmp, tries = 6) {
  try {
    fs.rmSync(tmp, { force: true });
  } catch {
    if (tries > 0) setTimeout(() => removeTemp(tmp, tries - 1), 500).unref();
  }
}

function removeOnce(file) {
  try { fs.rmSync(file, { force: true }); } catch { /* tenu par un autre programme : il reste */ }
}

/**
 * Crée `file` avec ce contenu, seulement si le nom est libre (EEXIST sinon). Un échec en cours
 * d'écriture ne retire que le fichier créé ici.
 */
function createFile(file, bytes, mode, discard = removeOnce) {
  const handle = fs.openSync(file, 'wx', mode);
  try {
    fs.writeFileSync(handle, bytes);
    fs.fsyncSync(handle);
    fs.closeSync(handle);
  } catch (err) {
    try { fs.closeSync(handle); } catch { /* déjà fermé */ }
    discard(file);
    throw err;
  }
}

function writeTemp(target, bytes, mode) {
  const tmp = tempPathNextTo(target);
  createFile(tmp, bytes, mode, removeTemp);
  return tmp;
}

/** Remplace `target` (ou le crée) : en cas d'échec, l'ancien contenu reste intact. */
function writeFileSafe(target, bytes) {
  let real = target;
  let mode;
  try {
    real = fs.realpathSync(target); // un lien garde sa cible
    mode = fs.statSync(real).mode & 0o777;
    fs.accessSync(real, fs.constants.W_OK); // un renommage passerait outre la lecture seule
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const tmp = writeTemp(real, bytes, mode);
  try {
    fs.renameSync(tmp, real);
  } catch (err) {
    removeTemp(tmp);
    throw err;
  }
  return target;
}

/** « nom.pdf », « nom (2).pdf », « nom (3).pdf »… */
function numbered(target, n, label) {
  const { dir, name, ext } = path.parse(target);
  const suffix = label ? ` (${label}${n > 1 ? ` ${n}` : ''})` : n > 1 ? ` (${n})` : '';
  return path.join(dir, `${name}${suffix}${ext}`);
}

/** Écrit sans jamais remplacer un fichier existant ; rend le chemin réellement écrit. */
function writeNewFile(target, bytes) {
  const tmp = writeTemp(target, bytes);
  try {
    for (let n = 1; n < 1000; n++) {
      const candidate = numbered(target, n);
      try {
        // Un lien échoue si le nom est pris et publie le fichier d'un seul coup.
        fs.linkSync(tmp, candidate);
        return candidate;
      } catch (err) {
        if (err.code === 'EEXIST') continue;
      }
      try {
        // Système de fichiers sans liens (clé USB, partage réseau).
        createFile(candidate, bytes);
        return candidate;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
    }
    throw new Error('Too many files with the same name');
  } finally {
    removeTemp(tmp);
  }
}

/** Copie « nom (original).pdf » à côté du fichier, sans écraser une copie différente. */
function keepOriginal(target) {
  const content = fs.readFileSync(target);
  const { atime, mtime } = fs.statSync(target);
  for (let n = 1; n < 1000; n++) {
    const candidate = numbered(target, n, 'original');
    try {
      createFile(candidate, content);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      if (sameContent(candidate, content)) return candidate;
      continue;
    }
    try { fs.utimesSync(candidate, atime, mtime); } catch { /* la date n'est qu'un confort */ }
    return candidate;
  }
  throw new Error('Too many copies of this file');
}

function sameContent(file, content) {
  try {
    return content.equals(fs.readFileSync(file));
  } catch {
    return false; // illisible ou dossier : un autre nom
  }
}

module.exports = { writeFileSafe, writeNewFile, keepOriginal };
