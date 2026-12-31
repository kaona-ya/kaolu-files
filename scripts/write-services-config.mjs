// Writes electron/services.local.json (ignored by git) from the local environment file, so the
// packaged desktop app knows the service addresses. Without any value the file is removed.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { KEYS } = createRequire(import.meta.url)("../electron/services.cjs");
const out = path.join(root, "electron", "services.local.json");

for (const name of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(path.join(root, name));
  } catch {
    /* file absent */
  }
}
const values = {};
for (const key of KEYS) if (process.env[key]) values[key] = process.env[key];

if (values.KAONA_API && !values.KAONA_UPDATE_FILES_URL) {
  console.error("services: KAONA_UPDATE_FILES_URL is missing, the app could refuse its own updates (see .env.example)");
  process.exit(1);
}
if (Object.keys(values).length) {
  fs.writeFileSync(out, JSON.stringify(values, null, 2) + "\n");
  console.log(`services: ${Object.keys(values).length} value(s) written`);
} else {
  fs.rmSync(out, { force: true });
  console.log("services: none configured, the online features stay off");
}
