// Addresses of the online services (KAONA_API, KAONA_UPDATE_FILES_URL, KAONA_SITE,
// KAONA_BUG_RELAY; see .env.example), read from
// electron/services.local.json, which the build writes from the local environment file
// (scripts/write-services-config.mjs). Outside the installed app, the environment comes first.
// Nothing has a default: a missing value switches the matching feature off.

const fs = require("node:fs");
const path = require("node:path");

const LOCAL_FILE = path.join(__dirname, "services.local.json");
const KEYS = ["KAONA_API", "KAONA_UPDATE_FILES_URL", "KAONA_SITE", "KAONA_BUG_RELAY"];

function readLocalFile(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

/** An https address (http only on this computer), without the final slash; "" when unusable. */
function cleanUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return "";
    if (u.username || u.password) return "";
    return raw.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function loadServices({ env = process.env, file = LOCAL_FILE, packaged = false } = {}) {
  const local = readLocalFile(file);
  const overrides = packaged ? {} : env;
  const pick = (key) => (overrides[key] !== undefined && overrides[key] !== "" ? overrides[key] : local[key]);
  const api = cleanUrl(pick("KAONA_API"));
  const updateFiles = cleanUrl(pick("KAONA_UPDATE_FILES_URL"));
  const site = cleanUrl(pick("KAONA_SITE"));
  return {
    api,
    // Installers and their .sig come from the server itself or from the address its answers give
    // them, and from nowhere else.
    updateSources: api ? [...new Set([api, updateFiles])].filter(Boolean) : [],
    site,
    // "host/path" of the sign-in approval page, shown to the user; "" without a site.
    approvePage: site ? `${site.replace(/^https?:\/\//i, "")}/id/approve` : "",
    downloadsUrl: site ? `${site}/downloads#kaona-files` : "",
    bugRelay: cleanUrl(pick("KAONA_BUG_RELAY")),
  };
}

module.exports = { loadServices, cleanUrl, KEYS, LOCAL_FILE };
