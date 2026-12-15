/* ------------------------------------------------------------------
   hologram.js — проекционная голограмма в центре вестибюля.

   Из пола поднимается столб света, над ним разворачивается кадр
   с роликом (assets/media/hologram.mp4, вшит в src/hologram_data.js).
   Картинка живёт как проекция: изогнута линзой, тонирована в цвет
   проектора, собрана из строк развёртки, с хроматическим расщеплением,
   редкими срывами строк, прокрутом кадра, кромкой и уголками-засечками.
   Кадр чуть поворачивается вслед за зрителем; вокруг горит мягкое гало,
   на полу — каустика, у пола крутятся диски развёртки, в столбе плавают
   пылинки; при включении по полу расходится ударная волна.

   Пока зритель ничего не сделал, проектор выключен: ни столба, ни кадра.
   Первое действие (клавиша, клик, тап, движение мыши, колесо) запускает
   отсчёт HOLO.delay секунд (по умолчанию 2; ?holo=5 — дольше, ?holo=off —
   совсем без голограммы), включение длится BOOT_DUR, а после последнего
   слова ролика проектор гаснет за END_DUR.

   Вызовы:  HOLO.build(group, x, z)  — собрать проектор в точке (x, z);
            HOLO.update(elapsed, dt) — кадр.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  const HOLO = (window.HOLO = {});

  const PANEL = 2.16;          // сторона кадра, м (ролик квадратный)
  const PANEL_Y = 1.72;        // высота центра кадра
  const PANEL_Y0 = 0.32;       // откуда кадр всплывает при включении
  const BEND = 0.085;          // насколько кадр выгнут к зрителю, м
  // низ кадра уже верха: боковые кромки идут по световому конусу и не торчат
  // за его «треугольник» (0.75 — низ ровно по ширине конуса на этой высоте)
  const TAPER = 0.75;
  const BEAM_H = 3.10;         // высота светового столба
  const BOOT_DUR = 1.40;       // сколько длится включение
  const END_DUR = 1.30;        // сколько гаснет проектор после последнего слова
  const TINT = 0x93f0d4;       // цвет проектора: холодная бирюза, как у экранов музея
  const SPECKS = 64;           // пылинки в столбе света

  // ?holo=<сек> — сдвинуть включение, ?holo=off — не показывать вовсе
  const P = new URLSearchParams(location.search);
  let delay = 2.0;
  let enabled = true;
  if (P.get('holo') !== null) {
    const q = P.get('holo');
    if (q === 'off' || q === 'none') enabled = false;
    else {
      const v = parseFloat(q);
      if (isFinite(v) && v >= 0) delay = v;
    }
  }
  const hold = delay;          // пауза перед включением, как задана в ?holo=
  HOLO.delay = delay;
  HOLO.enabled = enabled;

  /* --------------------- вспомогательные текстуры --------------------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }

  // мягкое круглое свечение
  const glowTex = canvasTex(128, 128, function (g, w, h) {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.30, 'rgba(255,255,255,0.45)');
    gr.addColorStop(0.66, 'rgba(255,255,255,0.11)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });

  // диски развёртки: пунктирные кольца, которые медленно вращаются у пола
  const ringTex = canvasTex(256, 256, function (g, w, h) {
    const cx = w / 2, cy = h / 2, R = w * 0.5 - 6;
    function ring(r, n, frac, lw, a) {
      g.strokeStyle = 'rgba(255,255,255,' + a + ')';
      g.lineWidth = lw;
      const step = Math.PI * 2 / n;
      for (let i = 0; i < n; i++) {
        const a0 = i * step;
        g.beginPath(); g.arc(cx, cy, r, a0, a0 + step * frac); g.stroke();
      }
    }
    ring(R * 0.98, 8, 0.52, 3.0, 0.50);
    ring(R * 0.79, 20, 0.34, 2.4, 0.78);
    ring(R * 0.57, 6, 0.68, 4.0, 0.90);
    ring(R * 0.36, 32, 0.18, 2.0, 0.55);
    g.strokeStyle = 'rgba(255,255,255,0.30)'; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.stroke();
  });

  // тумба-проектор: тёмный металл, канавки, винты, линза
  const plateTex = canvasTex(256, 256, function (g, w, h) {
    const cx = w / 2, cy = h / 2, R = w * 0.5 - 2;
    const gr = g.createRadialGradient(cx, cy - 22, 8, cx, cy, R);
    gr.addColorStop(0, '#2c3431');
    gr.addColorStop(0.55, '#1a201e');
    gr.addColorStop(1, '#0c100f');
    g.fillStyle = gr;
    g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.fill();
    // фрезерованные канавки
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 2;
    [0.90, 0.78, 0.62, 0.46, 0.28].forEach(function (k) {
      g.beginPath(); g.arc(cx, cy, R * k, 0, 6.2832); g.stroke();
    });
    g.strokeStyle = 'rgba(158,176,168,0.15)'; g.lineWidth = 1;
    [0.905, 0.785, 0.625].forEach(function (k) {
      g.beginPath(); g.arc(cx, cy, R * k + 1, 0, 6.2832); g.stroke();
    });
    // винты по кругу
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      const rx = cx + Math.cos(a) * R * 0.845, ry = cy + Math.sin(a) * R * 0.845;
      g.fillStyle = 'rgba(126,138,130,0.55)';
      g.beginPath(); g.arc(rx, ry, 3.2, 0, 6.2832); g.fill();
      g.fillStyle = 'rgba(24,30,28,0.85)';
      g.fillRect(rx - 2.2, ry - 0.7, 4.4, 1.4);
    }
    // латунный обод
    g.strokeStyle = 'rgba(178,146,76,0.50)'; g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, R * 0.985, 0, 6.2832); g.stroke();
    // линза
    const lg = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.20);
    lg.addColorStop(0, 'rgba(226,255,244,0.95)');
    lg.addColorStop(0.35, 'rgba(122,240,206,0.55)');
    lg.addColorStop(1, 'rgba(56,148,128,0)');
    g.fillStyle = lg;
    g.beginPath(); g.arc(cx, cy, R * 0.22, 0, 6.2832); g.fill();
    // пыль и потёртости
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(0,0,0,' + (0.05 + Math.random() * 0.22).toFixed(3) + ')';
      const sz = 1 + Math.random() * 2;
      g.fillRect(Math.random() * w, Math.random() * h, sz, sz);
    }
  });

  /* ------------------------------ шейдеры ------------------------------ */
  // кадр выгнут линзой: по краям уходит назад, в середине ближе к зрителю
  const PANEL_VERT = [
    'varying vec2 vUv;',
    'varying vec3 vN;',
    'varying vec3 vV;',
    'uniform float uBend;',
    'uniform float uTaper;',
    'void main() {',
    '  vUv = uv;',
    '  vec3 p = position;',
    // кадр — трапеция: низ по ширине конуса, верх — полная ширина
    '  p.x *= mix(uTaper, 1.0, uv.y);',
    '  float tx = 2.0 * uv.x - 1.0;',
    '  float ty = 2.0 * uv.y - 1.0;',
    '  p.z += (1.0 - tx * tx) * uBend + (1.0 - ty * ty) * uBend * 0.45;',
    '  vec3 n = normalize(vec3(-4.0 * tx * uBend / ' + PANEL.toFixed(2) + ',',
    '    -1.8 * ty * uBend / ' + PANEL.toFixed(2) + ', 1.0));',
    '  vN = normalize(normalMatrix * n);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  vV = -mv.xyz;',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n');

  const PANEL_FRAG = [
    'precision mediump float;',
    'uniform sampler2D uMap;',
    'uniform float uTime;',
    'uniform float uOn;        // общая яркость',
    'uniform float uBuild;     // сборка снизу вверх, 0..1',
    'uniform float uGlitch;    // сила срывов строк',
    'uniform float uRoll;      // прокрут кадра по вертикали, 0..1',
    'uniform float uOut;       // гашение: 1 — живой, 0 — погас',
    'uniform float uCollapse;  // сжатие в строку при выключении',
    'uniform vec3 uTint;',
    'varying vec2 vUv;',
    'varying vec3 vN;',
    'varying vec3 vV;',
    'float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'void main() {',
    '  float t = uTime;',
    '  vec2 uv = vUv;',
    // редкий прокрут, как у видеокассеты: кадр уезжает вверх и возвращается
    '  uv.y = fract(uv.y + uRoll);',
    // срывы строк: короткие вспышки в разных местах, строки уезжают вбок
    '  float band = floor(uv.y * 96.0);',
    '  float shake = uGlitch * 0.030;',
    '  uv.x += (h21(vec2(band, floor(t * 26.0))) - 0.5) * shake *',
    '    (0.25 + 0.75 * h21(vec2(band, 3.1)));',
    // рваные блоки: отдельные полосы дёргаются целиком
    '  float blockRow = floor(uv.y * 34.0);',
    '  if (h21(vec2(blockRow, floor(t * 6.0))) > 0.965) uv.x += 0.055 * uGlitch;',
    '  uv = clamp(uv, 0.002, 0.998);',
    // хроматическое расщепление, сильнее к краям кадра
    '  float ex2 = abs(uv.x - 0.5) * 2.0;',
    '  float ca = 0.0009 + ex2 * ex2 * 0.0035 + uGlitch * 0.007 + (1.0 - uBuild) * 0.010;',
    '  vec3 c;',
    '  c.r = texture2D(uMap, uv + vec2(ca, ca * 0.15)).r;',
    '  c.g = texture2D(uMap, uv).g;',
    '  c.b = texture2D(uMap, uv - vec2(ca, ca * 0.15)).b;',
    // ролик тёмный: поднимаем середину и тонируем под проектор
    '  c = pow(max(c, 0.0), vec3(0.74)) * 1.34;',
    '  float lum = dot(c, vec3(0.299, 0.587, 0.114));',
    '  vec3 col = mix(vec3(lum), c * 0.95, 0.30) * uTint;',
    '  col = mix(col, vec3(0.86, 1.0, 0.97) * lum, 0.18);',
    // строки развёртки: мелкие и крупные
    '  col *= 0.64 + 0.36 * sin(vUv.y * 214.0 - t * 2.1);',
    '  col *= 0.92 + 0.08 * sin(vUv.y * 27.0 + t * 0.7);',
    // низкочастотная интерференция
    '  col += uTint * 0.045 * smoothstep(0.30, 0.95, sin(vUv.y * 3.1 - t * 0.75));',
    // бегущая полоса развёртки
    '  col += uTint * (1.0 - smoothstep(0.0, 0.085, abs(fract(t * 0.13) - vUv.y))) * 0.17;',
    // зерно
    '  col += (h21(uv * vec2(760.0, 430.0) + t) - 0.5) * 0.045;',
    // растворение краёв, сверху сильнее
    '  float ex = smoothstep(0.0, 0.035, vUv.x) * (1.0 - smoothstep(0.965, 1.0, vUv.x));',
    '  float ey = smoothstep(0.0, 0.026, vUv.y) * (1.0 - smoothstep(0.845, 1.0, vUv.y));',
    // сборка: кадр набирается снизу вверх, по кромке бежит яркая строка
    '  float built = 1.0 - smoothstep(uBuild - 0.014, uBuild + 0.004, vUv.y);',
    '  col *= built;',
    '  col += uTint * (1.0 - smoothstep(0.0, 0.020, abs(vUv.y - uBuild))) * 0.9 *',
    '    step(uBuild, 0.999);',
    // гашение: всё стягивается в яркую строку по центру
    '  col += uTint * (1.0 - smoothstep(0.0, 0.02, abs(vUv.y - 0.5))) * uCollapse * 2.6;',
    '  col *= uOut;',
    '  float mask = ex * ey * uOn;',
    '  col *= mask * (0.93 + 0.07 * sin(t * 43.0 + vUv.y * 120.0));',
    // едва заметная дымка по всему кадру: там, где ролик совсем чёрный,
    // остаётся слабая рябь, и проекция читается прямоугольником
    '  col += uTint * mask * 0.045 * (0.55 + 0.45 * sin(vUv.y * 148.0 - t * 1.6));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  // Столб света — не конус и не цилиндр: билборд, который всегда смотрит
  // на зрителя, а плотность плавно сходит на нет к краям и к верху.
  // Силуэта у такой дымки нет вообще — только свет в воздухе.
  const BEAM_VERT = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');

  const BEAM_FRAG = [
    'precision mediump float;',
    'uniform float uTime;',
    'uniform float uOn;',
    'uniform vec3 uTint;',
    'varying vec2 vUv;',
    'float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }',
    'void main() {',
    '  float y = vUv.y;',
    '  vec2 p = vUv * 2.0 - 1.0;',
    // плотность ровная по всей ширине, к краю сходит на нет коротким
    // мягким сходом — поэтому видна дымка, а не кромка конуса
    '  float ax = abs(p.x);',
    '  float body = 1.0 - smoothstep(0.86, 1.0, ax);',
    // вверх дымка истончается, внизу её срезает крышка проектора
    '  body *= smoothstep(0.0, 0.11, y);',
    '  body *= 1.0 - 0.35 * y;',
    '  float a = 0.055 * body;',
    // волокна света: медленно извиваются вдоль столба
    '  float ang = vUv.x * 6.28318;',
    '  float streak = 0.5 + 0.5 * sin(ang * 9.0 + sin(y * 7.0 + uTime * 0.9) * 2.0);',
    '  a *= 0.76 + 0.24 * streak;',
    // бегущие вверх полосы
    '  a *= 0.84 + 0.16 * sin(y * 22.0 - uTime * 2.6);',
    '  float band = fract(y * 2.2 - uTime * 0.16);',
    '  a += (1.0 - smoothstep(0.0, 0.30, abs(band - 0.5))) * 0.022 * body;',
    // крупная неоднородность, чтобы дымка не была «пластиком»
    '  a *= 0.86 + 0.14 * h11(floor(y * 14.0) + floor(uTime * 0.9));',
    '  a *= uOn;',
    '  gl_FragColor = vec4(uTint * a, 1.0);',
    '}'
  ].join('\n');

  // пятно на полу: каустика и спицы, медленно вращающиеся вокруг тумбы
  const POOL_FRAG = [
    'precision mediump float;',
    'uniform float uTime;',
    'uniform float uOn;',
    'uniform vec3 uTint;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float r = length(p);',
    '  if (r > 1.0) discard;',
    '  float base = pow(1.0 - smoothstep(0.02, 1.0, r), 2.2);',
    '  float w1 = 0.5 + 0.5 * sin(r * 26.0 - uTime * 1.9);',
    '  float w2 = 0.5 + 0.5 * sin(r * 11.0 + uTime * 0.9);',
    '  float ang = atan(p.y, p.x);',
    '  float spokes = 0.5 + 0.5 * sin(ang * 20.0 + uTime * 0.25);',
    '  float a = base * (0.50 + 0.32 * w1 * w2 + 0.18 * spokes * w2);',
    '  a *= uOn;',
    '  gl_FragColor = vec4(uTint * a, 1.0);',
    '}'
  ].join('\n');

  const FLAT_VERT = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');

  // ударная волна по полу в момент включения
  const WAVE_FRAG = [
    'precision mediump float;',
    'uniform float uR;',
    'uniform float uOn;',
    'uniform vec3 uTint;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float r = length(p);',
    '  float ring = 1.0 - smoothstep(0.0, 0.075, abs(r - uR));',
    '  float a = ring * smoothstep(0.0, 0.12, uR) * (1.0 - smoothstep(0.55, 1.0, uR)) * uOn;',
    '  a += pow(1.0 - smoothstep(0.0, 1.0, r), 3.0) *',
    '    (1.0 - smoothstep(0.0, 0.40, uR)) * 0.45 * uOn;',
    '  gl_FragColor = vec4(uTint * a, 1.0);',
    '}'
  ].join('\n');

  /* ------------------------------ сборка ------------------------------ */
  let built = false;
  let root = null;
  let video = null;
  let videoTex = null;
  let videoFailed = false;
  let videoStarted = false;
  let audioPending = false;     // ждём первого действия зрителя
  let triggered = false;        // зритель что-то сделал — только тогда проектор оживает
  let unlocked = false;         // зритель что-то сделал — ролик разрешён
  let lastInput = '';           // что именно сделал (для отладки)
  let realGesture = false;      // был настоящий жест: клик, тап или клавиша
  let pointerSeen = false;      // уже знаем, где стоял курсор
  let pointerX = 0, pointerY = 0;
  let armedAt = -1;             // момент, когда ролик готов ждать действия
  let ending = false;           // ролик проговорил, проектор гаснет
  let endAt = 0;                // время сюжета, когда это случилось
  let poweredOff = false;       // погас совсем
  let lastTime = 0;             // последнее время сюжета (для события ended)
  let hum = null;               // гул проектора
  let humDown = false;          // гул уже погашен
  let beamB = -2;               // высота столба в прошлом кадре: был ли проектор на виду
  let turn = 0;                 // поворот кадра вслед за зрителем

  const U = {
    panel: null, beam: null,
    beamMesh: null, panelMesh: null, face: null,
    halo: null, haloMat: null,
    rings: [], ringMats: [], pool: null, poolMat: null,
    wave: null, waveMat: null,
    lens: null, lensMat: null, specks: null, specksMat: null,
    specBase: null, specSpeed: null, specPhase: null
  };

  function noRaycast(o) { o.raycast = function () {}; }

  // проектор выключается: кадр сжимается в строку и растворяется,
  // столб света оседает, диски и пятно на полу гаснут
  function beginShutdown(quiet) {
    if (ending || poweredOff) return;
    ending = true;
    endAt = lastTime;
    // гасим вручную (E) — голос обрывается сразу, а не тянется сквозь затухание
    if (video && !video.paused) {
      video.muted = true;
      try { video.pause(); } catch (e) { /* ignore */ }
    }
    // свип гашения — только при штатном конце ролика и только если проектор
    // был на виду. Ручное E гасит с обычным щелчком (его даёт main.js), а
    // E по ещё не поднявшемуся столбу — вообще молча.
    if (!quiet && beamB >= 0) powerDownSnd();
  }

  /* --------------------------- звук проектора --------------------------- */
  function humStart() {
    if (hum || humDown || poweredOff) return;
    const snd = window.__snd;
    if (!snd || !snd.ctx || !snd.master) return;
    // звук ещё не разрешён — не копим гул в приостановленном контексте:
    // он бы ударил разом в момент первого нажатия
    if (snd.ctx.state !== 'running') return;
    try {
      const ctx = snd.ctx;
      const bus = ctx.createGain();
      bus.gain.value = 0.0001;
      bus.connect(snd.master);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      lp.Q.value = 0.6;
      lp.connect(bus);

      // низкий гул трансформатора
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 58;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 87.5;
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(lp); o2.connect(g2).connect(lp);

      // шелест воздуха и разряда
      const src = ctx.createBufferSource();
      src.buffer = snd.noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 1500; bp.Q.value = 0.9;
      const ng = ctx.createGain(); ng.gain.value = 0.5;
      src.connect(bp).connect(ng).connect(lp);

      o1.start(); o2.start(); src.start();
      bus.gain.exponentialRampToValueAtTime(0.030, ctx.currentTime + 1.8);
      hum = { bus: bus, o1: o1, o2: o2, src: src };
    } catch (e) { hum = null; }
  }

  function humStop() {
    humDown = true;
    if (!hum) return;
    const snd = window.__snd;
    const ctx = snd && snd.ctx;
    const h = hum;
    hum = null;
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime;
      h.bus.gain.cancelScheduledValues(t0);
      h.bus.gain.setValueAtTime(Math.max(h.bus.gain.value, 0.0002), t0);
      h.bus.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
      h.o1.stop(t0 + 1.1); h.o2.stop(t0 + 1.1); h.src.stop(t0 + 1.1);
    } catch (e) { /* ignore */ }
  }

  // щелчок реле и нисходящий тон при выключении
  function powerDownSnd() {
    const snd = window.__snd;
    if (!snd || !snd.ctx || !snd.master || snd.muted) return;
    try {
      const ctx = snd.ctx, t0 = ctx.currentTime + 0.02;
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(560, t0);
      o.frequency.exponentialRampToValueAtTime(54, t0 + 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.050, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
      o.connect(g).connect(snd.master);
      o.start(t0); o.stop(t0 + 1.1);

      const src = ctx.createBufferSource(); src.buffer = snd.noise;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.055, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.10);
      src.connect(hp).connect(ng).connect(snd.master);
      src.start(t0); src.stop(t0 + 0.12);
    } catch (e) { /* ignore */ }
  }

  HOLO.build = function (parent, x, z) {
    if (built || !enabled) return HOLO;
    built = true;

    root = new THREE.Group();
    root.name = 'holo';
    root.position.set(x || 0, 0, z || 0);
    parent.add(root);

    const tint = new THREE.Color(TINT);

    /* ---- тумба: тёмный цилиндр и крышка с гравировкой ---- */
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.66, 0.055, 40, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x121715, fog: false })
    );
    base.position.y = 0.0275;
    noRaycast(base);
    root.add(base);

    const cap = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 40),
      new THREE.MeshBasicMaterial({ map: plateTex, fog: false })
    );
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = 0.0565;
    noRaycast(cap);
    root.add(cap);

    /* ---- свет на полу: каустика вокруг тумбы ---- */
    U.poolMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOn: { value: 0 },
        uTint: { value: tint.clone() }
      },
      vertexShader: FLAT_VERT,
      fragmentShader: POOL_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    U.pool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), U.poolMat);
    U.pool.rotation.x = -Math.PI / 2;
    U.pool.position.y = 0.012;
    U.pool.renderOrder = 2;
    noRaycast(U.pool);
    root.add(U.pool);

    /* ---- ударная волна при включении ---- */
    U.waveMat = new THREE.ShaderMaterial({
      uniforms: {
        uR: { value: 0 },
        uOn: { value: 0 },
        uTint: { value: tint.clone() }
      },
      vertexShader: FLAT_VERT,
      fragmentShader: WAVE_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    U.wave = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), U.waveMat);
    U.wave.rotation.x = -Math.PI / 2;
    U.wave.position.y = 0.016;
    U.wave.renderOrder = 3;
    noRaycast(U.wave);
    root.add(U.wave);

    /* ---- вращающиеся диски развёртки ---- */
    function ringDisc(size, y, op) {
      const m = new THREE.MeshBasicMaterial({
        map: ringTex, color: TINT, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
      mesh.rotation.x = -Math.PI / 2;
      const grp = new THREE.Group();
      grp.position.y = y;
      grp.add(mesh);
      grp.userData.baseOpacity = op;
      grp.renderOrder = 2;
      noRaycast(mesh);
      root.add(grp);
      U.rings.push(grp);
      U.ringMats.push(m);
      return grp;
    }
    ringDisc(1.74, 0.062, 0.55);
    ringDisc(1.26, 0.082, 0.40);

    /* ---- линза проектора ---- */
    U.lensMat = new THREE.MeshBasicMaterial({
      map: glowTex, color: 0xdffff4, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    U.lens = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), U.lensMat);
    U.lens.rotation.x = -Math.PI / 2;
    U.lens.position.y = 0.066;
    U.lens.renderOrder = 3;
    noRaycast(U.lens);
    root.add(U.lens);

    /* ---- столб света ---- */
    U.beam = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOn: { value: 0 },
        uTint: { value: tint.clone() }
      },
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    U.beamMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, BEAM_H), U.beam);
    // дымка стоит за кадром, чтобы не выбеливать саму картинку
    U.beamMesh.position.z = -0.35;
    U.beamMesh.position.y = 0.05 + BEAM_H / 2;
    U.beamMesh.renderOrder = 2;
    noRaycast(U.beamMesh);
    root.add(U.beamMesh);

    /* ---- кадр с роликом: играет со звуком один раз ---- */
    video = document.createElement('video');
    video.muted = false;          // ролик должен говорить
    video.loop = false;           // проговорил — и всё, проектор гаснет
    video.volume = 0.95;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disablepictureinpicture', '');
    // ролик вшит в src/hologram_data.js: data-URL не «пачкает» WebGL-текстуру,
    // поэтому проекция работает и при открытии музея прямо с диска
    video.src = window.HOLO_VIDEO || 'assets/media/hologram.mp4';
    video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;' +
      'opacity:0;pointer-events:none;z-index:-1;';
    document.body.appendChild(video);
    video.addEventListener('error', function () { videoFailed = true; });
    // страховка: что бы ролик ни попыталось запустить, до касания он стоит
    video.addEventListener('play', function () {
      if (unlocked) return;
      video.pause();
      try { video.currentTime = 0; } catch (e) { /* ignore */ }
      audioPending = true;
    });
    // последнее слово сказано — голограмма гаснет и исчезает.
    // Если звук так и не пустили, ролик не заканчивается: он крутится молча
    // и ждёт первого нажатия, а потом идёт заново, уже с голосом.
    video.addEventListener('ended', function () {
      if (audioPending) {
        try { video.currentTime = 0; } catch (e) { /* ignore */ }
        tryPlay();
        return;
      }
      beginShutdown();
    });

    videoTex = new THREE.VideoTexture(video);
    videoTex.magFilter = THREE.LinearFilter;
    videoTex.minFilter = THREE.LinearMipmapLinearFilter;
    videoTex.generateMipmaps = true;
    videoTex.wrapS = videoTex.wrapT = THREE.ClampToEdgeWrapping;

    // кадр и гало живут в общей группе, чтобы поворачиваться к зрителю
    U.face = new THREE.Group();
    U.face.position.y = 0;
    root.add(U.face);

    U.haloMat = new THREE.MeshBasicMaterial({
      map: glowTex, color: TINT, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    U.halo = new THREE.Mesh(new THREE.PlaneGeometry(PANEL * 1.45, PANEL * 1.45), U.haloMat);
    U.halo.position.set(0, PANEL_Y, -0.03);
    U.halo.renderOrder = 3;
    noRaycast(U.halo);
    U.face.add(U.halo);

    U.panel = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: videoTex },
        uTime: { value: 0 },
        uOn: { value: 0 },
        uBuild: { value: 0 },
        uGlitch: { value: 0 },
        uRoll: { value: 0 },
        uOut: { value: 1 },
        uCollapse: { value: 0 },
        uBend: { value: BEND },
        uTaper: { value: TAPER },
        uTint: { value: tint.clone() }
      },
      vertexShader: PANEL_VERT,
      fragmentShader: PANEL_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    U.panelMesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL, PANEL, 32, 32), U.panel);
    U.panelMesh.position.y = PANEL_Y;
    U.panelMesh.renderOrder = 4;
    noRaycast(U.panelMesh);
    U.face.add(U.panelMesh);

    /* ---- пылинки в столбе ---- */
    const pos = new Float32Array(SPECKS * 3);
    U.specBase = new Float32Array(SPECKS * 3);
    U.specSpeed = new Float32Array(SPECKS);
    U.specPhase = new Float32Array(SPECKS);
    for (let i = 0; i < SPECKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 1.10;
      const xx = Math.cos(a) * r, zz = Math.sin(a) * r;
      const yy = 0.10 + Math.random() * BEAM_H;
      pos[i * 3] = xx; pos[i * 3 + 1] = yy; pos[i * 3 + 2] = zz;
      U.specBase[i * 3] = xx; U.specBase[i * 3 + 1] = yy; U.specBase[i * 3 + 2] = zz;
      U.specSpeed[i] = 0.03 + Math.random() * 0.10;
      U.specPhase[i] = Math.random() * Math.PI * 2;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    U.specksMat = new THREE.PointsMaterial({
      map: glowTex, color: 0xd8fff2, size: 0.055, sizeAttenuation: true,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, fog: false
    });
    U.specks = new THREE.Points(sg, U.specksMat);
    U.specks.frustumCulled = false;
    U.specks.renderOrder = 3;
    noRaycast(U.specks);
    root.add(U.specks);

    /* ---- запуск ролика и озвучка ---- */
    // Сразу со звуком ролик может не пойти: браузер разрешает звук только
    // после действия пользователя. Тогда показываем кадр молча и по первому
    // клику/нажатию начинаем заново, уже с голосом.
    function tryPlay() {
      if (!video || videoFailed) return;
      const p = video.play();
      if (p && p.catch) p.catch(function () {});
    }

    // Плашка внизу: браузер не пускает звук без действия пользователя.
    // Показываем её только если автоплей со звуком действительно заблокировали.

    function resumeSnd() {
      const snd = window.__snd;
      if (!snd) return;
      snd.init();
      if (snd.ctx && snd.ctx.state === 'suspended') {
        const r = snd.ctx.resume();
        if (r && r.catch) r.catch(function () { /* ignore */ });
      }
    }

    // Фильм сам не начинается никогда — ни с разрешением звука, ни с флагом
    // браузера. Он ждёт первого действия зрителя: клика, клавиши или тапа.
    // До этого в кадре стоит первый план.
    function startVideo() {
      if (!video || videoFailed) return;
      unlocked = false;
      videoStarted = true;
      video.loop = false;
      video.muted = true;
      video.pause();
      try { video.currentTime = 0.001; } catch (e) { /* ещё не загрузился */ }
      audioPending = true;
      armedAt = (window.performance && performance.now) ? performance.now() : 0;
      // Движение мыши/колесо запускают картинку, но не звук: голос — только
      // после настоящего нажатия (клик, тап, клавиша), и тогда с начала.
      if (triggered) {
        // Важно смотреть на факт настоящего жеста, а не на lastInput: первый
        // вход мог быть движением мыши, а клавиша нажалась до того, как кадр
        // стал готов. Раньше такой жест терялся и ролик уходил в немой режим.
        if (realGesture) {
          unlockAudio('start');
        } else {
          unlocked = true;
          audioPending = true;
          video.muted = true;
          tryPlay();
        }
      }
    }

    function unlockAudio(what) {
      resumeSnd();
      // звук ролика включает только настоящее нажатие; движение курсора
      // и колесо оживляют картинку, но голос не трогают
      if (what !== 'click' && what !== 'tap' && what !== 'key' && what !== 'start') return;
      if (!video || videoFailed) return;
      // Запоминаем жест ДО проверки готовности ролика. Иначе клавиша, нажатая
      // в первые секунды (пока кадр ещё поднимается), терялась: trigger()
      // уже сработал от движения мыши, а lastInput оставался 'move'.
      realGesture = true;
      if (what !== 'start') lastInput = String(what);
      if (!audioPending) return;   // запустим голос сразу в startVideo()
      audioPending = false;
      unlocked = true;
      video.loop = false;
      // нажали — ролик начинается сначала, уже с голосом
      try { video.currentTime = 0; } catch (e) { /* ignore */ }
      const snd = window.__snd;
      video.muted = !!(snd && snd.muted);
      const p = video.play();
      if (p && p.catch) p.catch(function () {
        if (poweredOff) return;
        // картинку пустили, а звук — нет: ролик идёт молча, голос включится
        // со следующего касания (зритель уже что-то сделал, это не «само»)
        unlocked = true;
        audioPending = true;
        video.muted = true;
        tryPlay();
      });
    }

    // клавиша E у проектора: включить заново или погасить вручную
    function restart() {
      triggered = true;
      lastInput = 'key';
      realGesture = true;   // E — настоящее нажатие, голос можно сразу
      beamB = -2;
      ending = false;
      endAt = 0;
      poweredOff = false;
      videoStarted = false;
      audioPending = false;
      unlocked = false;
      humDown = false;
      delay = (lastTime || 0) + 0.30;
      HOLO.delay = delay;
      // всё, что погасило автоотключение, возвращаем на место
      U.panelMesh.visible = true;
      U.halo.visible = true;
      U.beamMesh.visible = true;
      U.pool.visible = true;
      U.wave.visible = true;
      U.lens.visible = true;
      U.specks.visible = true;
      for (let i = 0; i < U.rings.length; i++) U.rings[i].visible = true;
      if (video) {
        try { video.pause(); video.currentTime = 0; } catch (e) { /* ignore */ }
        video.muted = true;
      }
    }

    HOLO.toggle = function () {
      if (!built) return null;
      if (ending || poweredOff || !triggered) { restart(); return 'on'; }
      beginShutdown(true);
      return 'off';
    };

    HOLO._tryPlay = tryPlay;
    HOLO._startVideo = startVideo;
    // Ролик запускает только действ/жест зрителя: любая клавиша, нажатие
    // мыши, тап или заметное движение курсора. Сам по себе — никогда.
    document.addEventListener('pointerdown', function () { trigger('click'); unlockAudio('click'); }, { passive: true });
    document.addEventListener('touchstart', function () { trigger('tap'); unlockAudio('tap'); }, { passive: true });
    document.addEventListener('keydown', function (e) {
      // E у проектора — ручное включение/выключение, его обрабатывает main.js
      if (e && e.code === 'KeyE') return;
      trigger('key');
      unlockAudio('key');
    });
    document.addEventListener('wheel', function () { trigger('wheel'); unlockAudio('wheel'); }, { passive: true });
    document.addEventListener('mousemove', function (e) {
      // первое событие лишь запоминает позицию; дальше считаем только
      // реальный сдвиг курсора (2 px), а не перерисовку окна под ним
      const moved = pointerSeen && (Math.abs(e.clientX - pointerX) + Math.abs(e.clientY - pointerY)) >= 2;
      pointerSeen = true;
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (moved) { trigger('move'); unlockAudio('move'); }
    }, { passive: true });

    return HOLO;
  };

  /* ------------------------------ кадр ------------------------------ */
  function smoothstep(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // Первое действие зрителя (клавиша, клик, тап, движение мыши, колесо)
  // запускает обратный отсчёт: через hold секунд проектор поднимается.
  // Пока этого не случилось, в зале нет ни столба света, ни кадра с роликом.
  function trigger(what) {
    if (triggered || !enabled) return;
    triggered = true;
    lastInput = String(what || 'input');
    delay = (lastTime || 0) + hold;
    HOLO.delay = delay;
  }

  HOLO.update = function (time, dt) {
    if (!built) return;
    dt = dt || 0;
    lastTime = time;

    // до первого действия зрителя проектор выключен
    const b = triggered ? time - delay : -1;
    beamB = b;                     // для E: гасить со звуком только видимый столб

    // прогрев: за секунду до включения линза уже тлеет
    const pre = triggered ? smoothstep(delay - 1.1, delay, time) : 0;

    let on;
    let boot;
    if (!triggered) {
      on = 0;
      boot = 0;
    } else if (b < 0) {
      on = 0.10 + 0.16 * pre * pre;
      boot = 0;
    } else {
      boot = Math.min(1, b / BOOT_DUR);
      on = 0.26 + 0.74 * smoothstep(0.02, 0.55, boot);
    }

    // пока зритель ничего не сделал, ролик стоит — что бы его ни запустило
    if (!unlocked && video && !video.paused) video.pause();

    // ролик стартует, когда кадр уже встал на место и столб поднялся.
    // Если проектор к этому моменту уже гасят (или погасили до подъёма),
    // ролик не запускаем: иначе он шёл бы невидимым под выключенной линзой.
    if (!ending && !poweredOff && b >= BOOT_DUR * 0.72 && !videoStarted && video) {
      if (HOLO._startVideo) HOLO._startVideo();
    }
    // страховка: если ролик вообще не пошёл, через 12 секунд всё равно гасим
    if (!videoStarted && !videoFailed && b > 12.0) beginShutdown();
    if (videoFailed && b > 11.0) beginShutdown();

    // гул проектора: включается вместе с ним и гаснет вместе с ним
    if (b >= 0 && !ending) humStart();
    if (ending) humStop();

    // гашение после последнего слова
    let q = 0;
    if (ending) {
      q = Math.max(0, Math.min(1, (time - endAt) / END_DUR));
      if (q >= 1 && !poweredOff) {
        poweredOff = true;
        U.panelMesh.visible = false;
        U.halo.visible = false;
        U.beamMesh.visible = false;
        U.pool.visible = false;
        U.wave.visible = false;
        U.lens.visible = false;
        U.specks.visible = false;
        for (let i = 0; i < U.rings.length; i++) U.rings[i].visible = false;
        if (video && !video.paused) { try { video.pause(); } catch (e) { /* ignore */ } }
      }
    }
    if (poweredOff) return;

    // на исходе проектор мигает и сыпется, как кинескоп
    const alive = 1 - q;
    const dy = ending
      ? alive * (0.34 + 0.66 * Math.abs(Math.sin(time * 41.0) * Math.sin(time * 13.0)))
      : 1;

    // звук музея выключен (M) — значит, и ролик молчит
    if (video && !ending && !audioPending) {
      const snd = window.__snd;
      if (snd) {
        if (snd.muted && !video.muted) video.muted = true;
        else if (!snd.muted && video.muted) video.muted = false;
      }
    }

    const flick = 0.965 + 0.035 * Math.sin(time * 37.0) * Math.sin(time * 11.3);

    /* ---- кадр: всплывает из пола, собирается снизу вверх ---- */
    const rise = b < 0 ? 0 : smoothstep(0, 0.74, boot);
    const col = 1 - 0.97 * smoothstep(0.35, 0.92, q);
    const sc = (0.60 + 0.40 * rise) * (1 - 0.06 * q);
    const build = b < 0 ? 0 : Math.min(1, b / (BOOT_DUR * 0.62));

    // редкие срывы развёртки: произведение трёх синусов даёт вспышки
    // в разных местах временной оси, без «метронома»
    const gs = Math.sin(time * 0.83) * Math.sin(time * 2.17 + 1.3) * Math.sin(time * 0.31 + 4.1);
    const glitch = smoothstep(0.72, 0.95, gs) * (1 - q);
    // раз в ~19 секунд кадр прокручивается, как на видеокассете
    const cyc = (time / 19.0) % 1.0;
    const roll = (cyc < 0.024 && !ending) ? cyc / 0.024 : 0;

    U.panel.uniforms.uTime.value = time;
    U.panel.uniforms.uOn.value = on * flick * 1.62;
    U.panel.uniforms.uBuild.value = build;
    U.panel.uniforms.uGlitch.value = glitch;
    U.panel.uniforms.uRoll.value = roll;
    U.panel.uniforms.uOut.value = dy;
    U.panel.uniforms.uCollapse.value = smoothstep(0.40, 0.95, q);
    U.panelMesh.position.y = PANEL_Y0 + (PANEL_Y - PANEL_Y0) * rise +
      Math.sin(time * 0.9) * 0.006 * rise;
    U.panelMesh.scale.set(sc, sc * col, sc);
    U.panelMesh.visible = b > 0.02 && q < 1;

    // кадр поворачивается вслед за зрителем на пару градусов
    const cam = window.__cam;
    let want = 0;
    if (cam && b > 0) {
      const a = Math.atan2(cam.position.x - root.position.x, cam.position.z - root.position.z);
      if (Math.abs(a) < 1.2) want = Math.max(-0.13, Math.min(0.13, a * 0.11));
    }
    turn += (want - turn) * Math.min(1, dt * 3.0);
    U.face.rotation.y = turn;

    // мягкое гало вокруг проекции
    U.halo.position.y = U.panelMesh.position.y;
    U.haloMat.opacity = 0.11 * on * dy * (0.9 + 0.1 * Math.sin(time * 2.3)) * sc;
    U.halo.visible = U.panelMesh.visible;

    /* ---- столб света поднимается из тумбы, а при выключении оседает ---- */
    const grow = (0.04 + 0.96 * smoothstep(0, 0.42, boot)) *
      (1 - 0.96 * smoothstep(0.10, 0.85, q));
    U.beamMesh.scale.y = grow;
    U.beamMesh.position.y = 0.05 + BEAM_H * 0.5 * grow;
    if (cam) {
      U.beamMesh.rotation.y = Math.atan2(
        cam.position.x - root.position.x,
        cam.position.z - root.position.z
      );
    }
    U.beam.uniforms.uTime.value = time;
    U.beam.uniforms.uOn.value = (b < 0 ? 0 : smoothstep(0.0, 0.30, boot)) *
      (0.85 + 0.15 * flick) * dy;

    /* ---- ударная волна по полу при включении ---- */
    const wq = b < 0 ? 0 : b / 0.95;
    U.waveMat.uniforms.uR.value = Math.min(1, wq);
    U.waveMat.uniforms.uOn.value = b < 0 || wq > 1 ? 0 : 1;
    U.wave.visible = U.waveMat.uniforms.uOn.value > 0;

    /* ---- диски развёртки: при включении раскручиваются, потом идут ровно ---- */
    const spin = 0.30 + 2.6 * (1 - smoothstep(0, 0.6, boot));
    U.rings[0].rotation.y = time * spin;
    U.rings[1].rotation.y = -time * spin * 0.72;
    for (let i = 0; i < U.ringMats.length; i++) {
      U.ringMats[i].opacity = U.rings[i].userData.baseOpacity * on * dy;
    }

    /* ---- линза и каустика на полу ---- */
    U.poolMat.uniforms.uTime.value = time;
    U.poolMat.uniforms.uOn.value = 0.30 * on * dy;
    U.lensMat.opacity = on * (0.55 + 0.45 * Math.max(0, Math.sin(time * 5.1))) * dy;

    /* ---- пылинки всплывают в столбе ---- */
    if (on > 0.2) {
      const arr = U.specks.geometry.attributes.position.array;
      for (let i = 0; i < SPECKS; i++) {
        const i3 = i * 3;
        arr[i3 + 1] += dt * U.specSpeed[i];
        if (arr[i3 + 1] > 0.06 + BEAM_H * grow) arr[i3 + 1] = 0.10;
        arr[i3] = U.specBase[i3] + Math.sin(time * 0.7 + U.specPhase[i]) * 0.05;
        arr[i3 + 2] = U.specBase[i3 + 2] + Math.cos(time * 0.6 + U.specPhase[i]) * 0.05;
      }
      U.specks.geometry.attributes.position.needsUpdate = true;
    }
    U.specksMat.opacity = 0.70 * smoothstep(0.1, 0.5, on) * (0.7 + 0.3 * flick) * dy;
    U.specks.visible = U.specksMat.opacity > 0.01;
  };

  /* ------------------------------ отладка ------------------------------ */
  HOLO.debug = function () {
    return {
      state: !built ? 'none' : poweredOff ? 'off' : ending ? 'fading' : videoStarted ? 'playing' : 'idle',
      on: built ? +U.panel.uniforms.uOn.value.toFixed(2) : 0,
      b: built ? +(triggered ? lastTime - delay : -1).toFixed(2) : -1,
      scale: U.panelMesh ? +U.panelMesh.scale.x.toFixed(2) : 0,
      build: built ? +U.panel.uniforms.uBuild.value.toFixed(2) : 0,
      audio: video && !videoFailed ? (video.muted ? 'muted' : 'on') : null,
      toggleable: !!HOLO.toggle,
      pending: audioPending,
      triggered: triggered,
      unlocked: unlocked,
      realGesture: realGesture,
      input: lastInput,
      hum: !!hum,
      video: !!video && !videoFailed
        ? {
          ready: video.readyState,
          t: +video.currentTime.toFixed(2),
          dur: +(video.duration || 0).toFixed(2),
          paused: video.paused
        }
        : null,
      delay: delay
    };
  };
})();
