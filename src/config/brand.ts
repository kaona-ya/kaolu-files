import brand from '../../electron/brand.json' with { type: 'json' };

/**
 * Names shown to the user: brand, suite, account and apps. One source for the window, the main
 * process, the scripts and the extension: electron/brand.json. Files that cannot read it (package.json,
 * Info.plist, strings.xml, the extension's messages…) are compared with it by tests/app-name.test.mjs.
 */
export const BRAND_NAME: string = brand.brandName;
/** The brand in a file name: `contract-<slug>.pdf`. */
export const BRAND_SLUG: string = brand.brandSlug;
export const APP_NAME: string = brand.appName;
export const APP_NAME_CAPS = APP_NAME.toUpperCase();
/** The app's own word, after the brand ("Files"). */
export const APP_WORD = APP_NAME.slice(BRAND_NAME.length + 1);
export const SUITE_NAME: string = brand.suiteName;
export const ACCOUNT_NAME: string = brand.accountName;
export const ACCOUNT_NAME_FR: string = brand.accountNameFr;
export const ACCOUNT_ID: string = brand.accountId;
/** The other apps of the suite, for cross-references. */
export const SUITE_APPS = brand.apps;
/** Names earlier versions of this app answer with. */
export const EARLIER_APP_NAMES: readonly string[] = brand.earlierAppNames;

const TOKENS: Record<string, string> = {
  appName: APP_NAME,
  appNameCaps: APP_NAME_CAPS,
  brandName: BRAND_NAME,
  brandNameCaps: BRAND_NAME.toUpperCase(),
  brandSlug: BRAND_SLUG,
  suiteName: SUITE_NAME,
};

/** The name behind a `{appName}`-like token of a text, or undefined. */
export const brandToken = (name: string): string | undefined => TOKENS[name];
