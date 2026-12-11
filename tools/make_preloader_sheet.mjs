#!/usr/bin/env node
// tools/make_preloader_sheet.mjs — собирает спрайт-лист вращения значка
// для прелоадера из assets/models/preloader.glb.
//
//   node tools/make_preloader_sheet.mjs
//
// Открывает tools/_sheet.html в headless Chrome, рендерит 120 кадров,
// сжимает их до пиксельной сетки 15×15 и сохраняет
// assets/preloader/icon-sheet.png (3600×30, кадр 30×30 в 2× растяжке).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 9470;
const OUT = path.join(ROOT, 'assets', 'preloader', 'icon-sheet.png');
const PREVIEW = '/tmp/preloader-sheet-preview.png';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROFILE = '/tmp/bmm-sheet-profile';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', '--use-angle=metal', `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`, '--window-size=700,700', 'about:blank'
  ], { stdio: 'ignore', detached: true });

  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page') || null;
    } catch (e) { /* chrome ещё поднимается */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('CDP target not found');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let id = 0;
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
  };
  const send = (method, params) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 700, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(150);
  await send('Page.navigate', { url: `http://127.0.0.1:8123/tools/_sheet.html?t=${Date.now()}` });

  for (let i = 0; i < 1200; i++) {
    if (await ev('!!window.__ready')) break;
    await sleep(50);
  }
  const err = await ev('window.__err || null');
  if (err) throw new Error(err);
  const sheet = await ev('window.__sheet');
  const preview = await ev('window.__preview');
  if (typeof sheet !== 'string' || !sheet.startsWith('data:image/png;base64,')) {
    throw new Error('sheet not rendered: ' + String(sheet).slice(0, 120));
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, Buffer.from(sheet.split(',')[1], 'base64'));
  fs.writeFileSync(PREVIEW, Buffer.from(preview.split(',')[1], 'base64'));
  console.log(`saved ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(1)} KB)`);
  console.log(`preview ${PREVIEW}`);

  ws.close();
  try { process.kill(-chrome.pid); } catch (e) { /* ignore */ }
  await sleep(600);
  try { fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { /* chrome ещё пишет */ }
}

main().catch((e) => { console.error(e); process.exit(1); });
