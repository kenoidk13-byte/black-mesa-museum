/* ------------------------------------------------------------------
   museum.js — планировка музея «Black Mesa Archive»:
   вестибюль → галерея картин → ксенобиология → зал резонанса.
   Свет запекается в вершины, как в оригинальном коридоре.
   ---------------------------------------------------------------- */
(function () {
  'use strict';
  const V = THREE.Vector3;

  /* ---------------- залы ---------------- */
  // Высота потолков. Одна ручка на весь музей: 1.5 поднимает все залы
  // в полтора раза. Свет запекается от ламп, которые висят на прежней
  // высоте, поэтому растут только стены и потолки, а пол и витрины
  // освещены как раньше.
  // После пробы 1.5 потолок опустили на 15%: 1.5 * 0.85 = 1.275.
  // Дальше залы разошлись: галерея, ксенобиология и герои поднялись
  // ещё на 10%, вестибюль опустили ещё (он ниже остальных), а зал
  // резонанса — самый высокий — стоит на +30% и не меняется.
  const CEIL = 1.275;
  const CEIL_OTHER = 1.10;
  const ENTRY_DROP = 0.72;
  const RES_EXTRA = 1.30;
  const RES_SCALE = 1.30;   // общий масштаб зала резонанса и установки
  const HALLS = {
    entry: { x0: -7.0, x1: 7.0, z0: 0.0, z1: 12.0, h: 4.10 * CEIL * CEIL_OTHER * ENTRY_DROP },
    art:   { x0: -8.0, x1: 8.0, z0: -16.0, z1: 0.0, h: 4.60 * CEIL * CEIL_OTHER },
    // ксенобиология вытянута на 3 метра: в ней помещается четвёртый ряд
    // витрин (вортигонт слева, тентакл справа). Зал резонанса удлинён
    // вперёд и назад (более продолговатый); зал героев сдвинут назад целиком,
    // без изменения размеров/пропорций.
    bio:   { x0: -6.5, x1: 6.5, z0: -30.0, z1: -16.0, h: 4.20 * CEIL * CEIL_OTHER },
    // потолок зала резонанса поднят ещё на 2 м под разряды вверх
    res:   { x0: -11.7, x1: 11.7, z0: -51.85, z1: -30.0, h: (6.40 * CEIL * RES_EXTRA + 2.0) * RES_SCALE },
    heroes:{ x0: -7.0, x1: 7.0, z0: -65.85, z1: -51.85, h: 4.40 * CEIL * CEIL_OTHER }
  };
  // все проёмы одного размера и одной конструкции: раздвижные створки.
  // Входная дверь в вестибюле (z = 0) остаётся как была: глухое матовое
  // полотно, за ним главный экспонат, и оно должно открываться, когда
  // створки разъедутся, а не просвечивать.
  // Остальные три — матовое, но НЕ наглухо: сквозь них угадываются очертания
  // следующего зала, при этом стекло остаётся приглушённым, не прозрачным.
  const DOORS = [
    { z: 0.0,   w: 3.4, h: 3.00, style: 'frost',   tag: 'GALLERY I' },
    { z: -16.0, w: 3.4, h: 3.00, style: 'frosted', tag: 'GALLERY II' },
    { z: -30.0, w: 3.4, h: 3.00, style: 'frosted', tag: 'RESONANCE CHAMBER' },
    { z: -51.85, w: 3.4, h: 3.00, style: 'frosted', tag: 'HEROES OF BLACK MESA' }
  ];

  const AMB = [0.125, 0.130, 0.138];
  const LIGHTS = [];
  function addLight(x, y, z, r, g, b, i, rad, pool, poolR) {
    LIGHTS.push({ p: new V(x, y, z), c: [r, g, b], i: i, r: rad, pool: pool || 0, poolR: poolR || 3.0 });
  }

  let group = null;
  const exhibits = [];        // интерактивные экспонаты
  const colliders = [];       // [x, z, w, d]
  const rings = [];          // [cx, cz, r] — ограждения из канатов, сквозь них не пройти
  const doors = [];           // автоматические створки
  const animated = { crystals: [], rings: [], beacons: [], rays: [], crabs: [], bolts: [] };
  const flickerMats = [];

  /* --------------- ленивая подгрузка тяжёлых моделей ---------------
     Раньше все девять GLB начинали качаться сразу при входе — 17 МБ
     в холодную. Теперь каждая модель стартует, когда посетитель
     подходит к её залу ближе чем на LOAD_RADIUS метров (и сразу, если
     он уже там: стартовая точка, переход по ?z=, тесты). */
  const PENDING = [];
  const LOAD_RADIUS = 16;
  function lazyLoad(z, start) { PENDING.push({ z: z, start: start, done: false }); }
  function pumpLoads(z) {
    for (let i = 0; i < PENDING.length; i++) {
      const it = PENDING[i];
      if (!it.done && Math.abs(z - it.z) <= LOAD_RADIUS) { it.done = true; it.start(); }
    }
  }
  function glbLoader() {
    const l = new THREE.GLTFLoader();
    if (window.MeshoptDecoder) l.setMeshoptDecoder(window.MeshoptDecoder);
    return l;
  }
  /* модель по сети — с отложенным стартом */
  function gltfLoad(z, url, ok, err) {
    lazyLoad(z, function () { glbLoader().load(url, ok, undefined, err); });
  }
  /* модель, которая должна быть готова сразу: кристалл виден из вестибюля,
     поэтому его нельзя подгружать «по подходу» — иначе посетитель сначала
     видит процедурную заготовку, а потом она подменяется сканом */
  function gltfLoadNow(url, ok, err) {
    glbLoader().load(url, ok, undefined, err);
  }

  /* ---------------- материалы ---------------- */
  function mat(tex, extra) {
    return new THREE.MeshBasicMaterial(Object.assign({ map: tex, vertexColors: true, fog: true }, extra || {}));
  }
  function matLit(tex) {
    return new THREE.MeshBasicMaterial({ map: tex, fog: true });
  }
  let M = null;
  function makeMaterials() {
    M = {
      wall: mat(TEX.wall),
      lower: mat(TEX.lower),
      floor: mat(TEX.marble),
      resFloor: mat(TEX.floor),
      ceil: mat(TEX.ceil),
      resCeil: mat(TEX.ceil, { color: 0x6a7070 }),
      metal: mat(TEX.metal),
      metalFlat: new THREE.MeshBasicMaterial({ map: TEX.metal, fog: true }),
      // обвязка створок двери: 6-сантиметровые планки. Текстуру металла
      // на них натягивать нельзя — весь рисунок сжимается в полоску в
      // пару пикселей и начинает «рябить» муаром. Красим светом.
      metalBar: new THREE.MeshBasicMaterial({
        color: 0x3d423b, vertexColors: true, fog: true
      }),
      // рама проёма: стойки и перекладина 0,18 м. Текстура металла на такой
      // узкой плоскости сжимается в полоску и рябит — красим светом.
      metalFrame: new THREE.MeshBasicMaterial({
        // рама была почти чёрной: держим её заметно темнее стены, иначе
        // дверной проём теряет контур
        color: 0x1b1e19, vertexColors: true, fog: true
      }),
      metalDark: mat(TEX.metalDark),
      heavyFlat: new THREE.MeshBasicMaterial({ map: TEX.heavyDoor, fog: true }),
      pipe: mat(TEX.pipe),
      vent: mat(TEX.vent),
      hazard: mat(TEX.hazard),
      // разметка на полу у стеклянных проёмов: ровные полосы из плоских
      // прямоугольников. Текстура hazard на такой полосе шла швом каждые
      // полметра (период штриха 24 px не делит 64 px), из-за него разметка
      // читалась кривой, а шум текстуры добавлял рябь.
      hazardFloor: mat(TEX.hazardFloor),
      door: mat(TEX.door),
      heavy: mat(TEX.heavyDoor),
      wood: mat(TEX.wood),
      velvet: mat(TEX.velvet),
      brass: mat(TEX.brass),
      light: matLit(TEX.light),
      screen: matLit(TEX.screen),
      // кинескоп на стойке смотрителя: на него зациклено видео из textures.js
      tv: new THREE.MeshBasicMaterial({ map: TEX.tv, fog: true }),
      banner: matLit(TEX.banner),
      signExit: matLit(TEX.signExit),
      signSector: matLit(TEX.signSector),
      zoneEntry: matLit(TEX.zoneEntry),
      zoneGallery: matLit(TEX.zoneGallery),
      zoneBio: matLit(TEX.zoneBio),
      zoneRes: matLit(TEX.zoneRes),
      zoneHeroes: matLit(TEX.zoneHeroes),
      zoneSoon: matLit(TEX.zoneSoon),
      addressPlate: matLit(TEX.addressPlate),
      notice: matLit(TEX.notice),
      glass: new THREE.MeshBasicMaterial({
        map: TEX.glass, transparent: true, opacity: 1, side: THREE.DoubleSide,
        depthWrite: false, fog: true
      }),
      glassTint: new THREE.MeshBasicMaterial({
        color: 0x9fd8cf, transparent: true, opacity: 0.16, side: THREE.DoubleSide,
        depthWrite: false, fog: true
      }),
      // матовое стекло входной двери вестибюля: непрозрачное, поэтому
      // кристалл из вестибюля не просвечивает и не спойлерится
      frost: new THREE.MeshBasicMaterial({
        map: TEX.frost, vertexColors: true, side: THREE.DoubleSide, fog: true,
        // полотно притемнено: голограмма в вестибюле висит прямо перед ним,
        // и на светлой матовой плите её картинка терялась
        color: 0x868b86
      }),
      // матовые внутренние двери: того же холодного стеклянного оттенка,
      // что и обычные стеклянные створки, но приглушённого и полупрозрачного.
      // Настоящее размытие берётся из отдельного прохода сцены без стёкол
      // (main.js): сквозь полотно видно то, что за дверью, но без деталей.
      frosted: (function () {
        const m = new THREE.MeshBasicMaterial({
          map: TEX.frost, color: 0xc2d6d1, side: THREE.DoubleSide, fog: true,
          transparent: true, opacity: 0.88, depthWrite: false,
          alphaMap: TEX.frostBlur
        });
        m.onBeforeCompile = function (sh) {
          sh.uniforms.uBlurTex = { value: null };
          sh.uniforms.uRes = { value: new THREE.Vector2(640, 360) };
          sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>',
              '#include <common>\nuniform sampler2D uBlurTex;\nuniform vec2 uRes;')
            .replace('#include <map_fragment>', `#include <map_fragment>
              vec2 buv = gl_FragCoord.xy / uRes;
              vec3 bsum = vec3(0.0);
              float bw = 0.0;
              for (int by = -2; by <= 2; by++) {
                for (int bx = -2; bx <= 2; bx++) {
                  float w = 1.0 - 0.13 * float(abs(bx) + abs(by));
                  bsum += texture2D(uBlurTex, buv + vec2(float(bx) * 0.014,
                    float(by) * 0.025)).rgb * w;
                  bw += w;
                }
              }
              diffuseColor.rgb = mix(diffuseColor.rgb,
                (bsum / bw) * vec3(0.82, 0.90, 0.88) + vec3(0.045), 0.92);
            `);
          m.userData.shader = sh;
        };
        return m;
      })(),
      // витрины с подсветкой изнутри
      caseLight: new THREE.MeshBasicMaterial({ color: 0xbfe8d8, transparent: true, opacity: 0.10, depthWrite: false }),
      proxy: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      bone: mat(TEX.bone),
      glow: new THREE.MeshBasicMaterial({
        map: TEX.glow, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false
      }),
      // ореол вокруг лампы и «мокрый» отблеск на полу
      halo: new THREE.MeshBasicMaterial({
        map: TEX.glow, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false, color: 0xffeccf
      }),
      sheen: new THREE.MeshBasicMaterial({
        map: TEX.glow, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: true, color: 0xfff0da
      })
    };
    Object.keys(M).forEach(function (k) { if (M[k]) M[k].name = k; });
  }

  /* ---------------- запечённый свет ---------------- */
  function shadeAt(px, py, pz, nx, ny, nz, out) {
    let r = AMB[0], g = AMB[1], b = AMB[2];
    for (let k = 0; k < LIGHTS.length; k++) {
      const L = LIGHTS[k];
      const dx = L.p.x - px, dy = L.p.y - py, dz = L.p.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > L.r * L.r) continue;
      const d = Math.sqrt(d2) || 1e-4;
      let t = 1 - d / L.r; t = t * t;
      const nd = (dx * nx + dy * ny + dz * nz) / d;
      const wrap = 0.16 + 0.84 * Math.max(0, nd);
      const f = t * wrap * L.i;
      r += L.c[0] * f; g += L.c[1] * f; b += L.c[2] * f;
      if (L.pool > 0 && ny > 0) {
        const hd = Math.sqrt(dx * dx + dz * dz);
        if (hd < L.poolR) {
          const k2 = 1 - hd / L.poolR;
          const f2 = L.pool * k2 * k2 * ny;
          r += L.c[0] * f2; g += L.c[1] * f2; b += L.c[2] * f2;
        }
      }
    }
    out[0] = r > 1 ? 1 : r;
    out[1] = g > 1 ? 1 : g;
    out[2] = b > 1 ? 1 : b;
  }

  const _c = [0, 0, 0];
  function bakeGeometry(geo, matrix) {
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const v = new V(), n = new V();
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      shadeAt(v.x, v.y, v.z, n.x, n.y, n.z, _c);
      col[i * 3] = _c[0]; col[i * 3 + 1] = _c[1]; col[i * 3 + 2] = _c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  /* ---------------- поверхности ---------------- */
  function quad(p0, p1, p2, p3, material, opts) {
    opts = opts || {};
    const u = new V().subVectors(p1, p0);
    const w = new V().subVectors(p3, p0);
    const n = new V().crossVectors(u, w).normalize();
    const lu = u.length(), lv = w.length();
    const tileU = opts.tileU || opts.tile || 2;
    const tileV = opts.tileV || opts.tile || tileU;
    const su = opts.su || Math.max(1, Math.min(26, Math.round(lu / 0.95)));
    const sv = opts.sv || Math.max(1, Math.min(26, Math.round(lv / 0.95)));
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const c = [0, 0, 0];
    for (let j = 0; j <= sv; j++) {
      for (let i = 0; i <= su; i++) {
        const fu = i / su, fv = j / sv;
        const x = p0.x + u.x * fu + w.x * fv;
        const y = p0.y + u.y * fu + w.y * fv;
        const z = p0.z + u.z * fu + w.z * fv;
        pos.push(x, y, z);
        nor.push(n.x, n.y, n.z);
        if (opts.uvWorld) {
          // UV от мировых координат: рисунок пола продолжается сквозь проём,
          // а не начинается заново в каждом зале со своим масштабом
          uv.push(x / tileU + (opts.uo || 0), z / tileV + (opts.vo || 0));
        } else {
          uv.push(fu * lu / tileU + (opts.uo || 0), fv * lv / tileV + (opts.vo || 0));
        }
        shadeAt(x, y, z, n.x, n.y, n.z, c);
        col.push(c[0], c[1], c[2]);
      }
    }
    for (let j = 0; j < sv; j++) {
      for (let i = 0; i < su; i++) {
        const a = j * (su + 1) + i, b = a + 1, cc = a + su + 1, d = cc + 1;
        idx.push(a, b, d, a, d, cc);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, material);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }

  function floorQ(x0, x1, z0, z1, y, material, opts) {
    return quad(new V(x0, y, z1), new V(x1, y, z1), new V(x1, y, z0), new V(x0, y, z0), material, opts);
  }
  function ceilQ(x0, x1, z0, z1, y, material, opts) {
    return quad(new V(x0, y, z0), new V(x1, y, z0), new V(x1, y, z1), new V(x0, y, z1), material, opts);
  }
  function wallZ(z, x0, x1, y0, y1, facing, material, opts) {
    if (facing > 0) return quad(new V(x0, y0, z), new V(x1, y0, z), new V(x1, y1, z), new V(x0, y1, z), material, opts);
    return quad(new V(x1, y0, z), new V(x0, y0, z), new V(x0, y1, z), new V(x1, y1, z), material, opts);
  }
  function wallX(x, z0, z1, y0, y1, facing, material, opts) {
    if (facing > 0) return quad(new V(x, y0, z1), new V(x, y0, z0), new V(x, y1, z0), new V(x, y1, z1), material, opts);
    return quad(new V(x, y0, z0), new V(x, y0, z1), new V(x, y1, z1), new V(x, y1, z0), material, opts);
  }
  function wallWainscotZ(z, x0, x1, y0, y1, facing) {
    const split = Math.min(y0 + 1.15, y1);
    const oLo = { tileU: 1.6, tileV: 1.15, su: Math.max(1, Math.round(Math.abs(x1 - x0) / 1.6)), sv: 1 };
    const oUp = { tile: 2.0, su: Math.max(1, Math.round(Math.abs(x1 - x0) / 1.0)), sv: Math.max(1, Math.round((y1 - split) / 1.0)) };
    wallZ(z, x0, x1, y0, split, facing, M.lower, oLo);
    wallZ(z, x0, x1, split, y1, facing, M.wall, oUp);
    wallZ(z + facing * 0.008, x0, x1, split - 0.05, split + 0.01, facing, M.metal, { tileU: 1, tileV: 1 });
  }
  function wallWainscotX(x, z0, z1, y0, y1, facing) {
    const split = Math.min(y0 + 1.15, y1);
    const oLo = { tileU: 1.6, tileV: 1.15, su: Math.max(1, Math.round(Math.abs(z1 - z0) / 1.6)), sv: 1 };
    const oUp = { tile: 2.0, su: Math.max(1, Math.round(Math.abs(z1 - z0) / 1.0)), sv: Math.max(1, Math.round((y1 - split) / 1.0)) };
    wallX(x, z0, z1, y0, split, facing, M.lower, oLo);
    wallX(x, z0, z1, split, y1, facing, M.wall, oUp);
    wallX(x + facing * 0.008, z0, z1, split - 0.05, split + 0.01, facing, M.metal, { tileU: 1, tileV: 1 });
  }

  /* ---------------- детали ---------------- */
  function addBox(w, h, d, x, y, z, material, ry) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  function addCyl(rt, rb, h, seg, x, y, z, material, axis) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, false);
    const m = new THREE.Mesh(geo, material);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    else if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  function addSphere(r, x, y, z, material, sx, sy, sz, seg) {
    const geo = new THREE.SphereGeometry(r, seg || 10, seg ? Math.max(6, seg - 2) : 8);
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.scale.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  /* стержень между двумя точками — тросы ограждений, тяги */
  function addRod(x1, y1, z1, x2, y2, z2, r, material, seg) {
    const a = new V(x1, y1, z1), b = new V(x2, y2, z2);
    const d = new V().subVectors(b, a);
    const len = d.length();
    if (len < 1e-4) return null;
    const geo = new THREE.CylinderGeometry(r, r, len, seg || 5);
    const m = new THREE.Mesh(geo, material);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new V(0, 1, 0), d.clone().normalize());
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  /* коробка с поворотом по X/Z — наклонные панели, крышки, экраны */
  function addBoxRot(w, h, d, x, y, z, material, rx, ry, rz) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  function addCone(r, h, seg, x, y, z, material, rx, ry, rz) {
    const geo = new THREE.ConeGeometry(r, h, seg || 6);
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.updateMatrix();
    bakeGeometry(geo, m.matrix);
    m.matrixAutoUpdate = false;
    group.add(m);
    return m;
  }
  /* самосветящиеся мелочи: светодиоды, экраны, индикаторы */
  function ledMat(hex, intensity) {
    const c = new THREE.Color(hex).multiplyScalar(intensity === undefined ? 1 : intensity);
    return new THREE.MeshBasicMaterial({ color: c, fog: true });
  }

  /* мягкое световое пятно на плоскости (радиальный градиент без границ) */
  function spotPool(x, y, z, w, h, nx, nz, colorHex, op) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: TEX.glow, color: colorHex, transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: false
    }));
    m.position.set(x, y, z);
    m.lookAt(x + nx, y, z + nz);
    m.renderOrder = 2;
    m.raycast = function () {};
    group.add(m);
    return m;
  }
  /* рассеянная «ванна» света на полотне: сверху ярче, книзу и по краям
     плавно сходит на ноль — никаких резких границ пятна */
  function washPool(x, y, z, w, h, nx, nz, colorHex, op) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
      map: TEX.wash, color: colorHex, transparent: true, opacity: op,
      blending: THREE.AdditiveBlending, depthWrite: false,
      side: THREE.DoubleSide, fog: false
    }));
    m.position.set(x, y, z);
    m.lookAt(x + nx, y, z + nz);
    m.renderOrder = 2;
    m.raycast = function () {};
    group.add(m);
    return m;
  }

  /* ---------------- таблички с настоящим текстом ---------------- */
  const _labels = {};
  function labelTex(title, code, widthPx) {
    const wpx = Math.round(widthPx || 480);
    const key = title + '|' + (code || '') + '|' + wpx;
    if (!_labels[key]) _labels[key] = TEX.label(title, code || '', wpx);
    return _labels[key];
  }
  function labelMat(title, code) {
    return new THREE.MeshBasicMaterial({ map: labelTex(title, code), fog: true, side: THREE.DoubleSide });
  }
  /* табличка под картиной: полотно шире — под длинное имя, поэтому у всех
     табличек галереи поля до оклада одинаковые, а не «где-то впритык» */
  const LABEL_H = 0.19;
  function plaqueMat(title, code) {
    return new THREE.MeshBasicMaterial({
      map: labelTex(title, code, TEX.labelWidth(title, code || '')),
      fog: true, side: THREE.DoubleSide
    });
  }
  function plaqueWidth(title, code) {
    return LABEL_H * TEX.labelWidth(title, code || '') / 160;
  }
  function labelPlane(title, code, x, y, z, w, h, yaw, tilt) {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = yaw || 0;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), labelMat(title, code));
    mesh.rotation.x = tilt === undefined ? -0.14 : tilt;
    holder.add(mesh);
    group.add(holder);
    return holder;
  }
  /* отдельная стойка с табличкой у экспоната */
  function floorLabel(title, code, x, z, yaw) {
    const y = 0.74;
    addCyl(0.020, 0.026, y - 0.12, 6, x, (y - 0.12) / 2, z, M.metalDark);
    addCyl(0.17, 0.19, 0.028, 10, x, 0.014, z, M.metalDark);
    addCyl(0.05, 0.06, 0.035, 8, x, y - 0.10, z, M.brass);
    labelPlane(title, code, x, y, z, 0.50, 0.20, yaw);
  }

  function decal(kind, fixed, c0, c1, y0, y1, facing, material) {
    const off = 0.015;
    if (kind === 'z') wallZ(fixed + facing * off, c0, c1, y0, y1, facing, material, { su: 1, sv: 1, tileU: c1 - c0, tileV: y1 - y0 });
    else wallX(fixed + facing * off, c0, c1, y0, y1, facing, material, { su: 1, sv: 1, tileU: c1 - c0, tileV: y1 - y0 });
  }
  /* табличка с названием зала над дверным проёмом: та же шильда, что над
     входом в галерею героев — один размер, одна высота у всех дверей,
     видна со стороны подходящего зала */
  function doorPlate(wallZPos, material, facing) {
    const f = (facing === undefined) ? 1 : facing;
    decal('z', wallZPos, -1.25, 1.25, 3.24, 3.61, f, material);
  }
  function ceilingLight(x, z, w, d, y, flicker) {
    const m = ceilQ(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - 0.012, M.light, { su: 1, sv: 1, tileU: w, tileV: d });
    if (flicker) { m.material = M.light.clone(); flickerMats.push(m.material); }
    // корпус плафона
    const by = y - 0.045;
    addBox(w + 0.14, 0.075, 0.055, x, by, z - d / 2 - 0.028, M.metalDark);
    addBox(w + 0.14, 0.075, 0.055, x, by, z + d / 2 + 0.028, M.metalDark);
    addBox(0.055, 0.075, d + 0.11, x - w / 2 - 0.028, by, z, M.metalDark);
    addBox(0.055, 0.075, d + 0.11, x + w / 2 + 0.028, by, z, M.metalDark);
    // мягкий ореол под плафоном
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.4, d * 4.0), M.halo);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(x, y - 0.03, z);
    halo.renderOrder = 3;
    halo.raycast = function () {};     // декоративные ореолы не ловят луч
    group.add(halo);
    // отблеск на полированном полу: компактное пятно под лампой,
    // а не длинная «размазня», выползающая в дверные проёмы
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, d * 3.4), M.sheen);
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.016, z);
    sh.renderOrder = 3;
    sh.raycast = function () {};
    group.add(sh);
    return m;
  }

  /* ---------------- рама с картиной ---------------- */
  function artMat(tex) {
    return new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, fog: true });
  }
  const ART = [
    { tex: 'paintTest',     title: 'Nikola Tesla',              tag: 'PHOTO · C. 1890' },
    { tex: 'paintXen',      title: 'Max Planck',                tag: 'PHOTO · EARLY XX C.' },
    { tex: 'paintCascade',  title: 'James Clerk Maxwell',       tag: 'L. DICKINSON · XIX C.' },
    { tex: 'paintSpecimen', title: 'Marie Curie',               tag: 'PHOTO · 1920S' },
    { tex: 'paintLambda',   title: 'Albert Einstein',           tag: 'F. SCHMUTZER · 1921' },
    { tex: 'paintPortrait', title: 'Isaac Newton',              tag: 'G. KNELLER · 1689' }
  ];
  const ART_TEXT = [
    'Nikola Tesla, studio portrait by Sarony, circa 1890. He is credited with the key ideas of alternating current and the rotating magnetic field, and the unit of magnetic induction now bears his name. He worked with such intensity that he treated sleep as optional luxury, and his rivalry with Edison turned into a whole war of the currents. Pigeons were his weakness: to one particular bird he gave almost more than to some people. Sparks flew often in his laboratories: sometimes it was an experiment, sometimes just the mood of the coil.',
    'Max Planck, portrait from the early 20th century. In 1900 he proposed that energy is emitted in quanta, and called the idea an act of desperation — and that is how quantum physics was born. For a long time he refused to treat his own idea as a revolution, but reality decided otherwise. He lived through personal tragedies and hard years in Germany and kept working. He doubted his theory to the very end, and it was that theory which opened the door to a world where familiar physics stopped working.',
    'James Clerk Maxwell, portrait by Lowes Cato Dickinson. He pulled electricity, magnetism and light into one system of equations: four lines that turned physics around. He was a brilliant mathematician and a man with a sharp sense of humour, which in science is rarer than one would like. He showed that light is an electromagnetic wave, and in doing so set the frame for all modern communications. Some of his ideas ran so far ahead of their time that they were truly appreciated only after his death.',
    'Marie Sklodowska-Curie, the only woman with two Nobel Prizes in different sciences, physics and chemistry. She discovered radium and polonium and worked in conditions where ordinary safety was a thing of the future. During the First World War she helped build mobile X-ray units and travelled to the front so the wounded could be treated faster. Her notebooks are still handled with care: the radioactivity stayed in the paper, science literally left a trace.',
    'Albert Einstein, etching by Ferdinand Schmutzer, 1921. He received the Nobel Prize not for relativity but for explaining the photoelectric effect, work he himself considered important though not the loudest. He became the symbol of genius with unkempt hair, while in fact he was highly disciplined in his thinking and simply kept asking plain questions with inconvenient consequences. Amusingly, popular culture uses his name to mean smart, while he joked that he never understood why people were so surprised by good questions.',
    'Sir Isaac Newton, 1689, brush of Godfrey Kneller. Author of the Principia and of three laws of motion that long served as the language in which physics spoke about the world. He was a genius, and by character no gift: he argued fiercely, worked obsessively and trusted few. The apple story is lovely, but his real gravity was years of stubborn work and a shift after which the old picture could not stand.'
  ];

  function hangOnX(x, z, y, w, h, tex, facing, title, tag, body, bright) {
    const photo = tex.indexOf('portrait') === 0 || !!(window.GALLERY_ART || {})[tex];
    const mul = bright || (photo ? 1.28 : 2.15);
    const m = new THREE.MeshBasicMaterial({ map: TEX[tex], vertexColors: true, fog: true, color: new THREE.Color(mul, mul * 0.99, mul * 0.96) });
    m.name = 'art_' + tex;
    // полотно с сеткой: свет от лампы ложится градиентом сверху вниз
    wallX(x + facing * 0.035, z - w / 2, z + w / 2, y - h / 2, y + h / 2, facing, m,
      { su: 8, sv: 6, tileU: w, tileV: h });
    // рама
    addBox(0.10, 0.12, w + 0.24, x + facing * 0.012, y + h / 2 + 0.05, z, M.brass);
    addBox(0.10, 0.12, w + 0.24, x + facing * 0.012, y - h / 2 - 0.05, z, M.brass);
    addBox(0.10, h + 0.22, 0.12, x + facing * 0.012, y, z - w / 2 - 0.06, M.brass);
    addBox(0.10, h + 0.22, 0.12, x + facing * 0.012, y, z + w / 2 + 0.06, M.brass);
    addBox(0.06, h - 0.02, w - 0.02, x - facing * 0.015, y, z, M.wood);
    // табличка под картиной
    const pw = plaqueWidth(title, tag);
    wallX(x + facing * 0.045, z - pw / 2, z + pw / 2, y - h / 2 - 0.31, y - h / 2 - 0.12, facing,
      plaqueMat(title, tag),
      { su: 1, sv: 1, tileU: pw, tileV: LABEL_H });
    // лампа над картиной
    addRod(x + facing * 0.10, y + h / 2 + 0.52, z, x + facing * 0.40, y + h / 2 + 0.62, z, 0.022, M.pipe, 5);
    addCyl(0.055, 0.045, 0.16, 7, x + facing * 0.42, y + h / 2 + 0.52, z, M.metal, 'x');
    // линза и трёхслойный рассеянный ореол вокруг неё
    const ly = y + h / 2 + 0.50;
    const lx = x + facing * 0.505;
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), ledMat(0xffe6bd, 1.45));
    lens.position.set(lx, ly, z);
    lens.raycast = function () {};
    group.add(lens);
    spotPool(lx, ly, z, 0.30, 0.30, facing, 0, 0xffe6bd, 0.36);
    spotPool(lx + facing * 0.004, ly, z, 0.68, 0.68, facing, 0, 0xffdfb0, 0.11);
    spotPool(lx + facing * 0.008, ly, z, 1.08, 1.08, facing, 0, 0xffd9a0, 0.04);
    // рассеянный свет на самом полотне
    washPool(x + facing * 0.055, y, z, w * 1.14, h * 1.14, facing, 0, 0xffd9a0, 0.10);
    spotPool(x + facing * 0.065, y + h * 0.12, z, w * 1.9, h * 1.9, facing, 0, 0xffd9a0, 0.035);
    // интерактивный объём
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.30, w + 0.30), M.proxy);
    proxy.position.set(x + facing * 0.30, y, z);
    group.add(proxy);
    addExhibit(proxy, x + facing * 0.34, y, z, tag, title, body);
  }
  function hangOnZ(z, x, y, w, h, tex, facing, title, tag, body, bright) {
    const photo = tex.indexOf('portrait') === 0 || !!(window.GALLERY_ART || {})[tex];
    const mul = bright || (photo ? 1.28 : 2.15);
    const m = new THREE.MeshBasicMaterial({ map: TEX[tex], vertexColors: true, fog: true, color: new THREE.Color(mul, mul * 0.99, mul * 0.96) });
    m.name = 'art_' + tex;
    wallZ(z + facing * 0.035, x - w / 2, x + w / 2, y - h / 2, y + h / 2, facing, m,
      { su: 8, sv: 6, tileU: w, tileV: h });
    addBox(w + 0.24, 0.12, 0.10, x, y + h / 2 + 0.05, z + facing * 0.012, M.brass);
    addBox(w + 0.24, 0.12, 0.10, x, y - h / 2 - 0.05, z + facing * 0.012, M.brass);
    addBox(0.12, h + 0.22, 0.10, x - w / 2 - 0.06, y, z + facing * 0.012, M.brass);
    addBox(0.12, h + 0.22, 0.10, x + w / 2 + 0.06, y, z + facing * 0.012, M.brass);
    addBox(w - 0.02, h - 0.02, 0.06, x, y, z - facing * 0.015, M.wood);
    const pwz = plaqueWidth(title, tag);
    wallZ(z + facing * 0.045, x - pwz / 2, x + pwz / 2, y - h / 2 - 0.31, y - h / 2 - 0.12, facing,
      plaqueMat(title, tag),
      { su: 1, sv: 1, tileU: pwz, tileV: LABEL_H });
    addRod(x, y + h / 2 + 0.52, z + facing * 0.10, x, y + h / 2 + 0.62, z + facing * 0.40, 0.022, M.pipe, 5);
    addCyl(0.055, 0.045, 0.16, 7, x, y + h / 2 + 0.52, z + facing * 0.42, M.metal, 'z');
    const ly = y + h / 2 + 0.50;
    const lz = z + facing * 0.505;
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), ledMat(0xffe6bd, 1.45));
    lens.position.set(x, ly, lz);
    lens.raycast = function () {};
    group.add(lens);
    spotPool(x, ly, lz, 0.30, 0.30, 0, facing, 0xffe6bd, 0.36);
    spotPool(x, ly, lz + facing * 0.004, 0.68, 0.68, 0, facing, 0xffdfb0, 0.11);
    spotPool(x, ly, lz + facing * 0.008, 1.08, 1.08, 0, facing, 0xffd9a0, 0.04);
    washPool(x, y, z + facing * 0.055, w * 1.14, h * 1.14, 0, facing, 0xffd9a0, 0.10);
    spotPool(x, y + h * 0.12, z + facing * 0.065, w * 1.9, h * 1.9, 0, facing, 0xffd9a0, 0.035);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(w + 0.30, h + 0.30, 0.32), M.proxy);
    proxy.position.set(x, y, z + facing * 0.30);
    group.add(proxy);
    addExhibit(proxy, x, y, z + facing * 0.34, tag, title, body);
  }
  function paintOnX(x, z, y, w, h, tex, facing, artIndex, bright) {
    hangOnX(x, z, y, w, h, tex, facing, ART[artIndex].title, ART[artIndex].tag, ART_TEXT[artIndex], bright);
  }
  function paintOnZ(z, x, y, w, h, tex, facing, artIndex, bright) {
    hangOnZ(z, x, y, w, h, tex, facing, ART[artIndex].title, ART[artIndex].tag, ART_TEXT[artIndex], bright);
  }

  /* ---------------- экспонаты ---------------- */
  let exhibitNo = 0;
  function addExhibit(proxy, fx, fy, fz, tag, title, body, extra) {
    exhibitNo++;
    const ex = {
      id: exhibitNo, proxy: proxy, x: fx, y: fy, z: fz,
      tag: tag, title: title, body: body
    };
    if (extra) Object.keys(extra).forEach(function (k) { ex[k] = extra[k]; });
    proxy.userData.exhibit = ex;
    exhibits.push(ex);
    return ex;
  }

  /* ---------------- подиум / витрина / скамья ---------------- */
  function pedestal(x, z, size, hgt) {
    const s = size || 0.72, hh = hgt || 1.02;
    addBox(s, hh, s, x, hh / 2, z, M.metalDark);
    addBox(s + 0.10, 0.06, s + 0.10, x, hh + 0.03, z, M.metal);
    addBox(s + 0.02, 0.10, s + 0.02, x, 0.05, z, M.metalDark);
    // латунная полоса и цоколь
    addBox(s + 0.055, 0.035, s + 0.055, x, 0.115, z, M.brass);
    // угловые рёбра
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      addBox(0.05, hh - 0.02, 0.05, x + c[0] * (s / 2), hh / 2, z + c[1] * (s / 2), M.metal);
    });
    // вентиляционные прорези на передней грани
    for (let i = 0; i < 5; i++) {
      addBox(s * 0.42, 0.016, 0.012, x, 0.24 + i * 0.052, z + s / 2 + 0.007, M.metal);
    }
    // винты крышки
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      addCyl(0.018, 0.018, 0.012, 6, x + c[0] * (s / 2 + 0.028), hh + 0.066, z + c[1] * (s / 2 + 0.028), M.metalDark);
    });
    colliders.push([x, z, s + 0.10, s + 0.10]);
    return hh + 0.06;
  }
  /* поворотный диск для фигур в витринах — тот же, что у статуи Фримена
     и у лома: тёмное основание с широкой юбкой, чуть выступающий латунный
     обод и утопленная металлическая плита, на которую ставятся ноги.
     Возвращает уровень плиты. */
  function turnDisc(x, y, z, r) {
    addCyl(r, r + 0.014, 0.030, 26, x, y + 0.015, z, M.metalDark);
    addCyl(r + 0.005, r + 0.005, 0.014, 26, x, y + 0.037, z, M.brass);
    addCyl(r - 0.060, r - 0.060, 0.012, 22, x, y + 0.050, z, M.metal);
    return y + 0.056;
  }
  function glassCase(x, z, w, d, hgt, baseH, title, code, labelSide) {
    const y0 = baseH || 1.06;
    const side = labelSide || 'front'; // front | left | right (куда смотрит табличка)
    // тумба
    addBox(w, y0, d, x, y0 / 2, z, M.metalDark);
    addBox(w + 0.06, 0.05, d + 0.06, x, y0 + 0.025, z, M.metal);
    addBox(w + 0.02, 0.05, d + 0.02, x, 0.065, z, M.metalDark);
    // вентиляционные решётки в тумбе
    for (let i = 0; i < 4; i++) {
      addBox(w * 0.34, 0.015, 0.012, x, 0.28 + i * 0.062, z + d / 2 + 0.007, M.metal);
      addBox(w * 0.34, 0.015, 0.012, x, 0.28 + i * 0.062, z - d / 2 - 0.007, M.metal);
    }
    // замок и табличка на тумбе: жёсткая подложка + винты, чтобы не «висела в воздухе»
    addBox(0.05, 0.07, 0.02, x + w / 2 - 0.17, y0 * 0.42, z + d / 2 + 0.011, M.brass);
    if (title) {
      const ly = y0 * 0.70;
      if (side === 'right') {
        // табличка на правой грани (+X), смотрит в +X — в сторону центрального прохода
        addBox(0.008, 0.23, 0.60, x + w / 2 + 0.006, ly, z, M.metal);
        labelPlane(title, code, x + w / 2 + 0.013, ly, z, 0.56, 0.19, Math.PI / 2, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          addBox(0.006, 0.013, 0.013, x + w / 2 + 0.014, ly + c[1] * 0.098, z + c[0] * 0.283, M.brass);
        });
      } else if (side === 'left') {
        // табличка на левой грани (-X), смотрит в -X — в сторону центрального прохода
        addBox(0.008, 0.23, 0.60, x - w / 2 - 0.006, ly, z, M.metal);
        labelPlane(title, code, x - w / 2 - 0.013, ly, z, 0.56, 0.19, -Math.PI / 2, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          addBox(0.006, 0.013, 0.013, x - w / 2 - 0.014, ly + c[1] * 0.098, z + c[0] * 0.283, M.brass);
        });
      } else {
        // по умолчанию — передняя грань (+Z)
        addBox(0.60, 0.23, 0.008, x, ly, z + d / 2 + 0.006, M.metal);
        labelPlane(title, code, x, ly, z + d / 2 + 0.013, 0.56, 0.19, 0, 0);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          addBox(0.013, 0.013, 0.006, x + c[0] * 0.283, ly + c[1] * 0.098, z + d / 2 + 0.014, M.brass);
        });
      }
    }
    // стекло
    const g = M.glass;
    const gl = function (gw, gh, gd, gx, gy, gz) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), g);
      m.position.set(gx, gy, gz);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      group.add(m);
    };
    gl(w - 0.04, hgt, d - 0.04, x, y0 + hgt / 2, z);
    // рёбра
    const e = 0.035;
    addBox(w, e, d, x, y0 + hgt, z, M.metal);
    addBox(w, e, d, x, y0 + 0.02, z, M.metal);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      addBox(e, hgt, e, x + c[0] * (w / 2 - e / 2), y0 + hgt / 2, z + c[1] * (d / 2 - e / 2), M.metalDark);
      // болты на верхней раме
      addCyl(0.014, 0.014, 0.012, 6,
        x + c[0] * (w / 2 - e / 2), y0 + hgt + 0.012, z + c[1] * (d / 2 - e / 2), M.brass);
    });
    // блики на стекле
    const glareMat = new THREE.MeshBasicMaterial({
      map: TEX.glow, color: 0xcfeae2, transparent: true, opacity: 0.13,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    });
    const gl1 = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.14, hgt * 0.88), glareMat);
    gl1.position.set(x - w * 0.24, y0 + hgt * 0.5, z + d / 2 - 0.018);
    gl1.rotation.z = 0.14;
    group.add(gl1);
    const gl2 = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.05, hgt * 0.7), glareMat);
    gl2.position.set(x + w * 0.20, y0 + hgt * 0.52, z + d / 2 - 0.018);
    gl2.rotation.z = -0.08;
    group.add(gl2);
    // подсветка изнутри
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, 0.02, d - 0.10), M.caseLight);
    pane.position.set(x, y0 + hgt - 0.04, z);
    group.add(pane);
    colliders.push([x, z, w, d]);
    return y0;
  }
  function bench(x, z, len, alongZ, face) {
    face = face || 1;
    const bw = alongZ ? 0.52 : len;
    const bd = alongZ ? len : 0.52;
    // сиденье из реек + каркас
    if (alongZ) {
      for (let i = -1; i <= 1; i++) {
        addBox(0.145, 0.05, len - 0.10, x + i * 0.163, 0.47, z, M.wood);
      }
      addBox(bw - 0.06, 0.05, 0.10, x, 0.415, z - len / 2 + 0.16, M.metalDark);
      addBox(bw - 0.06, 0.05, 0.10, x, 0.415, z + len / 2 - 0.16, M.metalDark);
      [-1, 1].forEach(function (e) {
        [-1, 1].forEach(function (cx) {
          addBox(0.045, 0.42, 0.05, x + cx * (bw / 2 - 0.045), 0.21, z + e * (len / 2 - 0.16), M.metalDark);
        });
      });
      // спинка с трёх реек
      const bx = x - face * (bw / 2 - 0.035);
      [0.64, 0.75, 0.86].forEach(function (hy) {
        addBox(0.045, 0.065, len - 0.12, bx, hy, z, M.wood);
      });
      [-1, 1].forEach(function (e) {
        addBox(0.045, 0.38, 0.05, bx, 0.72, z + e * (len / 2 - 0.09), M.metalDark);
      });
      addBox(0.045, 0.05, len - 0.10, bx, 0.93, z, M.wood);
    } else {
      for (let i = -1; i <= 1; i++) {
        addBox(len - 0.10, 0.05, 0.145, x, 0.47, z + i * 0.163, M.wood);
      }
      addBox(0.10, 0.05, bd - 0.06, x - len / 2 + 0.16, 0.415, z, M.metalDark);
      addBox(0.10, 0.05, bd - 0.06, x + len / 2 - 0.16, 0.415, z, M.metalDark);
      [-1, 1].forEach(function (e) {
        [-1, 1].forEach(function (cz) {
          addBox(0.05, 0.42, 0.045, x + e * (len / 2 - 0.16), 0.21, z + cz * (bd / 2 - 0.045), M.metalDark);
        });
      });
      const bz = z - face * (bd / 2 - 0.035);
      [0.64, 0.75, 0.86].forEach(function (hy) {
        addBox(len - 0.12, 0.065, 0.045, x, hy, bz, M.wood);
      });
      [-1, 1].forEach(function (e) {
        addBox(0.05, 0.38, 0.045, x + e * (len / 2 - 0.09), 0.72, bz, M.metalDark);
      });
      addBox(len - 0.10, 0.05, 0.045, x, 0.93, bz, M.wood);
    }
    colliders.push([x, z, bw, bd]);
  }
  function stanchionPost(x, z) {
    addCyl(0.035, 0.045, 0.95, 8, x, 0.475, z, M.brass);
    addCyl(0.15, 0.16, 0.02, 10, x, 0.012, z, M.metalDark);
    addCyl(0.06, 0.06, 0.02, 8, x, 0.955, z, M.metalDark);
    addCyl(0.05, 0.05, 0.05, 8, x, 0.985, z, M.brass);
    addSphere(0.035, x, 1.015, z, M.brass, 1, 1, 1, 7);
  }
  function ropeRing(cx, cz, r, n) {
    n = n || 8;
    rings.push([cx, cz, r]);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    pts.forEach(function (p) { stanchionPost(p[0], p[1]); });
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const seg = 4, sag = 0.16;
      for (let k = 0; k < seg; k++) {
        const t0 = k / seg, t1 = (k + 1) / seg;
        const y0 = 0.93 - Math.sin(t0 * Math.PI) * sag;
        const y1 = 0.93 - Math.sin(t1 * Math.PI) * sag;
        addRod(a[0] + (b[0] - a[0]) * t0, y0, a[1] + (b[1] - a[1]) * t0,
               a[0] + (b[0] - a[0]) * t1, y1, a[1] + (b[1] - a[1]) * t1,
               0.022, M.velvet, 5);
      }
    }
  }

  /* ---------------- образцы ---------------- */
  /* хедкраб: панцирь, брюшко, глаза, зубы, шипы, восемь лап */
  function buildHeadcrab(x, y, z, s) {
    s = s || 1;
    const B = M.bone;
    const D = new THREE.MeshBasicMaterial({ color: 0x2a1c14, vertexColors: true, fog: true });
    const EYE = new THREE.MeshBasicMaterial({ color: 0x120a06, fog: true });
    // панцирь и брюшко
    addSphere(0.17 * s, x, y + 0.13 * s, z, B, 1.0, 0.76, 1.22, 12);
    addSphere(0.125 * s, x, y + 0.085 * s, z - 0.07 * s, B, 1.0, 0.68, 1.0, 10);
    addSphere(0.115 * s, x, y + 0.05 * s, z + 0.05 * s, D, 1.0, 0.5, 1.05, 9);
    // глаза
    addSphere(0.03 * s, x - 0.062 * s, y + 0.145 * s, z + 0.150 * s, EYE, 1, 1, 1, 7);
    addSphere(0.03 * s, x + 0.062 * s, y + 0.145 * s, z + 0.150 * s, EYE, 1, 1, 1, 7);
    // рот с кольцом зубов
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * s, 0.072 * s, 0.028 * s, 10),
      new THREE.MeshBasicMaterial({ color: 0x160e08, fog: true }));
    mouth.rotation.x = Math.PI / 2;
    mouth.position.set(x, y + 0.036 * s, z + 0.125 * s);
    group.add(mouth);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      addCone(0.013 * s, 0.052 * s, 4,
        x + Math.cos(a) * 0.052 * s, y + 0.036 * s + Math.sin(a) * 0.052 * s, z + 0.142 * s,
        B, Math.PI / 2, 0, 0);
    }
    // шипы вдоль спины
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      addCone(0.02 * s, 0.065 * s, 5,
        x, y + (0.185 + Math.sin(t * Math.PI) * 0.045) * s, z - (0.06 + t * 0.14) * s,
        B, -0.28, 0, 0);
    }
    // усики
    addRod(x - 0.055 * s, y + 0.16 * s, z + 0.115 * s, x - 0.15 * s, y + 0.35 * s, z + 0.24 * s, 0.008 * s, D, 4);
    addRod(x + 0.055 * s, y + 0.16 * s, z + 0.115 * s, x + 0.15 * s, y + 0.35 * s, z + 0.24 * s, 0.008 * s, D, 4);
    // приманочные клешни
    addBoxRot(0.095 * s, 0.045 * s, 0.17 * s, x - 0.13 * s, y + 0.03 * s, z + 0.15 * s, D, 0, 0.55, 0);
    addBoxRot(0.095 * s, 0.045 * s, 0.17 * s, x + 0.13 * s, y + 0.03 * s, z + 0.15 * s, D, 0, -0.55, 0);
    // восемь лап: бедро, сустав, голень, коготок
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4;
        const bz = z + (t - 0.5) * 0.30 * s;
        const bx = x + side * 0.115 * s;
        const by = y + 0.115 * s;
        const kx = bx + side * (0.15 + i * 0.014) * s;
        const ky = by + (0.10 - (i % 2) * 0.022) * s;
        const kz = bz + (t - 0.5) * 0.10 * s;
        addRod(bx, by, bz, kx, ky, kz, 0.016 * s, D, 5);
        addSphere(0.023 * s, kx, ky, kz, D, 1, 1, 1, 6);
        const fx = kx + side * 0.16 * s;
        const fz = kz + (t - 0.5) * 0.20 * s;
        addRod(kx, ky, kz, fx, y + 0.004, fz, 0.012 * s, D, 5);
        addCone(0.011 * s, 0.042 * s, 4, fx, y + 0.012, fz, D, Math.PI, 0, 0);
      }
    }
  }
  /* Настоящая 3D-модель хедкраба (GLB) в витрине.
     Пока грузится — стоит собранный из примитивов; если файл недоступен
     (например, страница открыта по file://), он и остаётся. */
  function mountHeadcrab(x, footY, z, s, placeholder, opts) {
    opts = opts || {};
    const YAW = opts.yaw === undefined ? 0.42 : opts.yaw;
    const rig = new THREE.Group();
    rig.name = 'headcrab';
    rig.position.set(x, footY, z);
    group.add(rig);

    // Свет нужен только модели: все остальные материалы в музее —
    // MeshBasicMaterial с запечённым светом, их лампы не трогают.
    const key = new THREE.DirectionalLight(0xffeed8, 1.06);
    key.name = 'crab-key';
    key.position.set(x + 0.52, footY + 1.05, z + 0.72);
    key.target.position.set(x, footY + 0.20, z);
    const rim = new THREE.DirectionalLight(0x9cc3e8, 0.55);
    rim.name = 'crab-rim';
    rim.position.set(x - 0.78, footY + 0.58, z - 0.86);
    rim.target.position.set(x, footY + 0.20, z);
    const top = new THREE.PointLight(0xffedd2, 0.26, 1.5, 2);
    top.name = 'crab-top';
    top.position.set(x, footY + 0.84, z);
    const amb = new THREE.AmbientLight(0x3d352c, 0.82);
    amb.name = 'crab-amb';
    const lights = [key, key.target, rim, rim.target, top, amb];
    // ambientLight светит на все lit-материалы сцены: второму хедкрабу он
    // не нужен, иначе витрина в ксенобиологии станет ярче
    if (opts.amb === false) lights.pop();
    lights.forEach(function (o) { group.add(o); });

    // запасной краб из примитивов (его строит buildHeadcrab) нужен только
    // если настоящая модель не загрузится: до этого он не рисуется —
    // иначе на скамье на мгновение мелькает «нарисованный» краб, а потом
    // его подменяет GLB. Показываем его только при ошибке загрузки.
    placeholder.forEach(function (m) { m.visible = false; });
    function fail() {
      placeholder.forEach(function (m) { m.visible = true; });
      window.__headcrab = 'failed';
    }

    window.__headcrab = 'loading';
    if (!THREE.GLTFLoader) { window.__headcrab = 'no-loader'; fail(); return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси витрины
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Пиксели текстур не трогаем — только параметры света под
          // палитру музея: в остальном зале нет гамма-коррекции,
          // а metallic=1 без окружения уводит модель в чёрное.
          m.metalness = 0.0;
          m.roughness = Math.min(1.0, m.roughness === undefined ? 1.0 : m.roughness);
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // нормализуем: центр по X/Z, лапы на подушку
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      placeholder.forEach(function (m) { group.remove(m); });
      // витринный экземпляр медленно вращается на подушке, «ручной» на
      // скамье сидит неподвижно и смотрит в зал
      if (!opts.still) {
        animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      }
      window.__headcrab = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/headcrab_data.js, генерируется tools/make_headcrab_data.py).
    function loadInline() {
      try {
        const bin = atob(window.HEADCRAB_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          fail();
        });
      } catch (e) {
        fail();
        if (window.console) console.warn('headcrab data:', e);
      }
    }

    function loadFile() {
      if (window.HEADCRAB_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/headcrab_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { fail(); };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/headcrab.glb', applyModel, function (err) {
      // на всякий случай: если сервер не отдал файл — пробуем data-URL
      if (err && err.target && err.target.status === 404) {
        fail();
      } else {
        loadFile();
      }
      if (window.console) console.warn('headcrab.glb:', err);
    });
  }

  /* Настоящая аптечка (GLB) на стене вестибюля. */
  function mountFirstAidKit(x, y, z, rotY, s) {
    var rig = new THREE.Group();
    rig.name = 'firstAidKit';
    rig.position.set(x, y, z);
    rig.rotation.y = rotY || 0;
    group.add(rig);

    function applyModel(gltf) {
      var root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};
        o.frustumCulled = false;
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          m.metalness = 0.0;
          m.roughness = m.roughness === undefined ? 0.6 : Math.min(1.0, m.roughness);
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      var box = new THREE.Box3().setFromObject(root);
      var ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s || 1);
      window.__firstAidKit = 'ok';
    }

    window.__firstAidKit = 'loading';
    if (!THREE.GLTFLoader) { window.__firstAidKit = 'no-loader'; return; }

    function loadInline() {
      try {
        var bin = atob(window.FIRST_AID_KIT_GLB);
        var buf = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__firstAidKit = 'failed';
        });
      } catch (e) {
        window.__firstAidKit = 'failed';
        if (window.console) console.warn('first-aid-kit data:', e);
      }
    }

    function loadFile() {
      if (window.FIRST_AID_KIT_GLB) { loadInline(); return; }
      var tag = document.createElement('script');
      tag.src = 'src/first_aid_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__firstAidKit = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/first-aid-kit.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__firstAidKit = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('first-aid-kit.glb:', err);
    });
  }

  /* Настоящий лом (GLB) в витрине последнего зала — на вертушке.
     Схема та же, что у хедкраба: по http модель грузится из файла,
     по file:// — из data-URL (src/crowbar_data.js). */
  function mountCrowbar(x, footY, z, s, placeholder) {
    const YAW = 0.0;
    const rig = new THREE.Group();
    rig.name = 'crowbar';
    rig.position.set(x, footY, z);
    group.add(rig);

    // Свет только для модели. Все лампы — точечные с ограниченным радиусом:
    // направленные и ambient осветили бы заодно хедкраба в другом зале.
    const key = new THREE.PointLight(0xffeedd, 5.60, 2.7, 2);
    key.name = 'crowbar-key';
    key.position.set(x + 0.42, footY + 0.92, z + 0.84);
    const rim = new THREE.PointLight(0x9cc3e8, 2.80, 2.4, 2);
    rim.name = 'crowbar-rim';
    rim.position.set(x - 0.58, footY + 0.62, z - 0.78);
    const top = new THREE.PointLight(0xffedd2, 2.00, 1.5, 2);
    top.name = 'crowbar-top';
    top.position.set(x, footY + 0.86, z);
    const fill = new THREE.PointLight(0xbfd8d0, 1.50, 1.9, 2);
    fill.name = 'crowbar-fill';
    fill.position.set(x + 0.10, footY + 0.10, z + 0.70);
    [key, rim, top, fill].forEach(function (o) { group.add(o); });

    // запасной вариант из примитивов виден только при ошибке загрузки:
    // иначе он на мгновение мелькает и его подменяет настоящая модель
    if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = false; });
    function fail() {
      if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = true; });
      window.__crowbar = 'failed';
    }

    window.__crowbar = 'loading';
    if (!THREE.GLTFLoader) { window.__crowbar = 'no-loader'; fail(); return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси витрины
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет; metallic=1 без окружения
          // уводит металл в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.50;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // В исходнике лом лежит по диагонали: поворачиваем вокруг X,
      // чтобы крюк смотрел вверх, и ставим пятку на подиум.
      const holder = new THREE.Group();
      holder.rotation.x = -0.6415;
      holder.add(root);
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder);
      const ctr = box.getCenter(new THREE.Vector3());
      holder.position.set(-ctr.x, -box.min.y, -ctr.z);
      // Лом не стоит сам по себе: ставим его с лёгким наклоном к зрителю,
      // пятка остаётся на диске, а силуэт крюка читается на просвет.
      const tilt = new THREE.Group();
      tilt.rotation.x = 0.16;
      tilt.add(holder);
      rig.add(tilt);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__crowbarBox = [box.min.toArray(), box.max.toArray()];
      if (placeholder) placeholder.forEach(function (m) { group.remove(m); });
      animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      window.__crowbar = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/crowbar_data.js, генерируется tools/make_crowbar_data.py).
    function loadInline() {
      try {
        const bin = atob(window.CROWBAR_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          fail();
        });
      } catch (e) {
        fail();
        if (window.console) console.warn('crowbar data:', e);
      }
    }

    function loadFile() {
      if (window.CROWBAR_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/crowbar_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { fail(); };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/crowbar.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        fail();
      } else {
        loadFile();
      }
      if (window.console) console.warn('crowbar.glb:', err);
    });
  }
  /* Настоящая статуя Гордона Фримена (GLB) на вертушке в центре галереи
     героев. Модель уже стоит на ногах и смотрит в +Z — то есть навстречу
     посетителям, входящим из двери; остаётся поставить её на диск,
     осветить и медленно поворачивать в общем ритме музея. */
  function mountFreeman(x, footY, z, s, opts) {
    opts = opts || {};
    const YAW = 0.0;
    const rig = new THREE.Group();
    rig.name = 'freeman';
    const ox = opts.ox || 0, oz = opts.oz || 0;
    rig.position.set(x + ox, footY, z + oz);
    group.add(rig);

    // Свет только для модели: у остальных материалов свет запечён в
    // вершины. Точечные лампы с ограниченным радиусом не задевают
    // витрины в других залах.
    const key = new THREE.PointLight(0xffeedd, 5.4, 4.2, 2);
    key.name = 'freeman-key';
    key.position.set(x + ox + 0.78, footY + 1.78, z + oz + 0.98);
    const rim = new THREE.PointLight(0x9cc3e8, 2.6, 3.8, 2);
    rim.name = 'freeman-rim';
    rim.position.set(x + ox - 0.96, footY + 1.56, z + oz - 0.96);
    const fill = new THREE.PointLight(0xffd9b0, 1.9, 3.2, 2);
    fill.name = 'freeman-fill';
    fill.position.set(x + ox + 0.16, footY + 0.58, z + oz + 0.96);
    const top = new THREE.PointLight(0xffe9cc, 2.4, 3.0, 2);
    top.name = 'freeman-top';
    top.position.set(x + ox, footY + 2.26, z + oz);
    [key, rim, fill, top].forEach(function (o) { group.add(o); });

    window.__freeman = 'loading';
    if (!THREE.GLTFLoader) { window.__freeman = 'no-loader'; return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет; metallic=1 без окружения уводит
          // модель в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.62;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // Ноги — на диск; центрируем по горизонтали (если модель смещена в файле)
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      const cxOff = ctr.x;
      const czOff = ctr.z;
      root.position.set(-cxOff, -box.min.y, -czOff);
      rig.add(root);
      rig.position.set(rig.position.x - cxOff * s, rig.position.y, rig.position.z - czOff * s);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__freemanBox = [box.min.toArray(), box.max.toArray()];
      animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      window.__freeman = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/freeman_data.js, генерируется tools/make_freeman_data.py).
    function loadInline() {
      try {
        const bin = atob(window.FREEMAN_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__freeman = 'failed';
        });
      } catch (e) {
        window.__freeman = 'failed';
        if (window.console) console.warn('freeman data:', e);
      }
    }

    function loadFile() {
      if (window.FREEMAN_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/freeman_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__freeman = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/freeman.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__freeman = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('freeman.glb:', err);
    });
  }
  /* Настоящий пистолет Гордона Фримена (GLB) в витрине между статуей
     и ломом. Модель стоит на рукояти, ствол горизонтален: ставим её на
     поворотный диск внутри витрины и медленно поворачиваем в общем ритме
     музея — тому же, что у хедкраба и лома. */
  function mountPistol(x, footY, z, s, placeholder) {
    // ствол модели лежит вдоль X. Поворот на 90° ставил его стволом на
    // посетителя — на экране получался тёмный квадрат 40×44 px, и пистолет
    // не читался. 0.55 рад оставляет ствол поперёк взгляда и разворачивает
    // модель в три четверти: виден силуэт, рукоять и затвор.
    const YAW = 0.55;
    const rig = new THREE.Group();
    rig.name = 'pistol';
    rig.position.set(x, footY, z);
    group.add(rig);

    // Свет только для модели. Радиусы маленькие: витрины статуи и лома
    // стоят в этом же зале в паре метров.
    const key = new THREE.PointLight(0xffeedd, 5.20, 1.60, 2);
    key.name = 'pistol-key';
    key.position.set(x + 0.34, footY + 0.62, z + 0.36);
    const rim = new THREE.PointLight(0x9cc3e8, 2.80, 1.50, 2);
    rim.name = 'pistol-rim';
    rim.position.set(x - 0.40, footY + 0.44, z - 0.32);
    const fill = new THREE.PointLight(0xffd9b0, 1.70, 1.20, 2);
    fill.name = 'pistol-fill';
    fill.position.set(x + 0.02, footY + 0.12, z + 0.40);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    // запасной вариант из примитивов виден только при ошибке загрузки:
    // иначе он на мгновение мелькает и его подменяет настоящая модель
    if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = false; });
    function fail() {
      if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = true; });
      window.__pistol = 'failed';
    }

    window.__pistol = 'loading';
    if (!THREE.GLTFLoader) { window.__pistol = 'no-loader'; fail(); return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси витрины
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет; metallic=1 без окружения
          // уводит металл в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.52;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // Пистолет в файле уже стоит на рукояти: центрируем по горизонтали
      // и кладём основание рукояти на диск.
      const holder = new THREE.Group();
      holder.add(root);
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder);
      const ctr = box.getCenter(new THREE.Vector3());
      holder.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(holder);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__pistolBox = [box.min.toArray(), box.max.toArray()];
      if (placeholder) placeholder.forEach(function (m) { group.remove(m); });
      animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      window.__pistol = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/pistol_data.js, генерируется tools/make_pistol_data.py).
    function loadInline() {
      try {
        const bin = atob(window.PISTOL_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          fail();
        });
      } catch (e) {
        fail();
        if (window.console) console.warn('pistol data:', e);
      }
    }

    function loadFile() {
      if (window.PISTOL_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/pistol_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { fail(); };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/pistol.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        fail();
      } else {
        loadFile();
      }
      if (window.console) console.warn('pistol.glb:', err);
    });
  }

  /* Настоящий зомби (GLB) в стеклянной камере ксенобиологии. Модель стоит
     на ногах; ставим её на поворотный диск внутри витрины и медленно
     поворачиваем в общем ритме музея, чтобы были видны все детали. */
  function mountZombie(x, footY, z, s) {
    const YAW = -0.55;
    const rig = new THREE.Group();
    rig.name = 'zombie';
    rig.position.set(x, footY, z);
    group.add(rig);

    // Свет только для модели, точечный и с ограниченным радиусом: витрины
    // соседних залов он не задевает.
    const key = new THREE.PointLight(0xffeedd, 1.75, 3.0, 2);
    key.name = 'zombie-key';
    key.position.set(x + 0.58, footY + 1.38, z + 0.62);
    const rim = new THREE.PointLight(0x9cc3e8, 0.92, 2.8, 2);
    rim.name = 'zombie-rim';
    rim.position.set(x - 0.62, footY + 1.42, z - 0.58);
    const fill = new THREE.PointLight(0xffd9b0, 0.65, 2.2, 2);
    fill.name = 'zombie-fill';
    fill.position.set(x + 0.04, footY + 0.42, z + 0.68);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    window.__zombie = 'loading';
    if (!THREE.GLTFLoader) { window.__zombie = 'no-loader'; return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет; metallic=1 без окружения уводит
          // модель в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.72;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // Ноги — на диск, сам — по оси вращения.
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__zombieBox = [box.min.toArray(), box.max.toArray()];
      // на поворотном диске: тот же оборот, что у остальных экспонатов
      animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      window.__zombie = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/zombie_data.js, генерируется tools/make_zombie_data.py).
    function loadInline() {
      try {
        const bin = atob(window.ZOMBIE_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__zombie = 'failed';
        });
      } catch (e) {
        window.__zombie = 'failed';
        if (window.console) console.warn('zombie data:', e);
      }
    }

    function loadFile() {
      if (window.ZOMBIE_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/zombie_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__zombie = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/zombie.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__zombie = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('zombie.glb:', err);
    });
  }
  /* Настоящий Нихилант (GLB) в стеклянной камере ксенобиологии. В игре он
     висит в воздухе и никогда не касается пола, поэтому модель не стоит на
     поворотном диске и без пьедестала, а просто парит в воздухе: медленно
     поворачивается и еле заметно покачивается по высоте. */
  function mountNihilanth(x, floatY, z, s) {
    const YAW = 0.0;
    const rig = new THREE.Group();
    rig.name = 'nihilanth';
    rig.position.set(x, floatY, z);
    group.add(rig);

    // Свет только для модели, точечный и с ограниченным радиусом: витрины
    // соседних залов он не задевает. Контровой — зеленоватый, «ксеновский».
    const key = new THREE.PointLight(0xffe2bd, 1.85, 3.2, 2);
    key.name = 'nihilanth-key';
    key.position.set(x + 0.60, floatY + 1.10, z + 0.66);
    const rim = new THREE.PointLight(0x9fffd0, 1.05, 3.0, 2);
    rim.name = 'nihilanth-rim';
    rim.position.set(x - 0.64, floatY + 1.26, z - 0.60);
    const fill = new THREE.PointLight(0xcdb6ff, 0.60, 2.4, 2);
    fill.name = 'nihilanth-fill';
    fill.position.set(x + 0.02, floatY + 0.30, z + 0.70);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    window.__nihilanth = 'loading';
    if (!THREE.GLTFLoader) { window.__nihilanth = 'no-loader'; return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет; metallic=1 без окружения уводит
          // модель в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.72;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // Вращаем вокруг собственной оси: центр модели — на оси рига,
      // низ — на нуле рига, а сам риг висит на высоте floatY.
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__nihilanthBox = [box.min.toArray(), box.max.toArray()];
      // Нихилант тяжелее прочих экспонатов — оборот вдвое медленнее,
      // и покачивание заметнее: он висит, а не стоит.
      animated.crabs.push({
        rig: rig, y: floatY, yaw: YAW, ph: Math.random() * 6.283,
        bob: 0.018, speed: 0.55
      });
      window.__nihilanth = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/nihilanth_data.js, генерируется tools/make_nihilanth_data.py).
    function loadInline() {
      try {
        const bin = atob(window.NIHILANTH_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__nihilanth = 'failed';
        });
      } catch (e) {
        window.__nihilanth = 'failed';
        if (window.console) console.warn('nihilanth data:', e);
      }
    }

    function loadFile() {
      if (window.NIHILANTH_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/nihilanth_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__nihilanth = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/nihilanth.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__nihilanth = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('nihilanth.glb:', err);
    });
  }
  /* Настоящий барнакл (GLB) в стеклянной камере ксенобиологии. Он не
     прикреплён и не висит на подвесе: модель парит у верха камеры,
     медленно поворачивается вокруг своей оси и еле заметно покачивается
     по высоте — как Нихилант напротив. */
  function mountBarnacle(x, floatY, z, s, placeholder) {
    const YAW = 2.05;
    const rig = new THREE.Group();
    rig.name = 'barnacle';
    rig.position.set(x, floatY, z);
    group.add(rig);

    // Свет только для модели; все лампы точечные с ограниченным радиусом,
    // иначе они подсветят витрины в других залах. В камере они ближе к
    // экспонату, чем прежние потолочные, поэтому мощность ниже.
    const key = new THREE.PointLight(0xffe9cc, 2.10, 2.2, 2);
    key.name = 'barnacle-key';
    key.position.set(x + 0.60, floatY + 1.15, z + 0.70);
    const rim = new THREE.PointLight(0x9cc3e8, 1.15, 2.0, 2);
    rim.name = 'barnacle-rim';
    rim.position.set(x - 0.68, floatY + 1.24, z - 0.66);
    const fill = new THREE.PointLight(0xffd9b0, 0.80, 1.7, 2);
    fill.name = 'barnacle-fill';
    fill.position.set(x + 0.04, floatY + 0.42, z + 0.58);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    // запасной вариант из примитивов виден только при ошибке загрузки:
    // иначе он на мгновение мелькает и его подменяет настоящая модель
    if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = false; });
    function fail() {
      if (placeholder) placeholder.forEach(function (m) { if (m) m.visible = true; });
      window.__barnacle = 'failed';
    }

    window.__barnacle = 'loading';
    if (!THREE.GLTFLoader) { window.__barnacle = 'no-loader'; fail(); return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // Гамма-коррекции в музее нет: metallic=1 без окружения уводит
          // модель в чёрное, поэтому гасим металличность.
          m.metalness = 0.0;
          m.roughness = 0.66;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      // Центрируем модель по оси вращения, низ — на floatY: она парит,
      // а не стоит на дне камеры.
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__barnacleBox = [box.min.toArray(), box.max.toArray()];
      if (placeholder) placeholder.forEach(function (m) { if (m) group.remove(m); });
      // парит и вращается, как Нихилант напротив: оборот медленнее
      // остальных витрин, покачивание чуть заметнее
      animated.crabs.push({
        rig: rig, y: floatY, yaw: YAW, ph: Math.random() * 6.283,
        bob: 0.016, speed: 0.70
      });
      window.__barnacle = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/barnacle_data.js, генерируется tools/make_barnacle_data.py).
    function loadInline() {
      try {
        const bin = atob(window.BARNACLE_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          fail();
        });
      } catch (e) {
        fail();
        if (window.console) console.warn('barnacle data:', e);
      }
    }

    function loadFile() {
      if (window.BARNACLE_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/barnacle_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { fail(); };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/barnacle.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        fail();
      } else {
        loadFile();
      }
      if (window.console) console.warn('barnacle.glb:', err);
    });
  }
  /* Вортигонт (GLB) в стеклянной витрине ксенобиологии. Стоит на поворотном
     диске, как зомби: модель настоящая, свет — только локальный. */
  function mountVortigaunt(x, footY, z, s) {
    const YAW = 0.62;
    const rig = new THREE.Group();
    rig.name = 'vortigaunt';
    rig.position.set(x, footY, z);
    group.add(rig);

    const key = new THREE.PointLight(0xffe8cc, 1.90, 3.1, 2);
    key.name = 'vortigaunt-key';
    key.position.set(x + 0.58, footY + 1.30, z + 0.62);
    const rim = new THREE.PointLight(0x9fffd2, 1.05, 2.9, 2);
    rim.name = 'vortigaunt-rim';
    rim.position.set(x - 0.62, footY + 1.36, z - 0.58);
    const fill = new THREE.PointLight(0xffd9b0, 0.66, 2.3, 2);
    fill.name = 'vortigaunt-fill';
    fill.position.set(x + 0.04, footY + 0.42, z + 0.68);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    window.__vortigaunt = 'loading';
    if (!THREE.GLTFLoader) { window.__vortigaunt = 'no-loader'; return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          m.metalness = 0.0;
          m.roughness = 0.70;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__vortigauntBox = [box.min.toArray(), box.max.toArray()];
      animated.crabs.push({ rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283 });
      window.__vortigaunt = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/vortigaunt_data.js, генерируется tools/make_vortigaunt_data.py).
    function loadInline() {
      try {
        const bin = atob(window.VORTIGAUNT_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__vortigaunt = 'failed';
        });
      } catch (e) {
        window.__vortigaunt = 'failed';
        if (window.console) console.warn('vortigaunt data:', e);
      }
    }

    function loadFile() {
      if (window.VORTIGAUNT_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/vortigaunt_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__vortigaunt = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/vortigaunt.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__vortigaunt = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('vortigaunt.glb:', err);
    });
  }
  /* Тентакл (GLB) в высокой камере напротив вортигонта. Щупальце слепое и
     растёт снизу, поэтому стоит на поворотном диске и медленно оборачивается. */
  function mountTentacle(x, footY, z, s) {
    const YAW = -0.9;
    const rig = new THREE.Group();
    rig.name = 'tentacle';
    rig.position.set(x, footY, z);
    group.add(rig);

    const key = new THREE.PointLight(0xffe4c2, 1.95, 3.2, 2);
    key.name = 'tentacle-key';
    key.position.set(x + 0.62, footY + 1.20, z + 0.66);
    const rim = new THREE.PointLight(0x9fffd0, 1.15, 3.2, 2);
    rim.name = 'tentacle-rim';
    rim.position.set(x - 0.66, footY + 1.55, z - 0.60);
    const fill = new THREE.PointLight(0xcdb6ff, 0.62, 2.2, 2);
    fill.name = 'tentacle-fill';
    fill.position.set(x + 0.02, footY + 0.30, z + 0.66);
    [key, rim, fill].forEach(function (o) { group.add(o); });

    window.__tentacle = 'loading';
    if (!THREE.GLTFLoader) { window.__tentacle = 'no-loader'; return; }

    function applyModel(gltf) {
      const root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          m.metalness = 0.0;
          m.roughness = 0.66;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.needsUpdate = true;
        });
      });
      const box = new THREE.Box3().setFromObject(root);
      const ctr = box.getCenter(new THREE.Vector3());
      root.position.set(-ctr.x, -box.min.y, -ctr.z);
      rig.add(root);
      rig.scale.setScalar(s);
      rig.rotation.y = YAW;
      window.__tentacleBox = [box.min.toArray(), box.max.toArray()];
      // тентакл растёт снизу: оборот медленнее, покачивание почти незаметное
      animated.crabs.push({
        rig: rig, y: footY, yaw: YAW, ph: Math.random() * 6.283,
        bob: 0.003, speed: 0.55
      });
      window.__tentacle = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/tentacle_data.js, генерируется tools/make_tentacle_data.py).
    function loadInline() {
      try {
        const bin = atob(window.TENTACLE_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, function () {
          window.__tentacle = 'failed';
        });
      } catch (e) {
        window.__tentacle = 'failed';
        if (window.console) console.warn('tentacle data:', e);
      }
    }

    function loadFile() {
      if (window.TENTACLE_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/tentacle_data.js';
      tag.onload = loadInline;
      tag.onerror = function () { window.__tentacle = 'failed'; };
      document.head.appendChild(tag);
    }

    if (location.protocol === 'file:') { loadFile(); return; }
    gltfLoad(z, 'assets/models/tentacle.glb', applyModel, function (err) {
      if (err && err.target && err.target.status === 404) {
        window.__tentacle = 'failed';
      } else {
        loadFile();
      }
      if (window.console) console.warn('tentacle.glb:', err);
    });
  }
  /* банка с биомассой: стекло, жидкость, осадок, пузырьки, крышка, бирка */
  function specimenJar(x, y, z, s, tint) {
    s = s || 1;
    const liquid = new THREE.MeshBasicMaterial({
      color: tint, transparent: true, opacity: 0.30, depthWrite: false, fog: true
    });
    addCyl(0.15 * s, 0.15 * s, 0.42 * s, 12, x, y + 0.21 * s, z, M.glass);
    addCyl(0.132 * s, 0.132 * s, 0.345 * s, 10, x, y + 0.205 * s, z, liquid);
    // осадок
    addCyl(0.130 * s, 0.130 * s, 0.035 * s, 10, x, y + 0.032 * s, z,
      new THREE.MeshBasicMaterial({ color: 0x1c281a, fog: true }));
    // биомасса
    addSphere(0.080 * s, x, y + 0.18 * s, z, M.bone, 1.0, 0.82, 1.0, 9);
    addSphere(0.043 * s, x + 0.05 * s, y + 0.265 * s, z - 0.03 * s, M.bone, 1.0, 0.8, 1.0, 7);
    // пузырьки
    const bub = ledMat(tint, 0.8);
    for (let i = 0; i < 4; i++) {
      const a = i * 1.9;
      addSphere(0.010 * s, x + Math.cos(a) * 0.07 * s, y + (0.08 + i * 0.062) * s, z + Math.sin(a) * 0.07 * s,
        bub, 1, 1, 1, 6);
    }
    // крышка с зажимами и патрубком
    addCyl(0.157 * s, 0.157 * s, 0.05 * s, 12, x, y + 0.432 * s, z, M.metal);
    addCyl(0.05 * s, 0.05 * s, 0.026 * s, 8, x, y + 0.468 * s, z, M.metalDark);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + 0.4;
      addBox(0.028 * s, 0.05 * s, 0.02 * s,
        x + Math.cos(a) * 0.148 * s, y + 0.418 * s, z + Math.sin(a) * 0.148 * s, M.brass);
    }
    // бирка на нитке
    addRod(x + 0.13 * s, y + 0.40 * s, z, x + 0.205 * s, y + 0.27 * s, z + 0.02, 0.0025, M.metalDark, 3);
    addBox(0.055 * s, 0.034 * s, 0.003, x + 0.205 * s, y + 0.25 * s, z + 0.02, M.notice);
  }
  /* ---------------- Кристалл Ксена ---------------- */
  /* Детерминированный ГПСЧ: форма камня не должна «прыгать» от запуска
     к запуску, иначе скриншоты и повторные прогоны расходятся. */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  const CRY_DEEP = [0.035, 0.145, 0.155];
  const CRY_MID = [0.13, 0.44, 0.41];
  const CRY_HOT = [0.66, 0.94, 0.88];

  /* Гранёный камень: призма со ступенькой в нижней трети и сломом к острию.
     Свет считается «из зала»: сверху-спереди, как от музейного прожектора,
     поэтому вершина и верхние скаты светлые, а ствол уходит в тёмную
     глубину. Внутри каждой грани — три продольные полосы с едва разной
     яркостью: это линии роста, они и дают ощущение настоящего кристалла.
     Никаких светящихся линий и ореолов — только свет на гранях. */
  function crystalGeometry(rad, hgt, sides, seed) {
    const rnd = mulberry32(seed);
    const L = [
      [0.000, 0.92], [0.035, 1.00], [0.155, 1.00], [0.300, 0.965],
      [0.320, 0.915], [0.500, 0.885], [0.680, 0.760], [0.830, 0.520],
      [0.930, 0.270], [0.975, 0.075]
    ];
    const tw = rnd() * 6.283;
    const twist = (rnd() - 0.5) * 0.20;
    const dx = (rnd() - 0.5) * rad * 0.26, dz = (rnd() - 0.5) * rad * 0.26;
    // своя ширина и свой вылет у каждой грани: силуэт неровный, но рёбра
    // идут вдоль камня непрерывно
    const angs = [], rmul = [], gaps = [];
    for (let i = 0; i < sides; i++) gaps.push(0.72 + rnd() * 0.56);
    const gsum = gaps.reduce(function (p, q) { return p + q; }, 0);
    let acc = 0;
    for (let i = 0; i < sides; i++) {
      angs.push(tw + acc * 6.283);
      acc += gaps[i] / gsum;
      rmul.push(0.80 + rnd() * 0.36);
    }
    const rings = [];
    for (let k = 0; k < L.length; k++) {
      const yy = L[k][0] * hgt, r0 = rad * L[k][1], pts = [];
      for (let i = 0; i < sides; i++) {
        const a = angs[i] + k * twist;
        const r = r0 * rmul[i] * (0.98 + rnd() * 0.04);
        pts.push([dx * L[k][0] + Math.cos(a) * r,
                  yy + (rnd() - 0.5) * hgt * 0.010,
                  dz * L[k][0] + Math.sin(a) * r]);
      }
      rings.push(pts);
    }
    const pos = [], col = [];
    // ключевой свет — сбоку-сверху: так соседние грани различаются сильно,
    // а не сливаются в один тёмный столб
    const LX = 0.56, LY = 0.60, LZ = 0.57;
    const mix = function (p, q, t) {
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    };
    const shadeCol = function (sh) {
      const s = Math.max(0, Math.min(1, sh));
      return s < 0.45 ? mix(CRY_DEEP, CRY_MID, s / 0.45)
                      : mix(CRY_MID, CRY_HOT, (s - 0.45) / 0.55);
    };
    const tri = function (a, b, c, cc) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let i = 0; i < 3; i++) col.push(cc[0], cc[1], cc[2]);
    };
    const faceShade = function (a, b, c) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const vy0 = (a[1] + b[1] + c[1]) / 3 / hgt;
      // зал даёт общий рассеянный свет, прожектор сверху — направленный:
      // ствол остаётся в тёмной глубине, но не проваливается в чёрное
      let sh = 0.26 + 0.70 * Math.max(0, nx * LX + ny * LY + nz * LZ);
      sh += 0.10 * (1 - Math.abs(nz));            // кромки чуть светлее
      sh *= 0.76 + 0.34 * Math.max(0, Math.min(1, vy0)); // свет сверху, низ темнее
      return sh;
    };
    // бока: грань разбита на четыре продольные полосы. По краям грани
    // свет ярче (там его подхватывает соседняя грань), в середине темнее —
    // так фасетка читается как грань камня, а не как ровная заливка
    const K = 4;
    const STRIP = [1.10, 0.90, 0.90, 1.10];
    for (let k = 0; k < rings.length - 1; k++) {
      const A = rings[k], B = rings[k + 1];
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const base = faceShade(A[i], B[i], A[j]) * (0.97 + rnd() * 0.06);
        for (let sIdx = 0; sIdx < K; sIdx++) {
          const t0 = sIdx / K, t1 = (sIdx + 1) / K;
          const a0 = mix(A[i], A[j], t0), a1 = mix(A[i], A[j], t1);
          const b0 = mix(B[i], B[j], t0), b1 = mix(B[i], B[j], t1);
          const sh = base * STRIP[sIdx];
          const cc = shadeCol(sh);
          tri(a0, b0, b1, cc);
          tri(a0, b1, a1, cc);
        }
      }
    }
    // верх: слегка скошенная, «сколотая» площадка вместо идеального острия
    const T = rings[rings.length - 1], B0 = rings[0];
    const tip = [dx + (rnd() - 0.5) * rad * 0.16, hgt, dz + (rnd() - 0.5) * rad * 0.16];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      tri(T[i], tip, T[j], shadeCol(faceShade(T[i], tip, T[j]) * (0.98 + rnd() * 0.04)));
      tri(B0[i], B0[j], [0, -0.004, 0], shadeCol(0.06 + rnd() * 0.05));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }
  /* кристалл на подиуме: латунное гнездо, настоящий камень (GLB) и мягкое
     тепло вокруг него. Камень — скан с текстурами, поэтому он освещается
     собственными лампами (остальной музей запечён и ламп не замечает).
     Если модель не загрузилась, в гнезде остаётся прежний процедурный
     шпиль: экран никогда не пустует. */
  function buildCrystal(x, y, z) {
    const top = y - 0.52;            // верхняя плита подиума (мировые координаты)
    const gemMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });

    /* ---- гнездо: тёмная оправа с латунным ободом, из неё растёт камень ---- */
    addCyl(0.390, 0.430, 0.030, 28, x, top + 0.015, z, M.metalDark);
    addCyl(0.434, 0.434, 0.012, 28, x, top + 0.032, z, M.brass);
    addCyl(0.292, 0.360, 0.052, 28, x, top + 0.060, z, M.metal);

    /* ---- пятно света на плите: тёплое, под цвет камня ---- */
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({
      map: TEX.glow, color: 0xb07c2e, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, top + 0.036, z);
    pool.raycast = function () {};
    group.add(pool);

    /* ---- корень камня стоит на плите, внутри него вращается сам камень ---- */
    const root = new THREE.Group();
    root.name = 'xen-crystal-root';
    root.position.set(x, top, z);
    group.add(root);

    const grp = new THREE.Group();
    grp.name = 'xen-crystal';
    grp.scale.set(1.15, 1.15, 1.15);
    root.add(grp);

    /* ---- запасной процедурный камень (виден, пока модель не пришла) ---- */
    const fallback = new THREE.Group();
    function shard(rad, hgt, sides, seed, px, py, pz, rx, rz) {
      const m = new THREE.Mesh(crystalGeometry(rad, hgt, sides, seed), gemMat);
      m.position.set(px, py, pz);
      m.rotation.set(rx || 0, 0, rz || 0);
      m.raycast = function () {};
      m.frustumCulled = false;
      fallback.add(m);
      return m;
    }
    shard(0.250, 1.46, 7, 7, 0, 0, 0, 0.030, 0.018);                 // главный шпиль
    shard(0.098, 0.46, 5, 11, 0.196, -0.014, 0.062, 0.10, -0.30);    // сростки
    shard(0.074, 0.34, 5, 14, -0.190, -0.014, -0.086, -0.14, 0.32);
    // Пока скан в пути, заготовку не показываем: посетитель не должен
    // принимать процедурный камень за экспонат. Она появится только
    // если модель так и не загрузилась.
    fallback.visible = false;
    grp.add(fallback);

    /* ---- лампы для сканированного камня: тёплый ключевой, холодный
       контровой, мягкая подсветка снизу и общий заполняющий свет ---- */
    const key = new THREE.PointLight(0xffeedd, 1.12, 3.4, 2);
    key.position.set(0.58, 0.98, 0.78);
    const rim = new THREE.PointLight(0x9cc3e8, 0.52, 3.2, 2);
    rim.position.set(-0.66, 0.86, -0.72);
    const fill = new THREE.PointLight(0xffd9b0, 0.34, 2.6, 2);
    fill.position.set(0.10, 0.32, 0.92);
    const topL = new THREE.PointLight(0xfff0d8, 0.58, 2.3, 2);
    topL.position.set(0, 1.95, 0.16);
    const amb = new THREE.AmbientLight(0x4a4034, 0.31);
    [key, rim, fill, topL, amb].forEach(function (l) { root.add(l); });

    /* ---- небольшое свечение: тёплый ореол и мягкий свет вокруг ---- */
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: TEX.glow, color: 0xffb45c, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false
    }));
    halo.scale.set(1.55, 2.3, 1);
    halo.position.set(0, 0.76, -0.29);
    root.add(halo);

    window.__crystal = 'loading';
    function crystalFailed() {
      window.__crystal = 'failed';
      fallback.visible = true;
    }
    function applyModel(gltf) {
      const model = gltf.scene;
      model.traverse(function (o) {
        if (!o.isMesh) return;
        o.raycast = function () {};        // наведение идёт по прокси подиума
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) {
          // metallic=1 без карты окружения уводит скан в чёрное, а
          // sRGB-декодирование делает его светлее остального музея
          m.metalness = 0.0;
          if (m.map) { m.map.encoding = THREE.LinearEncoding; m.map.anisotropy = 8; }
          if (m.normalMap) { m.normalMap.encoding = THREE.LinearEncoding; m.normalMap.anisotropy = 8; }
          if (m.metalnessMap) m.metalnessMap = null;
          m.emissive = new THREE.Color(0x1a0c03);
          m.emissiveIntensity = 0.8;
          m.needsUpdate = true;
        });
      });
      model.updateMatrixWorld(true);
      // подгоняем по высоте: камень должен читаться, но не упираться в потолок
      let box = new THREE.Box3().setFromObject(model);
      const h = box.getSize(new THREE.Vector3()).y || 1;
      model.scale.setScalar((1.55 / h) * 1.15);
      model.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(model);
      model.position.set(
        -(box.min.x + box.max.x) / 2,
        -box.min.y,
        -(box.min.z + box.max.z) / 2
      );
      grp.remove(fallback);
      grp.add(model);
      window.__crystal = 'ok';
    }

    // По file:// браузер не отдаёт .glb — там модель берётся из data-URL
    // (src/xen_crystal_data.js, генерируется tools/make_xen_crystal_data.py).
    function loadInline() {
      try {
        const bin = atob(window.XEN_CRYSTAL_GLB);
        const buf = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        glbLoader().parse(buf.buffer, '', applyModel, crystalFailed);
      } catch (e) {
        crystalFailed();
        if (window.console) console.warn('crystal data:', e);
      }
    }
    function loadFile() {
      if (window.XEN_CRYSTAL_GLB) { loadInline(); return; }
      const tag = document.createElement('script');
      tag.src = 'src/xen_crystal_data.js';
      tag.onload = loadInline;
      tag.onerror = crystalFailed;
      document.head.appendChild(tag);
    }

    if (!THREE.GLTFLoader) {
      window.__crystal = 'no-loader';
      fallback.visible = true;
      animated.crystals.push({ group: grp });
      return grp;
    }
    if (location.protocol === 'file:') { loadFile(); }
    else {
      gltfLoadNow('assets/models/xen-crystal.glb', applyModel, function () {
        loadFile();
      });
    }

    animated.crystals.push({ group: grp });
    return grp;
  }

  /* ---------------- картины по стенам ---------------- */
  function galleryPaintings() {
    const y = 1.98;
    const left = [-3.8, -8.0, -12.2];
    const right = [-3.8, -8.0, -12.2];
    // левая стена: смотрит в +X
    // рамки по пропорциям самих полотен — как в настоящей развеске
    paintOnX(HALLS.art.x0, left[0], y, 0.90, 1.26, 'paintXen', 1, 1, 1.26);
    paintOnX(HALLS.art.x0, left[1], y, 0.98, 1.12, 'paintLambda', 1, 4, 1.30);
    paintOnX(HALLS.art.x0, left[2], y, 0.94, 1.20, 'paintPortrait', 1, 5, 1.28);
    // правая стена: смотрит в -X
    paintOnX(HALLS.art.x1, right[0], y, 0.94, 1.20, 'paintTest', -1, 0, 1.30);
    paintOnX(HALLS.art.x1, right[1], y, 0.94, 1.16, 'paintCascade', -1, 2, 1.26);
    paintOnX(HALLS.art.x1, right[2], y, 0.86, 1.23, 'paintSpecimen', -1, 3, 1.06);
  }

  /* ---------------- двери ---------------- */
  /* глухая стальная дверь: закрыта навсегда — без стёкол, надписей и ручек */
  function buildClosedDoor(door, frameMat) {
    const z = door.z, w = door.w, h = door.h;
    const frame = frameMat || M.metalDark;
    // рама
    addBox(0.18, h + 0.22, 0.34, -w / 2 - 0.09, (h + 0.22) / 2, z, frame);
    addBox(0.18, h + 0.22, 0.34, w / 2 + 0.09, (h + 0.22) / 2, z, frame);
    addBox(w + 0.36, 0.18, 0.34, 0, h + 0.09, z, frame);
    addBox(w + 0.62, 0.26, 0.36, 0, h + 0.09, z, frame);
    addBox(w + 0.46, 0.05, 0.40, 0, h - 0.05, z, M.metalDark);
    // две глухие створки встык
    const leafW = w / 2 - 0.002;
    [-1, 1].forEach(function (side) {
      const cx = side * (leafW / 2 + 0.001);
      addBox(leafW, h - 0.04, 0.075, cx, h / 2, z, M.metal);
      // утопленная филёнка: дверь читается как стальная, а не как серая заливка
      addBox(leafW - 0.30, h - 0.56, 0.018, cx, h / 2, z - 0.044, M.metalDark);
    });
  }
  function buildDoor(door, frameMat) {
    const z = door.z, w = door.w, h = door.h;
    // рама: гладкий металл (см. M.metalFrame)
    const frame = M.metalFrame || frameMat || M.metalDark;
    // стойки и перекладина
    addBox(0.18, h + 0.22, 0.34, -w / 2 - 0.09, (h + 0.22) / 2, z, frame);
    addBox(0.18, h + 0.22, 0.34, w / 2 + 0.09, (h + 0.22) / 2, z, frame);
    addBox(w + 0.36, 0.18, 0.34, 0, h + 0.09, z, frame);
    // створки раздвижные. Створка тоньше зазора между плоскостями стен
    // соседних залов (±7 мм) и стоит ровно в этом зазоре: когда она уезжает
    // за косяк, её полностью прячут сами стены — никаких «карманов» не нужно.
    const leafW = w / 2 - 0.01;
    // уезжают глубже в стену: створка целиком скрывается за стеной
    const travel = leafW + 0.20;
    // корпус привода: закрывает стык створок с перекладиной и направляющую
    addBox(w + 0.62, 0.26, 0.36, 0, h + 0.09, z, frame);
    addBox(w + 0.46, 0.05, 0.40, 0, h - 0.05, z, M.metalFrame);
    const leaves = [];
    [-1, 1].forEach(function (side) {
      const g = new THREE.Group();
      g.position.set(0, 0, z);                  // ровно в зазоре между стенами
      group.add(g);
      const cx = side * leafW / 2;
      // полотно: 8 мм — тоньше 14-миллиметрового зазора стен.
      // Матовое полотно делаем вплотную к обвязке: у стекла щель по краю
      // не видна, а у непрозрачного полотна через неё светился бы зал.
      const paneW = door.style === 'frost' ? leafW - 0.02 : leafW - 0.12;
      const paneH = door.style === 'frost' ? h - 0.10 : h - 0.26;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(paneW, paneH, 0.008), M.glass);
      pane.position.set(cx, h / 2, 0);
      g.add(pane);
      const fm = M.metalBar;
      function bar(bw, bh, bd, bx, by, bz) {
        const geo = new THREE.BoxGeometry(bw, bh, bd);
        const mm = new THREE.Mesh(geo, fm);
        mm.position.set(bx, by, bz);
        g.add(mm);
        // свет запекаем в вершины: без текстуры планки иначе «наклейки»
        mm.updateMatrix();
        bakeGeometry(geo,
          new THREE.Matrix4().makeTranslation(0, 0, z).multiply(mm.matrix));
      }
      bar(0.06, h - 0.10, 0.010, side * 0.02, h / 2, 0);
      bar(0.06, h - 0.10, 0.010, side * (leafW - 0.02), h / 2, 0);
      bar(leafW, 0.06, 0.010, cx, h - 0.05, 0);
      bar(leafW, 0.06, 0.010, cx, 0.06, 0);
      // каретка на направляющей
      bar(leafW + 0.04, 0.08, 0.014, cx, h + 0.11, 0);
      if (door.style === 'heavy') {
        pane.material = M.heavyFlat;
        bar(leafW - 0.18, 0.14, 0.008, cx, h * 0.32, 0);
      }
      if (door.style === 'frost') {
        // входная дверь вестибюля — как была: глухое матовое полотно
        pane.material = M.frost;
        // запекаем свет в полотно, как у остальной геометрии: без этого
        // материал с vertexColors отрисовался бы чёрным
        pane.updateMatrix();
        bakeGeometry(pane.geometry,
          new THREE.Matrix4().makeTranslation(0, 0, z).multiply(pane.matrix));
        // отбойная планка внизу: полотно читается дверью, а не молочной плитой
        bar(leafW - 0.12, 0.26, 0.009, cx, 0.17, 0.002);
      }
      if (door.style === 'frosted') {
        // внутренние двери: однотонное матовое стекло без рисунка —
        // силуэт за ним угадывается, детали не читаются
        pane.material = M.frosted;
        pane.userData.blurPane = true;   // main.js убирает его из прохода размытия
      }
      leaves.push({ group: g, side: side, travel: travel });
    });
    // аварийная разметка на полу: у трёх внутренних проёмов (не у
    // первого входа из вестибюля в галерею).
    if (door.z !== 0.0) {
      // ровно 8 повторов текстуры по ширине проёма: разметка симметрична,
      // а не обрезана на половине штриха у края
      floorQ(-w / 2, w / 2, z - 0.34, z + 0.34, 0.008, M.hazardFloor,
        { su: 5, sv: 1, tileU: w / 8, tileV: 0.68 });
    }
    doors.push({
      z: z, w: w, h: h, leaves: leaves, open: 0, target: 0, hold: 0,
      tag: door.tag
    });
  }

  /* Копия межкомнатной двери, повёрнутая на боковую стену. Всё — от рам
     и створок до разметки на полу — то же, что в buildDoor; единственное
     отличие: дверь не попадает в doors, поэтому остаётся наглухо закрытой.
     inward — внутрь зала (+1 слева, -1 справа). */
  function buildSideDoor(x, z, w, h, inward) {
    const frame = M.metalFrame || M.metalDark;
    addBox(0.34, h + 0.22, 0.18, x, (h + 0.22) / 2, z - w / 2 - 0.09, frame);
    addBox(0.34, h + 0.22, 0.18, x, (h + 0.22) / 2, z + w / 2 + 0.09, frame);
    addBox(0.34, 0.18, w + 0.36, x, h + 0.09, z, frame);
    addBox(0.36, 0.26, w + 0.62, x, h + 0.09, z, frame);
    addBox(0.40, 0.05, w + 0.46, x, h - 0.05, z, M.metalFrame);
    const leafW = w / 2 - 0.01;
    [-1, 1].forEach(function (side) {
      const cz = z + side * leafW / 2;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.008, h - 0.26, leafW - 0.12), M.frosted);
      pane.position.set(x, h / 2, cz);
      pane.userData.blurPane = true;
      group.add(pane);
      function bar(bw, bh, bd, bx, by, bz) {
        const geo = new THREE.BoxGeometry(bw, bh, bd);
        const mm = new THREE.Mesh(geo, M.metalBar);
        mm.position.set(bx, by, bz);
        mm.updateMatrix();
        bakeGeometry(geo, mm.matrix);
        group.add(mm);
      }
      bar(0.010, h - 0.10, 0.06, x, h / 2, cz + side * 0.02);
      bar(0.010, h - 0.10, 0.06, x, h / 2, cz - side * (leafW - 0.02));
      bar(0.010, 0.06, leafW, x, h - 0.05, cz);
      bar(0.010, 0.06, leafW, x, 0.06, cz);
      bar(0.014, 0.08, leafW + 0.04, x, h + 0.11, cz);
    });
    // аварийная разметка на полу — такая же, как у проходных проёмов
    const fx0 = Math.min(x, x + inward * 0.34), fx1 = Math.max(x, x + inward * 0.34);
    floorQ(fx0, fx1, z - w / 2, z + w / 2, 0.008, M.hazardFloor,
      { su: 1, sv: 5, tileU: 0.68, tileV: w / 8 });
    colliders.push([x, z, 0.7, w + 0.4]);
  }

  /* Две перекрещивающиеся полосы опечатывающей ленты поверх створок.
     Полоса собрана из коротких отрезков: так узор штрихов повторяется
     по всей длине, а не растягивается на одну картинку. */
  function sealTape(x, z, inward) {
    const px = x + inward * 0.035;      // поверх матового полотна
    const y0 = 0.45, y1 = 2.55, dz = 1.72;   // почти до краёв проёма (±1.7)
    const dy = y1 - y0;
    const L = Math.sqrt(dy * dy + 4 * dz * dz);
    const N = 8, seg = L / N + 0.006;
    const rx = -Math.atan2(dy, 2 * dz);
    [-1, 1].forEach(function (dir) {
      const ang = dir === 1 ? rx : -Math.PI - rx;
      for (let i = 0; i < N; i++) {
        const t = (i + 0.5) / N;
        const yy = y0 + dy * t;
        const zz = z + dir * (-dz + 2 * dz * t);
        addBoxRot(0.012, 0.17, seg, px, yy, zz, M.hazard, ang, 0, 0);
      }
    });
  }

  /* ================================================================
     СБОРКА
     ================================================================ */
  function build(scene) {
    group = new THREE.Group();
    scene.add(group);
    makeMaterials();

    const EPS = 0.016;   // полость двери: створка уезжает внутрь стены, не выглядывая наружу
    const WARM = [1.0, 0.955, 0.83];
    const COOL = [0.82, 0.93, 0.98];
    const GREEN = [0.70, 1.0, 0.84];

    /* ---------------- свет ---------------- */
    // вестибюль
    addLight(0, 3.95, 3.4, WARM[0], WARM[1], WARM[2], 2.10, 10.5, 0.30, 3.4);
    addLight(0, 3.95, 8.6, WARM[0], WARM[1], WARM[2], 2.10, 10.5, 0.30, 3.4);
    addLight(-5.4, 3.70, 1.6, COOL[0], COOL[1], COOL[2], 0.55, 6.0, 0, 0);
    addLight(3.90, 1.26, 8.25, 1.0, 0.85, 0.58, 1.10, 1.9, 0.30, 0.95);   // лампа стойки

    // галерея
    addLight(0, 4.42, -3.4, WARM[0], WARM[1], WARM[2], 1.35, 12.0, 0.20, 3.6);
    addLight(0, 4.42, -8.0, WARM[0], WARM[1], WARM[2], 1.20, 12.0, 0.16, 3.2);
    addLight(0, 4.42, -12.6, WARM[0], WARM[1], WARM[2], 1.35, 12.0, 0.20, 3.6);
    // подсветка картин: ставим ДО запекания геометрии
    [-3.8, -8.0, -12.2].forEach(function (zz) {
      addLight(-6.95, 2.70, zz, 1.0, 0.93, 0.78, 1.45, 4.6, 0.14, 1.5);
      addLight(6.95, 2.70, zz, 1.0, 0.93, 0.78, 1.45, 4.6, 0.14, 1.5);
    });
    addLight(4.20, 2.70, -14.95, 1.0, 0.93, 0.78, 1.35, 4.2, 0.12, 1.4); // чертёж
    // мягкая заливка стен галереи (чтобы зал читался, а не тонул)
    [-2.6, -8.0, -13.4].forEach(function (zz) {
      addLight(-7.55, 3.30, zz, 1.0, 0.94, 0.84, 0.34, 4.8, 0, 0);
      addLight(7.55, 3.30, zz, 1.0, 0.94, 0.84, 0.34, 4.8, 0, 0);
    });
    addLight(0, 1.75, -8.0, 0.46, 0.95, 0.88, 1.55, 4.6, 0.35, 2.0);    // кристалл

    // ксенобиология
    addLight(0, 4.02, -19.0, 0.86, 0.98, 0.92, 1.45, 9.0, 0.22, 3.0);
    addLight(0, 4.02, -24.5, 0.86, 0.98, 0.92, 1.45, 9.0, 0.22, 3.0);
    addLight(0, 4.02, -28.8, 0.86, 0.98, 0.92, 1.45, 9.0, 0.22, 3.0);
    addLight(-5.95, 3.10, -20.5, 0.88, 0.97, 0.90, 0.32, 4.6, 0, 0);
    addLight(-5.95, 3.10, -25.0, 0.88, 0.97, 0.90, 0.32, 4.6, 0, 0);
    addLight(-5.95, 3.10, -28.7, 0.88, 0.97, 0.90, 0.32, 4.6, 0, 0);
    addLight(5.95, 3.10, -20.5, 0.88, 0.97, 0.90, 0.32, 4.6, 0, 0);
    addLight(5.95, 3.10, -28.7, 0.88, 0.97, 0.90, 0.32, 4.6, 0, 0);
    addLight(-4.55, 1.55, -21.30, GREEN[0], GREEN[1], GREEN[2], 0.95, 3.2, 0, 0);
    addLight(4.55, 1.45, -24.40, GREEN[0], GREEN[1], GREEN[2], 0.85, 3.0, 0, 0);
    addLight(4.55, 1.45, -21.30, GREEN[0], GREEN[1], GREEN[2], 0.85, 3.0, 0, 0);
    // Зелёная подсветка витрины вортигонта раньше стояла прямо над диском
    // (1.35) и запекалась в его основание — низ светился зелёным кругом, не
    // как у зомби. Подняли её к верхней раме и сузили радиус: стекло и рама
    // остаются с ксеновым оттенком, а пьедестал и диск — нейтральные.
    addLight(-4.55, 2.30, -27.50, GREEN[0], GREEN[1], GREEN[2], 0.55, 1.9, 0, 0);
    addLight(4.55, 1.35, -27.50, GREEN[0], GREEN[1], GREEN[2], 0.90, 3.0, 0, 0);
    addLight(0, 3.10, -17.6, 1.0, 0.55, 0.35, 0.60, 3.4, 0, 0);          // красная лампа у прохода

    // зал резонанса
    const RES_MID = (HALLS.res.z0 + HALLS.res.z1) / 2;   // центр увеличенного зала
    addLight(0, 3.30 * RES_SCALE, RES_MID + (-37.0 + 39.5) * RES_SCALE, 0.45, 0.92, 0.88, 2.70 * RES_SCALE, 11.5 * RES_SCALE, 0.25, 4.2 * RES_SCALE);  // машина
    addLight(0, 3.60 * RES_SCALE, RES_MID + (-42.2 + 39.5) * RES_SCALE, 1.0, 0.72, 0.45, 2.00 * RES_SCALE, 9.0 * RES_SCALE, 0.20, 3.0 * RES_SCALE);    // лямбда на стене
    addLight(-7.0 * RES_SCALE, 5.4 * RES_SCALE, RES_MID + (-32.7 + 39.5) * RES_SCALE, 0.72, 0.86, 1.0, 1.00, 7.0 * RES_SCALE, 0.10, 2.4 * RES_SCALE);
    addLight(7.0 * RES_SCALE, 5.4 * RES_SCALE, RES_MID + (-32.7 + 39.5) * RES_SCALE, 0.72, 0.86, 1.0, 1.00, 7.0 * RES_SCALE, 0.10, 2.4 * RES_SCALE);
    addLight(0, 5.6 * RES_SCALE, RES_MID + (-41.0 + 39.5) * RES_SCALE, 1.0, 0.28, 0.18, 0.85 * RES_SCALE, 6.0 * RES_SCALE, 0, 0);           // аварийная
    // два коридора-зала за боковыми дверями (по 25 м вглубь): должны
    // читаться сквозь матовое стекло, но свет почти не выходит в резонанс
    [-1, 1].forEach(function (sgn) {
      addLight(sgn * 16, 3.2, -39.5, 0.80, 0.90, 0.96, 1.10, 8.0, 0.20, 2.8);
      addLight(sgn * 27, 3.2, -39.5, 0.80, 0.90, 0.96, 1.10, 8.0, 0.20, 2.8);
    });

    // галерея героев. Зал сдвинут следом за увеличенным резонансом на 6.35 м:
    // свет тоже сдвинут следом, иначе лампы светят в резонансе, а портреты
    // остаются без подсветки.
    addLight(0, 4.20, -55.45, WARM[0], WARM[1], WARM[2], 1.55, 9.0, 0.20, 3.2);
    addLight(0, 4.20, -61.85, WARM[0], WARM[1], WARM[2], 1.55, 9.0, 0.20, 3.2);
    [-54.55, -57.75, -60.95, -64.15].forEach(function (zz) {
      addLight(-6.45, 2.75, zz, 1.0, 0.94, 0.82, 1.45, 4.0, 0.09, 1.3);
      addLight(6.45, 2.75, zz, 1.0, 0.94, 0.82, 1.45, 4.0, 0.09, 1.3);
    });
    // подсветка двух витрин: по лампе на витрину, из прохода — светят
    // на стекло и экспонат, но не на стену
    addLight(-1.15, 1.70, -61.2, 0.90, 0.95, 1.0, 0.85, 2.6, 0, 0);
    addLight(1.15, 1.70, -61.2, 0.90, 0.95, 1.0, 0.85, 2.6, 0, 0);

    /* ---------------- полы и потолки ---------------- */
    const E = HALLS.entry, A = HALLS.art, B = HALLS.bio, R = HALLS.res, H = HALLS.heroes;
    floorQ(E.x0, E.x1, E.z0, E.z1, 0, M.floor, { tile: 2.0, uvWorld: true });
    ceilQ(E.x0, E.x1, E.z0, E.z1, E.h, M.ceil, { tile: 2.0 });
    floorQ(A.x0, A.x1, A.z0, A.z1, 0, M.floor, { tile: 2.0, uvWorld: true });
    ceilQ(A.x0, A.x1, A.z0, A.z1, A.h, M.ceil, { tile: 2.0 });
    floorQ(B.x0, B.x1, B.z0, B.z1, 0, M.floor, { tile: 2.0, uvWorld: true });
    ceilQ(B.x0, B.x1, B.z0, B.z1, B.h, M.ceil, { tile: 1.6 });
    floorQ(H.x0, H.x1, H.z0, H.z1, 0, M.floor, { tile: 2.0, uvWorld: true });
    ceilQ(H.x0, H.x1, H.z0, H.z1, H.h, M.ceil, { tile: 2.0 });
    floorQ(R.x0, R.x1, R.z0, R.z1, 0, M.resFloor, { tile: 2.0, uvWorld: true });
    ceilQ(R.x0, R.x1, R.z0, R.z1, R.h, M.resCeil, { tile: 2.2 });

    /* ---------------- стены ---------------- */
    // вестибюль
    // задняя стена (за спиной игрока): закрытые двери, откуда он пришёл
    const Dback = { w: 3.4, h: 3.00 };
    wallZ(E.z1 - EPS, E.x0, -Dback.w / 2, 0, E.h, -1, M.wall, { tile: 2.0 });
    wallZ(E.z1 - EPS, Dback.w / 2, E.x1, 0, E.h, -1, M.wall, { tile: 2.0 });
    wallZ(E.z1 - EPS, -Dback.w / 2, Dback.w / 2, Dback.h, E.h, -1, M.wall, { tile: 2.0 });
    // закрытая створка (выход наружу, не открывается)
    buildClosedDoor({ z: E.z1 - EPS, w: Dback.w, h: Dback.h }, M.metalDark);
    wallX(E.x0, E.z0, E.z1, 0, E.h, 1, M.wall, { tile: 2.0 });
    wallX(E.x1, E.z0, E.z1, 0, E.h, -1, M.wall, { tile: 2.0 });
    // передняя стена вестибюля (нормаль +Z) с проёмом 3.4
    const D0 = DOORS[0];
    wallWainscotZ(E.z0 + EPS, E.x0, -D0.w / 2, 0, E.h, 1);
    wallWainscotZ(E.z0 + EPS, D0.w / 2, E.x1, 0, E.h, 1);
    wallZ(E.z0 + EPS, -D0.w / 2, D0.w / 2, D0.h, E.h, 1, M.wall, { tile: 2.0 });
    // плинтус
    wallX(E.x0 + 0.012, E.z0, E.z1, 0, 0.12, 1, M.metalDark, { tile: 1 });
    wallX(E.x1 - 0.012, E.z0, E.z1, 0, 0.12, -1, M.metalDark, { tile: 1 });

    // галерея: передняя (z=0) и задняя (z=-16)
    wallWainscotZ(A.z1 - EPS, A.x0, -D0.w / 2, 0, A.h, -1);
    wallWainscotZ(A.z1 - EPS, D0.w / 2, A.x1, 0, A.h, -1);
    wallZ(A.z1 - EPS, -D0.w / 2, D0.w / 2, D0.h, A.h, -1, M.wall, { tile: 2.0 });
    const D1 = DOORS[1];
    wallZ(A.z0 + EPS, A.x0, -D1.w / 2, 0, A.h, 1, M.wall, { tile: 2.0 });
    wallZ(A.z0 + EPS, D1.w / 2, A.x1, 0, A.h, 1, M.wall, { tile: 2.0 });
    wallZ(A.z0 + EPS, -D1.w / 2, D1.w / 2, D1.h, A.h, 1, M.wall, { tile: 2.0 });
    wallWainscotX(A.x0, A.z0, A.z1, 0, A.h, 1);
    wallWainscotX(A.x1, A.z0, A.z1, 0, A.h, -1);

    // ксенобиология
    wallZ(B.z1 - EPS, B.x0, -D1.w / 2, 0, B.h, -1, M.wall, { tile: 2.0 });
    wallZ(B.z1 - EPS, D1.w / 2, B.x1, 0, B.h, -1, M.wall, { tile: 2.0 });
    wallZ(B.z1 - EPS, -D1.w / 2, D1.w / 2, D1.h, B.h, -1, M.wall, { tile: 2.0 });
    const D2 = DOORS[2];
    wallZ(B.z0 + EPS, B.x0, -D2.w / 2, 0, B.h, 1, M.wall, { tile: 2.0 });
    wallZ(B.z0 + EPS, D2.w / 2, B.x1, 0, B.h, 1, M.wall, { tile: 2.0 });
    wallZ(B.z0 + EPS, -D2.w / 2, D2.w / 2, D2.h, B.h, 1, M.wall, { tile: 2.0 });
    wallWainscotX(B.x0, B.z0, B.z1, 0, B.h, 1);
    wallWainscotX(B.x1, B.z0, B.z1, 0, B.h, -1);

    // зал резонанса
    wallZ(R.z1 - EPS, R.x0, -D2.w / 2, 0, R.h, -1, M.wall, { tile: 2.0 });
    wallZ(R.z1 - EPS, D2.w / 2, R.x1, 0, R.h, -1, M.wall, { tile: 2.0 });
    wallZ(R.z1 - EPS, -D2.w / 2, D2.w / 2, D2.h, R.h, -1, M.wall, { tile: 2.0 });
    const D3 = DOORS[3];
    wallZ(R.z0 + EPS, R.x0, -D3.w / 2, 0, R.h, 1, M.wall, { tile: 2.0 });
    wallZ(R.z0 + EPS, D3.w / 2, R.x1, 0, R.h, 1, M.wall, { tile: 2.0 });
    wallZ(R.z0 + EPS, -D3.w / 2, D3.w / 2, D3.h, R.h, 1, M.wall, { tile: 2.0 });
    // боковые стены зала резонанса: проёмы под две закрытые двери в маленькие
    // залы-заглушки. Стена разбита на два участка и перемычку над проёмом.
    const SD = { z: -39.5, w: 3.4, h: 3.0 };
    [R.x0, R.x1].forEach(function (sx) {
      const facing = sx === R.x0 ? 1 : -1;
      wallX(sx, R.z0, SD.z - SD.w / 2, 0, R.h, facing, M.wall, { tile: 2.2 });
      wallX(sx, SD.z + SD.w / 2, R.z1, 0, R.h, facing, M.wall, { tile: 2.2 });
      wallX(sx, SD.z - SD.w / 2, SD.z + SD.w / 2, SD.h, R.h, facing, M.wall, { tile: 2.2 });
    });

    // галерея героев
    wallWainscotZ(H.z1 - EPS, H.x0, -D3.w / 2, 0, H.h, -1);
    wallWainscotZ(H.z1 - EPS, D3.w / 2, H.x1, 0, H.h, -1);
    wallZ(H.z1 - EPS, -D3.w / 2, D3.w / 2, D3.h, H.h, -1, M.wall, { tile: 2.0 });
    wallWainscotZ(H.z0 + EPS, H.x0, H.x1, 0, H.h, 1);
    wallWainscotX(H.x0 + EPS, H.z0, H.z1, 0, H.h, 1);
    wallWainscotX(H.x1 - EPS, H.z0, H.z1, 0, H.h, -1);

    /* ---------------- двери ---------------- */
    buildDoor(DOORS[0], M.metalDark);
    buildDoor(DOORS[1], M.metalDark);
    buildDoor(DOORS[2], M.metalDark);
    buildDoor(DOORS[3], M.metalDark);
    // в зале резонанса слева и справа — копии межкомнатных дверей, но наглухо
    // закрытые, и надпись COMING SOON со стороны зала
    buildSideDoor(R.x0, SD.z, SD.w, SD.h, 1);
    buildSideDoor(R.x1, SD.z, SD.w, SD.h, -1);
    sealTape(R.x0, SD.z, 1);
    sealTape(R.x1, SD.z, -1);
    decal('x', R.x0, SD.z - 1.25, SD.z + 1.25, 3.24, 3.61, 1, M.zoneSoon);
    decal('x', R.x1, SD.z - 1.25, SD.z + 1.25, 3.24, 3.61, -1, M.zoneSoon);

    // Коридоры-залы 25×10 м за боковыми дверями — задел на будущее.
    // Сквозь матовое стекло видно, что за дверью что-то есть, но пройти
    // туда нельзя: они не добавлены в halls, а проёмы перекрыты створками.
    [-1, 1].forEach(function (sgn) {
      const x0 = sgn < 0 ? -41.7 : 11.7, x1 = sgn < 0 ? -11.7 : 41.7;
      const z0 = -46.0, z1 = -33.0, rh = 4.5;
      floorQ(x0, x1, z0, z1, 0, M.floor, { tile: 2.0, uvWorld: true });
      ceilQ(x0, x1, z0, z1, rh, M.ceil, { tile: 2.0 });
      wallX(sgn < 0 ? x0 : x1, z0, z1, 0, rh, -sgn, M.wall, { tile: 2.2 });
      wallZ(z0, x0, x1, 0, rh, 1, M.wall, { tile: 2.2 });
      wallZ(z1, x0, x1, 0, rh, -1, M.wall, { tile: 2.2 });
      // простые предметы в глубине: силуэты угадываются сквозь стекло
      [16, 27].forEach(function (d) {
        const cx = sgn * d;
        addCyl(0.80, 0.85, 0.16, 18, cx, 0.08, -39.5, M.metalDark);
        addBox(0.95, 1.65, 0.95, cx, 0.91, -39.5, M.metal);
        addBox(1.05, 0.06, 1.05, cx, 1.77, -39.5, M.brass);
      });
    });
    // Шильды стоят у дверей со стороны того зала, из которого в неё входишь.
    // Дверь вестибюля (z = 0) не трогаем.
    doorPlate(E.z0 + EPS, M.zoneEntry);          // вестибюль: z≈+0.03, изнутри
    doorPlate(A.z0 + EPS, M.zoneGallery);        // галерея: z≈-16, со стороны галереи
    doorPlate(B.z1 - EPS, M.zoneBio, -1);        // ксенобиология: z≈-16, сразу за входом
    doorPlate(R.z1 - EPS, M.zoneRes, -1);        // резонанс: z≈-30, сразу за входом
    doorPlate(R.z0 + EPS, M.zoneHeroes);         // как было: над дверью перед залом героев



    /* ---------------- вестибюль: наполнение ---------------- */
    // коврик у входа убран: пол у двери остаётся цельным мрамором
    // стойка смотрителя: тумба, столешница, фартук
    addBox(1.90, 0.98, 0.66, 4.55, 0.49, 8.10, M.metalDark);
    addBox(2.00, 0.06, 0.76, 4.55, 1.01, 8.10, M.metal);
    addBox(2.02, 0.03, 0.78, 4.55, 0.962, 8.10, M.metalDark);
    // два ящика слева и дверца шкафчика справа — со стороны смотрителя,
    // лицом к тому, кто сидит за стойкой; посетителю достаётся глухая
    // плита тумбы с табличкой
    for (let i = 0; i < 2; i++) {
      addBox(0.62, 0.28, 0.02, 3.98, 0.69 - i * 0.34, 7.764, M.metal);
      addBox(0.16, 0.028, 0.03, 3.98, 0.69 - i * 0.34, 7.748, M.brass);
    }
    addBox(0.78, 0.80, 0.02, 5.02, 0.52, 7.764, M.metal);
    addBox(0.14, 0.030, 0.03, 5.02, 0.80, 7.748, M.brass);
    addBox(0.15, 0.012, 0.012, 5.02, 0.895, 7.752, M.metalDark);
    // латунная полоса по низу тумбы
    addBox(1.84, 0.045, 0.68, 4.55, 0.032, 8.10, M.brass);

    /* ---- что лежит на столе ---- */
    // кожаная накладка под клавиатуру
    addBox(0.70, 0.006, 0.36, 4.97, 1.044, 7.94, M.metalDark, 0.02);
    // ЭЛТ-монитор на подставке: экран смотрит на смотрителя, задняя
    // крышка — на посетителя, из-под неё свисают кабели
    addBox(0.34, 0.022, 0.22, 4.95, 1.052, 8.24, M.metalDark);
    addBox(0.07, 0.14, 0.06, 4.95, 1.13, 8.24, M.metalDark);
    addBox(0.44, 0.36, 0.30, 4.95, 1.31, 8.24, M.metal);
    addBox(0.46, 0.030, 0.02, 4.95, 1.474, 8.086, M.metalDark);
    addBox(0.46, 0.030, 0.02, 4.95, 1.146, 8.086, M.metalDark);
    addBox(0.030, 0.30, 0.02, 4.735, 1.31, 8.086, M.metalDark);
    addBox(0.030, 0.30, 0.02, 5.165, 1.31, 8.086, M.metalDark);
    wallZ(8.084, 4.72, 5.13, 1.165, 1.455, -1, M.tv, { su: 1, sv: 1, tileU: 0.41, tileV: 0.29 });
    // кнопки и индикаторы на подставке
    addBox(0.26, 0.026, 0.05, 4.95, 1.076, 8.145, M.metalDark);
    for (let i = 0; i < 3; i++) {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 5),
        ledMat(i === 0 ? 0x8ff2cf : (i === 1 ? 0xc8a24a : 0xd9553a), 1.1));
      led.position.set(4.885 + i * 0.058, 1.092, 8.145);
      group.add(led);
    }
    // клавиатура и мышь
    addBox(0.46, 0.022, 0.17, 4.95, 1.062, 7.94, M.metalDark, 0.015);
    for (let i = 0; i < 3; i++) addBox(0.40, 0.006, 0.014, 4.95, 1.076, 7.885 + i * 0.036, M.metal, 0.015);
    addBox(0.065, 0.024, 0.10, 5.30, 1.060, 7.89, M.metalDark, -0.14);
    // кабели из-под монитора вниз через край стола
    addRod(4.94, 1.22, 8.40, 4.93, 1.02, 8.47, 0.009, M.metalDark, 4);
    addRod(4.93, 1.02, 8.47, 4.87, 0.84, 8.45, 0.009, M.metalDark, 4);
    addRod(5.02, 1.20, 8.40, 5.05, 1.00, 8.47, 0.007, M.metalDark, 4);
    addRod(5.05, 1.00, 8.47, 5.10, 0.86, 8.44, 0.007, M.metalDark, 4);
    // телефон: база, трубка, провод, змейкой уходящий за клавиатуру
    addBox(0.19, 0.052, 0.15, 4.30, 1.066, 7.94, M.metalDark);
    addBox(0.17, 0.030, 0.05, 4.30, 1.107, 7.915, M.metal);
    addCyl(0.028, 0.028, 0.036, 8, 4.235, 1.112, 7.915, M.metalDark, 'x');
    addCyl(0.028, 0.028, 0.036, 8, 4.365, 1.112, 7.915, M.metalDark, 'x');
    addRod(4.39, 1.052, 8.01, 4.45, 1.024, 8.02, 0.006, M.metalDark, 4);
    addRod(4.45, 1.024, 8.02, 4.52, 1.020, 7.99, 0.006, M.metalDark, 4);
    addRod(4.52, 1.020, 7.99, 4.60, 1.024, 8.02, 0.006, M.metalDark, 4);
    // кружка с латунным ободком и ручкой
    addCyl(0.046, 0.040, 0.105, 10, 3.64, 1.093, 7.90, M.metal);
    addCyl(0.047, 0.047, 0.008, 10, 3.64, 1.148, 7.90, M.brass);
    addRod(3.686, 1.10, 7.90, 3.716, 1.09, 7.90, 0.008, M.metalDark, 4);
    addRod(3.716, 1.09, 7.90, 3.686, 1.075, 7.90, 0.008, M.metalDark, 4);
    // журнал посещений: раскрытая книга, корешок, ручка
    addBox(0.30, 0.010, 0.22, 3.98, 1.046, 8.28, M.notice, 0.07);
    addBox(0.006, 0.014, 0.23, 3.98, 1.048, 8.28, M.metalDark, 0.07);
    addBox(0.11, 0.002, 0.02, 3.90, 1.052, 8.34, M.metalDark, 0.07);
    addRod(3.84, 1.056, 8.20, 4.06, 1.056, 8.41, 0.0065, M.metal, 4);
    addSphere(0.008, 3.835, 1.056, 8.195, M.brass, 1, 1, 1, 6);
    // лоток для бумаг: три стенки и пара листов
    addBox(0.28, 0.030, 0.30, 5.30, 1.055, 8.30, M.metalDark);
    addBox(0.28, 0.070, 0.014, 5.30, 1.100, 8.151, M.metalDark);
    addBox(0.014, 0.070, 0.30, 5.167, 1.100, 8.30, M.metalDark);
    addBox(0.014, 0.070, 0.30, 5.433, 1.100, 8.30, M.metalDark);
    addBox(0.24, 0.006, 0.26, 5.30, 1.076, 8.30, M.notice, 0.06);
    addBox(0.24, 0.006, 0.26, 5.30, 1.084, 8.30, M.notice, -0.04);
    // звонок и штамп с подушечкой — мелочи, из которых складывается стол
    addCyl(0.055, 0.065, 0.014, 14, 4.40, 1.048, 8.36, M.brass);
    addSphere(0.052, 4.40, 1.072, 8.36, M.brass, 1, 0.78, 1, 10);
    addCyl(0.012, 0.012, 0.018, 8, 4.40, 1.098, 8.36, M.metalDark);
    addCyl(0.018, 0.018, 0.050, 8, 4.62, 1.067, 8.34, M.metalDark);
    addBox(0.080, 0.012, 0.060, 4.62, 1.048, 8.34, M.velvet);
    // настольная лампа: тяжёлое основание, два колена на шарнирах,
    // плафон смотрит ВНИЗ, на журнал и бумаги
    addCyl(0.078, 0.086, 0.020, 16, 3.70, 1.050, 8.32, M.metalDark);
    addCyl(0.020, 0.024, 0.055, 8, 3.70, 1.086, 8.32, M.brass);
    // нижнее колено — почти вертикально вверх
    addRod(3.70, 1.100, 8.32, 3.72, 1.400, 8.30, 0.015, M.metalDark, 6);
    addSphere(0.021, 3.72, 1.402, 8.30, M.brass, 1, 1, 1, 8);
    // верхнее колено — вперёд и чуть вверх, без резкого загиба
    addRod(3.72, 1.400, 8.30, 3.88, 1.500, 8.24, 0.015, M.metalDark, 6);
    addSphere(0.019, 3.88, 1.502, 8.24, M.brass, 1, 1, 1, 8);
    // короткая тяга к плафону
    addRod(3.88, 1.488, 8.24, 3.905, 1.450, 8.245, 0.013, M.metalDark, 6);
    // плафон-усечённый конус: широкое кольцо снизу, узкое сверху
    addCyl(0.050, 0.148, 0.110, 16, 3.905, 1.395, 8.245, M.metalDark);
    addCyl(0.150, 0.150, 0.012, 16, 3.905, 1.336, 8.245, M.brass);
    // матовое стекло в нижнем кольце: свет уходит вниз, на стол
    addCyl(0.136, 0.136, 0.006, 18, 3.905, 1.331, 8.245, ledMat(0xffe8c4, 1.0));
    const lampGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), M.glow);
    lampGlow.position.set(3.905, 1.370, 8.265);
    lampGlow.renderOrder = 3;
    lampGlow.raycast = function () {};
    group.add(lampGlow);
    // тёплое пятно от лампы на столешнице
    const lampPool = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.52), M.sheen.clone());
    lampPool.material.opacity = 0.16;
    lampPool.rotation.x = -Math.PI / 2;
    lampPool.position.set(3.94, 1.0415, 8.25);
    lampPool.renderOrder = 3;
    lampPool.raycast = function () {};
    group.add(lampPool);
    // системный блок за стойкой (уходит глубже, чтобы не перекрывать
    // нижний ящик) и мусорная корзина сбоку
    addBox(0.24, 0.58, 0.46, 3.70, 0.30, 7.46, M.metalDark);
    for (let i = 0; i < 4; i++) addBox(0.16, 0.014, 0.004, 3.70, 0.16 + i * 0.06, 7.692, M.metal);
    addBox(0.24, 0.022, 0.46, 3.70, 0.60, 7.46, M.metal);
    addCyl(0.14, 0.16, 0.38, 10, 5.70, 0.19, 8.04, M.metalDark);
    addCyl(0.155, 0.155, 0.015, 10, 5.70, 0.385, 8.04, M.metal);
    // кресло смотрителя за стойкой
    addBox(0.46, 0.07, 0.44, 4.55, 0.50, 7.45, M.wood);
    addBox(0.44, 0.46, 0.07, 4.55, 0.78, 7.24, M.wood);
    addCyl(0.035, 0.035, 0.34, 7, 4.55, 0.26, 7.45, M.metalDark);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      addRod(4.55, 0.08, 7.45, 4.55 + c[0] * 0.22, 0.03, 7.45 + c[1] * 0.22, 0.018, M.metalDark, 4);
    });
    // табличка на тумбе
    labelPlane('Reception Desk', 'RECEPTION · SHIFT A', 5.05, 0.86, 8.452, 0.52, 0.19, 0, 0);
    colliders.push([4.55, 8.10, 2.0, 0.8]);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.2, 0.85), M.proxy);
        p.position.set(4.55, 0.7, 8.10);
        group.add(p);
        return p;
      })(), 4.55, 1.10, 8.10,
      'DESK', 'Reception Desk',
      'Visitor log, telephone, paper tray, bell and a desk lamp turned with its shade towards the desk. The service door key is not issued: by regulation, until further notice.'
    );
    // адрес музея — по центру правой стены (z = 6, как у стенда с планом
    // на левой) и по центру её высоты: длинная шильда в комнатном окладе.
    // Так стена читается как своя страница зала, а не как табличка,
    // приткнутая к стойке.
    decal('x', E.x1, 4.40, 7.60, 1.76, 2.34, -1, M.addressPlate);
    // стенд с планом музея
    addBox(0.09, 1.14, 1.54, -6.72, 1.62, 6.00, M.metal);
    const planPane = new THREE.Mesh(new THREE.PlaneGeometry(1.20, 0.84), matLit(TEX.plan));
    planPane.position.set(-6.674, 1.62, 6.00);
    planPane.rotation.y = Math.PI / 2;
    group.add(planPane);
    // рамка и болты
    addBox(0.04, 0.04, 1.26, -6.655, 2.05, 6.00, M.metalDark);
    addBox(0.04, 0.04, 1.26, -6.655, 1.19, 6.00, M.metalDark);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
      addCyl(0.014, 0.014, 0.012, 6, -6.671, 1.62 + c[1] * 0.40, 6.00 + c[0] * 0.58, M.brass, 'x');
    });
    // лампы подсветки карты
    addBox(0.07, 0.04, 1.24, -6.60, 2.075, 6.00, M.metalDark);
    for (let i = -1; i <= 1; i += 2) {
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), ledMat(0xffe6bd, 1.2));
      led.position.set(-6.58, 2.055, 6.00 + i * 0.42);
      group.add(led);
    }
    // табличка под планом
    labelPlane('Facility Map', 'SECTOR C · LEVEL 3', -6.63, 1.02, 6.00, 0.68, 0.20, Math.PI / 2, 0);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 1.6), M.proxy);
        p.position.set(-6.65, 1.62, 6.00);
        group.add(p);
        return p;
      })(), -6.65, 1.62, 6.00,
      'MAP', 'Facility Map',
      'Five halls in a straight line: vestibule, gallery, xenobiology, resonance chamber and hall of heroes. The only way out is through the vestibule. Service rooms are hatched on the plan and closed to visitors.'
    );
    // скамья — на той же линии, по центру западной стены
    bench(-4.10, 6.00, 2.2, true, 1);
    // на скамье сидит второй хедкраб — «ручной» экземпляр смотрителя
    // (образец X-07 остаётся в витрине ксенобиологии). Сидит неподвижно
    // и смотрит в зал, как человек, присевший на лавку.
    const benchCrabFrom = group.children.length;
    buildHeadcrab(-4.10, 0.497, 6.40, 0.50);
    mountHeadcrab(-4.10, 0.497, 6.40, 0.50, group.children.slice(benchCrabFrom),
      { yaw: 0, still: true, amb: false });
    // урна
    addCyl(0.22, 0.26, 0.62, 8, -5.9, 0.31, 9.9, M.metalDark);

    /* ---- голограмма в центре вестибюля ----
       По центру зала из пола разворачивается проектор: столб света,
       вращающиеся диски развёртки и кадр с роликом (src/hologram.js).
       Включается сама через несколько секунд после старта. */
    if (window.HOLO) {
      // голограмма — свет, а не препятствие: сквозь неё можно пройти
      HOLO.build(group, 0, 6.0);
    }
    /* ---------------- галерея ---------------- */
    galleryPaintings();
    // центральный подиум с кристаллом
    const cy = pedestal(0.0, -8.0, 0.86, 1.00);
    buildCrystal(0.0, cy + 0.52, -8.0);
    // табличка на подиуме
    labelPlane('Xen Crystal', 'EXHIBIT 01 · XEN', 0, 0.80, -7.548, 0.54, 0.20, 0, 0);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.7, 1.5), M.proxy);
        p.position.set(0, 1.45, -8.0);
        group.add(p);
        return p;
      })(), 0, 1.55, -8.0,
      'EXHIBIT 01', 'Xen Crystal',
      'A crystal structure cut from rock on Xen. It rotates slowly without any external drive; they say it remembers the containment field. Do not touch: its vibration matches the frequency of the stabilizer.'
    );
    ropeRing(0, -8.0, 2.5, 8);
    // в галерее кристалла скамей нет — только картины и кристалл
    // вентиляция и мелочь
    decal('x', A.x0, -2.28, -1.08, A.h - 1.30, A.h - 0.65, 1, M.vent);
    // решётки на обеих стенах строго друг напротив друга:
    // зал читается симметрично, если смотреть вдоль любой стены
    decal('x', A.x1, -2.28, -1.08, A.h - 1.30, A.h - 0.65, -1, M.vent);

    /* ---------------- ксенобиология ---------------- */
    // витрина с хедкрабом — на левой линии, ближе ко входу
    const hcX = -4.55, hcZ = -21.30;
    glassCase(hcX, hcZ, 1.15, 1.15, 0.90, 1.06, 'Headcrab', 'SPECIMEN X-07', 'right');
    addCyl(0.36, 0.40, 0.17, 18, hcX, 1.195, hcZ, M.metalDark);
    addCyl(0.412, 0.412, 0.035, 18, hcX, 1.262, hcZ, M.brass);
    addCyl(0.41, 0.41, 0.016, 24, hcX, 1.288, hcZ, M.velvet);
    const hbFrom = group.children.length;
    buildHeadcrab(hcX, 1.296, hcZ, 1.05);
    mountHeadcrab(hcX, 1.296, hcZ, 0.82, group.children.slice(hbFrom));
    const hbGlassZ = hcZ + 1.15 / 2 - 0.02;
    decal('z', hbGlassZ - 0.012, hcX + 0.20, hcX + 0.50, 1.66, 1.80, 1, M.signSector);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.1, 1.35), M.proxy);
        p.position.set(hcX, 1.5, hcZ);
        group.add(p);
        return p;
      })(), hcX, 1.5, hcZ,
      'SPECIMEN X-07', 'Headcrab',
      'A parasite: it latches onto a host and takes over the nervous system. The specimen on display is a stuffed one; live individuals are not admitted to the exhibition, not even behind glass. The do not feed sign has survived from the previous show. On the night shift it was allegedly seen looking towards the exit door, as if waiting for a bus. Security put it down to reflections and bad coffee.'
    );
    // Нихилант — слева, ближе ко входу, перед витриной хедкраба. В игре он
    // висит в воздухе, не касаясь пола; здесь он так же просто парит в
    // камере — без пьедестала, кольца и всякой опоры.
    const nhX = -4.55, nhZ = -18.20;   // 1-й ряд: -18.20
    glassCase(nhX, nhZ, 1.55, 1.55, 1.95, 0.50, 'Nihilanth', 'SPECIMEN X-00', 'right');
    mountNihilanth(nhX, 0.62, nhZ, 1.34);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.50, 2.05, 1.50), M.proxy);
        p.position.set(nhX, 1.52, nhZ);
        group.add(p);
        return p;
      })(), nhX, 1.52, nhZ,
      'SPECIMEN X-00', 'Nihilanth',
      'Lord of Xen: skull larger than body, the third eye opens only in the presence of a host. On display is a full-size model; the original never touched the floor and spoke in someone else’s voice. The last of my kind, that is what he called himself. Rumour has it that after retirement he took up ASMR on a Xen frequency, but this is not officially confirmed and no headsets will be issued. Sometimes the plastic model still seems to disapprove of your choice in the cafeteria. Guides advise not looking into the third eye for more than three seconds, to avoid internal criticism.'
    );
    // биобанк — отдельный стеклянный куб на правой линии, в глубине зала,
    // а не полка на стене: банки стоят в два яруса и видны со всех сторон
    const bkX = 4.55, bkZ = -24.40;
    glassCase(bkX, bkZ, 1.15, 1.15, 1.20, 0.55, 'Biobank · Series C', 'LAB C-33', 'left');
    addBox(1.04, 0.035, 1.04, bkX, 1.13, bkZ, M.metal);
    addBox(0.13, 0.16, 0.09, bkX + 0.40, 0.42, bkZ + 0.620, M.metalDark);
    wallZ(bkZ + 0.668, bkX + 0.340, bkX + 0.460, 0.370, 0.470, 1, M.screen, { su: 1, sv: 1, tileU: 0.12, tileV: 0.10 });
    const dosLed = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 5), ledMat(0x7cff9a, 1.3));
    dosLed.position.set(bkX + 0.40, 0.352, bkZ + 0.671);
    group.add(dosLed);
    addRod(bkX + 0.40, 0.50, bkZ + 0.62, bkX + 0.40, 0.60, bkZ + 0.58, 0.006, M.metalDark, 3);
    specimenJar(bkX - 0.31, 0.60, bkZ - 0.24, 1.0, 0x5cae7a);
    specimenJar(bkX, 0.60, bkZ - 0.25, 0.9, 0x7ca85c);
    specimenJar(bkX + 0.31, 0.60, bkZ - 0.23, 1.05, 0x4f9e9a);
    specimenJar(bkX - 0.17, 1.15, bkZ + 0.10, 0.85, 0x6f9a4c);
    specimenJar(bkX + 0.17, 1.15, bkZ + 0.10, 0.9, 0x8aa85c);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.95, 1.35), M.proxy);
        p.position.set(bkX, 1.16, bkZ);
        group.add(p);
        return p;
      })(), bkX, 1.16, bkZ,
      'BIOBANK', 'Biobank · Series C',
      'Five vessels of preserved Xen biomass. The fluid glows from a faint gamma background; the dosimeter on the stand reads almost normal, though the needle blinks now and then. Sealed by lab C-33; the seal has been trying to peel off for three quarters, and nobody wants to sign a paper saying everything is under control. The labels on the jars are written in a hand that looks like hurry, before it gets away.'
    );
    // кладка яиц — на правой линии, напротив хедкраба
    const egX = 4.55, egZ = -21.30;
    const egTop = glassCase(egX, egZ, 1.35, 1.35, 0.95, 1.02, 'Hatching Chamber', 'CLUTCH · X-12', 'left');
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2 + 0.2;
      const r0 = 0.16 + (i % 4) * 0.05;
      addRod(egX + Math.cos(a) * r0, egTop + 0.014, egZ + Math.sin(a) * r0,
             egX + Math.cos(a + 0.6) * 0.46, egTop + 0.008, egZ + Math.sin(a + 0.6) * 0.46,
             0.005, M.wood, 3);
    }
    const slime = new THREE.Mesh(new THREE.CircleGeometry(0.44, 16), new THREE.MeshBasicMaterial({
      color: 0x43613a, transparent: true, opacity: 0.26, depthWrite: false, fog: true
    }));
    slime.rotation.x = -Math.PI / 2;
    slime.position.set(egX, egTop + 0.007, egZ);
    group.add(slime);
    const veinMat = new THREE.MeshBasicMaterial({ color: 0x6a5a44, fog: true });
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const vx = egX + Math.cos(a) * 0.25, vz = egZ + Math.sin(a) * 0.25;
      addSphere(0.17, vx, egTop + 0.16, vz, M.bone, 1.0, 1.18, 1.0, 10);
      for (let k = 0; k < 3; k++) {
        const b = a + (k - 1) * 0.6;
        addRod(vx + Math.cos(b) * 0.055, egTop + 0.055, vz + Math.sin(b) * 0.055,
               vx + Math.cos(b) * 0.105, egTop + 0.27, vz + Math.sin(b) * 0.105,
               0.004, veinMat, 3);
      }
    }
    addSphere(0.20, egX, egTop + 0.18, egZ, M.bone, 1.0, 1.25, 1.0, 10);
    addSphere(0.12, egX - 0.34, egTop + 0.095, egZ + 0.36, M.bone, 1.0, 0.78, 1.0, 9);
    addCone(0.085, 0.06, 7, egX - 0.34, egTop + 0.058, egZ + 0.36,
      new THREE.MeshBasicMaterial({ color: 0x1c2418, fog: true }), Math.PI, 0, 0);
    addBox(0.09, 0.11, 0.03, egX - 0.60, egTop + 0.34, egZ + 0.60, M.metalDark);
    const tLed = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 5), ledMat(0xffb066, 1.3));
    tLed.position.set(egX - 0.60, egTop + 0.375, egZ + 0.615);
    group.add(tLed);
    addRod(egX - 0.60, egTop + 0.285, egZ + 0.60, egX - 0.60, egTop + 0.02, egZ + 0.60, 0.005, M.metalDark, 3);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.1, 1.55), M.proxy);
        p.position.set(egX, 1.5, egZ);
        group.add(p);
        return p;
      })(), egX, 1.5, egZ,
      'CLUTCH', 'Hatching Chamber',
      'Eggs taken from a nest on the lower level. The shell is warm to the touch even after all these years; according to the records one egg is still listed as inert. Next to it lies an observation log missing its last pages, and those pages held scribbles in the spirit of do not touch, even if it moves. The temperature sensor blinks orange, as if missing its instructions.'
    );
    // стеклянная камера с настоящим зомби у левой стены
    const zx = -4.55, zz = -24.40;
    const zcTop = glassCase(zx, zz, 1.55, 1.55, 1.95, 0.50, 'Zombie', 'SPECIMEN X-09', 'right');
    addBox(1.61, 0.040, 1.61, zx, 0.062, zz, M.hazard);
    const zFoot = turnDisc(zx, zcTop + 0.05, zz, 0.47);
    mountZombie(zx, zFoot, zz, 1.60);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.15, 1.45), M.proxy);
        p.position.set(zx, 1.52, zz);
        group.add(p);
        return p;
      })(), zx, 1.52, zz,
      'SPECIMEN X-09', 'Zombie',
      'A host taken over by a headcrab: the body is alive but run by the parasite. In the observation log the subject is still listed as calm, although a comment adds (shhh). Personal advice from the archive: do not ask him for directions, he will point the wrong way anyway, and with complete confidence. They say he preferred something soft and unsurprising for lunch, but the catering service has not confirmed it. Sometimes he just looks very tired of all these scientific experiments and dreams of a quiet holiday.'
    );
    // барнакл — справа, ближе ко входу, в высокой стеклянной камере:
    // симметрично Нихиланту. В игре он свешивался с потолка над проходом;
    // здесь подвешен на анкере с внутренней стороны камеры, а балка над
    // проходом осталась как деталь перекрытия.
    const bgX = 4.55, bgZ = -18.20;   // 1-й ряд: -18.20
    const bgBase = glassCase(bgX, bgZ, 1.45, 1.45, 2.00, 0.45, 'Barnacle', 'SPECIMEN B-1', 'left');
    addBox(1.51, 0.036, 1.51, bgX, 0.058, bgZ, M.hazard);
    const darkFlesh = new THREE.MeshBasicMaterial({ color: 0x241610, vertexColors: true, fog: true });
    const muscle = new THREE.MeshBasicMaterial({ color: 0x6a5a4a, vertexColors: true, fog: true });
    const bgFloat = bgBase + 0.535;
    const bgTop = bgFloat + 1.325;
    const bFallback = [];
    bFallback.push(addCyl(0.20, 0.28, 0.18, 10, bgX, bgTop - 0.07, bgZ, M.metalDark));
    bFallback.push(addRod(bgX, bgTop - 0.14, bgZ, bgX, bgTop - 0.92, bgZ, 0.085, muscle, 9));
    for (let i = 0; i < 4; i++) {
      bFallback.push(addCyl(0.088 - i * 0.003, 0.088 - i * 0.003, 0.026, 8, bgX, bgTop - 0.88 + i * 0.22, bgZ, darkFlesh));
    }
    bFallback.push(addSphere(0.30, bgX, bgTop - 1.02, bgZ, M.bone, 1.0, 0.8, 1.0, 12));
    bFallback.push(addSphere(0.20, bgX, bgTop - 1.20, bgZ, darkFlesh, 1.0, 0.72, 1.0, 10));
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      bFallback.push(addCone(0.017, 0.075, 4,
        bgX + Math.cos(a) * 0.155, bgTop - 1.315, bgZ + Math.sin(a) * 0.155, M.bone, Math.PI, 0, 0));
    }
    bFallback.push(addRod(bgX - 0.05, bgTop - 1.36, bgZ + 0.02, bgX - 0.09, bgTop - 1.42, bgZ + 0.04, 0.007, M.bone, 3));
    bFallback.push(addRod(bgX + 0.06, bgTop - 1.37, bgZ - 0.01, bgX + 0.10, bgTop - 1.41, bgZ - 0.03, 0.007, M.bone, 3));
    bFallback.push(addRod(bgX + 0.02, bgTop - 1.38, bgZ + 0.06, bgX + 0.01, bgTop - 1.40, bgZ + 0.08, 0.006, M.bone, 3));
    mountBarnacle(bgX, bgFloat, bgZ, 1.30, bFallback);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.95, 1.32), M.proxy);
        p.position.set(bgX, 1.45, bgZ);
        group.add(p);
        return p;
      })(), bgX, 1.45, bgZ,
      'SPECIMEN B-1', 'Barnacle',
      'A predator trap: in the wild it hangs from the ceiling and waits for someone to pass underneath. It turns slowly, so both the mouth and the tendrils are visible. The glass restrains not so much it as the visitors: the tendrils react to movement. If you move too abruptly, the guard around the corner pretends not to have noticed. Its professional target is passing heads, so this is no place for a hat: it would be taken as an invitation. In its spare time it dreams of opening a shop selling tongue-tendrils, but the licence has not come through.'
    );
    // (балку над проходом убрали: после подъёма потолка она висела
    //  чёрной полосой в воздухе и только мешала смотреть на витрины)

    /* ---- четвёртый ряд витрин: вортигонт слева, тентакл справа ---- */
    // Вортигонт стоит на поворотном диске в витрине того же размера, что у
    // зомби: ряд продолжает левую линию «персонажей».
    const vtX = -4.55, vtZ = -27.50;
    const vtBase = glassCase(vtX, vtZ, 1.55, 1.55, 1.95, 0.50, 'Vortigaunt', 'SPECIMEN X-14', 'right');
    addBox(1.61, 0.040, 1.61, vtX, 0.062, vtZ, M.hazard);
    const vtFoot = turnDisc(vtX, vtBase + 0.05, vtZ, 0.47);
    mountVortigaunt(vtX, vtFoot, vtZ, 1.58);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.15, 1.45), M.proxy);
        p.position.set(vtX, 1.52, vtZ);
        group.add(p);
        return p;
      })(), vtX, 1.52, vtZ,
      'SPECIMEN X-14', 'Vortigaunt',
      'An intelligent species from Xen: a single eye, a third manipulator on the chest and vortessence, a shared field that links kin across distance. Under Nihilanth the vortigaunts were labour and soldiers; after the fall of their master they became allies of humanity. This specimen was handed to lab C-33 voluntarily, so at least the accompanying papers say. Staff whisper that he knows who took the mug from the kitchen, but keeps quiet on principle. There are rumours he fixes equipment beautifully if promised proper tea. In the museum he is allowed to keep silent, but not forbidden from making philosophical comments with a glance.'
    );

    // Тентакл — в высокой камере напротив. Он растёт снизу, поэтому стоит
    // прямо на дне камеры, без поворотного диска: только страховочный кант.
    const tnX = 4.55, tnZ = -27.50;
    const tnBase = glassCase(tnX, tnZ, 1.45, 1.45, 2.00, 0.45, 'Tentacle', 'SPECIMEN X-16', 'left');
    addBox(1.51, 0.036, 1.51, tnX, 0.058, tnZ, M.hazard);
    const tnFoot = tnBase + 0.030;
    mountTentacle(tnX, tnFoot, tnZ, 1.92);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.38, 2.05, 1.38), M.proxy);
        p.position.set(tnX, 1.46, tnZ);
        group.add(p);
        return p;
      })(), tnX, 1.46, tnZ,
      'SPECIMEN X-16', 'Tentacle',
      'A blind tentacle the size of a water tower: no eyes at all, but excellent hearing; any step within earshot is an invitation. In Black Mesa the tentacles grew out of maintenance shafts and never climbed out. This specimen was grown in the lab and stands on a turntable. The observation log notes responds to whistling, the signature is illegible, and beside it someone wrote whistling prohibited. By internal regulation it treats stomping as active participation in the tour. In truth it is simply bored and hopes somebody brings something loud and edible.'
    );

    // ===== масштаб установки 1.30: блок строится в локальных координатах
    // машины; группа scale=1.30 стоит в центре (0, -39.5). =====
    const RS = 1.30, RCZ = -39.5;
    // Центр комнаты: сдвигаем всю конструкцию так, чтобы она стояла
    // симметрично относительно стен зала, а не относительно старого центра.
    const ROOM_CZ = (HALLS.res.z0 + HALLS.res.z1) / 2;
    const machine = new THREE.Group();
    machine.position.set(0, 0, ROOM_CZ);
    machine.scale.setScalar(RS);
    scene.add(machine);
    const prevGroup = group;
    group = machine;
    const rtz = function (z) { return z - RCZ; };   // мировая z -> локальная z машины
    const _bx = addBox, _bc = addCyl, _bs = addSphere, _br = addRod, _brot = addBoxRot, _bcone = addCone, _bf = floorQ, _bq = quad, _bake = bakeGeometry;
    // запекаем свет в мировых координатах: иначе масштабируемая группа
    // освещала бы машину как маленькую модель в центре зала
    bakeGeometry = function (geo, matrix) {
      machine.updateMatrixWorld(true);
      return _bake(geo, machine.matrixWorld.clone().multiply(matrix));
    };
    addBox = function (w,h,d,x,y,z,m,ry) { return _bx(w,h,d,x,y,rtz(z),m,ry); };
    addCyl = function (rt,rb,h,seg,x,y,z,m,axis) { return _bc(rt,rb,h,seg,x,y,rtz(z),m,axis); };
    addSphere = function (r,x,y,z,m,sx,sy,sz,seg) { return _bs(r,x,y,rtz(z),m,sx,sy,sz,seg); };
    addRod = function (x1,y1,z1,x2,y2,z2,r,m,seg) { return _br(x1,y1,rtz(z1),x2,y2,rtz(z2),r,m,seg); };
    addBoxRot = function (w,h,d,x,y,z,m,rx,ry,rz) { return _brot(w,h,d,x,y,rtz(z),m,rx,ry,rz); };
    addCone = function (r,h,seg,x,y,z,m,rx,ry,rz) { return _bcone(r,h,seg,x,y,rtz(z),m,rx,ry,rz); };
    // Вызываем исходную quad напрямую: иначе исходный floorQ подхватил бы
    // уже подменённую quad и сместил бы z второй раз.
    floorQ = function (x0,x1,z0,z1,y,m,o) {
      return _bq(new V(x0, y, rtz(z1)), new V(x1, y, rtz(z1)),
                 new V(x1, y, rtz(z0)), new V(x0, y, rtz(z0)), m, o);
    };
    quad = function (p0,p1,p2,p3,m,o) {
      function cv(p) { return new V(p.x,p.y,rtz(p.z)); }
      return _bq(cv(p0),cv(p1),cv(p2),cv(p3),m,o);
    };
    function resAdd(o) { machine.add(o); return o; }
    const _sceneAdd = scene.add.bind(scene);
    scene.add = resAdd;
    /* ---------------- зал резонанса ---------------- */
    // платформа машины: постамент выше и детальнее (ступени, болты, каналы, обода)
    addCyl(3.05, 3.18, 0.12, 28, 0, 0.06, -39.5, M.metalDark);
    addCyl(2.82, 2.94, 0.10, 28, 0, 0.17, -39.5, M.metal);
    addCyl(2.58, 2.68, 0.08, 24, 0, 0.26, -39.5, M.metalDark);
    addCyl(2.34, 2.42, 0.08, 24, 0, 0.34, -39.5, M.metal);
    addCyl(2.08, 2.16, 0.08, 20, 0, 0.42, -39.5, M.metalDark);
    addCyl(1.86, 1.94, 0.06, 20, 0, 0.49, -39.5, M.metal);
    // рёбра жёсткости по нижнему кожуху
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2;
      addBox(0.06, 0.16, 0.24, Math.cos(a) * 2.92, 0.18, -39.5 + Math.sin(a) * 2.92, M.metalDark, -a);
    }
    // косые плиты с предупреждением по ободу
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      addBox(0.48, 0.028, 0.22, Math.cos(a) * 2.68, 0.395, -39.5 + Math.sin(a) * 2.68, M.hazard, -a - Math.PI / 2);
    }
    // два жёлто-чёрных канта и болты
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.80, 0.04, 4, 32), M.hazard);
    rim.rotation.x = -Math.PI / 2; rim.position.set(0, 0.31, rtz(-39.5)); resAdd(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(2.12, 0.032, 4, 28), M.hazard);
    rim2.rotation.x = -Math.PI / 2; rim2.position.set(0, 0.46, rtz(-39.5)); resAdd(rim2);
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; addCyl(0.018, 0.018, 0.018, 6, Math.cos(a) * 2.96, 0.225, -39.5 + Math.sin(a) * 2.96, M.brass); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; addCyl(0.016, 0.016, 0.016, 6, Math.cos(a) * 2.48, 0.455, -39.5 + Math.sin(a) * 2.48, M.metal); }
    // сервисные лючки/каналы на постаменте
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; addBox(0.34, 0.02, 0.22, Math.cos(a) * 2.28, 0.355, -39.5 + Math.sin(a) * 2.28, M.metalDark, -a); addBox(0.18, 0.10, 0.26, Math.cos(a) * 2.62, 0.30, -39.5 + Math.sin(a) * 2.62, M.metalDark, -a); }
    addBox(0.42, 0.12, 1.10, 2.10, 0.42, -39.5, M.metalDark, 0.18);
    addBox(0.42, 0.12, 1.10, -2.10, 0.42, -39.5, M.metalDark, -0.18);
    // аварийные лампы на краю платформы
    [[-2.15, -37.4], [2.15, -37.4], [-2.15, -41.6], [2.15, -41.6]].forEach(function (c) {
      addBox(0.14, 0.16, 0.14, c[0], 0.52, c[1], M.metalDark);
      addBox(0.16, 0.028, 0.16, c[0], 0.61, c[1], M.metal);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.07), ledMat(0xd9553a, 1.15));
      b.position.set(c[0], 0.64, rtz(c[1])); resAdd(b);
    });

    // баки охлаждения по сторонам от платформы
    function coolantTank(tx, tz) {
      addCyl(0.40, 0.44, 0.10, 14, tx, 0.05, tz, M.metalDark);
      addCyl(0.30, 0.33, 1.40, 14, tx, 0.80, tz, M.metal);
      [0.20, 0.52, 0.84, 1.16, 1.48].forEach(function (yy) { addCyl(0.335, 0.335, 0.05, 14, tx, yy, tz, M.metalDark); });
      addCyl(0.16, 0.24, 0.18, 10, tx, 1.60, tz, M.metalDark);
      addCyl(0.06, 0.06, 0.10, 8, tx, 1.74, tz, M.pipe);
      addCyl(0.065, 0.065, 0.04, 10, tx, 1.05, tz + 0.325, M.brass, 'z');
      addCyl(0.024, 0.024, 0.05, 8, tx, 1.30, tz + 0.32, M.pipe, 'z');
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.02), ledMat(0x9ff2e0, 1.2));
      d.position.set(tx, 1.30, rtz(tz + 0.35)); resAdd(d);
      // вентиль и манометр
      addCyl(0.04, 0.04, 0.08, 8, tx + 0.18, 0.62, tz + 0.28, M.brass, 'x');
      addBox(0.02, 0.08, 0.02, tx + 0.24, 0.62, tz + 0.28, M.metalDark);
    }
    coolantTank(-2.65, -41.60);
    coolantTank(2.65, -41.60);
    // трубопроводы от баков к колонне
    addRod(-2.65, 1.52, -41.45, -1.35, 0.82, -40.40, 0.06, M.pipe, 6);
    addRod(-1.35, 0.82, -40.40, -0.68, 0.70, -39.84, 0.06, M.pipe, 6);
    addRod(2.65, 1.52, -41.45, 1.35, 0.82, -40.40, 0.06, M.pipe, 6);
    addRod(1.35, 0.82, -40.40, 0.68, 0.70, -39.84, 0.06, M.pipe, 6);
    [-1.35, 1.35].forEach(function (px) { addCyl(0.09, 0.09, 0.07, 8, px, 0.82, -40.40, M.brass, 'x'); });

    // мостовой кран над камерой: прямоугольная рама опущена на 1 м в мире
    const CRANE_DY = 1 / RS;
    addBox(6.20, 0.16, 0.24, 0, 4.02 - CRANE_DY, -41.20, M.metalDark);
    addBox(6.20, 0.16, 0.24, 0, 4.02 - CRANE_DY, -37.80, M.metalDark);
    addBox(0.22, 0.18, 3.60, -3.10, 4.02 - CRANE_DY, -39.5, M.metalDark);
    addBox(0.22, 0.18, 3.60, 3.10, 4.02 - CRANE_DY, -39.5, M.metalDark);
    addBox(0.46, 0.22, 0.34, 1.20, 3.84 - CRANE_DY, -39.5, M.metalDark);
    addBox(0.32, 0.08, 0.24, 1.20, 3.98 - CRANE_DY, -39.5, M.metal);
    addRod(1.20, 3.74 - CRANE_DY, -39.5, 1.20, 3.20 - CRANE_DY, -39.5, 0.014, M.metalDark, 4);
    addBox(0.14, 0.12, 0.12, 1.20, 3.14 - CRANE_DY, -39.5, M.metal);

    // кольца ускорителя: два контура на одной оси, вращаются в разные стороны
    const ringGrpA = new THREE.Group(); ringGrpA.position.set(0, 4.38, rtz(-39.5)); resAdd(ringGrpA);
    const ringGrpB = new THREE.Group(); ringGrpB.position.set(0, 4.38, rtz(-39.5)); resAdd(ringGrpB);
    const ringMat = M.metal, ringMat2 = M.metalDark;
    const ringGlowMat = new THREE.MeshBasicMaterial({ color: 0x7ff0d8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const ringPartsA = [], ringPartsB = [];
    function ringPartA(g, m) { const mesh = new THREE.Mesh(g, m); mesh.raycast = function () {}; ringGrpA.add(mesh); ringPartsA.push(mesh); return mesh; }
    function ringPartB(g, m) { const mesh = new THREE.Mesh(g, m); mesh.raycast = function () {}; ringGrpB.add(mesh); ringPartsB.push(mesh); return mesh; }

    // внешний каркас + главное кольцо (группа A)
    const rOuter = ringPartA(new THREE.TorusGeometry(1.96, 0.06, 6, 44), ringMat2); rOuter.rotation.x = Math.PI / 2;
    const rA = ringPartA(new THREE.TorusGeometry(1.60, 0.12, 8, 40), ringMat); rA.rotation.x = Math.PI / 2;
    const rA2 = ringPartA(new THREE.TorusGeometry(1.32, 0.05, 6, 32), ringMat2); rA2.rotation.x = Math.PI / 2 + 0.55; rA2.rotation.y = 0.42;
    // встречные кольца (группа B, вращается в другую сторону)
    const rB = ringPartB(new THREE.TorusGeometry(1.12, 0.10, 8, 34), ringMat); rB.rotation.y = Math.PI / 2; rB.rotation.z = 0.35;
    const rB2 = ringPartB(new THREE.TorusGeometry(0.86, 0.045, 6, 30), ringMat2); rB2.rotation.y = Math.PI / 2; rB2.rotation.z = -0.28;

    // светящиеся дорожки
    const gA = new THREE.Mesh(new THREE.TorusGeometry(1.595, 0.012, 4, 52), ringGlowMat); gA.rotation.x = Math.PI / 2; ringGrpA.add(gA);
    const gA2 = new THREE.Mesh(new THREE.TorusGeometry(1.315, 0.009, 4, 36), ringGlowMat); gA2.rotation.x = Math.PI / 2 + 0.55; gA2.rotation.y = 0.42; ringGrpA.add(gA2);
    const gB = new THREE.Mesh(new THREE.TorusGeometry(1.115, 0.010, 4, 40), ringGlowMat); gB.rotation.y = Math.PI / 2; gB.rotation.z = 0.35; ringGrpB.add(gB);
    const gB2 = new THREE.Mesh(new THREE.TorusGeometry(0.855, 0.008, 4, 30), ringGlowMat); gB2.rotation.y = Math.PI / 2; gB2.rotation.z = -0.28; ringGrpB.add(gB2);

    // эмиттеры поля по ободу большого кольца
    const fieldLens = ledMat(0x9ff2e0, 1.35);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2; const ex = Math.cos(a) * 1.60, ez = Math.sin(a) * 1.60;
      const em = ringPartA(new THREE.BoxGeometry(0.24, 0.40, 0.22), ringMat); em.position.set(ex, 0, ez); em.rotation.y = -a;
      const coil = ringPartA(new THREE.BoxGeometry(0.28, 0.06, 0.26), ringMat2); coil.position.set(ex, 0.11, ez); coil.rotation.y = -a;
      const coil2 = ringPartA(new THREE.BoxGeometry(0.28, 0.04, 0.26), M.brass); coil2.position.set(ex, -0.09, ez); coil2.rotation.y = -a;
      const clamp = ringPartA(new THREE.BoxGeometry(0.10, 0.14, 0.34), ringMat2); clamp.position.set(ex * 1.12, -0.16, ez * 1.12); clamp.rotation.y = -a;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.05), fieldLens); lens.position.set(ex * 0.925, 0, ez * 0.925); lens.rotation.y = -a + Math.PI / 2; ringGrpA.add(lens);
    }
    // эмиттеры на встречном внутреннем кольце
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + Math.PI / 8; const ex = Math.cos(a) * 1.12, ez = Math.sin(a) * 1.12;
      const em = ringPartB(new THREE.BoxGeometry(0.16, 0.24, 0.16), ringMat); em.position.set(ex, 0, ez); em.rotation.y = -a;
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.04), fieldLens); lens.position.set(ex * 0.90, 0, ez * 0.90); lens.rotation.y = -a + Math.PI / 2; ringGrpB.add(lens);
    }
    // хомуты и связи внешней рамы
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2 + 0.1; const p = ringPartA(new THREE.BoxGeometry(0.10, 0.14, 0.10), ringMat); p.position.set(Math.cos(a) * 1.96, 0, Math.sin(a) * 1.96); p.rotation.y = -a; }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const c = ringPartA(new THREE.BoxGeometry(0.40, 0.05, 0.08), ringMat2); c.position.set(Math.cos(a) * 1.78, 0, Math.sin(a) * 1.78); c.rotation.y = -a; }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 12; const v = ringPartA(new THREE.BoxGeometry(0.38, 0.04, 0.10), ringMat2); v.position.set(Math.cos(a) * 1.46, 0, Math.sin(a) * 1.46); v.rotation.y = -a; }
    // опорные штанги от колец к платформе (длиннее — установка выше)
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4;
      addRod(Math.cos(a) * 1.60, 4.38, -39.5 + Math.sin(a) * 1.60, Math.cos(a) * 2.55, 0.52, -39.5 + Math.sin(a) * 2.55, 0.045, ringMat2, 6);
      addRod(Math.cos(a) * 1.22, 4.34, -39.5 + Math.sin(a) * 1.22, Math.cos(a) * 2.02, 0.56, -39.5 + Math.sin(a) * 2.02, 0.028, M.pipe, 4);
      addBox(0.18, 0.10, 0.18, Math.cos(a) * 2.55, 0.58, -39.5 + Math.sin(a) * 2.55, M.metalDark, -a);
    }
    // поперечные стяжки между опорами
    for (let i = 0; i < 4; i++) { const a1 = i / 4 * Math.PI * 2 + Math.PI / 4; const a2 = ((i + 1) % 4) / 4 * Math.PI * 2 + Math.PI / 4; const y = 2.95; const rr = 2.04 - (4.38 - y) * (2.04 - 2.55) / (4.38 - 0.52); addRod(Math.cos(a1) * rr, y, -39.5 + Math.sin(a1) * rr, Math.cos(a2) * rr, y, -39.5 + Math.sin(a2) * rr, 0.022, M.metalDark, 4); }

    // запечь свет и запустить вращение в разные стороны на одной оси
    machine.updateMatrixWorld(true);
    ringGrpA.updateMatrixWorld(true); ringPartsA.forEach(function (m) { m.updateMatrix(); _bake(m.geometry, m.matrixWorld); });
    ringGrpB.updateMatrixWorld(true); ringPartsB.forEach(function (m) { m.updateMatrix(); _bake(m.geometry, m.matrixWorld); });
    animated.rings.push({ group: ringGrpA, meshA: rA, meshB: rA2, speed: 0.18, tiltBase: 0.55, tiltAmp: 0.10 });
    animated.rings.push({ group: ringGrpB, meshA: rB, meshB: rB2, speed: -0.24, tiltBase: 0.35, tiltAmp: 0.16 });

    // центральная колонна: рёбра, бандажи, приборная панель (выше)
    addCyl(1.04, 1.16, 0.14, 16, 0, 0.56, -39.5, M.metal);
    addCyl(0.78, 0.98, 0.18, 16, 0, 0.72, -39.5, M.metalDark);
    addCyl(0.62, 0.84, 3.70, 16, 0, 2.16, -39.5, M.metalDark);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; addBox(0.11, 3.50, 0.10, Math.cos(a) * 0.74, 2.12, -39.5 + Math.sin(a) * 0.74, M.metal, -a); }
    [0.60, 1.08, 1.56, 2.04, 2.52, 3.00, 3.48].forEach(function (yy) { addCyl(0.78, 0.78, 0.04, 16, 0, yy, -39.5, M.metalDark); });
    addCyl(0.66, 0.66, 0.035, 14, 0, 3.86, -39.5, M.brass);
    addCyl(0.50, 0.50, 0.40, 14, 0, 4.06, -39.5, M.metal);
    addCyl(0.36, 0.44, 0.26, 12, 0, 4.36, -39.5, M.metalDark);
    addCyl(0.24, 0.30, 0.16, 10, 0, 4.56, -39.5, M.metal);
    // болты на бандажах
    for (let j = 0; j < 2; j++) { const yy = j === 0 ? 3.875 : 1.095; const rbr = j === 0 ? 0.60 : 0.72; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; addCyl(0.018, 0.018, 0.016, 6, Math.cos(a) * rbr, yy, -39.5 + Math.sin(a) * rbr, M.metalDark); } }
    // трубки охлаждения вдоль кожуха
    addRod(0.48, 0.45, -38.96, 0.48, 4.34, -38.96, 0.024, M.pipe, 4);
    addRod(-0.48, 0.45, -38.96, -0.48, 4.34, -38.96, 0.024, M.pipe, 4);
    addRod(-0.26, 0.45, -38.88, -0.26, 4.20, -38.88, 0.016, M.pipe, 4);
    addRod(0.26, 0.45, -38.88, 0.26, 4.00, -38.88, 0.016, M.pipe, 4);
    addRod(0.60, 0.72, -39.18, 0.60, 3.86, -39.18, 0.014, M.pipe, 4);
    // приборная панель на кожухе
    addBox(0.52, 0.38, 0.06, 0, 1.44, -38.76, M.metalDark);
    addBox(0.48, 0.34, 0.02, 0, 1.44, -38.725, M.metal);
    [-0.12, 0.12].forEach(function (gx) { addCyl(0.074, 0.074, 0.035, 12, gx, 1.48, -38.72, M.brass, 'z'); const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.054, 0.006), ledMat(0x9ff2e0, 1.1)); needle.position.set(gx, 1.496, rtz(-38.70)); needle.rotation.z = gx < 0 ? 0.7 : -0.5; resAdd(needle); });
    for (let i = 0; i < 6; i++) { const c = i === 0 ? 0xd9553a : (i < 2 ? 0xc8a24a : 0x9ff2e0); const l = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.020, 0.012), ledMat(c, i === 0 ? 1.8 : 0.9)); l.position.set(-0.17 + i * 0.068, 1.30, rtz(-38.76)); resAdd(l); }
    addBox(0.20, 0.07, 0.02, 0, 1.24, -38.72, M.metalDark);

    // светящееся ядро на колонне
    const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x9ff2e0, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    coreGlow.position.set(0, 4.36, rtz(-39.5)); coreGlow.raycast = function () {}; resAdd(coreGlow);
    const coreHalo = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x9ff2e0, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    coreHalo.position.set(0, 4.36, rtz(-39.5)); coreHalo.raycast = function () {}; resAdd(coreHalo);

    // луч: ровный центральный столб (без поворота к камере, не «смешивается»)
    const BEAM_BOTTOM = 4.70;
    const BEAM_H = R.h / RS - BEAM_BOTTOM - 0.08;
    const BEAM_Y = BEAM_BOTTOM + BEAM_H / 2;
    const beamOuterMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x7fd8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const beamCoreMat = new THREE.MeshBasicMaterial({ color: 0xd8fbff, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const beamOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.16, BEAM_H, 18, 1, true), beamOuterMat);
    beamOuter.position.set(0, BEAM_Y, rtz(-39.5)); beamOuter.raycast = function () {}; resAdd(beamOuter); animated.rays.push(beamOuter);
    const beamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.05, BEAM_H, 14, 1, true), beamCoreMat);
    beamCore.position.set(0, BEAM_Y, rtz(-39.5)); beamCore.raycast = function () {}; resAdd(beamCore); animated.rays.push(beamCore);
    // аккуратная верхняя крышка-ореол на потолке (центрированная)
    const capMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x9fe8ff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), capMat);
    cap.rotation.x = Math.PI / 2; cap.position.set(0, R.h / RS - 0.05, rtz(-39.5)); cap.raycast = function () {}; resAdd(cap); animated.rays.push(cap);
    const cap2 = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), beamCoreMat.clone());
    cap2.rotation.x = Math.PI / 2; cap2.position.set(0, R.h / RS - 0.048, rtz(-39.5)); cap2.raycast = function () {}; resAdd(cap2); animated.rays.push(cap2);
    // ровный эмиттер-апертура в центре колец (чтобы столб выходил строго из центра)
    addCyl(0.34, 0.34, 0.05, 18, 0, 4.72, -39.5, M.metalDark);
    addCyl(0.28, 0.28, 0.03, 18, 0, 4.75, -39.5, M.metal);
    addCyl(0.22, 0.22, 0.025, 16, 0, 4.78, -39.5, M.brass);
    const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.018, 8, 28), new THREE.MeshBasicMaterial({ color: 0xa8f0ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    emitterRing.rotation.x = Math.PI / 2; emitterRing.position.set(0, 4.80, rtz(-39.5)); emitterRing.raycast = function () {}; resAdd(emitterRing); animated.rays.push(emitterRing);

    // Разряды от установки: рваные молнии вверх под потолок и короткие
    // боковые дуги вокруг колец — видны и при обычном входе в зал, но не
    // достают до пола. Все дуги в разной фазе, чтобы били часто и хаотично.
    const boltDefs = [];
    for (let bi = 0; bi < 60; bi++) {
      const ang = bi / 60 * Math.PI * 2 + 0.08;
      boltDefs.push({
        ang: ang, turn: 0.22 + (bi % 4) * 0.14,
        r0: 0.10 + (bi % 5) * 0.09, r1: 0.45 + (bi % 6) * 0.22,
        y0: 4.82, y1: R.h / RS - 0.10, gy: R.h / RS - 0.06,
        phase: bi * 0.16
      });
    }
    // боковые: короткие разряды вокруг колец, наружу, но не вниз к полу
    for (let si = 0; si < 24; si++) {
      const ang = si / 24 * Math.PI * 2 + 0.13;
      const y1 = 3.20 + (si % 4) * 0.28;
      boltDefs.push({
        ang: ang, turn: 0.10 + (si % 3) * 0.08,
        r0: 1.55 + (si % 3) * 0.12, r1: 3.4 + (si % 4) * 0.65,
        y0: 4.30 + (si % 3) * 0.18, y1: y1, gy: y1,
        phase: si * 0.27 + 0.4
      });
    }
    for (let bi = 0; bi < boltDefs.length; bi++) {
      const d = boltDefs[bi];
      const sx = Math.cos(d.ang) * d.r0;
      const sz = Math.sin(d.ang) * d.r0;
      const ex = Math.cos(d.ang + d.turn) * d.r1;
      const ez = Math.sin(d.ang + d.turn) * d.r1;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xdaf4ff, transparent: true, opacity: 0, fog: false,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const segs = [];
      const segCount = 11;
      for (let j = 0; j < segCount; j++) {
        const thick = j < 2 ? 0.022 : 0.016;
        const thin = j < 2 ? 0.016 : 0.011;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(thin, thick, 1, 5), mat);
        m.raycast = function () {};
        resAdd(m);
        segs.push(m);
      }
      const glowMat = new THREE.MeshBasicMaterial({
        map: TEX.glow, color: 0xa8e2ff, transparent: true, opacity: 0, fog: false,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), glowMat);
      glow.rotation.x = Math.PI / 2;
      glow.position.set(ex, d.gy, rtz(-39.5 + ez));
      glow.raycast = function () {};
      resAdd(glow);
      animated.bolts.push({
        segs: segs, mat: mat, glowMat: glowMat, phase: d.phase,
        sx: sx, sz: sz, ex: ex, ez: ez, y0: d.y0, y1: d.y1
      });
    }

    // аварийный маяк на стойке у края платформы
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xd94a2a, fog: true });
    addCyl(0.10, 0.13, 0.09, 8, 2.35, 0.56, -38.20, M.metalDark);
    addRod(2.35, 0.60, -38.20, 2.35, 2.26, -38.20, 0.038, M.metalDark, 6);
    addCyl(0.12, 0.14, 0.07, 8, 2.35, 2.29, -38.20, M.metal);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), beaconMat); beacon.position.set(2.35, 2.38, rtz(-38.20)); resAdd(beacon); animated.beacons.push({ mesh: beacon, mat: beaconMat });

    addExhibit(
      (function () { const p = new THREE.Mesh(new THREE.BoxGeometry(4.0, 7.6, 4.0), M.proxy); p.position.set(0, 3.8, rtz(-39.5)); resAdd(p); return p; })(), 0, 3.8, ROOM_CZ,
      'ANTIMASS SPECTROMETER', 'Test Stand',
      'A full-size mock-up. The rings spin idly: there is no sample inside, the launch is locked out. The console is sealed; access by regulation.'
    );
    ropeRing(0, -39.5, 5.0, 10);
    rings[rings.length - 1][1] = ROOM_CZ;
    rings[rings.length - 1][2] *= RS;

    // пульт управления: стойка, наклонная панель, три экрана, кабели
    // стоит СПЕРЕДИ установки, внутри расширенного ограждения; до платформы ~1 м
    addBox(1.50, 0.90, 0.56, 0, 0.45, -35.65, M.metalDark);
    addBox(1.58, 0.05, 0.64, 0, 0.925, -35.65, M.metal);
    addBox(1.50, 0.07, 0.10, 0, 0.96, -35.35, M.hazard);
    addBox(1.42, 0.34, 0.20, 0, 1.10, -35.97, M.metalDark);
    addBox(1.48, 0.035, 0.26, 0, 1.29, -35.97, M.metal);
    const scrMat = new THREE.MeshBasicMaterial({ map: TEX.screen, fog: true });
    [-0.42, 0, 0.42].forEach(function (sx, i) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.22), scrMat);
      q.position.set(sx, 1.10, rtz(-35.865));
      resAdd(q);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.015), M.metalFlat);
      frame.position.set(sx, 1.10, rtz(-35.88));
      resAdd(frame);
    });
    addBoxRot(1.00, 0.04, 0.34, 0, 0.99, -35.47, M.metalDark, -0.22, 0, 0);
    // ряды кнопок и тумблеров
    for (let i = 0; i < 16; i++) {
      const c = i === 0 ? 0xd9553a : (i < 4 ? 0xc8a24a : 0x7c8a6a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.016, 0.032), ledMat(c, i === 0 ? 1.8 : 0.8));
      b.position.set(-0.38 + (i % 8) * 0.105, 1.006 + Math.floor(i / 8) * 0.055, rtz(-35.49));
      resAdd(b);
    }
    [-0.30, 0, 0.30].forEach(function (kx) {
      addCyl(0.035, 0.040, 0.035, 10, kx, 0.965, -35.38, M.brass, 'z');
    });
    addRod(0.42, 0.96, -35.53, 0.47, 1.13, -35.45, 0.014, M.metalDark, 4);
    addSphere(0.028, 0.47, 1.14, -35.45, M.metalDark, 1, 1, 1, 6);

    // боковой шкаф с вентиляцией — рядом с пультом, тоже внутри ограждения
    addBox(0.44, 0.86, 0.44, 1.30, 0.43, -35.60, M.metalDark);
    addBox(0.34, 0.50, 0.02, 1.30, 0.55, -35.37, M.vent);
    addBox(0.46, 0.04, 0.46, 1.30, 0.88, -35.60, M.metal);

    // провода: спускаются от панели на пол и идут через метровый зазор
    // между пультом и платформой — теперь они хорошо видны
    addRod(-0.55, 0.98, -35.97, -0.55, 0.12, -35.95, 0.022, M.pipe, 5);
    addRod(0.55, 0.98, -35.97, 0.55, 0.12, -35.95, 0.022, M.pipe, 5);
    addRod(1.10, 0.09, -35.60, 0.78, 0.10, -35.65, 0.022, M.pipe, 5);
    addRod(1.10, 0.14, -35.60, 0.78, 0.14, -35.65, 0.018, M.pipe, 5);

    addRod(-0.38, 0.11, -35.95, -0.55, 0.07, -36.45, 0.036, M.pipe, 6);
    addRod(-0.55, 0.07, -36.45, -0.35, 0.11, -36.95, 0.036, M.pipe, 6);
    addRod(0.38, 0.11, -35.95, 0.55, 0.07, -36.45, 0.036, M.pipe, 6);
    addRod(0.55, 0.07, -36.45, 0.35, 0.11, -36.95, 0.036, M.pipe, 6);
    addRod(0.00, 0.13, -35.95, 0.00, 0.09, -36.45, 0.028, M.pipe, 6);
    addRod(0.00, 0.09, -36.45, 0.00, 0.13, -36.95, 0.028, M.pipe, 6);
    [-0.55, 0.55].forEach(function (cx) {
      addCyl(0.055, 0.055, 0.07, 8, cx, 0.07, -36.45, M.metalDark);
    });
    addBox(2.05, 0.03, 0.14, 0.55, 0.015, -36.95, M.metalDark);
    // отдельный экспонат для пульта: E на мониторах теперь открывает свою
    // карточку, не подменяя карточку самой установки
    addExhibit(
      (function () { const q = new THREE.Mesh(new THREE.BoxGeometry(1.70, 1.50, 0.80), M.proxy); q.position.set(0, 0.75, rtz(-35.65)); resAdd(q); return q; })(), 0, 1.10, ROOM_CZ + rtz(-35.65) * RS,
      'CONTROL CONSOLE', 'Control Console',
      'A sealed readout bank for the anti-mass rig. The three displays still log ring alignment, but the interlock will not release a sample. Visitors are asked not to touch the switches.'
    );
    // напольная табличка у установки удалена по запросу
    // (диорама «Камера C-35 · 1:50» удалена по запросу)
    // решётка/вентиляция и трубы под потолком: пучок идёт за перекрытием
    for (let i = 0; i < 3; i++) {
      addCyl(0.10, 0.10, 14.0, 8, -8.30 + i * 0.32, R.h - 0.30 - i * 0.16, -41.1, M.pipe, 'z');
    }
    // ящики и стеллаж (сдвинуты назад вместе с залом)
    addBox(0.95, 0.95, 0.95, 7.20, 0.475, -45.90, M.metalDark, 0.2);
    addBox(0.95, 0.95, 0.95, 7.10, 1.425, -45.80, M.metalDark, -0.1);
    addBox(0.80, 0.80, 0.80, 6.60, 0.40, -47.10, M.wood, 0.35);
    colliders.push([7.1 * RS, rtz(-46.0) * RS + ROOM_CZ, 1.1 * RS, 1.2 * RS]);

    // линия опасности у платформы: прямоугольник вокруг ограждения,
    // симметричный по обе стороны от центра установки (z = -39.5)
    floorQ(-5.4, 5.4, -45.2, -44.8, 0.010, M.hazardFloor, { su: 9, sv: 1, tileU: 0.55, tileV: 0.40 });
    floorQ(-5.4, 5.4, -34.3, -33.9, 0.010, M.hazardFloor, { su: 9, sv: 1, tileU: 0.55, tileV: 0.40 });
    // боковые линии: U развёрнут вдоль зала, поэтому штрихи идут ПОПЕРЁК
    // полосы, а не тянутся вдоль неё
    [-5.4, 5.4].forEach(function (sx) {
      quad(new V(sx - 0.20, 0.010, -45.2), new V(sx - 0.20, 0.010, -33.9),
           new V(sx + 0.20, 0.010, -33.9), new V(sx + 0.20, 0.010, -45.2),
           M.hazardFloor, { su: 9, sv: 1, tileU: 0.55, tileV: 0.80 });
    });
    scene.add = _sceneAdd;
    group = prevGroup;
    addBox = _bx; addCyl = _bc; addSphere = _bs; addRod = _br;
    addBoxRot = _brot; addCone = _bcone; floorQ = _bf; quad = _bq; bakeGeometry = _bake;
    // ===== конец масштаба =====


    /* ---------------- галерея героев ---------------- */
    // торцевая стена остаётся чистой: без лямбды и накладок

    // восемь портретов: слева — учёные и охрана, справа — остальные
    const HEROES = [
      {
        tex: 'portraitGordon', title: 'Gordon Freeman', tag: 'HERO · PHYSICIST',
        body: 'Theoretical physicist at Black Mesa, MIT graduate. In the HEV Mark IV suit he looks calmer than the situation around him. On the day of the resonance cascade he came in for an ordinary shift and accidentally became the chief courier of inter-dimensional doorways: a crowbar, his legs and a very precise sense of no time to dawdle here. He says little, as if the subscription fee for speech ran out back in the first corridor. There was a running joke among the staff that the crowbar came as standard survival equipment; he simply confirmed it in practice.'
      },
      {
        tex: 'portraitAlyx', title: 'Alyx Vance', tag: 'HERO · ENGINEER',
        body: 'Daughter of Eli Vance, raised in occupied City 17, where she learned to build solutions out of what others had already called rubbish. An engineer and Resistance fighter: her bag is more likely to hold wiring than hope, yet hope somehow works too. With Freeman they run like a co-op mode: he says nothing, she acts, and the plan sometimes actually comes together. Her skill with Combine technology became a legend: patrols stared into nothing when exactly the thing that bothered them broke down.'
      },
      {
        tex: 'portraitEli', title: 'Eli Vance', tag: 'HERO · XENOBIOLOGIST',
        body: 'One of the leading xenobiologists at Black Mesa; he lost a leg during the incident and afterwards spoke about what happened with a rare mix of intelligence and restraint. He led the Resistance in City 17 when somebody had to take on a burden that promised neither reward nor thanks. He explained complicated things patiently, in plain words, while ideas like let’s do it fast were voiced around him again. Colleagues remember a man who could stop a panic with one calm let’s take it step by step.'
      },
      {
        tex: 'portraitKleiner', title: 'Isaac Kleiner', tag: 'HERO · PHYSICIST',
        body: 'Professor of teleportation and an eternal researcher with the look of a man who has nearly worked out where the experiment will blow up. In City 17 he sheltered the Resistance and repaired whatever circumstances had broken. At home he kept the headcrab Lamarr strictly for scientific purposes, a phrase science sometimes uses very broadly. He has a reputation as a scientist whose teleports either save the day or create a new day to be saved. Glasses, beard and hope for a stable signal are his trademark.'
      },
      {
        tex: 'portraitBarney', title: 'Barney Calhoun', tag: 'HERO · SECURITY',
        body: 'A Black Mesa security guard who, on the day of the catastrophe, led people out instead of comforting himself with the illusion of order. Later he worked undercover in the Resistance in a Combine uniform, a rare case of a uniform used for good rather than for briefings. His friendship with Freeman is almost constitutional: if the other one is silent, Barney still gets about half the plan. His line hey, buddy, don’t shoot became the people’s way of opening negotiations in the strangest places.'
      },
      {
        tex: 'portraitGman', title: 'G-Man', tag: 'HERO · OBSERVER',
        body: 'A man in a grey suit who appears at the right moments with pauses, as if his lines were loading over a modem. He never answers directly, yet always leaves the impression that everything is going according to his paperwork. He works for someone very influential, hands out no business cards and keeps no public account. Fans have argued for decades: is he an agent, a manager of reality, or simply a very self-assured HR person.'
      },
      {
        tex: 'portraitShephard', title: 'Adrian Shephard', tag: 'HERO · HECU',
        body: 'HECU marine corporal, sent into Black Mesa to restore order and finding order there of a different difficulty level. His unit did not survive the operation intact, and he remained that one survivor the official reports would rather keep quiet about. He went through zones where the manual ended at the word evacuate. His story is a reminder that in someone else’s crisis a soldier can be a pawn, and getting out depends only on his own wits.'
      },
      {
        tex: 'portraitMossman', title: 'Judith Mossman', tag: 'HERO · SCIENTIST',
        body: 'A Black Mesa xenobiologist who worked alongside Eli Vance and knew what danger looked like before it reached a report. Her choices repeatedly raised questions about which side she was on: now the Resistance, now a personal chance, now the right decision at the wrong time. A professional in science and in risky negotiations with reality. It is precisely her complicated morality that made her one of the most discussed scientists at Black Mesa: trust and intrigue in one lab coat.'
      }
    ];
    const hz = [-54.55, -57.75, -60.95, -64.15];
    for (let i = 0; i < 4; i++) {
      hangOnX(H.x0, hz[i], 2.04, 0.78, 1.04, HEROES[i].tex, 1,
        HEROES[i].title, HEROES[i].tag, HEROES[i].body);
      hangOnX(H.x1, hz[i], 2.04, 0.78, 1.04, HEROES[i + 4].tex, -1,
        HEROES[i + 4].title, HEROES[i + 4].tag, HEROES[i + 4].body);
    }

    // статуя и лавочки вместе сдвинуты на 1,5 м к выходу (было -56.0)
    const FRZ = -57.35;
    const frY = pedestal(0, FRZ, 0.92, 0.70);
    addCyl(0.65, 0.68, 0.050, 28, 0, frY + 0.025, FRZ, M.metalDark);
    addCyl(0.655, 0.655, 0.014, 28, 0, frY + 0.057, FRZ, M.brass);
    addCyl(0.58, 0.58, 0.012, 24, 0, frY + 0.068, FRZ, M.metal);
    mountFreeman(0, frY + 0.074, FRZ, 1.7565, { ox: 0, oz: 0 });
    labelPlane('Gordon Freeman', 'EXHIBIT · H-02', 0, 0.575, FRZ + 0.482, 0.62, 0.17, 0, 0);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.3, 1.35), M.proxy);
        p.position.set(0, 1.55, FRZ);
        group.add(p);
        return p;
      })(), 0, 1.55, FRZ,
      'EXHIBIT H-02', 'Gordon Freeman Statue',
      'MIT graduate, theoretical physicist; at Black Mesa he worked through samples in the anomalous materials lab. The HEV Mark IV suit was issued to him a day before the test, the only thing that let him survive the resonance cascade. He never talked about himself: almost everything known is recorded from colleagues, and they still argue about where the truth lies. Colleagues say with one voice that silence was the only thing he got with his diploma, and it still works without a single failure. In the tool field of his personnel file it says crowbar: of all Black Mesa equipment, that is the one he mastered completely. He never gave an interview; for twenty years he has answered every question by standing silently with his back to the camera, exactly as here.'
    );
    ropeRing(0, FRZ, 1.55, 8);

    // скамьи отцентрированы по статуи: слева и справа от неё, на её оси z
    bench(-2.7, FRZ, 2.4, true, -1);
    bench(2.7, FRZ, 2.4, true, 1);

    // две витрины, ровным рядом и симметрично оси: слева лом, справа
    // пистолет. Стоят с отступом от торцевой стены (z = −59.5): не слипаются
    // со стеной и читаются отдельно от неё. Одинаковые
    // тумбы и стекло, подиумы на одной высоте — пара как один комплект.
    const HZ = -62.35, HX = 1.15;

    // витрина с ломом (слева)
    const cbTop = glassCase(-HX, HZ, 1.02, 1.02, 0.92, 1.06,
      'Gordon Freeman’s Crowbar', 'EXHIBIT · H-01');
    // поворотный подиум: плита, латунный обод и диск вертушки
    const cbY = cbTop + 0.05;                 // верхняя плита витрины
    addCyl(0.30, 0.32, 0.045, 24, -HX, cbY + 0.0225, HZ, M.metalDark);
    addCyl(0.305, 0.305, 0.014, 24, -HX, cbY + 0.052, HZ, M.brass);
    addCyl(0.245, 0.245, 0.012, 20, -HX, cbY + 0.062, HZ, M.metal);
    // настоящий лом на вертушке — вращается вместе с хедкрабом;
    // пока GLB грузится (или если его нет), в витрине стоит примитив
    const cbFallback = [];
    cbFallback.push(addBox(0.40, 0.03, 0.18, -HX, cbY + 0.083, HZ, M.metalDark));
    cbFallback.push(addRod(-HX - 0.14, cbY + 0.098, HZ, -HX + 0.06, cbY + 0.73, HZ, 0.024, M.metal, 6));
    cbFallback.push(addRod(-HX + 0.06, cbY + 0.73, HZ, -HX + 0.15, cbY + 0.79, HZ, 0.024, M.metal, 5));
    cbFallback.push(addRod(-HX + 0.15, cbY + 0.79, HZ, -HX + 0.10, cbY + 0.80, HZ, 0.022, M.metal, 5));
    cbFallback.push(addRod(-HX - 0.14, cbY + 0.098, HZ, -HX - 0.22, cbY + 0.048, HZ, 0.024, M.metal, 5));
    mountCrowbar(-HX, cbY + 0.068, HZ, 0.635, cbFallback);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.20, 2.1, 1.20), M.proxy);
        p.position.set(-HX, 1.5, HZ);
        group.add(p);
        return p;
      })(), -HX, 1.5, HZ,
      'EXHIBIT H-01', 'Gordon Freeman’s Crowbar',
      'The most recognisable tool in Black Mesa. Legend has it that with this crowbar Freeman opened no fewer doors than he broke. Found in a storage room; provenance could not be confirmed.',
      { valveSound: true }
    );

    // витрина с пистолетом (справа): та же тумба и то же стекло, но внутри
    // колонка-подставка — пистолет поднят на уровень лома
    const gpTop = glassCase(HX, HZ, 1.02, 1.02, 0.92, 1.06,
      'Gordon Freeman’s Pistol', 'EXHIBIT · H-03');
    addCyl(0.15, 0.16, 0.30, 24, HX, gpTop + 0.17, HZ, M.metalDark);
    addCyl(0.155, 0.155, 0.014, 24, HX, gpTop + 0.327, HZ, M.brass);
    addCyl(0.235, 0.235, 0.045, 24, HX, gpTop + 0.357, HZ, M.metalDark);
    addCyl(0.24, 0.24, 0.014, 24, HX, gpTop + 0.387, HZ, M.brass);
    addCyl(0.19, 0.19, 0.012, 20, HX, gpTop + 0.40, HZ, M.metal);
    const gpFoot = gpTop + 0.406;
    // примитив на случай, если GLB не загрузится
    const gpFallback = [];
    gpFallback.push(addBox(0.30, 0.05, 0.07, HX, gpFoot + 0.062, HZ, M.metalDark));
    gpFallback.push(addBox(0.09, 0.14, 0.05, HX + 0.10, gpFoot + 0.022, HZ, M.metalDark));
    mountPistol(HX, gpFoot, HZ, 0.2835, gpFallback);
    addExhibit(
      (function () {
        const p = new THREE.Mesh(new THREE.BoxGeometry(1.20, 2.1, 1.20), M.proxy);
        p.position.set(HX, 1.5, HZ);
        group.add(p);
        return p;
      })(), HX, 1.5, HZ,
      'EXHIBIT H-03', 'Gordon Freeman’s Pistol',
      'The sidearm from the same locker as the crowbar, and with about the same paperwork: none. By all accounts Freeman reached for it only when the crowbar had already failed as an argument, which in Black Mesa happened more often than the museum would like to admit. It is kept unloaded and generously oiled, so that historical accuracy cannot go off by accident.'
    );

    // указатели и подпись зала (внутри зала героев)
    floorLabel('Hall of Heroes', 'HALL · H', 0, -58.85, 0);

    /* ------- карниз под потолком и ковровые дорожки ------- */
    function cornice(hall) {
      const y1 = hall.h - 0.30, y0 = y1 - 0.16, yb = y1 + 0.045;
      // Торцевые стены залов стоят на ±EPS (0.016) от границы зала, боковые —
      // на самой границе. Карниз должен выступать ПЕРЕД любой из них, иначе
      // над дверями он оказывается на 4 мм позади стены: на дальних
      // дистанциях буфер глубины не различает плоскости, и полоса дёргается
      // и пропадает. Отсюда запас: 0.030 против 0.016 у стены.
      const ofs = 0.030;
      const band = { tile: 2.0, sv: 1 };
      wallZ(hall.z0 + ofs, hall.x0, hall.x1, y0, y1, 1, M.metalDark, band);
      wallZ(hall.z1 - ofs, hall.x0, hall.x1, y0, y1, -1, M.metalDark, band);
      wallX(hall.x0 + ofs, hall.z0, hall.z1, y0, y1, 1, M.metalDark, band);
      wallX(hall.x1 - ofs, hall.z0, hall.z1, y0, y1, -1, M.metalDark, band);
      const line = { tileU: 2.0, tileV: 0.05, sv: 1 };
      wallZ(hall.z0 + ofs, hall.x0, hall.x1, y1, yb, 1, M.brass, line);
      wallZ(hall.z1 - ofs, hall.x0, hall.x1, y1, yb, -1, M.brass, line);
      wallX(hall.x0 + ofs, hall.z0, hall.z1, y1, yb, 1, M.brass, line);
      wallX(hall.x1 - ofs, hall.z0, hall.z1, y1, yb, -1, M.brass, line);
    }
    cornice(E); cornice(A); cornice(B); cornice(R); cornice(H);

    /* ------- инженерные коммуникации под потолком ------- */
    function pipeRun(hall, x, y, r) {
      const z0 = hall.z0 + 0.45, z1 = hall.z1 - 0.45;
      addRod(x, y, z0, x, y, z1, r, M.pipe, 8);
      const n = Math.max(2, Math.round((z1 - z0) / 3.4));
      for (let i = 0; i <= n; i++) {
        const z = z0 + (z1 - z0) * i / n;
        addRod(x, y + 0.015, z, x, hall.h - 0.02, z, 0.014, M.metalDark, 4);
        addBox(0.16, 0.05, 0.10, x, y + 0.02, z, M.metalDark);
      }
    }
    function ductRun(hall, x, y) {
      const z0 = hall.z0 + 0.5, z1 = hall.z1 - 0.5, len = z1 - z0;
      addBox(0.52, 0.32, len, x, y, (z0 + z1) / 2, M.metalDark);
      const n = Math.max(2, Math.round(len / 4.2));
      for (let i = 0; i <= n; i++) {
        const z = z0 + len * i / n;
        addBox(0.60, 0.40, 0.09, x, y, z, M.metal);
      }
      // решётки
      for (let i = 0; i < n; i++) {
        const z = z0 + len * (i + 0.5) / n;
        addBox(0.40, 0.02, 0.42, x - 0.02, y - 0.17, z, M.vent);
      }
    }
    pipeRun(E, -6.45, E.h - 0.30, 0.060);
    pipeRun(E, -6.10, E.h - 0.38, 0.035);
    ductRun(E, 6.35, E.h - 0.34);
    pipeRun(A, -7.45, A.h - 0.32, 0.065);
    pipeRun(A, -7.10, A.h - 0.40, 0.038);
    ductRun(A, 7.40, A.h - 0.36);
    pipeRun(B, -5.95, B.h - 0.30, 0.055);
    ductRun(B, 5.90, B.h - 0.32);
    pipeRun(R, -8.35, R.h - 0.42, 0.075);
    pipeRun(R, -7.95, R.h - 0.50, 0.042);
    ductRun(R, 8.30, R.h - 0.44);
    pipeRun(H, -6.55, H.h - 0.32, 0.060);
    ductRun(H, 6.50, H.h - 0.34);

    /* ---------------- светильники ---------------- */
    ceilingLight(0, 3.4, 1.9, 0.55, E.h);
    ceilingLight(0, 8.6, 1.9, 0.55, E.h);
    ceilingLight(0, -4.0, 2.0, 0.55, A.h);
    ceilingLight(0, -12.0, 2.0, 0.55, A.h, true);
    ceilingLight(0, -19.0, 1.5, 0.50, B.h);
    ceilingLight(0, -24.5, 1.5, 0.50, B.h);
    ceilingLight(0, -28.6, 1.5, 0.50, B.h);
    ceilingLight(-5.2, -32.7, 0.9, 0.30, R.h);
    ceilingLight(5.2, -32.7, 0.9, 0.30, R.h);
    ceilingLight(0, -55.45, 1.8, 0.55, H.h);
    ceilingLight(0, -61.85, 1.8, 0.55, H.h);

    // указатели выхода: над проёмом со стороны зала, из которого уходишь
    // (с другой стороны того же проёма — табличка зала, куда он ведёт)
    decal('z', A.z1 - EPS, -1.20, 1.20, 3.24, 3.59, -1, M.signExit);
    decal('z', B.z1 - EPS, -1.20, 1.20, 3.24, 3.59, -1, M.signExit);
    decal('z', R.z1 - EPS, -1.20, 1.20, 3.24, 3.59, -1, M.signExit);
    decal('z', H.z1 - EPS, -1.20, 1.20, 3.24, 3.59, -1, M.signExit);

    return {
      group: group,
      doors: doors,
      exhibits: exhibits,
      colliders: colliders,
      rings: rings,
      animated: animated,
      flickerMats: flickerMats,
      halls: HALLS,
      updateLoad: pumpLoads,
      start: { x: 0, z: 10.4, yaw: 0 },
      probes: [
        { x: 0, z: 10.4, yaw: 0 },
        { x: 0, z: -6.0, yaw: 0 },
        { x: 0, z: -12.0, yaw: 0 },
        { x: 0, z: -22.0, yaw: 0 },
        { x: 0, z: -33.0, yaw: 0 },
        { x: 0, z: -58.85, yaw: 0 }
      ]
    };
  }

  window.MUSEUM = {
    build: build,
    HALLS: HALLS,
    DOORS: DOORS
  };
})();
