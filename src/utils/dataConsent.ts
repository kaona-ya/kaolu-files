// Firefox's built-in data consent. Elsewhere (desktop, mobile, Chromium) there is nothing to ask:
// every function answers yes. The types are declared as optional in scripts/firefox-manifest.mjs.

export type DataType = 'technicalAndInteraction' | 'personallyIdentifyingInfo' | 'websiteContent';

interface DataPermissions {
  data_collection: DataType[];
}

interface FirefoxPermissions {
  contains(asked: DataPermissions): Promise<boolean>;
  request(asked: DataPermissions): Promise<boolean>;
}

function firefoxPermissions(): FirefoxPermissions | null {
  if (typeof window === 'undefined' || window.location?.protocol !== 'moz-extension:') return null;
  const api = (globalThis as unknown as { browser?: { permissions?: FirefoxPermissions } }).browser?.permissions;
  // Without the interface nothing can be granted, so nothing is sent.
  return api ?? { contains: async () => false, request: async () => false };
}

/** Whether this type of data may leave the extension. */
export async function mayShare(type: DataType): Promise<boolean> {
  const permissions = firefoxPermissions();
  if (!permissions) return true;
  return permissions.contains({ data_collection: [type] }).catch(() => false);
}

/** Asks for the user's agreement. Call it first in a click handler: Firefox refuses it after an `await`. */
export function askToShare(type: DataType): Promise<boolean> {
  const permissions = firefoxPermissions();
  if (!permissions) return Promise.resolve(true);
  return permissions.request({ data_collection: [type] }).catch(() => false);
}
