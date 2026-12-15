/* ------------------------------------------------------------------
   main.js — музей «Black Mesa Archive».
   Рендер в 640x360 (16:9) с апскейлом и пост-обработкой (дизеринг,
   скан-линии, виньетка), ходьба WASD, автоматические двери, осмотр.
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  const W = 640, H = 360;   // 16:9, внутреннее разрешение кадра
  const params = new URLSearchParams(location.search);
  // телефон/планшет: другой кадр (во всю ширину) и экранные кнопки
  const TOUCH = ('ontouchstart' in window) ||
    (navigator.maxTouchPoints > 0) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (TOUCH) document.body.classList.add('touch');

  const viewEl = document.getElementById('view');
  // почта внизу экрана убрана по просьбе пользователя
  const glCanvas = document.getElementById('gl');
  const hudCanvas = document.getElementById('hud');
  const zoneEl = document.getElementById('zone');
  const cardEl = document.getElementById('card');
  const cardOverlayEl = document.getElementById('card-overlay');
  const cardTitle = document.getElementById('cardTitle');
  const cardBody = document.getElementById('cardBody');
  // HUD рисуем крупнее (в 3×) и выводим со сглаживанием — подписи в углах
  // остаются чёткими, тогда как сама сцена по-прежнему пиксельная (640x360)
  const HUD_SCALE = 3;
  hudCanvas.width = W * HUD_SCALE; hudCanvas.height = H * HUD_SCALE;
  const hx = hudCanvas.getContext('2d');
  hx.scale(HUD_SCALE, HUD_SCALE);
  // HUD-надписи — тем же Trebuchet MS, что и весь интерфейс Half-Life
  const HUD_FONT = '"Trebuchet MS", "Segoe UI", Tahoma, Verdana, sans-serif';

  /* ------------------------- рендер ------------------------- */
  const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0c1110, 7.0, 40);

  const camera = new THREE.PerspectiveCamera(66, W / H, 0.05, 70);
  camera.rotation.order = 'YXZ';
  if (params.get('nofog')) scene.fog = null;

  const level = MUSEUM.build(scene);
  window.__scene = scene;
  window.__cam = camera;
  // матовые створки: их убирают из дополнительного прохода, который даёт
  // размытие за стеклом, иначе текстура была бы самой себя
  const blurPanes = [];
  scene.traverse(function (o) {
    if (o.userData && o.userData.blurPane) blurPanes.push(o);
  });
  // статические позиции для быстрой проверки: blur-pass дорогой (второй рендер
  // сцены), поэтому запускаем его только рядом с матовыми дверями. Створки
  // сдвигаются всего на ~1.7 м — запас радиуса это покрывает.
  const blurPanePos = [];
  let blurReady = false;
  let blurSkip = 0;
  const BLUR_NEAR2 = 13 * 13;
  if (blurPanes.length) {
    scene.updateMatrixWorld(true);
    const _bp = new THREE.Vector3();
    for (let i = 0; i < blurPanes.length; i++) {
      blurPanes[i].getWorldPosition(_bp);
      blurPanePos.push(_bp.x, _bp.z);
    }
  }
  const doors = level.doors;
  const exhibits = level.exhibits;
  const proxies = exhibits.map(function (e) { return e.proxy; });
  const animated = level.animated;
  // голограмма в центре вестибюля: собирается в museum.js, оживает здесь
  const holo = (window.HOLO && window.HOLO.update) ? window.HOLO : null;

  /* --------------------- пылинки в воздухе --------------------- */
  const dust = (function () {
    const HS = [level.halls.entry, level.halls.art, level.halls.bio, level.halls.res, level.halls.heroes];
    const areas = HS.map(function (h) { return (h.x1 - h.x0) * (h.z1 - h.z0); });
    const total = areas.reduce(function (a, b) { return a + b; }, 0);
    const N = 480;
    const pos = new Float32Array(N * 3);
    const base = new Float32Array(N * 3);
    const phase = new Float32Array(N);
    let n = 0;
    for (let hi = 0; hi < HS.length; hi++) {
      const h = HS[hi];
      const cnt = hi === HS.length - 1 ? N - n
        : Math.round(N * areas[hi] / total);
      for (let k = 0; k < cnt && n < N; k++, n++) {
        const x = h.x0 + 0.6 + Math.random() * (h.x1 - h.x0 - 1.2);
        const z = h.z0 + 0.6 + Math.random() * (h.z1 - h.z0 - 1.2);
        const y = 0.35 + Math.random() * Math.min(3.2, h.h - 0.9);
        base[n * 3] = x; base[n * 3 + 1] = y; base[n * 3 + 2] = z;
        pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
        phase[n] = Math.random() * Math.PI * 2;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: window.TEX.glow, color: 0xffe9c6,
      size: 0.018, sizeAttenuation: true,
      transparent: true, opacity: 0.22, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: true
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.raycast = function () {};      // пыль не должна перекрывать луч наведения
    scene.add(pts);
    return { pts: pts, base: base, phase: phase, count: N };
  })();

  /* --------------------- пост-обработка --------------------- */
  const rt = new THREE.WebGLRenderTarget(W, H, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: renderer.capabilities.isWebGL2 ? 4 : 0   // сглаживание внутри кадра
  });
  // тот же кадр, но без матовых стёкол: отсюда берётся размытие за дверью
  const rtGlass = new THREE.WebGLRenderTarget(W, H, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0
  });

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bd = new Uint8Array(16 * 4);
  for (let i = 0; i < 16; i++) {
    const v = Math.round((BAYER[i] + 0.5) / 16 * 255);
    bd[i * 4] = v; bd[i * 4 + 1] = v; bd[i * 4 + 2] = v; bd[i * 4 + 3] = 255;
  }
  const bayerTex = new THREE.DataTexture(bd, 4, 4, THREE.RGBAFormat, THREE.UnsignedByteType);
  bayerTex.magFilter = THREE.NearestFilter;
  bayerTex.minFilter = THREE.NearestFilter;
  bayerTex.needsUpdate = true;

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: rt.texture },
      uBayer: { value: bayerTex },
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(W, H) },
      uFade: { value: 1 },
      uGain: { value: 1 },
      uVig: { value: 1 },
      uBloom: { value: 1 },
      uCrtDistort: { value: 0.02 },
      uCrtAberr: { value: 0.10 },
      uCrtScan: { value: 0.0 },
      uCrtNoise: { value: 0.0 }
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
    ].join('\n'),
    fragmentShader: [
      'precision mediump float;',
      'uniform sampler2D tDiffuse;',
      'uniform sampler2D uBayer;',
      'uniform float uTime;',
      'uniform vec2 uRes;',
      'uniform float uFade;',
      'uniform float uGain;',
      'uniform float uVig;',
      'uniform float uBloom;',
      'uniform float uCrtDistort;',
      'uniform float uCrtAberr;',
      'uniform float uCrtScan;',
      'uniform float uCrtNoise;',
      'varying vec2 vUv;',
      'void main(){',
      '  vec2 uv = vUv;',
      '  vec2 tx = 1.0 / uRes;',
      '  vec2 cc = (uv - 0.5) * 2.0;',
      '  float r2 = dot(cc, cc);',
      "  float barrel = 0.02 + uCrtDistort * 0.40;",
      '  cc *= 1.0 + barrel * r2 + 0.12 * barrel * r2 * r2;',
      '  vec2 uvd = cc * 0.5 + 0.5;',
      '  float wob = (sin(uvd.y * 60.0 + uTime * 6.0) * 0.00025 + sin(uTime * 91.0) * 0.00015) * uCrtAberr * 0.5;',
      '  uvd.x += wob;',
      '  if (uvd.x < 0.0 || uvd.x > 1.0 || uvd.y < 0.0 || uvd.y > 1.0) {',
      '    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);',
      '    return;',
      '  }',
      "  float caBase = uCrtAberr * (0.0015 + 0.009 * smoothstep(0.35, 1.15, length(cc)));",
      '  vec3 c;',
      '  c.r = texture2D(tDiffuse, uvd + vec2(caBase, 0.0)).r;',
      '  c.g = texture2D(tDiffuse, uvd).g;',
      '  c.b = texture2D(tDiffuse, uvd - vec2(caBase, 0.0)).b;',
      '  c *= uGain;',
      '  vec3 nb = (texture2D(tDiffuse, uvd + vec2(tx.x, 0.0)).rgb',
      '          + texture2D(tDiffuse, uvd - vec2(tx.x, 0.0)).rgb',
      '          + texture2D(tDiffuse, uvd + vec2(0.0, tx.y)).rgb',
      '          + texture2D(tDiffuse, uvd - vec2(0.0, tx.y)).rgb) * 0.25 * uGain;',
      '  c += (c - nb) * 0.12;',
      '  vec3 glb = vec3(0.0);',
      '  glb += max(texture2D(tDiffuse, uvd + vec2( 3.0, 0.0) * tx).rgb * uGain - 0.64, 0.0);',
      '  glb += max(texture2D(tDiffuse, uvd + vec2(-3.0, 0.0) * tx).rgb * uGain - 0.64, 0.0);',
      '  glb += max(texture2D(tDiffuse, uvd + vec2( 0.0, 3.0) * tx).rgb * uGain - 0.64, 0.0);',
      '  glb += max(texture2D(tDiffuse, uvd + vec2( 0.0,-3.0) * tx).rgb * uGain - 0.64, 0.0);',
      '  c += glb * 0.075 * vec3(1.0, 0.96, 0.85) * uBloom;',
      '  c = c * vec3(1.02, 1.0, 0.97) + vec3(0.003, 0.005, 0.008);',
      // мягкая S-кривая: глубже тени, чуть ярче свет — без «просто темнее»
      '  c = clamp((c - 0.5) * 1.08 + 0.528, 0.0, 1.0);',
      '  vec2 px = floor(uvd * uRes);',
      '  float scv = uCrtScan;',
      '  float scan = 0.92 - 0.30 * scv * (0.5 + 0.5 * sin(uvd.y * uRes.y * 3.14159));',
      '  c *= mix(1.0, scan, scv);',
      '  float ln2 = sin(uvd.y * uRes.y * 3.14159 * 2.0 + uTime * 2.0) * 0.5 + 0.5;',
      '  c *= 1.0 - scv * 0.28 * (1.0 - ln2);',
      '  float m = mod(uvd.x * uRes.x, 3.0);',
      '  vec3 mm = vec3(m < 1.0 ? 1.0 : 0.0, (m >= 1.0 && m < 2.0) ? 1.0 : 0.0, m >= 2.0 ? 1.0 : 0.0);',
      '  c *= 1.0 - scv * 0.14 * mm;',
      '  float bar = smoothstep(0.0, 0.2, fract(uvd.y * 0.7 - uTime * 0.08));',
      '  c += (1.0 - bar) * 0.06 * scv;',
      '  float dither = texture2D(uBayer, (floor(mod(px, 4.0)) + 0.5) / 4.0).r - 0.5;',
      '  c = floor(c * 26.0 + dither * (0.5 + 0.5 * (1.0 - scv))) / 26.0;',
      '  c *= 1.0 - scv * 0.05 * mod(floor(uvd.y * uRes.y), 2.0);',
      '  c *= 1.0 + 0.04 * scv * sin(uTime * 60.0);',
      '  vec2 vv = (uvd - 0.5);',
      '  float v = smoothstep(0.98, 0.22, length(vv * vec2(1.0, 0.85)));',
      '  c *= mix(1.0, v, 0.95 * scv + 0.35 * (1.0 - scv));',
      '  c *= 1.0 - uVig * (0.13 + 0.18 * scv) * dot(vv * vec2(1.0, 1.12), vv * vec2(1.0, 1.12));',
      '  float n = fract(sin(dot(px + uTime * vec2(17.0, 9.0), vec2(12.9898, 78.233))) * 43758.5453);',
      // плёночное зерно всегда чуть есть; в тенях оно сильнее и разбивает полосатость
      '  float gr = 0.030 + 0.26 * uCrtNoise;',
      '  c += (n - 0.5) * gr * (1.0 - 0.45 * dot(c, vec3(0.3333)));',
      '  c = clamp(c, 0.0, 1.0);',
      '  c *= smoothstep(0.52, 0.46, max(abs(uvd.x - 0.5), abs(uvd.y - 0.5)));',
      '  c = mix(c, vec3(0.0), uFade);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'
    ].join('\n'),
    depthTest: false,
    depthWrite: false
  });
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));

  /* ------------------------- состояние ------------------------- */
  const EYE = 1.80;   // линия взгляда выше: картины не приходится задирать
  const BODY = 0.28;
  const WALK = 2.55, RUN = 4.35;
  const ACCEL = 12;
  const STEP = 0.64;
  const USE_RANGE = 3.7;

  const start = level.start;
  let px = start.x, pz = start.z;
  let vx = 0, vz = 0;
  let yaw = start.yaw, pitch = 0;
  let bobDist = 0, lastStepIdx = 0, lastStepAt = 0;
  let elapsed = 0;
  const TURN = 0.18;               // как у кристалла Ксена: полный оборот ≈ 35 с
  const REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // при включении «кинескопом» сцена стартует сразу: её и так скрывает
  // свёрнутый в линию кадр, поэтому чёрный фейд не нужен
  const CRT_BOOT = !params.get('still') && !REDUCED_MOTION;
  let fade = params.get('still') ? 0 : (CRT_BOOT ? 0 : 1);
  // пока не началось «включение», кадр прозрачен: иначе между первым
  // отрисованным кадром и стартом анимации мелькала бы готовая сцена
  if (CRT_BOOT) viewEl.style.opacity = '0';
  // почта ждёт «включения» экрана и появляется вместе с кадром,
  // а не висит на пустом чёрном поле до старта анимации
  const bootWaitEl = document.body;
  if ((!CRT_BOOT || !TOUCH) && bootWaitEl) bootWaitEl.classList.remove('crt-wait');
  let activeEx = null, cardOpen = false;
  let cardShowRAF = 0, cardOverlayRAF = 0;   // отложенный показ: отменяем при быстром закрытии
  let hovered = null;
  let hoverT = 0;
  let nextClank = 14 + Math.random() * 12;
  let zoneTag = '';
  let bootFrames = 0;               // сколько кадров уже отрисовано до «включения»

  const keys = { fwd: 0, back: 0, left: 0, right: 0, run: 0 };
  let dragging = false, dragX = 0, dragY = 0, clickDrag = 0;
  let resetTouchControls = null;   // только для мобильных кнопок; desktop не трогаем

  if (params.get('x') !== null) px = parseFloat(params.get('x')) || 0;
  if (params.get('z') !== null) pz = parseFloat(params.get('z')) || 0;
  if (params.get('d') !== null) pz = start.z - (parseFloat(params.get('d')) || 0);
  if (params.get('yaw')) yaw = wrapAngle(parseFloat(params.get('yaw')) * Math.PI / 180);
  if (params.get('pitch')) pitch = Math.max(-1.15, Math.min(1.15, parseFloat(params.get('pitch')) * Math.PI / 180));
  postMat.uniforms.uGain.value = parseFloat(params.get('gain') || '1');
  postMat.uniforms.uVig.value = params.get('novig') ? 0 : 1;
  postMat.uniforms.uBloom.value = params.get('nobloom') ? 0 : 1;

  // окно игры: 16:9, по умолчанию 91,9% экрана (75% + 15% − 5% + 2% и ещё +10%, ?scale=1 — на весь экран)
  const SCALE = (function () {
    const s = parseFloat(params.get('scale'));
    if (isFinite(s) && s > 0.2) return Math.min(1, s);
    if (TOUCH) return 1;                       // на телефоне — во всю ширину
    return 0.75 * 1.15 * 0.95 * 1.02 * 1.1;   // последняя 1.1 — кадр крупнее на 10 %
  })();

  function applyViewScale() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // чётная ширина/высота: тогда кадр и нижняя строка встают ровно по центру
    let cw = Math.round(vw * SCALE / 2) * 2;
    let ch = Math.round(cw * H / W / 2) * 2;
    if (ch > vh * SCALE) { ch = Math.round(vh * SCALE / 2) * 2; cw = Math.round(ch * W / H / 2) * 2; }
    viewEl.style.width = cw + 'px';
    viewEl.style.height = ch + 'px';

  }
  applyViewScale();

  /* ---------------- подсказка по управлению ---------------- */
  // плашка с управлением висит до первого шага зрителя: просто осмотреться
  // мышкой (или потянуть взглядом на телефоне) её не прячет
  const hintEl = document.getElementById('hint');
  const titleEl = document.getElementById('siteTitle');
  let hintShown = false;
  let hintWalked = 0;      // сколько зритель прошёл с момента показа подсказки
  function hideHint() {
    if (!hintEl) return;
    hintShown = false;
    hintEl.classList.remove('show');
    if (titleEl) titleEl.classList.remove('show');
  }
  if (hintEl) {
    hintEl.innerHTML = TOUCH
      ? '<b>drag</b> — look · <b>&uarr; &darr;</b> — walk · <b>E</b> — examine'
      : '<b>WASD</b> — walk · <b>mouse</b> — look · <b>E</b> — examine · <b>shift</b> — run · <b>M</b> — sound';
    // в тестовых снимках (?still=1) подсказка не рисуется
    if (!params.get('still') || params.get('hint')) {
      requestAnimationFrame(function () {
        hintShown = true;
        hintEl.classList.add('show');
        if (titleEl) titleEl.classList.add('show');
      });
    }
  }

  /* ---------------- экранные кнопки на телефоне ---------------- */
  if (TOUCH) {
    const btnFwd = document.getElementById('tFwd');
    const btnBack = document.getElementById('tBack');
    const btnUse = document.getElementById('tUse');
    const holdResets = [];
    function holdKey(btn, key) {
      if (!btn) return;
      let pid = null;
      const reset = function () {
        pid = null;
        keys[key] = 0;
        btn.classList.remove('on');
      };
      holdResets.push(reset);
      const release = function (e) {
        // Отпустили другой палец — движение не сбрасываем.
        if (pid !== null && e && e.pointerId !== undefined && e.pointerId !== pid) return;
        reset();
      };
      const releaseAnywhere = function (e) {
        // Страховка: если Safari не доставил pointerup на саму кнопку
        // (capture не сработал / палец ушёл за экран), снимаем залипшее
        // движение по тому же pointerId. Другие пальцы не трогаем.
        if (pid !== null && e.pointerId === pid) reset();
      };
      btn.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        audioOn(); keys[key] = 1; pid = e.pointerId; btn.classList.add('on');
        try { btn.setPointerCapture(e.pointerId); } catch (err) { /* не критично */ }
      });
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
      window.addEventListener('pointerup', releaseAnywhere, true);
      window.addEventListener('pointercancel', releaseAnywhere, true);
      btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }
    holdKey(btnFwd, 'fwd');
    holdKey(btnBack, 'back');
    if (btnUse) {
      let lastUse = 0;
      btnUse.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        // после касания браузер иногда досылает синтетическое «мышиное»
        // нажатие — второй вызов закрыл бы только что открытую карточку
        const now = performance.now();
        if (now - lastUse < 350) return;
        lastUse = now;
        btnUse.classList.add('on');
        examine();
      });
      btnUse.addEventListener('pointerup', function () { btnUse.classList.remove('on'); });
      btnUse.addEventListener('pointercancel', function () { btnUse.classList.remove('on'); });
    }

    // Обзор: на телефоне тянем палец где угодно — по кадру или по чёрному
    // полю вокруг него (в портрете кадр — узкая полоса, целиться в неё
    // неудобно). Кнопки и карточка событие не перехватывают.
    // Важно: отслеживаем pointerId, иначе второй палец (например, кнопка
    // движения) даёт скачки камеры, а отпускание пальца обзора гасит ходьбу.
    const stageEl = document.getElementById('stage');
    let lookId = null;
    const endLook = function (e) {
      if (lookId === null || e.pointerId !== lookId) return;
      dragging = false;
      lookId = null;
    };
    resetTouchControls = function () {
      dragging = false;
      lookId = null;
      keys.fwd = 0; keys.back = 0;
      // Сбрасываем и внутренний pointerId кнопок, иначе следующий жест
      // может показаться «уже отпущенным» и движение залипнет.
      holdResets.forEach(function (fn) { fn(); });
      if (btnFwd) btnFwd.classList.remove('on');
      if (btnBack) btnBack.classList.remove('on');
      if (btnUse) btnUse.classList.remove('on');
    };
    stageEl.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('#touch, #card, #card-overlay')) return;
      if (lookId !== null) return;
      audioOn();
      dragging = true;
      lookId = e.pointerId;
      dragX = e.clientX;
      dragY = e.clientY;
      try { stageEl.setPointerCapture(e.pointerId); } catch (err) { /* не критично */ }
    });
    stageEl.addEventListener('pointermove', function (e) {
      if (!dragging || e.pointerId !== lookId) return;
      const dx = e.clientX - dragX, dy = e.clientY - dragY;
      dragX = e.clientX; dragY = e.clientY;
      if (dx || dy) rotateView(dx, dy);
    });
    stageEl.addEventListener('pointerup', endLook);
    stageEl.addEventListener('pointercancel', endLook);
    stageEl.addEventListener('lostpointercapture', endLook);
    window.addEventListener('blur', resetTouchControls);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) resetTouchControls();
    });
  }

  /* --------------------- столкновения --------------------- */
  const HALLS = level.halls;
  const COLL = level.colliders;
  const RINGS = level.rings || [];   // ограждения: центр и радиус

  function inRect(x, z, x0, x1, z0, z1, r) {
    return x > x0 + r && x < x1 - r && z > z0 + r && z < z1 - r;
  }
  function hitProp(x, z) {
    for (let i = 0; i < COLL.length; i++) {
      const p = COLL[i];
      if (x > p[0] - p[2] / 2 - BODY && x < p[0] + p[2] / 2 + BODY &&
          z > p[1] - p[3] / 2 - BODY && z < p[1] + p[3] / 2 + BODY) return true;
    }
    // бархатные канаты: тело не должно пересекать окружность ограждения
    for (let i = 0; i < RINGS.length; i++) {
      const g = RINGS[i];
      const dx = x - g[0], dz = z - g[1];
      const d2 = dx * dx + dz * dz;
      const out = g[2] + BODY, inn = Math.max(0, g[2] - BODY);
      if (d2 < out * out && d2 > inn * inn) return true;
    }
    return false;
  }
  function doorAt(z) {
    for (let i = 0; i < doors.length; i++) {
      if (Math.abs(doors[i].z - z) < 0.001) return doors[i];
    }
    return null;
  }
  function walkable(x, z) {
    if (hitProp(x, z)) return false;
    if (inRect(x, z, HALLS.entry.x0, HALLS.entry.x1, HALLS.entry.z0, HALLS.entry.z1, BODY)) return true;
    if (inRect(x, z, HALLS.art.x0, HALLS.art.x1, HALLS.art.z0, HALLS.art.z1, BODY)) return true;
    if (inRect(x, z, HALLS.bio.x0, HALLS.bio.x1, HALLS.bio.z0, HALLS.bio.z1, BODY)) return true;
    if (inRect(x, z, HALLS.res.x0, HALLS.res.x1, HALLS.res.z0, HALLS.res.z1, BODY)) return true;
    if (inRect(x, z, HALLS.heroes.x0, HALLS.heroes.x1, HALLS.heroes.z0, HALLS.heroes.z1, BODY)) return true;
    // проёмы: пускают, только когда створки распахнуты
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (Math.abs(x) < d.w / 2 - BODY && z > d.z - 1.05 && z < d.z + 1.05) return d.open > 0.8;
    }
    return false;
  }

  /* ------------------------- звук ------------------------- */
  // Восемь запечённых уровней для одного <audio>. На iOS несколько
  // одновременно созданных аудиоэлементов вели себя ненадёжно, поэтому
  // меняем src у одного и того же элемента, а не переключаем элементы.
  const SPARK_LEVELS = [
    'assets/audio/sparks-mobile-0.wav',
    'assets/audio/sparks-mobile-1.wav',
    'assets/audio/sparks-mobile-2.wav',
    'assets/audio/sparks-mobile-3.wav',
    'assets/audio/sparks-mobile-4.wav',
    'assets/audio/sparks-mobile-5.wav',
    'assets/audio/sparks-mobile-6.wav',
    'assets/audio/sparks-mobile-7.wav'
  ];
  const Snd = {
    ctx: null, master: null, noise: null, muted: false, verb: null, echo: null,
    sparkFallbackOn: false, sparkArmed: false,
    sparkIdx: 0, sparkStarted: false,  // мобильный уровень разрядов (один элемент)
    mobileUnlocked: false,
    mobile: null,
    init: function () {
      if (this.ctx !== null) {
        // iOS Safari: контекст, созданный при загрузке (вне жеста), часто
        // остаётся suspended и не просыпается даже через resume + тихий буфер.
        // На мобильном пересоздаём его прямо внутри жеста — только так WebAudio
        // начинает звучать. Десктоп оставляем как есть.
        if (TOUCH && this.ctx && this.ctx.state !== 'running') {
          try { if (this.ctx.close) this.ctx.close(); } catch (e2) {}
          this.ctx = null;
          this.master = null; this.noise = null;
          this.verb = null; this.echo = null;
          this.samples = null; this.sampleEls = null;
          this.sparkGain = null; this.sparkFilter = null; this.sparkBuf = null;
          this.sparkEl = null; this.sparkErr = false;
          this.sparkFallbackOn = false; this.sparkArmed = false;
          this.sparkNear = 0; this.sparkVoices = 0; this.sparkTimer = 0;
        } else {
          return;
        }
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.ctx = false; return; }
      try {
        const ctx = new AC();
        this.ctx = ctx;
        const master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
        this.master = master;

        const len = Math.floor(ctx.sampleRate * 2);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        // Без затухания к концу буфера: он зациклен для фона зала, и такое
        // затухание давало бы периодический провал громкости каждые 2 с.
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noise = buf;

        // эхо зала: свёртка с синтезированным импульсом каменного помещения
        const irLen = Math.floor(ctx.sampleRate * 2.0);
        const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          for (let i = 0; i < irLen; i++) {
            const tt = i / irLen;
            const env = Math.pow(1 - tt, 2.6);
            d[i] = (Math.random() * 2 - 1) * env * (i < 96 ? i / 96 : 1);
          }
        }
        const conv = ctx.createConvolver(); conv.buffer = ir;
        const send = ctx.createGain(); send.gain.value = 1;
        const ret = ctx.createGain(); ret.gain.value = 0.85;
        const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2400;
        send.connect(conv).connect(damp).connect(ret).connect(master);
        this.verb = send;

        // шлёп-эхо: короткий повтор от дальних стен, гаснет и глушится сам
        const dl = ctx.createDelay(0.5); dl.delayTime.value = 0.115;
        const fb = ctx.createGain(); fb.gain.value = 0.3;
        const dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 1600;
        const dsend = ctx.createGain(); dsend.gain.value = 0.62;
        dsend.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(master);
        this.echo = dsend;

        // Фонового шума в зале нет намеренно. Тишину «оживляют» только редкие
        // отражения шагов и дверей через реверб и короткое эхо — гула нет.

        // короткие сэмплы из assets/audio: щелчок карточки и ход створок двери.
        // По http они декодируются в WebAudio и идут через общий мастер-гейн,
        // по file:// fetch запрещён — там те же файлы играются через <audio>.
        this.samples = {};
        this.sampleEls = {};
        const self = this;
        const SAMPLE_FILES = [['card', 'assets/audio/wpn_select.mp3', 0.55],
                              ['door', 'assets/audio/doormove5.mp3', 0.50],
                              ['valve', 'assets/audio/valve-logo-1998.mp3', 0.72],
                              ['step', 'assets/audio/walk-parquet.mp3', 0.055]];
        if (location.protocol === 'file:') {
          SAMPLE_FILES.forEach(function (s) {
            try {
              const el = new Audio(s[1]);
              el.preload = 'auto';
              el.volume = s[2];
              self.sampleEls[s[0]] = el;
            } catch (e2) {}
          });
        } else {
          SAMPLE_FILES.forEach(function (s) {
            fetch(s[1])
              .then(function (r) { return r.arrayBuffer(); })
              .then(function (b) { return ctx.decodeAudioData(b); })
              .then(function (buf) { self.samples[s[0]] = buf; })
              .catch(function () {});
          });
        }

        // Фон зала резонанса: редкие электрические разряды из assets/audio.
        // По file:// декодировать нельзя — там играет <audio> с плавной
        // громкостью, по http — WebAudio с фильтром и затуханием по залам.
        const SPARK_FILE = 'assets/audio/sparks-electric.mp3';
        // Запасной <audio> нужен и по http: в Safari WebAudio иногда остаётся
        // suspended после жеста, а обычный аудиоэлемент играет.
        try {
          const el = new Audio(SPARK_FILE);
          el.loop = true;
          el.preload = 'auto';
          el.volume = 0;
          this.sparkEl = el;
        } catch (e2) {}
        if (location.protocol !== 'file:') {
          fetch(SPARK_FILE)
            .then(function (r) { return r.arrayBuffer(); })
            .then(function (b) { return ctx.decodeAudioData(b); })
            .then(function (buf) { self.startSparks(buf); })
            .catch(function (e) {
              self.sparkErr = true;
              // Если WebAudio-декод не удался, включаем запасной <audio> (Safari fallback).
              if (self.sparkEl && !self.sparkGain) {
                self.sparkFallbackOn = true;
                self.sparkArmed = false;
                if (TOUCH) {
                  // На iOS Safari играющий <audio> (даже muted) перехватывает
                  // аудиосессию и глушит WebAudio — гул, шаги, двери, голограмму.
                  // Поэтому на мобильном запасной элемент вообще не запускаем:
                  // весь звук идёт через WebAudio, который оживляет первый жест.
                  self.sparkEl.muted = true;
                } else {
                  self.sparkEl.muted = !!self.muted;
                  try { const r = self.sparkEl.play(); if (r && r.catch) r.catch(function () {}); } catch (e2) {}
                }
              }
              try { console.warn('sparks: mp3 fetch/decode failed', e); } catch (e2) {}
            });
        }
      } catch (e) { this.ctx = false; }
    },
    /* Фон зала резонанса: файл короткий, поэтому проигрываем его кусками
       с перекрёстным затуханием — нет ни резкого обрыва, ни пауз, которые
       воспринимаются как «звук выключился». */
    startSparks: function (buf) {
      const ctx = this.ctx;
      if (!ctx || this.sparkGain) return;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = ctx.createGain(); g.gain.value = 0;
      lp.connect(g).connect(this.master);
      this.sparkFilter = lp;
      this.sparkGain = g;
      this.sparkBuf = buf;
      this.sparkNear = 0;
      this.sparkVoices = 0;
      this.sparkTimer = 0;
      // WebAudio заработал — запасной <audio> больше не нужен.
      if ((this.sparkFallbackOn || this.sparkArmed) && ctx.state === 'running') {
        this.sparkFallbackOn = false;
        this.sparkArmed = false;
        if (this.sparkEl) { try { this.sparkEl.pause(); } catch (e2) {} }
      }
      this.sparkPlay();
    },
    sparkPlay: function () {
      const ctx = this.ctx;
      if (!ctx || !this.sparkBuf || !this.sparkGain) return;
      if (this.sparkTimer) { clearTimeout(this.sparkTimer); this.sparkTimer = 0; }
      const self = this;
      const src = ctx.createBufferSource();
      src.buffer = this.sparkBuf;
      src.playbackRate.value = 0.92 + Math.random() * 0.16;
      const t = ctx.currentTime;
      const dur = this.sparkBuf.duration / src.playbackRate.value;
      const fade = 0.12;
      // В файле нет затухания на конце — плавно входим и уходим, чтобы стык
      // двух кусков не щёлкал.
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(1, t + 0.05);
      env.gain.setValueAtTime(1, t + Math.max(0.06, dur - fade));
      env.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(env).connect(this.sparkFilter);
      this.sparkVoices++;
      src.onended = function () { self.sparkVoices = Math.max(0, self.sparkVoices - 1); };
      src.start(t);
      // Внутри зала следующий кусок начинается до конца текущего, снаружи —
      // после паузы; при входе в зал пауза сбрасывается кодом ниже.
      const near = this.sparkNear || 0;
      const rest = near > 0.35 ? 0
        : (200 + (1 - near) * 1300 + Math.random() * (300 + (1 - near) * 700)) / 1000;
      this.sparkTimer = setTimeout(function () {
        self.sparkTimer = 0;
        self.sparkPlay();
      }, Math.max(0.05, dur - fade + rest) * 1000);
    },
    /* Источник — зал резонанса (комната 4, z −49…−30). Внутри звук нарастает
       от двери к центру; в соседних залах его едва слышно только у входа. */
    updateSparks: function (z, dt) {
      const wasNear = this.sparkNear || 0;
      let near;
      if (z <= -30 && z >= -49) {
        const edge = Math.min(-30 - z, z + 49);
        near = 0.30 + 0.70 * Math.min(1, edge / 6);
      } else {
        const d = z > -30 ? z + 30 : -49 - z;
        near = 0.22 * Math.exp(-d / 6);
      }
      near = Math.max(0, Math.min(1, near));
      this.sparkNear = near;
      // мобильный путь: разряды через один <audio>, запускаются только рядом с залом
      if (TOUCH && this.mobile && this.mobile.sparks) {
        const sEl = this.mobile.sparks;
        const want = !this.muted && near > 0.10;
        if (!want) {
          try { sEl.muted = true; } catch (e2) {}
          if (!sEl.paused) { try { sEl.pause(); } catch (e2) {} }
          this.sparkStarted = false;
          return;
        }
        // Первый запуск — с уже загруженного src 0, без смены файла в жесте.
        // iOS надёжнее запускает именно тот элемент, что был в первом жесте.
        if (!this.sparkStarted) {
          try { sEl.muted = false; } catch (e2) {}
          try {
            const r = sEl.play();
            if (r && r.catch) r.catch(function () {});
          } catch (e2) {}
          this.sparkIdx = 0;
          this.sparkStarted = true;
          return;
        }
        // Восемь ступеней с гистерезисом: громкость растёт при подходе к двери 4,
        // но меняем только src у одного элемента — не создаём новые <audio>.
        const up = [0, 0.14, 0.20, 0.28, 0.38, 0.50, 0.64, 0.80];
        const down = [0.10, 0.16, 0.24, 0.34, 0.46, 0.60, 0.76, 0.90];
        let idx = Math.max(0, Math.min(SPARK_LEVELS.length - 1, this.sparkIdx || 0));
        while (idx < SPARK_LEVELS.length - 1 && near > up[idx + 1]) idx++;
        while (idx > 0 && near < down[idx]) idx--;
        if (idx !== this.sparkIdx) {
          try {
            sEl.muted = true;
            sEl.src = SPARK_LEVELS[idx];
            sEl.load();
            const r = sEl.play();
            if (r && r.catch) r.catch(function () {});
            this.sparkIdx = idx;
          } catch (e2) {
            // Если смена src не удалась, продолжаем играть прежний файл.
            try { sEl.muted = false; } catch (e3) {}
            try {
              const r = sEl.play();
              if (r && r.catch) r.catch(function () {});
            } catch (e3) {}
          }
        } else {
          try { sEl.muted = false; } catch (e2) {}
          if (sEl.paused) {
            try {
              const r = sEl.play();
              if (r && r.catch) r.catch(function () {});
            } catch (e2) {}
          }
        }
        return;
      }
      // При входе в зал резонанса не ждём длинной паузы, назначенной снаружи —
      // сразу даём разряд, если сейчас ничего не играет.
      if (near > 0.35 && wasNear < 0.35 && this.sparkGain) this.sparkPlay();
      const g = this.sparkGain;
      if (g) {
        // master = 0.5, поэтому 0.24 даёт ту же громкость, что <audio> (0.12)
        const target = this.muted ? 0 : 0.24 * near;
        const rate = target > g.gain.value ? 1.8 : 1.0;
        g.gain.value += (target - g.gain.value) * (1 - Math.exp(-dt * rate));
        if (this.sparkFilter) this.sparkFilter.frequency.value = 3000 + 9000 * near;
      }
      const el = this.sparkEl;
      if (el) {
        // Громкость зависит только от близости к залу. Раньше здесь на время
        // проверки WebAudio ставился ноль — из-за этого разряды «выключались»
        // при первом же нажатии ходьбы. Короткое возможное удвоение звука
        // безвреднее, чем провал тишины.
        const v = this.muted ? 0 : (this.sparkFallbackOn ? 0.12 : 0.085) * near;
        el.volume += (v - el.volume) * (1 - Math.exp(-dt * 1.5));
      }
      // WebAudio реально играет (буфер раскодирован, gain создан) — убираем
      // запасной путь, чтобы не было двойного звука. Если декод не удался,
      // запасной <audio> остаётся единственным источником.
      if ((this.sparkFallbackOn || this.sparkArmed) && this.sparkGain && this.ctx
          && this.ctx.state === 'running' && el) {
        try { el.pause(); } catch (e2) {}
        this.sparkFallbackOn = false;
        this.sparkArmed = false;
      }
    },
    /* ---------- мобильный звук через обычные <audio> ----------
       На iOS Safari WebAudio часто остаётся заблокированным, а HTML-медиа
       (как ролик голограммы) играет. Поэтому на touch весь звук идёт через
       эти элементы — гул, шаги, двери, карточки и разряды. */
    initMobile: function () {
      if (!TOUCH || this.mobile) return;
      const mk = function (src, vol, loop) {
        try {
          const el = new Audio(src);
          el.preload = 'auto';
          el.volume = vol;
          el.loop = !!loop;
          return el;
        } catch (e2) { return null; }
      };
      // Важно: iOS Safari игнорирует el.volume — элемент играет на 100%,
      // сколько бы мы ни поставили. Поэтому громкость каждого мобильного
      // звука запечена в самом файле (уровни приравнены к десктопным), а
      // element.volume держим равным 1 и в Safari, и в других браузерах.
      this.mobile = {
        // Фона нет: этот почти неслышный файл только открывает media-сессию
        // в первом жесте, чтобы остальные <audio> играли и позже.
        unlock: mk('assets/audio/unlock.wav', 1, false),
        step: mk('assets/audio/step-mobile.mp3', 1, false),
        stepRun: mk('assets/audio/step-run-mobile.mp3', 1, false),
        door: mk('assets/audio/door-mobile.mp3', 1, false),
        card: mk('assets/audio/card-mobile.mp3', 1, false),
        valve: mk('assets/audio/valve-mobile.mp3', 1, false),
        // Один элемент, как в рабочей версии. Громкость меняется подменой
        // src на один из восьми запечённых файлов — iOS это переносит.
        sparks: mk(SPARK_LEVELS[0], 1, true)
      };
      if (this.mobile.sparks) this.mobile.sparks.muted = true;
      this.sparkIdx = 0;
      this.sparkStarted = false;
    },
    /* первый жест: тихо открываем media-сессию. Никакого фонового гула,
       разряды стартуют только рядом с залом резонанса. */
    startMobile: function () {
      this.initMobile();
      if (!this.mobile || this.mobileUnlocked) return;
      const el = this.mobile.unlock;
      if (!el) return;
      // iOS: запуск другого <audio> глушит уже играющие звуки. Разблокировку
      // играем один раз за всю сессию — иначе каждое нажатие «вперёд/назад»
      // обрывало электричество и шаги.
      this.mobileUnlocked = true;
      try { const r = el.play(); if (r && r.catch) r.catch(function () {}); } catch (e2) {}
    },
    playMobile: function (key, vol, rate) {
      this.initMobile();
      const el = this.mobile && this.mobile[key];
      if (!el || this.muted) return false;
      try {
        // Громкость уже в файле. Если ещё и выставлять el.volume, то в
        // браузерах, где он работает, звук стал бы тише, а в Safari — остался
        // бы тем же: рассинхрон между устройствами.
        try { el.volume = 1; } catch (e2) {}
        if (rate !== undefined) el.playbackRate = Math.max(0.5, Math.min(2, rate));
        // currentTime до загрузки метаданных кидает ошибку на iOS — из-за
        // этого первые шаги/двери молчали. Перематываем только если готово.
        if (el.readyState >= 1) {
          try { el.currentTime = 0; } catch (e2) {}
        } else {
          try { el.load(); } catch (e2) {}
        }
        const r = el.play();
        if (r && r.catch) r.catch(function () {});
        return true;
      } catch (e2) { return false; }
    },

    /* M: глушим всё, что звучит, — WebAudio, сэмплы через <audio> и разряды.
       Видео голограммы следит за Snd.muted сам. */
    setMuted: function (v) {
      this.muted = !!v;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
      const els = [];
      if (this.sampleEls) Object.keys(this.sampleEls).forEach(function (k) { els.push(this.sampleEls[k]); }, this);
      if (this.sparkEl) els.push(this.sparkEl);
      els.forEach(function (el) {
        try { el.muted = !!v; } catch (e2) {}
        if (v) { try { el.pause(); } catch (e2) {} }
      });
      if (this.mobile) {
        const self = this;
        Object.keys(this.mobile).forEach(function (k) {
          const el = self.mobile[k];
          if (!el) return;
          try { el.muted = !!v; } catch (e2) {}
          if (v) {
            try { el.pause(); } catch (e2) {}
          }
        });
      }
    },
    /* проиграть сэмпл по имени; true — если звук реально пошёл */
    playSample: function (key, vol, opts) {
      opts = opts || {};
      if (TOUCH) return this.playMobile(key, vol, opts.rate);
      const ctx = this.ctx;
      if (this.samples && this.samples[key] && ctx) {
        const src = ctx.createBufferSource();
        src.buffer = this.samples[key];
        if (opts.rate) src.playbackRate.value = opts.rate;
        const g = ctx.createGain();
        g.gain.value = vol === undefined ? 0.85 : vol;
        src.connect(g).connect(this.master);
        // Шаг должен звучать в зале, а не «в ухе»: небольшая часть идёт в реверб.
        if (opts.wet && this.verb) {
          const w = ctx.createGain(); w.gain.value = opts.wet;
          g.connect(w).connect(this.verb);
        }
        src.start();
        return true;
      }
      const el = this.sampleEls && this.sampleEls[key];
      if (el && !this.muted) {
        try {
          if (opts.rate) el.playbackRate = opts.rate;
          // Только шаг: бег должен быть чуть громче даже при file://.
          if (key === 'step' && vol !== undefined) el.volume = Math.min(1, vol);
          el.currentTime = 0; el.play(); return true;
        } catch (e) {}
      }
      return false;
    },
    /* звук открытия описания экспоната — только на открытие, на закрытие молчит */
    card: function (opts) {
      opts = opts || {};
      if (opts.valve) {
        if (this.playSample('valve', 0.72)) return;
      } else {
        if (this.playSample('card', 0.85)) return;
      }
      if (this.ctx) this.beep();
    },
    /* створки двери трогаются с места; без файла — прежний синтез */
    doorOpen: function (heavy) {
      if (this.playSample('door', 0.6)) return;
      this.door(heavy);
    },
    step: function (running) {
      // Живой паркет: бег чуть выше и быстрее, но оба варианта намеренно тихие.
      const rate = (running ? 1.22 : 0.96) + Math.random() * (running ? 0.10 : 0.08);
      if (TOUCH) {
        // Разные файлы с разной запечённой громкостью: ходьба и бег должны
        // совпадать с десктопом, где level = vol * master(0.5).
        this.playMobile(running ? 'stepRun' : 'step', 1, rate);
        return;
      }
      const vol = running ? 0.07 : 0.055;
      if (this.playSample('step', vol, { rate: rate, wet: 0.35 })) return;
      const ctx = this.ctx; if (!ctx || !this.noise) return;
      const t = ctx.currentTime;
      const noise = this.noise;
      const v = 0.85 + Math.random() * 0.3;
      const off = function () {
        return Math.random() * Math.max(0.01, noise.duration - 0.3);
      };
      const env = function (g, peak, atk, dec, delay) {
        const s = t + (delay || 0);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.linearRampToValueAtTime(peak, s + atk);
        g.gain.exponentialRampToValueAtTime(0.0001, s + dec);
      };

      // Тихий шаг по каменному полу: мягкий удар каблука, чуть запаздывающий
      // шорох подошвы и почти неслышный низкий «корпус». Уровень заметно ниже
      // прежнего, а отдача в зал идёт через уменьшенную посылку.
      const out = ctx.createGain(); out.gain.value = 0.20 * v;
      const wet = ctx.createGain(); wet.gain.value = 0.42;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = (Math.random() * 2 - 1) * 0.16;
        out.connect(pan); pan.connect(this.master);
      } else {
        out.connect(this.master);
      }
      out.connect(wet);
      if (this.verb) wet.connect(this.verb);
      if (this.echo) wet.connect(this.echo);

      // низкий, мягкий удар — фильтрованный шум, без резкого щелчка
      const heel = ctx.createBufferSource(); heel.buffer = noise;
      heel.playbackRate.value = 0.55 + Math.random() * 0.2;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 220 + Math.random() * 90; lp.Q.value = 0.6;
      const hg = ctx.createGain(); env(hg, 0.10 * v, 0.006, 0.085, 0);
      heel.connect(lp).connect(hg).connect(out);
      heel.start(t, off()); heel.stop(t + 0.12);

      // вес шага: очень короткий низкий тон, быстро уходящий в тишину
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = 78 + Math.random() * 16;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + 0.1);
      const og = ctx.createGain(); env(og, 0.035 * v, 0.004, 0.10, 0);
      o.connect(og).connect(out); o.start(t); o.stop(t + 0.12);

      // шорох подошвы — средние частоты, приходит на 12 мс позже удара
      const scuff = ctx.createBufferSource(); scuff.buffer = noise;
      scuff.playbackRate.value = 0.9 + Math.random() * 0.25;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 950 + Math.random() * 650; bp.Q.value = 0.65;
      const sg = ctx.createGain(); env(sg, 0.04 * v, 0.014, 0.12, 0.012);
      scuff.connect(bp).connect(sg).connect(out);
      scuff.start(t, off()); scuff.stop(t + 0.16);
    },
    door: function (heavy) {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime;
      const dur = heavy ? 1.6 : 1.15;
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(heavy ? 210 : 380, t);
      bp.frequency.linearRampToValueAtTime(heavy ? 900 : 1700, t + 0.45);
      bp.frequency.linearRampToValueAtTime(heavy ? 300 : 600, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(heavy ? 0.10 : 0.06, t + 0.18);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t); src.stop(t + dur + 0.1);
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(heavy ? 44 : 66, t);
      o.frequency.linearRampToValueAtTime(heavy ? 70 : 104, t + dur);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = heavy ? 240 : 340;
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(heavy ? 0.06 : 0.03, t + 0.25);
      og.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(lp).connect(og).connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    },
    beep: function () {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime;
      [0, 0.14].forEach(function (k, i) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(i ? 660 : 880, t + k);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + k);
        g.gain.linearRampToValueAtTime(0.035, t + k + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + k + 0.11);
        o.connect(g).connect(this.master);
        o.start(t + k); o.stop(t + k + 0.13);
      });
    },
    close: function () {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(300, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.2);
    },
    shut: function (heavy) {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime;
      // скольжение створки
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(heavy ? 260 : 520, t);
      bp.frequency.linearRampToValueAtTime(heavy ? 700 : 1200, t + 0.5);
      bp.frequency.linearRampToValueAtTime(heavy ? 220 : 400, t + 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(heavy ? 0.075 : 0.045, t + 0.12);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.9);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t); src.stop(t + 1.0);
      // удар створки о раму
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(heavy ? 62 : 96, t + 0.82);
      o.frequency.exponentialRampToValueAtTime(heavy ? 34 : 52, t + 1.12);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t + 0.82);
      og.gain.linearRampToValueAtTime(heavy ? 0.10 : 0.055, t + 0.86);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 1.16);
      o.connect(og).connect(this.master); o.start(t + 0.82); o.stop(t + 1.2);
    },
    clank: function () {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = this.noise;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = 900 + Math.random() * 900; bp.Q.value = 12;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.04, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      src.connect(bp).connect(g).connect(this.master);
      src.start(t); src.stop(t + 0.6);
    }
  };

  // iOS Safari иногда не оживляет контекст одним resume(): помогает короткий
  // тихий буфер, запущенный прямо в жесте. Он неслышим, но снимает блокировку
  // автоплея — после этого начинают работать гул, шаги, двери и голограмма.
  function unlockWebAudio() {
    const ctx = Snd.ctx;
    if (!ctx || ctx.state === 'running') return;
    if (ctx.state !== 'suspended' && ctx.state !== 'interrupted') return;
    try {
      const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 0.05)), ctx.sampleRate);
      const s = ctx.createBufferSource();
      s.buffer = b;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      s.connect(g).connect(ctx.destination);
      s.start(0);
      s.stop(ctx.currentTime + 0.05);
    } catch (e2) { /* не критично */ }
    try {
      const r = ctx.resume();
      if (r && r.catch) r.catch(function () {});
    } catch (e2) {}
  }

  // Настройка запасного <audio> разрядов делается один раз. Раньше она
  // повторялась на каждое keydown (в том числе на автоповтор при ходьбе) и
  // каждый раз обнуляла громкость электричества — звук выглядел выключающимся.
  let audioUnlocked = false;

  function audioOn() {
    if (params.get('still')) return;
    Snd.init();
    if (Snd.ctx && Snd.ctx.state !== 'running') unlockWebAudio();
    if (audioUnlocked) return;
    audioUnlocked = true;
    Snd.startMobile();   // только в первом жесте
    if (!Snd.sparkEl) return;
    // Запасной <audio> нужен там, где WebAudio может не заработать.
    // На мобильных (особенно iOS Safari) volume программно игнорируется,
    // поэтому preemptive fallback нельзя «включить тихо» — он сыграет в полную
    // громкость сразу при первом жесте. На touch не армим fallback заранее:
    // если WebAudio запустится — ок, если декод упадёт — catch включит fallback.
    if (TOUCH) return;
    Snd.sparkArmed = true;
    // Ни в коем случае не обнуляем volume: если разряды идут через этот
    // элемент, нажатие ходьбы выглядело бы как выключение электричества.
    Snd.sparkEl.muted = !!Snd.muted;
    try { const r = Snd.sparkEl.play(); if (r && r.catch) r.catch(function () {}); } catch (e2) {}
    setTimeout(function () {
      if (!Snd.sparkEl) return;
      const ctx = Snd.ctx;
      const webAudioOk = Snd.sparkGain && ctx && ctx.state === 'running';
      const webAudioPending = location.protocol !== 'file:' && !Snd.sparkGain && ctx && ctx.state === 'running' && !Snd.sparkErr;
      if (webAudioOk) {
        Snd.sparkArmed = false;
        Snd.sparkFallbackOn = false;
        Snd.sparkEl.muted = true;
        try { Snd.sparkEl.pause(); } catch (e2) {}
      } else if (webAudioPending) {
        Snd.sparkArmed = true; // startSparks()/catch решат позже
        Snd.sparkFallbackOn = false;
        Snd.sparkEl.muted = !!Snd.muted;
      } else {
        Snd.sparkFallbackOn = true;
        Snd.sparkEl.muted = !!Snd.muted;
      }
    }, 500);
  }

  let soundToastTimer = 0;
  function showSoundToast(text) {
    const el = document.getElementById('soundToast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(soundToastTimer);
    soundToastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  // Звук поднимаем сразу, ещё до первого нажатия: если браузер доверяет сайту
  // (разрешён автоплей или он уже набран по статистике взаимодействий), музей
  // и голограмма заговорят сами. Если нет — контекст останется suspended,
  // и его разбудит первое действие игрока (audioOn). Видео голограммы в этом
  // случае само сообщит, что ждёт нажатия.
  if (!params.get('still')) {
    Snd.init();
    if (Snd.ctx && Snd.ctx.state !== 'running' && Snd.ctx.resume) {
      const r = Snd.ctx.resume();
      if (r && r.catch) r.catch(function () { /* пустит после жеста */ });
    }
  }

  /* --------------------- осмотр экспонатов --------------------- */
  const raycaster = new THREE.Raycaster();
  const centerNdc = new THREE.Vector2(0, 0);
  const SKIP_MATS = { glass: 1, glassTint: 1, caseLight: 1, proxy: 1, glow: 1, crystal: 1, halo: 1, sheen: 1 };

  function pickExhibit() {
    camera.position.set(px, EYE, pz);
    camera.rotation.set(pitch, yaw, 0);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(centerNdc, camera);
    raycaster.far = USE_RANGE;
    const hits = raycaster.intersectObjects(proxies, false);
    let best = null;
    for (let i = 0; i < hits.length; i++) {
      const ex = hits[i].object.userData.exhibit;
      if (!ex) continue;
      // проверка перекрытия: ближайшая сплошная геометрия не должна быть раньше
      raycaster.far = hits[i].distance - 0.03;
      const blockers = raycaster.intersectObjects(scene.children, true);
      let blocked = false;
      for (let k = 0; k < blockers.length; k++) {
        const nm = blockers[k].object.material && blockers[k].object.material.name;
        if (nm && SKIP_MATS[nm]) continue;
        if (blockers[k].distance < hits[i].distance - 0.05) { blocked = true; break; }
      }
      if (!blocked) { best = ex; break; }
    }
    return best;
  }

  function openCard(ex) {
    activeEx = ex;
    cardOpen = true;
    if (TOUCH && resetTouchControls) resetTouchControls();
    const ei = exhibits.indexOf(ex);
    if (ei >= 0) { seenExhibits.add(ei); updateProgress(); }
    cardTitle.textContent = ex.title;
    cardBody.textContent = ex.body || '';
    if (cardEl) {
      cardEl.scrollTop = 0;
      cardShowRAF = requestAnimationFrame(function () {
        cardShowRAF = 0;
        if (cardOpen) cardEl.classList.add('show');
      });
    }
    if (cardOverlayEl) {
      cardOverlayRAF = requestAnimationFrame(function () {
        cardOverlayRAF = 0;
        if (cardOpen) cardOverlayEl.classList.add('show');
      });
    }
    Snd.card({ valve: !!(ex && ex.valveSound) });
  }
  function closeCard() {
    if (!cardOpen) return;
    cardOpen = false;
    if (TOUCH && resetTouchControls) resetTouchControls();
    activeEx = null;
    if (cardShowRAF) { cancelAnimationFrame(cardShowRAF); cardShowRAF = 0; }
    if (cardOverlayRAF) { cancelAnimationFrame(cardOverlayRAF); cardOverlayRAF = 0; }
    if (cardEl) cardEl.classList.remove('show');
    if (cardOverlayEl) cardOverlayEl.classList.remove('show');
  }
  function useAtCrosshair() {
    if (cardOpen) { closeCard(); return; }
    const ex = pickExhibit();
    if (ex) { openCard(ex); }
  }
  // E: у витрины открывает карточку, у проектора включает голограмму
  // (по той же подписи, что видит зритель), при открытой карточке — закрывает
  function examine() {
    // при открытой карточке E всегда закрывает её, даже если игрок
    // в движении и луч всё ещё лежит на экспонате
    if (cardOpen) { closeCard(); return; }
    if (!pickExhibit() && holoUnderKey()) {
      // включение отзывается тем же щелчком, что и карточки витрин.
      // Гашение щёлкает только если проектор был на виду: E по ещё не
      // поднявшемуся столбу не должно звучать в пустоте.
      if (TOUCH && resetTouchControls) resetTouchControls();
      const was = (HOLO.debug ? HOLO.debug() : null);
      const r = HOLO.toggle();
      if (r === 'on' || (r === 'off' && was && was.b >= 0)) Snd.card();
      return;
    }
    useAtCrosshair();
  }

  /* блик-подсказка у экспоната, на который смотрим */
  const hoverGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({
      map: TEX.glow, transparent: true, opacity: 0, color: 0xffcf8a,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false
    })
  );
  hoverGlow.renderOrder = 5;
  hoverGlow.visible = false;
  scene.add(hoverGlow);

  /* ------------------------- залы по z ------------------------- */
  const ZONES = [
    { min: 0, tag: 'VESTIBULE', sub: 'RECEPTION · MAP · HOLOGRAM' },
    { min: -16, tag: 'CRYSTAL GALLERY', sub: 'GALLERY I · XEN CRYSTAL' },
    { min: -30, tag: 'XENOBIOLOGY', sub: 'GALLERY II · XEN SPECIMENS' },
    { min: -49, tag: 'RESONANCE CHAMBER', sub: 'C-33 · ANTIMASS SPECTROMETER' },
    { min: -Infinity, tag: 'HALL OF HEROES', sub: 'PERSONNEL · HERO PORTRAITS' }
  ];
  function zoneFor(z) {
    for (let i = 0; i < ZONES.length; i++) if (z > ZONES[i].min) return ZONES[i];
    return ZONES[ZONES.length - 1];
  }

  // счётчик в правом нижнем углу: залы считаются при входе, экспонаты —
  // когда зритель реально открыл карточку клавишей E
  const visitedZones = new Set();
  const seenExhibits = new Set();
  const roomsProgressEl = document.getElementById('roomsProgress');
  const exhibitsProgressEl = document.getElementById('exhibitsProgress');
  function updateProgress() {
    if (roomsProgressEl) roomsProgressEl.textContent = visitedZones.size + '/' + ZONES.length;
    if (exhibitsProgressEl) exhibitsProgressEl.textContent = seenExhibits.size + '/' + exhibits.length;
  }
  let zoneShownAt = -99;
  let zonePrimed = false;        // первый кадр: на старте надпись не всплывает
  function updateZone() {
    const zn = zoneFor(pz);
    // при загрузке страницы название зала не показываем — оно нужно только
    // при переходе из зала в зал
    if (!zonePrimed) {
      zonePrimed = true;
      zoneTag = zn.tag;
      visitedZones.add(ZONES.indexOf(zn));
      updateProgress();
      return;
    }
    if (zn.tag !== zoneTag) {
      zoneTag = zn.tag;
      visitedZones.add(ZONES.indexOf(zn));
      updateProgress();
      zoneEl.innerHTML = zn.tag + '<small>' + zn.sub + '</small>';
      zoneEl.classList.add('show');
      zoneShownAt = elapsed;
    } else if (elapsed - zoneShownAt > 2.5) {
      zoneEl.classList.remove('show');
    }
  }

  /* ------------------------- HUD ------------------------- */
  // Голограмма — такой же объект, как экспонаты: подойдя и взглянув на неё,
  // зритель видит ту же подпись с клавишей. Возвращает состояние проектора,
  // если он в пределах 4 м и примерно впереди, иначе null.
  function holoUnderKey() {
    if (!window.HOLO || !HOLO.debug || !HOLO.toggle) return null;
    const d = HOLO.debug();
    if (!d || d.state === 'none') return null;
    const dx = -px, dz = 6.0 - pz;
    const dist = Math.hypot(dx, dz);
    if (dist > 4.0) return null;
    if (dist > 0.35) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      if ((dx * fx + dz * fz) / dist < 0.55) return null;
    }
    return d;
  }

  function holoRunning(d) {
    return d.state === 'playing' || d.state === 'fading' ||
      (d.state === 'idle' && d.triggered);
  }

  function drawHud() {
    hx.clearRect(0, 0, W, H);
    const amber = '#c8a24a';

    // прицел — маленький крест
    hx.fillStyle = 'rgba(214,178,96,0.72)';
    hx.fillRect(W / 2 - 4, H / 2, 3, 1);
    hx.fillRect(W / 2 + 2, H / 2, 3, 1);
    hx.fillRect(W / 2, H / 2 - 4, 1, 3);
    hx.fillRect(W / 2, H / 2 + 2, 1, 3);

    const holoKey = cardOpen ? null : holoUnderKey();
    if ((hovered || holoKey) && !cardOpen) {
      const a = (holoKey && !hovered) ? 0.9 : 0.55 + 0.35 * Math.min(1, hoverT / 0.5);
      hx.font = 'bold 7px ' + HUD_FONT;
      hx.textAlign = 'center';
      hx.textBaseline = 'top';
      const running = holoKey && !hovered && holoRunning(holoKey);
      const label = hovered ? 'E — EXAMINE'
        : running ? 'E — TURN OFF' : 'E — TURN ON';
      const tag = hovered ? hovered.tag
        : running ? 'HOLOGRAM · LIVE' : 'HOLOGRAM · STANDBY';
      hx.fillStyle = 'rgba(0,0,0,0.75)';
      hx.fillText(label, W / 2 + 1, H / 2 + 13);
      hx.fillStyle = 'rgba(216,178,92,' + a.toFixed(2) + ')';
      hx.fillText(label, W / 2, H / 2 + 12);
      hx.font = 'bold 6px ' + HUD_FONT;
      hx.fillStyle = 'rgba(150,140,110,0.85)';
      hx.fillText(tag, W / 2, H / 2 + 22);
      hx.textAlign = 'left';
    }

  }



  if (cardOverlayEl) {
    // закрываем по нажатию, а не по click: на телефоне браузер досылает
    // click уже после того, как карточка открылась, и она тут же закрывалась
    cardOverlayEl.addEventListener('pointerdown', function () {
      if (cardOpen) closeCard();
    });
  }

  /* ------------------------- ввод ------------------------- */
  const KEYMAP = {
    KeyW: 'fwd', ArrowUp: 'fwd',
    KeyS: 'back', ArrowDown: 'back',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'run', ShiftRight: 'run'
  };

  window.addEventListener('wheel', function (e) {
    e.preventDefault();
    audioOn();
  }, { passive: false });

  // На iOS Safari жест доверия — именно touchstart; pointerdown иногда приходит
  // уже после того, как браузер решил, что звук не разрешён.
  if (TOUCH) {
    document.addEventListener('touchstart', function () { audioOn(); },
      { passive: true, capture: true });
  }

  window.addEventListener('keydown', function (e) {
    const k = KEYMAP[e.code];
    if (k) { keys[k] = 1; e.preventDefault(); audioOn(); lockMouse(); return; }
    if (e.code === 'KeyE') { if (e.repeat) return; audioOn(); lockMouse(); examine(); return; }
    if (e.code === 'Escape') { closeCard(); return; }
    if (e.code === 'KeyM') {
      if (e.repeat) return;
      audioOn();
      Snd.setMuted(!Snd.muted);
      showSoundToast(Snd.muted ? 'Sound off' : 'Sound on');
    }
  });

  window.addEventListener('keyup', function (e) {
    const k = KEYMAP[e.code];
    if (k) { keys[k] = 0; e.preventDefault(); }
  });

  window.addEventListener('blur', function () {
    keys.fwd = keys.back = keys.left = keys.right = keys.run = 0;
  });

  const SENS = TOUCH ? 0.0048 : 0.0030;

  function lockMouse() {
    if (document.pointerLockElement === glCanvas) return;
    if (!glCanvas.requestPointerLock) return;
    try {
      const r = glCanvas.requestPointerLock();
      if (r && r.catch) r.catch(function () {});
    } catch (e) { /* браузер не дал — останется обзор движением мыши */ }
  }
  function wrapAngle(a) {
    const t = Math.PI * 2;
    return ((a + Math.PI) % t + t) % t - Math.PI;
  }
  function rotateView(dx, dy) {
    yaw = wrapAngle(yaw - dx * SENS);
    pitch -= dy * SENS;
    pitch = Math.max(-1.15, Math.min(1.15, pitch));
  }
  glCanvas.addEventListener('click', function (e) {
    audioOn();
    if (TOUCH || clickDrag > 8) return;
    if (document.pointerLockElement === glCanvas) return;
    lockMouse();
  });

  document.addEventListener('mousemove', function (e) {
    if (TOUCH) return;
    if (document.pointerLockElement !== glCanvas &&
        e.target !== glCanvas && e.target !== hudCanvas) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    if (dx || dy) rotateView(dx, dy);
  });

  document.addEventListener('pointerlockchange', function () {
    const locked = document.pointerLockElement === glCanvas;
    document.body.classList.toggle('locked', locked);
  });

  glCanvas.addEventListener('pointerdown', function (e) {
    if (TOUCH) return;
    audioOn();
    clickDrag = 0;
    if (document.pointerLockElement === glCanvas) return;
    if (e.pointerType === 'mouse') return;
    dragging = true; dragX = e.clientX; dragY = e.clientY;
    try { glCanvas.setPointerCapture(e.pointerId); } catch (err) { /* синтетическое событие */ }
  });
  glCanvas.addEventListener('pointermove', function (e) {
    if (!dragging || document.pointerLockElement === glCanvas) return;
    const dx = e.clientX - dragX, dy = e.clientY - dragY;
    dragX = e.clientX; dragY = e.clientY;
    clickDrag += Math.abs(dx) + Math.abs(dy);
    rotateView(dx, dy);
  });
  window.addEventListener('pointerup', function () {
    if (TOUCH) return; // на телефоне обзор привязан к pointerId в stage-обработчиках
    dragging = false;
  });
  window.addEventListener('pointercancel', function () {
    if (TOUCH) return;
    dragging = false;
  });

  /* ------------------------- размер ------------------------- */
  function resize() {
    applyViewScale();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('pageshow', function () {
    applyViewScale();
  });
  window.addEventListener('load', function () {
    requestAnimationFrame(function () {
      applyViewScale();
      requestAnimationFrame(applyViewScale);
    });
  });
  resize();

  /* ------------------------- цикл ------------------------- */
  const clock = new THREE.Clock();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const _UP = new THREE.Vector3(0, 1, 0);
  const _tmpV = new THREE.Vector3();

  function frame() {
    requestAnimationFrame(frame);
    let dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;

    // ---------- ходьба ----------
    let fwd = 0, strafe = 0;
    if (!cardOpen) {
      if (keys.fwd) fwd += 1;
      if (keys.back) fwd -= 1;
      if (keys.right) strafe += 1;
      if (keys.left) strafe -= 1;
    }
    const ilen = Math.hypot(fwd, strafe);
    if (ilen > 0) { fwd /= ilen; strafe /= ilen; }
    const spdMax = keys.run ? RUN : WALK;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const wantVX = (-sy * fwd + cy * strafe) * spdMax;
    const wantVZ = (-cy * fwd - sy * strafe) * spdMax;
    const acc = 1 - Math.exp(-dt * (ilen > 0 ? ACCEL : ACCEL * 1.7));
    vx += (wantVX - vx) * acc;
    vz += (wantVZ - vz) * acc;
    if (Math.abs(vx) < 0.02) vx = 0;
    if (Math.abs(vz) < 0.02) vz = 0;

    const oldX = px, oldZ = pz;
    if (walkable(px + vx * dt, pz)) px += vx * dt; else vx = 0;
    if (walkable(px, pz + vz * dt)) pz += vz * dt; else vz = 0;
    const moved = Math.hypot(px - oldX, pz - oldZ);
    bobDist += moved;
    // подсказка уходит, как только зритель реально пошёл (не от взгляда мышью)
    if (hintShown) {
      hintWalked += moved;
      if (hintWalked > 0.05) hideHint();
    }

    const spd = moved / Math.max(dt, 1e-4);
    const walkBlend = Math.min(1, spd / 1.6);
    const phase = (bobDist / STEP) * Math.PI;
    const bobY = Math.sin(phase) * 0.024 * walkBlend;
    const bobX = Math.cos(phase * 0.5) * 0.013 * walkBlend;
    const roll = Math.cos(phase * 0.5) * 0.005 * walkBlend;

    // подгрузка моделей по залам: качаем только то, к чему подходим
    if (level.updateLoad) level.updateLoad(pz);

    camera.position.set(px + bobX, EYE + bobY, pz);
    camera.rotation.set(pitch, yaw, roll);
    Snd.updateSparks(pz, dt);

    // шаги
    const k = Math.floor(bobDist / STEP + 0.0001);
    if (k !== lastStepIdx) {
      if (moved > 0.0005 && elapsed - lastStepAt > 0.20) {
        Snd.step(!!keys.run);
        lastStepAt = elapsed;
      }
      lastStepIdx = k;
    }

    // ---------- двери: раздвигаются при подходе, закрываются с задержкой ----------
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      // расстояние до проёма по прямой (не по каждой оси отдельно),
      // чтобы дверь не хлопала, когда проходишь мимо.
      // Створки трогаются не раньше чем за 2,5 м до проёма.
      const dx = Math.max(0, Math.abs(px) - d.w / 2);
      const dz = Math.abs(pz - d.z);
      const dist = Math.hypot(dx, dz);
      const near = dist < 2.5;
      if (near) {
        d.hold = 1.0;
        if (d.target !== 1) { d.target = 1; Snd.doorOpen(d.h > 3.1); }
      } else if (d.hold > 0) {
        d.hold -= dt;
        if (d.hold <= 0) { d.hold = 0; d.target = 0; Snd.shut(d.h > 3.1); }
      }
      // не даём закрыться, если игрок стоит в проёме
      if (Math.abs(pz - d.z) < 1.4 && Math.abs(px) < d.w / 2 + 0.5) d.target = 1;
      const rate = d.target === 1 ? 5.5 : 5.5;
      d.open += (d.target - d.open) * (1 - Math.exp(-dt * rate));
      if (d.target === 1 && d.open > 0.998) d.open = 1;
      if (d.target === 0 && d.open < 0.002) d.open = 0;
      for (let j = 0; j < d.leaves.length; j++) {
        const lf = d.leaves[j];
        lf.group.position.x = lf.side * lf.travel * d.open;
        // когда створка полностью ушла в стену — не рисуем её вовсе:
        // никаких выглядывающих кромок и просветов на стыке плоскостей
        if (!window.__forceLeaves) lf.group.visible = d.open < 0.965;
      }
    }

    // ---------- экспонаты: наведение ----------
    const hover = cardOpen ? null : pickExhibit();
    if (hover) {
      if (hover !== hovered) hoverT = 0;
      hoverT += dt;
      hovered = hover;
      hoverGlow.visible = true;
      hoverGlow.position.set(hover.x, hover.y, hover.z);
      hoverGlow.quaternion.copy(camera.quaternion);
      hoverGlow.material.opacity = 0.10 + 0.05 * Math.sin(elapsed * 3.4);
      hoverGlow.scale.setScalar(0.9 + 0.08 * Math.sin(elapsed * 2.1));
    } else {
      hovered = null;
      hoverGlow.visible = false;
    }
    if (cardOpen && activeEx) {
      // зал и ограждение расширены: старый радиус 5 м закрывал карточку
      // сразу у ленты, хотя экспонат всё ещё в поле зрения
      if (Math.hypot(px - activeEx.x, pz - activeEx.z) > 8.0) closeCard();
    }

    // ---------- анимация экспонатов ----------
    for (let i = 0; i < animated.crystals.length; i++) {
      const c = animated.crystals[i];
      if (c.group) {
        // камень просто медленно поворачивается: ни вспышек, ни ореолов —
        // всё «интересное» должно читаться по граням и свету, а не по магии
        c.group.rotation.y = elapsed * 0.16;
      } else if (c.mesh) {
        c.mesh.rotation.x += dt * c.sp * 0.6;
        c.mesh.rotation.y += dt * c.sp;
      }
    }
    for (let i = 0; i < animated.rings.length; i++) {
      const r = animated.rings[i];
      const sp = (r.speed === undefined ? 0.16 : r.speed);
      r.group.rotation.y = elapsed * sp;
      if (r.meshB) r.meshB.rotation.z = (r.tiltBase === undefined ? 0.35 : r.tiltBase) + Math.sin(elapsed * 0.5) * (r.tiltAmp === undefined ? 0.22 : r.tiltAmp);
    }
    for (let i = 0; i < animated.beacons.length; i++) {
      const b = animated.beacons[i];
      const f = 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(elapsed * 2.2)), 3);
      b.mat.color.setRGB(0.85 * f, 0.28 * f, 0.16 * f);
    }
    for (let i = 0; i < animated.rays.length; i++) {
      const ray = animated.rays[i];
      // Ровный столб света из центра: без билбординга к камере, только мягкая пульсация.
      ray.material.opacity = (i < 2 ? 0.38 : 0.72) + 0.10 * Math.sin(elapsed * 1.6 + i * 0.4);
    }
    for (let i = 0; i < animated.bolts.length; i++) {
      const b = animated.bolts[i];
      // Частые короткие разряды вверх: пять вспышек на цикл, дуги в разной фазе.
      const cycle = (elapsed * 2.2 + b.phase) % 1.9;
      let pulse = 0;
      if (cycle > 1.02 && cycle < 1.12) pulse = Math.max(pulse, 1 - Math.abs(cycle - 1.07) / 0.05);
      if (cycle > 1.18 && cycle < 1.29) pulse = Math.max(pulse, 0.9 - Math.abs(cycle - 1.235) / 0.055);
      if (cycle > 1.35 && cycle < 1.44) pulse = Math.max(pulse, 0.75 - Math.abs(cycle - 1.395) / 0.045);
      if (cycle > 1.52 && cycle < 1.61) pulse = Math.max(pulse, 0.6 - Math.abs(cycle - 1.565) / 0.045);
      if (cycle > 1.70 && cycle < 1.78) pulse = Math.max(pulse, 0.45 - Math.abs(cycle - 1.74) / 0.04);
      const flicker = pulse > 0 ? (0.55 + 0.45 * Math.sin(elapsed * 84 + i * 3.1)) : 0;
      const alpha = pulse * flicker;
      b.mat.opacity = alpha * 1.05;
      b.glowMat.opacity = alpha * 0.85;
      const segs = b.segs;
      let px = b.sx, py = b.y0, pz = b.sz;
      for (let j = 0; j < segs.length; j++) {
        const t = (j + 1) / segs.length;
        const wobble = pulse > 0 ? (1 - Math.abs(t - 0.5) * 1.2) : 0;
        const nx = b.sx + (b.ex - b.sx) * t + Math.sin(elapsed * 55 + j * 2.4 + i) * 0.14 * wobble;
        const ny = b.y0 + (b.y1 - b.y0) * t;
        const nz = b.sz + (b.ez - b.sz) * t + Math.cos(elapsed * 49 + j * 2.1 + i * 0.7) * 0.14 * wobble;
        const dx = nx - px, dy = ny - py, dz = nz - pz;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const seg = segs[j];
        seg.position.set((px + nx) * 0.5, (py + ny) * 0.5, -39.5 + (pz + nz) * 0.5);
        seg.scale.set(1, len, 1);
        seg.quaternion.setFromUnitVectors(_UP, _tmpV.set(dx / len, dy / len, dz / len));
        seg.visible = alpha > 0.02;
        px = nx; py = ny; pz = nz;
      }
    }
    for (let i = 0; i < animated.crabs.length; i++) {
      // вращающиеся экспонаты (хедкраб, лом): тот же темп, что у кристалла
      // Ксена — полный оборот примерно за 35 секунд, плюс еле заметное
      // покачивание по высоте: чучело не дышит, но и не выглядит вклеенным
      // в подушку
      const c = animated.crabs[i];
      // экспонаты на диске еле заметно покачиваются; у Нихиланта (он висит
      // в воздухе) амплитуда больше, а оборот медленнее — поэтому у записи
      // есть необязательные bob и speed.
      c.rig.position.y = c.y + Math.sin(elapsed * 0.7 + c.ph) * (c.bob === undefined ? 0.0018 : c.bob);
      c.rig.rotation.y = c.yaw + elapsed * TURN * (c.speed === undefined ? 1 : c.speed);
    }


    // экраны мониторов живут: журнал ползёт, курсор мигает (не чаще 11 Гц)
    if (window.TEX && window.TEX.tickScreens) window.TEX.tickScreens(elapsed);
    // телевизор на стойке: в кадр перерисовывается текущий кадр ролика
    if (window.TEX && window.TEX.tickTV) window.TEX.tickTV(elapsed);

    // голограмма в центре вестибюля: включается сама через HOLO.delay секунд.
    // Звук включения она запускает сама — в момент, когда кадр реально
    // поднимается (см. hologram.js), иначе щелчок проектора звучал раньше
    // картинки и оставался, даже если проектор уже выключили.
    if (holo) holo.update(elapsed, dt);

    // мигающая лампа в галерее
    for (let i = 0; i < level.flickerMats.length; i++) {
      const mat = level.flickerMats[i];
      const n = Math.sin(elapsed * 31.0) * Math.sin(elapsed * 7.3) + Math.sin(elapsed * 2.1) * 0.4;
      let v = 1.0;
      if (n < -0.55 && (Math.sin(elapsed * 91.0) > 0.2)) v = 0.12;
      else if (n < -0.25) v = 0.55 + Math.random() * 0.2;
      mat.color.setScalar(v);
    }
    if (level.flickerMats.length) {
      // свет лампы запечён — мигает только сама панель, этого достаточно
    }

    // редкий дальний лязг
    if (elapsed > nextClank) {
      Snd.clank();
      nextClank = elapsed + 16 + Math.random() * 20;
    }

    updateZone();

    if (fade > 0) {
      fade -= dt * 0.9;
      if (fade < 0) fade = 0;
    }

    // пылинки медленно плавают
    if (dust) {
      const arr = dust.pts.geometry.attributes.position.array;
      const bs = dust.base, ph = dust.phase;
      for (let i = 0; i < dust.count; i++) {
        const p = ph[i];
        const i3 = i * 3;
        arr[i3] = bs[i3] + Math.sin(elapsed * 0.17 + p) * 0.14;
        arr[i3 + 1] = bs[i3 + 1] + Math.sin(elapsed * 0.23 + p * 1.7) * 0.20;
        arr[i3 + 2] = bs[i3 + 2] + Math.cos(elapsed * 0.13 + p) * 0.14;
      }
      dust.pts.geometry.attributes.position.needsUpdate = true;
    }

    postMat.uniforms.uTime.value = elapsed;
    postMat.uniforms.uFade.value = fade;

    drawHud();

    // проход для размытия: те же стены и экспонаты, но без самих стёкол.
    // Дорогой второй рендер запускаем рядом с матовыми дверями каждый кадр,
    // а далеко — раз в несколько кадров: это сохраняет экономию, но убирает
    // заметный "прыжок/залипание" размытия при пересечении границы радиуса.
    if (blurPanes.length) {
      let nearBlur = !blurReady;
      if (!nearBlur) {
        for (let i = 0; i < blurPanePos.length; i += 2) {
          const dx = px - blurPanePos[i];
          const dz = pz - blurPanePos[i + 1];
          if (dx * dx + dz * dz < BLUR_NEAR2) { nearBlur = true; break; }
        }
      }
      let needBlur = nearBlur;
      if (!needBlur) {
        if (blurSkip <= 0) { needBlur = true; blurSkip = 3; }
        else blurSkip -= 1;
      } else {
        blurSkip = 0;
      }
      if (needBlur) {
        for (let i = 0; i < blurPanes.length; i++) blurPanes[i].visible = false;
        renderer.setRenderTarget(rtGlass);
        renderer.render(scene, camera);
        for (let i = 0; i < blurPanes.length; i++) blurPanes[i].visible = true;
        const bsh = blurPanes[0].material.userData.shader;
        if (bsh) bsh.uniforms.uBlurTex.value = rtGlass.texture;
        blurReady = true;
      }
    }

    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);

    // «кинескоп» включаем, когда под ним уже есть настоящий кадр сцены
    if (CRT_BOOT && ++bootFrames === 2) {
      // включение кинескопа ждёт, пока прелоадер растворится: иначе вся
      // анимация включения проходит за чёрным экраном
      if (window.__pre) window.__pre.onDone(crtBoot); else crtBoot();
    }
  }

  /* ------------------------- отладка ------------------------- */
  window.__dbg = function () {
    return {
      x: +px.toFixed(3), z: +pz.toFixed(3),
      yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3),
      hall: zoneTag,
      hovered: hovered ? hovered.title : null,
      card: cardOpen ? (activeEx ? activeEx.title : true) : false,
      doors: doors.map(function (d) { return { z: d.z, open: +d.open.toFixed(2) }; }),
      exhibits: exhibits.length,
      progress: {
        rooms: visitedZones.size + '/' + ZONES.length,
        exhibits: seenExhibits.size + '/' + exhibits.length
      },
      holo: holo ? holo.debug() : null,
      holoKey: (function () {
        const d = holoUnderKey();
        if (!d) return null;
        return holoRunning(d) ? 'TURN OFF' : 'TURN ON';
      })(),
      errs: window.__errs.length
    };
  };
  window.__snd = Snd;

  window.__look = function (deg, pdeg) {
    yaw = wrapAngle(deg * Math.PI / 180);
    if (pdeg !== undefined) pitch = Math.max(-1.15, Math.min(1.15, pdeg * Math.PI / 180));
  };
  window.__go = function (x, z, deg) {
    px = x; pz = z; vx = 0; vz = 0;
    if (deg !== undefined) yaw = wrapAngle(deg * Math.PI / 180);
  };
  window.__pos = function () { return { x: px, z: pz, walked: hintWalked, hint: hintShown }; };
  window.__exhibits = function () {
    return exhibits.map(function (e) {
      return { tag: e.tag, title: e.title, x: e.x, y: e.y, z: e.z };
    });
  };
  window.__stats = function () {
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const buf = new Uint8Array(W * H * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    let sum = 0, nz = 0, max = 0;
    const hist = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < buf.length; i += 4) {
      const l = (buf[i] * 0.299 + buf[i + 1] * 0.587 + buf[i + 2] * 0.114) / 255;
      sum += l; if (l > 0.02) nz++; if (l > max) max = l;
      hist[Math.min(7, Math.floor(l * 8))]++;
    }
    const n = W * H;
    let csum = 0;
    for (let y = H / 2 - 2; y <= H / 2 + 2; y++) {
      for (let x = W / 2 - 2; x <= W / 2 + 2; x++) {
        const i = ((y | 0) * W + (x | 0)) * 4;
        csum += (buf[i] * 0.299 + buf[i + 1] * 0.587 + buf[i + 2] * 0.114) / 255;
      }
    }
    return {
      mean: +(sum / n).toFixed(4),
      center: +(csum / 25).toFixed(4),
      lit: +(nz / n).toFixed(3),
      max: +max.toFixed(3),
      hist: hist.map(function (v) { return +(v / n).toFixed(3); })
    };
  };
  window.__cardState = function () {
    return { open: cardOpen, title: activeEx && activeEx.title, showRAF: !!cardShowRAF, overlayRAF: !!cardOverlayRAF };
  };
  window.__openNear = function () {
    const ex = pickExhibit();
    if (!ex) return null;
    openCard(ex);
    return ex.title;
  };
  window.__hoverTest = function () {
    const ex = pickExhibit();
    return ex ? ex.title : null;
  };
  window.__ray = function (far) {
    camera.position.set(px, EYE, pz);
    camera.rotation.set(pitch, yaw, 0);
    camera.updateMatrixWorld();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(0, 0), camera);
    rc.far = far || 40;
    return rc.intersectObjects(scene.children, true).slice(0, 8).map(function (h) {
      const m = h.object.material;
      return {
        d: +h.distance.toFixed(2),
        mat: m ? m.name : null,
        type: h.object.type,
        tr: !!(m && m.transparent),
        p: [+h.object.position.x.toFixed(1), +h.object.position.y.toFixed(1), +h.object.position.z.toFixed(1)]
      };
    });
  };
  window.__closeCard = closeCard;
  window.__click = function () { useAtCrosshair(); };
  window.__examine = examine;
  /* Включение экрана как у старого кинескопа (по образцу
     crt-power-on.html): точка в центре -> яркая линия во всю ширину ->
     кадр расходится вверх и вниз -> всплеск помех -> прогрев по цвету.
     Всё это время сам #view масштабируется, поэтому в кадре не видно
     ни чёрных полос, ни скачка: картинка действительно «раскрывается».
     Запускается один раз, только после первого настоящего кадра. */
  function crtBoot() {
    if (!CRT_BOOT) return;
    const view = viewEl;
    const dot = document.getElementById('crtDot');
    const glow = document.getElementById('crtGlow');
    const noise = document.getElementById('crtNoise');
    if (!view || !dot || !glow || !noise) { view.style.opacity = ''; return; }

    // кадр ещё прозрачный и не масштабирован — меряем его настоящий прямоугольник
    const rect = view.getBoundingClientRect();
    dot.style.left = (rect.left + rect.width / 2) + 'px';
    dot.style.top = (rect.top + rect.height / 2) + 'px';
    view.style.opacity = '';
    view.classList.add('boot');

    const T = 1700;

    // геометрия кинескопа: точка -> линия -> кадр, с прогревом цвета
    const geo = [
      { transform: 'scale(0.003, 0.004)', filter: 'brightness(3) saturate(.3) blur(2px)', opacity: 0, offset: 0 },
      { transform: 'scale(0.003, 0.004)', filter: 'brightness(3) saturate(.35) blur(2px)', opacity: 1, offset: 0.10, easing: 'cubic-bezier(.55,0,.25,1)' },
      { transform: 'scale(1, 0.004)', filter: 'brightness(3) saturate(.4) blur(1.6px)', opacity: 1, offset: 0.42 },
      { transform: 'scale(1, 0.004)', filter: 'brightness(3) saturate(.5) blur(1.4px)', opacity: 1, offset: 0.50, easing: 'cubic-bezier(.25,.8,.3,1)' },
      { transform: 'scale(1, 1)', filter: 'brightness(1.6) saturate(.85) blur(.5px)', opacity: 1, offset: 0.86 },
      { transform: 'scale(1, 1)', filter: 'brightness(1) saturate(1) blur(0px)', opacity: 1, offset: 1 }
    ];
    const anim = view.animate(geo, { duration: T, fill: 'none' });

    // вспышка точки в самом начале
    dot.animate([
      { opacity: 0, transform: 'scale(.6)' },
      { opacity: 1, transform: 'scale(1.35)', offset: 0.4 },
      { opacity: 0, transform: 'scale(.8)' }
    ], { duration: T * 0.22, fill: 'none', easing: 'ease-out' });

    // свечение, которое при сжатии кадра и даёт яркую горизонтальную линию
    glow.animate([
      { opacity: 0, offset: 0 },
      { opacity: 0.55, offset: 0.12 },
      { opacity: 1, offset: 0.42 },
      { opacity: 0.85, offset: 0.60 },
      { opacity: 0.35, offset: 0.82 },
      { opacity: 0, offset: 1 }
    ], { duration: T * 0.96, fill: 'none' });

    // помехи: короткий всплеск на раскрытии, потом гаснут
    const nctx = noise.getContext('2d');
    const nimg = nctx.createImageData(noise.width, noise.height);
    let raf = 0;
    function drawNoise() {
      const d = nimg.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        // помехи тёплые, в цвет латунных табличек, а не белый шум
        d[i] = v;
        d[i + 1] = (v * 0.84) | 0;
        d[i + 2] = (v * 0.55) | 0;
        d[i + 3] = 255;
      }
      nctx.putImageData(nimg, 0, 0);
      raf = requestAnimationFrame(drawNoise);
    }
    drawNoise();
    noise.animate([
      { opacity: 0, offset: 0 },
      { opacity: 0.20, offset: 0.18 },
      { opacity: 0.07, offset: 0.55 },
      { opacity: 0.006, offset: 1 }
    ], { duration: 1200, delay: T * 0.46, fill: 'none', easing: 'ease-out' });

    // почта (она снаружи кадра) проявляется в тот момент, когда нижний край
    // раскрывающегося кадра проходит её линию, — одновременно со строкой WASD.
    // По ключевым кадрам край доходит до неё на ~1050 мс из 1700, поэтому
    // старт берём в 60 % длительности, а не в самом конце анимации.
    const mailReveal = setTimeout(function () {
      bootWaitEl.classList.remove('crt-wait');
    }, T * 0.60);

    const finish = function () {
      cancelAnimationFrame(raf);
      clearTimeout(mailReveal);
      view.classList.remove('boot');
      bootWaitEl.classList.remove('crt-wait');
      try { anim.cancel(); } catch (e) { /* ignore */ }
    };
    anim.addEventListener('finish', finish);
    // страховка, если finish по какой-то причине не придёт
    setTimeout(finish, T + 1200);
  }

  window.__ready = true;

  frame();
})();
