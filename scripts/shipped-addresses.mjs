// Checked before a release is sent: the service addresses this version ships
// (electron/services.local.json) must accept the files the public manifest lists today.
// Otherwise its users could never install the next version from the app.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadServices } = require('../electron/services.cjs');
const { isTrustedDownloadUrl } = require('../electron/update-checks.cjs');

/** Installer addresses of a published manifest that an app shipped with `sources` would refuse. */
export function refusedInstallers(manifest, sources) {
  const files = manifest && Array.isArray(manifest.files) ? manifest.files : [];
  return files
    .filter((file) => file && file.kind === 'installer')
    .map((file) => String(file.url || ''))
    .filter((url) => !isTrustedDownloadUrl(url, sources));
}

/** Throws when the shipped addresses would refuse the updates. An app never published (404) passes. */
export async function checkShippedAddresses(publicBase, app, { sources = loadServices({ env: {} }).updateSources, fetchFn = fetch } = {}) {
  const res = await fetchFn(`${publicBase}/v1/updates/${app}/latest.json`, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`Manifeste public illisible (${res.status}) : rien n'est envoyé.`);
  if (refusedInstallers(await res.json(), sources).length) {
    throw new Error("Cette version refuserait les mises à jour en ligne : vérifier KAONA_API et KAONA_UPDATE_FILES_URL (voir .env.example), puis refaire les paquets.");
  }
}
