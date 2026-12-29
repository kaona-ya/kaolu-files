// Names for the build and publishing scripts, from electron/brand.json (same source as the app).
import { createRequire } from 'node:module';

export const BRAND = createRequire(import.meta.url)('../electron/brand.json');
export const APP_NAME = BRAND.appName;
export const BRAND_NAME = BRAND.brandName;
/** The app's name in a published file: "<Brand><App>_<version>_<platform>". */
export const APP_FILE_NAME = APP_NAME.replace(/ /g, '');
