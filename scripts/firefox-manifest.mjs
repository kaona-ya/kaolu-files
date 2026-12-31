// Firefox runs the background script as an event page, not as a service worker.
// Minimum version: 140 brings the built-in data consent (src/utils/dataConsent.ts).
// Nothing is collected by default. Each optional type is only sent after the user agrees:
// - technicalAndInteraction: platform and diagnostics joined to a bug report;
// - personallyIdentifyingInfo: the contact typed in a bug report;
// - websiteContent: the document handed to a program on the same computer (desktop app, local model).
export function firefoxManifest(manifest) {
  const { service_worker: script, ...background } = manifest.background;
  return {
    ...manifest,
    background: { ...background, scripts: [script] },
    browser_specific_settings: {
      gecko: {
        id: 'files@lucasmoreau.fr',
        strict_min_version: '140.0',
        data_collection_permissions: {
          required: ['none'],
          optional: ['technicalAndInteraction', 'personallyIdentifyingInfo', 'websiteContent'],
        },
      },
    },
  };
}
