import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owned = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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

  if (!(await available('http://localhost:9222/json/list'))) {
    const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    const child = spawn(chrome, [
      '--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--remote-debugging-port=9222',
      '--user-data-dir=C:/Users/zelal/AppData/Local/Temp/opencode/chrome-minecraft-e2e',
      '--no-first-run', '--disable-extensions', 'about:blank',
    ], { cwd: root, stdio: 'ignore', windowsHide: true });
    owned.push(child);
    await waitFor('http://localhost:9222/json/list', 'Chrome CDP');
  }

  await import('./playtest.mjs');
} finally {
  for (const child of owned.reverse()) {
    if (!child.killed) child.kill();
  }
}
