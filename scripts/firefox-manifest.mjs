// Firefox runs the background script as an event page, not as a service worker.
// Minimum version: 127 grants `host_permissions` at install; the bundle also needs
// `AbortSignal.any` (124), `Promise.withResolvers` (121), `storage.session` (115) and
// `declarativeNetRequest` (113).
export function firefoxManifest(manifest) {
  const { service_worker: script, ...background } = manifest.background;
  return {
    ...manifest,
    background: { ...background, scripts: [script] },
    browser_specific_settings: {
      gecko: { id: 'files@lucasmoreau.fr', strict_min_version: '127.0' },
    },
  };
}
