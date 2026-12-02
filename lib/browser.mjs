// Finds a Chrome / Edge / Chromium already on this computer, or downloads a private headless one into the skill folder.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { ROOT } from "./paths.mjs";

// Flags: GPU drawing, and never touch the system keychain / password store (no macOS keychain popup).
export const CHROME_FLAGS = ["--no-first-run", "--no-default-browser-check", "--use-mock-keychain", "--password-store=basic",
  "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows", "--mute-audio", "--hide-scrollbars"];

function candidates() {
  const p = process.platform;
  if (p === "darwin") return [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    path.join(os.homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome")];
  if (p === "win32") {
    const pf = [process.env["PROGRAMFILES"], process.env["PROGRAMFILES(X86)"], process.env["LOCALAPPDATA"]].filter(Boolean);
    const rel = ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"];
    return pf.flatMap((b) => rel.map((r) => path.join(b, r)));
  }
  return ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge", "/snap/bin/chromium"];
}

const LOCAL = path.join(ROOT, ".browser");

export async function findBrowser({ download = false, log = console.log } = {}) {
  if (process.env.TOWN_BROWSER && fs.existsSync(process.env.TOWN_BROWSER)) return process.env.TOWN_BROWSER;
  for (const c of candidates()) if (fs.existsSync(c)) return c;
  // a private copy downloaded earlier
  if (fs.existsSync(LOCAL)) {
    const found = walk(LOCAL).find((f) => /(chrome-headless-shell|chrome)(\.exe)?$/.test(path.basename(f)) && isExec(f));
    if (found) return found;
  }
  if (!download) return null;
  log("No Chrome or Edge found: downloading a private headless Chrome into the skill folder (one time, ~100 MB)...");
  const b = await import("@puppeteer/browsers");
  const platform = b.detectBrowserPlatform();
  const buildId = await b.resolveBuildId(b.Browser.CHROMEHEADLESSSHELL, platform, "stable");
  const inst = await b.install({ browser: b.Browser.CHROMEHEADLESSSHELL, buildId, cacheDir: LOCAL });
  return inst.executablePath;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.endsWith(".app") || true) walk(f, out); } else out.push(f);
  }
  return out;
}
function isExec(f) { try { fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } }
