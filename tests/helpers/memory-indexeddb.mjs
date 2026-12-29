// Une base IndexedDB en mémoire, juste ce que la session et la bibliothèque utilisent. Les valeurs
// sont copiées à l'écriture et à la lecture, comme dans un navigateur.
const bases = new Map();

function request(run) {
  const req = {};
  queueMicrotask(() => {
    req.result = run();
    req.onsuccess?.();
  });
  return req;
}

globalThis.indexedDB = {
  open(name) {
    const isNew = !bases.has(name);
    if (isNew) bases.set(name, new Map());
    const stores = bases.get(name);
    const store = (id) => {
      const { rows, keyPath } = stores.get(id);
      return {
        get: (key) => request(() => structuredClone(rows.get(key))),
        getAll: () => request(() => structuredClone([...rows.values()])),
        put: (value, key) => request(() => rows.set(keyPath ? value[keyPath] : key, structuredClone(value))),
        delete: (key) => request(() => rows.delete(key)),
        clear: () => request(() => rows.clear()),
      };
    };
    const db = {
      objectStoreNames: { contains: (id) => stores.has(id) },
      createObjectStore: (id, { keyPath } = {}) => stores.set(id, { rows: new Map(), keyPath }),
      transaction() {
        const tx = { objectStore: store };
        // Une tâche passe après toutes les demandes faites dans la transaction.
        setTimeout(() => tx.oncomplete?.(), 0);
        return tx;
      },
      close() {},
    };
    const req = { result: db };
    queueMicrotask(() => {
      if (isNew) req.onupgradeneeded?.();
      req.onsuccess?.();
    });
    return req;
  },
};

/** Tout ce que contiennent les bases, texte des fichiers compris. */
export function everythingStored() {
  const out = [];
  const visit = (value) => {
    if (value instanceof Uint8Array) out.push(Buffer.from(value).toString('latin1'));
    else if (typeof value === 'string') out.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  for (const stores of bases.values()) for (const { rows } of stores.values()) rows.forEach(visit);
  return out.join('\n');
}
