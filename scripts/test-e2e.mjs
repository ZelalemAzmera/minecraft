import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_TMP_ROOT } from './test-paths.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owned = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Every scenario gets its own headless Chrome on a fixed port and profile
// directory. Sharing one browser between concurrent runs corrupts both
// sessions (page navigations, clicks and inventory state collide), so a
// scenario never reuses a browser it did not launch itself.
// Reserved future scenarios: loop 9228, menu 9229, mobile 9230.
const CDP_PORTS = { survival: 9222, combat: 9223, save: 9224, nether: 9225, end: 9226, loop: 9228, menu: 9229, mobile: 9230, bed: 9231, doorladder: 9232, swim: 9233 };
const scenario = process.env.SCENARIO || 'e2e';
const cdpPort = Number(process.env.CDP_PORT || CDP_PORTS[scenario] || 9227);
process.env.CDP_PORT = String(cdpPort);
// Scratch dirs live on the repo drive by default (C: is chronically tight);
// TEST_TMP_ROOT overrides the location.
const userDataDir = path.join(TEST_TMP_ROOT, `chrome-minecraft-e2e-${scenario}-${cdpPort}`);
// CI and unusual setups can point elsewhere via CHROME_PATH.
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function available(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok; }
  catch { return false; }
}

async function waitFor(url, label, timeout = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await available(url)) return;
    await sleep(500);
  }
  throw new Error(`${label} did not become ready at ${url}`);
}

try {
  if (!(await available('http://localhost:3011/'))) {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', '3011', '--strictPort'], {
      cwd: root,
      stdio: 'ignore',
      windowsHide: true,
    });
    owned.push(child);
    await waitFor('http://localhost:3011/', 'Vite preview');
  }

  // The static preview server is stateless and safe to share, but the CDP
  // browser must be exclusive: fail loudly instead of hijacking someone
  // else's running playtest.
  if (await available(`http://localhost:${cdpPort}/json/list`)) {
    throw new Error(`CDP port ${cdpPort} is already in use by another playtest browser. Wait for it to finish or set CDP_PORT.`);
  }
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.rmSync(userDataDir, { recursive: true, force: true });
  if (!fs.existsSync(chromePath)) {
    throw new Error(`Chrome not found at ${chromePath}. Set CHROME_PATH to your Chrome executable.`);
  }
  const child = spawn(chromePath, [
    '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--disable-extensions', 'about:blank',
  ], { cwd: root, stdio: 'ignore', windowsHide: true });
  owned.push(child);
  await waitFor(`http://localhost:${cdpPort}/json/list`, 'Chrome CDP');

  await import('./playtest.mjs');
} finally {
  for (const child of owned.reverse()) {
    if (!child.killed) child.kill();
  }
  // Give Chrome a moment to exit before removing its profile directory.
  // Best-effort: on Windows Chrome may still hold profile files briefly, and
  // a cleanup failure must not change the scenario's exit code.
  await sleep(1500);
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 });
  } catch { /* profile cleanup is optional */ }
}