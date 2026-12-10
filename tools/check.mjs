// tools/check.mjs — проверка музея в headless Chrome через CDP.
// Запуск: node tools/check.mjs [url] [outDir]
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://127.0.0.1:8123/?still=1';
const OUT = process.argv[3] || '/tmp/bmm-shots';
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let id = 0;
async function main() {
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.includes('8123')) || null;
    } catch (e) { /* chrome ещё не поднялся */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('CDP target not found');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    }
  };
  const send = (method, params) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  await send('Runtime.enable');
  await send('Page.enable');
  // всегда перезагружаем страницу — иначе тест гоняет старый кэш скриптов
  await send('Page.reload', { ignoreCache: true });
  await sleep(1200);

  async function evalJs(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }

  for (let i = 0; i < 100; i++) {
    if (await evalJs('!!window.__ready').catch(() => false)) break;
    await sleep(200);
  }
  // ждём настоящие 3D-модели (GLB грузится асинхронно)
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__headcrab || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__crowbar || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__barnacle || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__freeman || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__zombie || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__nihilanth || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__vortigaunt || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  for (let i = 0; i < 60; i++) {
    const st = await evalJs('window.__tentacle || ""').catch(() => '');
    if (st === 'ok' || st === 'failed') break;
    await sleep(200);
  }
  await sleep(800);

  // голограмма включается только после действия зрителя: жмём клавишу,
  // иначе в кадре так и останется выключенный проектор. Дальше ждём её
  // включения — в headless кадры идут редко и сюжет ползёт медленно
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ShiftLeft', key: 'Shift', windowsVirtualKeyCode: 16 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ShiftLeft', key: 'Shift', windowsVirtualKeyCode: 16 });
  for (let i = 0; i < 300; i++) {
    const st = await evalJs(`(() => {
      if (!window.HOLO) return { on: 1, scale: 1, en: false, st: 'none' };
      const d = window.HOLO.debug();
      return { on: d.on, scale: d.scale, en: window.HOLO.enabled, st: d.state };
    })()`).catch(() => ({ on: 1, scale: 1, en: false, st: 'none' }));
    if (!st.en || st.st === 'fading' || st.st === 'off' ||
        (st.scale >= 1 && st.on >= 1.35)) break;
    await sleep(200);
  }

  const shots = [
    { name: '01_vestibule', go: [0, 9.2, 0] },
    { name: '01d_hologram', go: [0, 8.2, 0], wait: 900 },
    { name: '02_vestibule_desk', go: [3.0, 9.6, -34] },
    { name: '01b_vestibule_back', go: [0, 8.6, 180] },
    { name: '01c_vestibule_back_close', go: [0, 10.2, 180] },
    { name: '03_door1_closed', go: [2.4, 6.6, 20], wait: 300 },
    { name: '03b_door1_open', go: [0, 2.5, 0], wait: 1400 },
    { name: '03c_door1_open_side', go: [3.1, 2.3, 142], wait: 1400 },
    { name: '03d_door1_from_gallery', go: [3.0, -2.6, 210], wait: 1400 },
    { name: '04_gallery_center', go: [0, -6.4, 0] },
    { name: '04b_painting_close', go: [-5.2, -8.0, 90] },
    { name: '05_gallery_paintings', go: [-5.0, -3.8, 90] },
    { name: '06_gallery_right', go: [5.0, -7.0, -90] },
    { name: '07_blueprint', go: [4.2, -13.6, 0] },
    { name: '08_bio_entry', go: [0, -17.6, 0] },
    { name: '08b_door2_open', go: [0, -14.6, 0], wait: 1400 },
    { name: '09_bio_headcrab', go: [-1.85, -21.0, 90] },
    { name: '09b_bio_crab_close', go: [-2.55, -21.0, 90] },
    { name: '09c_bio_barnacle', go: [1.75, -18.2, -90], pitch: 5 },
    { name: '09d_bio_nihilant', go: [-1.9, -18.2, 90], pitch: 2 },
    { name: '10_bio_zombie', go: [-1.95, -24.25, 90], pitch: -2 },
    { name: '10_bio_jars', go: [2.1, -24.25, -90], pitch: -4 },
    { name: '10b_bio_vortigaunt', go: [-1.95, -27.55, 90], pitch: -1 },
    { name: '10c_bio_tentacle', go: [1.95, -27.55, -90], pitch: 3 },
    { name: '10d_bio_row4', go: [0, -25.6, 0] },
    { name: '11_res_lambda', go: [0, -32.6, 0] },
    { name: '11b_door3_open', go: [0, -29.4, 0], wait: 1600 },
    { name: '12_res_machine', go: [0, -33.0, 0] },
    { name: '13_res_machine_side', go: [-4.6, -34.2, -52] },
    { name: '14_look_back', go: [0, -19.0, 180] },
    { name: '15_heroes_entry', go: [0, -45.4, 0] },
    { name: '15b_heroes_left', go: [-1.6, -49.9, 90] },
    { name: '15b2_hero_portrait', go: [-5.0, -49.9, 90] },
    { name: '15c_heroes_right', go: [1.6, -49.9, -90] },
    { name: '15d_heroes_freeman', go: [0, -47.4, 0], pitch: -2 },
    { name: '15d2_heroes_endwall', go: [0, -53.4, 0] },
    { name: '15e_heroes_crowbar', go: [0, -52.7, 0] },
    { name: '16_gallery_lamp', go: [-4.6, -3.8, 90] }
  ];

  fs.mkdirSync(OUT, { recursive: true });
  const results = [];

  for (const s of shots) {
    await evalJs(`__go(${s.go[0]}, ${s.go[1]}, ${s.go[2]})`);
    if (s.pitch) await evalJs(`__look(${s.go[2]}, ${s.pitch})`);
    await sleep(s.wait || 480);
    const stats = await evalJs('__stats()');
    const dbg = await evalJs('__dbg()');
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT}/${s.name}.png`, Buffer.from(shot.data, 'base64'));
    results.push({ name: s.name, hall: dbg.hall, hovered: dbg.hovered, stats });
  }

  // карточка экспоната: подойти к Нихиланту вплотную и «нажать E»
  await evalJs('__go(-2.6, -18.2, 90)');
  await evalJs('__look(90, -6)');
  await sleep(600);
  const picked = await evalJs('__openNear()');
  await sleep(400);
  const cardShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${OUT}/15_card.png`, Buffer.from(cardShot.data, 'base64'));
  const cardOpen = await evalJs('__dbg().card');
  await evalJs('__closeCard()');

  // все ли экспонаты ловятся лучом из какой-нибудь разумной точки
  const probe = await evalJs(`(() => {
    const out = [];
    const exs = window.__exhibits();
    const offs = [[-2.2,0],[2.2,0],[0,2.2],[0,-2.2],[-1.8,1.8],[1.8,1.8],[-1.8,-1.8],[1.8,-1.8],
                  [-2.8,0],[2.8,0],[0,2.8],[0,-2.8],[-2.4,-2.4],[2.4,-2.4],[-2.4,2.4],[2.4,2.4]];
    for (const e of exs) {
      let ok = null;
      for (const o of offs) {
        const sx = e.x + o[0], sz = e.z + o[1];
        const dx = e.x - sx, dz = e.z - sz;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.8) continue;
        __go(sx, sz, 0);
        const yawDeg = Math.atan2(-dx, -dz) * 180 / Math.PI;
        const pitchDeg = Math.atan2(e.y - 1.80, dist) * 180 / Math.PI;
        window.__look(yawDeg, pitchDeg);
        if (window.__hoverTest() === e.title) { ok = { x: +sx.toFixed(2), z: +sz.toFixed(2), yaw: Math.round(yawDeg), dist: +dist.toFixed(2) }; break; }
      }
      out.push({ title: e.title, ok });
    }
    return out;
  })()`);

  // автоматическая дверь + проход сквозь неё
  await evalJs('__go(0, 2.6, 0)');
  await sleep(1700);
  const doorNear = await evalJs('__dbg().doors');
  await evalJs("window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}))");
  await sleep(2200);
  await evalJs("window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}))");
  await sleep(300);
  const walked = await evalJs('__dbg()');

  // проход из зала резонанса в галерею героев
  await evalJs('__go(0, -42.2, 0)');
  await sleep(1700);
  const doorHeroesNear = await evalJs('__dbg().doors');
  await evalJs("window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}))");
  await sleep(2400);
  await evalJs("window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}))");
  await sleep(300);
  const walkedHeroes = await evalJs('__dbg()');

  const out = {
    shots: results,
    card: { picked, open: cardOpen },
    probe,
    unreachable: probe.filter((p) => !p.ok).map((p) => p.title),
    door: { near: doorNear[0], after: walked.z, doors: walked.doors },
    doorHeroes: { near: doorHeroesNear[3], after: walkedHeroes.z, hall: walkedHeroes.hall },
    models: {
      headcrab: await evalJs('window.__headcrab || "none"'),
      crowbar: await evalJs('window.__crowbar || "none"'),
      crowbarBox: await evalJs('window.__crowbarBox || null'),
      barnacle: await evalJs('window.__barnacle || "none"'),
      barnacleBox: await evalJs('window.__barnacleBox || null'),
      freeman: await evalJs('window.__freeman || "none"'),
      freemanBox: await evalJs('window.__freemanBox || null'),
      zombie: await evalJs('window.__zombie || "none"'),
      zombieBox: await evalJs('window.__zombieBox || null'),
      nihilanth: await evalJs('window.__nihilanth || "none"'),
      nihilanthBox: await evalJs('window.__nihilanthBox || null'),
      vortigaunt: await evalJs('window.__vortigaunt || "none"'),
      vortigauntBox: await evalJs('window.__vortigauntBox || null'),
      tentacle: await evalJs('window.__tentacle || "none"'),
      tentacleBox: await evalJs('window.__tentacleBox || null')
    },
    errs: await evalJs('window.__errs')
  };
  fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  ws.close();
  process.exit(0);
}

main().catch((e) => { console.error('FAIL', e); process.exit(1); });
