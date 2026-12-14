/* ------------------------------------------------------------------
   art.js — музейные текстуры и «картины».
   Почти всё рисуется кодом на canvas, в стиле 1998: низкая палитра,
   зерно, потёртости. Исключение — портреты героев: реальные изображения
   с Combine OverWiki, вшитые data-URL в portraits.js.
   ------------------------------------------------------------------ */
(function () {
  'use strict';
  const TEX = (window.TEX = window.TEX || {});

  let _s = 24681357 >>> 0;
  function rnd() { _s ^= _s << 13; _s >>>= 0; _s ^= _s >> 17; _s ^= _s << 5; _s >>>= 0; return _s / 4294967296; }
  function rr(a, b) { return a + rnd() * (b - a); }

  function blob(g, x, y, r, rgb, a) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
  }
  function specks(g, w, h, n, rgb, a, maxs) {
    maxs = maxs || 1;
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(' + rgb + ',' + (rnd() * a).toFixed(3) + ')';
      const sz = 1 + Math.floor(rnd() * maxs);
      g.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * h), sz, sz);
    }
  }
  function scuffs(g, w, h, n, rgb, a) {
    for (let i = 0; i < n; i++) {
      g.strokeStyle = 'rgba(' + rgb + ',' + (rnd() * a).toFixed(3) + ')';
      g.lineWidth = rnd() < 0.8 ? 1 : 2;
      const x = rnd() * w, y = rnd() * h, l = rr(3, 22), an = rr(0, 6.28);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); g.stroke();
    }
  }
  function posterize(g, w, h, levels) {
    const img = g.getImageData(0, 0, w, h), d = img.data, st = 255 / (levels - 1);
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.round(d[i] / st) * st;
      d[i + 1] = Math.round(d[i + 1] / st) * st;
      d[i + 2] = Math.round(d[i + 2] / st) * st;
    }
    g.putImageData(img, 0, 0);
  }
  function grain(g, w, h, n, a) {
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = (rnd() - 0.5) * n;
      d[i] += v; d[i + 1] += v; d[i + 2] += v;
    }
    g.putImageData(img, 0, 0);
    specks(g, w, h, 40, '255,255,255', a || 0.10, 1);
  }
  function mk(w, h, draw, opts) {
    opts = opts || {};
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    if (opts.post !== false) posterize(g, w, h, opts.levels || 8);
    if (opts.grain !== false) grain(g, w, h, opts.grainAmt || 10, 0.05);
    const t = new THREE.CanvasTexture(c);
    // Таблички и крупные надписи рисуем с линейной фильтрацией: буквы
    // остаются чёткими под углом и не «сыпятся» пикселями. Остальные
    // текстуры остаются nearest — это и есть стиль 1998 года.
    t.magFilter = opts.linear ? THREE.LinearFilter : THREE.NearestFilter;
    t.minFilter = opts.linear ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter;
    t.wrapS = t.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = opts.linear ? (opts.aniso || 8) : 1;
    return t;
  }
  /* Шрифт интерфейса. Half-Life нарисован Trebuchet MS — системным
     гуманистическим шрифтом Windows из 1996 года; Valve запекала его
     в спрайты, поэтому буквы и выглядят «приборными». Берём тот же
     шрифт, а на случай чужой системы оставляем ближайшие похожие. */
  const UI_FONT = '"Trebuchet MS", "Segoe UI", Tahoma, Verdana, sans-serif';
  function textWidth(g, txt, size, spacing) {
    g.font = 'bold ' + size + 'px ' + UI_FONT;
    let total = 0;
    for (const ch of txt) total += g.measureText(ch).width + spacing;
    return total - spacing;
  }
  function drawText(g, txt, cx, y, size, color, spacing, pad) {
    // пропорциональный шрифт шире моноширинного: если надпись не влезает
    // в полотно, кегль аккуратно уменьшается, а не обрезается по краям
    const inset = pad === undefined ? 5 : pad;
    const maxW = g.canvas.width - inset * 2;
    let sz = size;
    while (sz > 5 && textWidth(g, txt, sz, spacing) > maxW) sz -= 0.5;
    g.font = 'bold ' + sz + 'px ' + UI_FONT;
    g.textBaseline = 'middle';
    const total = textWidth(g, txt, sz, spacing);
    let x = cx - total / 2;
    g.fillStyle = color;
    for (const ch of txt) { g.fillText(ch, x, y); x += g.measureText(ch).width + spacing; }
  }
  function lambda(g, cx, cy, r, color, wide) {
    // знак «лямбда»: две ноги и перекладина, как в Half-Life
    g.beginPath();
    g.moveTo(cx - r * 0.78, cy + r * 0.95);
    g.lineTo(cx - r * 0.30, cy + r * 0.95);
    g.lineTo(cx + r * 0.04, cy - r * 0.22);
    g.lineTo(cx + r * 0.40, cy + r * 0.95);
    g.lineTo(cx + r * 0.86, cy + r * 0.95);
    g.lineTo(cx + r * 0.30, cy - r * 1.02);
    g.lineTo(cx - r * 0.05, cy - r * 1.02);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    if (wide) {
      g.fillStyle = 'rgba(0,0,0,0.0)';
    }
  }

  /* ================================================================
     ПОВЕРХНОСТИ МУЗЕЯ
     ================================================================ */

  /* тёмный полированный камень: пол залов */
  TEX.marble = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#20242a'; g.fillRect(0, 0, w, h);
    // тон плит: соседние плиты чуть разной светлоты — рисунок читается
    // и вдали, где мелкая фактура уже съедена мип-уровнями
    const plateTone = [0.055, -0.070, -0.030, 0.040];
    for (let py = 0; py < 2; py++) {
      for (let px = 0; px < 2; px++) {
        const t = plateTone[py * 2 + px];
        g.fillStyle = 'rgba(' + (t > 0 ? '128,136,148' : '0,0,0') + ',' + Math.abs(t).toFixed(3) + ')';
        g.fillRect(px * 64, py * 64, 64, 64);
      }
    }
    for (let i = 0; i < 34; i++) blob(g, rr(0, w), rr(0, h), rr(10, 52), i % 4 ? '38,44,52' : '12,14,18', rr(0.10, 0.34));
    // прожилки
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = 'rgba(96,106,116,' + rr(0.06, 0.18).toFixed(3) + ')';
      g.lineWidth = rr(0.5, 1.4);
      let x = rr(0, w), y = rr(0, h);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += rr(-26, 26); y += rr(4, 22); g.lineTo(x, y); }
      g.stroke();
    }
    // швы плит: заметные, чтобы пол не превращался в размытое пятно
    g.fillStyle = 'rgba(5,6,9,0.94)';
    g.fillRect(0, 63, w, 3); g.fillRect(63, 0, 3, h);
    g.fillRect(0, 127, w, 2); g.fillRect(127, 0, 2, h);
    g.fillStyle = 'rgba(132,140,152,0.13)';
    g.fillRect(0, 61, w, 1); g.fillRect(61, 0, 1, h);
    g.fillRect(0, 125, w, 1); g.fillRect(125, 0, 1, h);
    specks(g, w, h, 260, '120,126,136', 0.10, 2);
    scuffs(g, w, h, 22, '8,9,12', 0.35);
  }, { levels: 10, grainAmt: 8, repeat: true });

  /* паркет/дерево для скамеек и рам */
  TEX.wood = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#4a3220'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) blob(g, rr(0, w), rr(0, h), rr(4, 18), i % 2 ? '94,66,40' : '42,26,14', rr(0.10, 0.4));
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = 'rgba(28,17,8,' + rr(0.15, 0.45).toFixed(3) + ')';
      g.lineWidth = 1;
      const y = rr(0, h);
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x < w; x += 8) g.lineTo(x, y + rr(-2, 2));
      g.stroke();
    }
    specks(g, w, h, 140, '20,12,6', 0.3, 2);
  }, { levels: 7 });

  /* бархат для ограждений */
  TEX.velvet = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#4e1218'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rr(0, w), rr(0, h), rr(6, 22), i % 3 ? '104,24,30' : '30,6,8', rr(0.10, 0.34));
    for (let y = 0; y < h; y += 3) {
      g.fillStyle = 'rgba(20,4,6,0.18)'; g.fillRect(0, y, w, 1);
    }
    specks(g, w, h, 180, '140,44,46', 0.18, 1);
  }, { levels: 8 });

  /* латунь — таблички, стойки */
  TEX.brass = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#7d6428'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) blob(g, rr(0, w), rr(0, h), rr(6, 30), i % 2 ? '176,146,74' : '66,50,18', rr(0.12, 0.35));
    for (let y = 0; y < h; y += 4) {
      g.fillStyle = 'rgba(230,206,126,0.05)'; g.fillRect(0, y, w, 1);
    }
    specks(g, w, h, 120, '40,30,10', 0.35, 1);
  }, { levels: 8 });

  /* план корпуса на стенде в вестибюле: настоящая планировка — пять
     залов в ряд, проёмы с дверными полотнами, служебные помещения
     заштрихованы, масштабная линейка и стрелка «север». */
  TEX.plan = mk(512, 360, function (g, w, h) {
    const LINE = '#c9bd92';
    g.fillStyle = '#1b1d16'; g.fillRect(0, 0, w, h);
    blob(g, w * 0.48, h * 0.40, 260, '120,124,96', 0.10);

    // миллиметровка
    g.strokeStyle = 'rgba(150,146,112,0.06)'; g.lineWidth = 1;
    for (let x = 20; x < w; x += 24) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); }
    for (let y = 16; y < h; y += 24) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); }

    /* ---------- залы: длины 12/16/15/13/14 м, глубины разные ---------- */
    const rooms = [[12, 14], [16, 16], [15, 13], [13, 18], [14, 14]];
    const SC = 6, cyy = 166;
    let px = 36;
    const R = rooms.map(function (r) {
      const o = { x: px, y: cyy - r[1] * SC / 2, w: r[0] * SC, h: r[1] * SC };
      px += o.w;
      return o;
    });
    R.forEach(function (o) {
      g.fillStyle = 'rgba(201,189,146,0.045)';
      g.fillRect(o.x, o.y, o.w, o.h);
      g.strokeStyle = LINE; g.lineWidth = 2;
      g.strokeRect(o.x, o.y, o.w, o.h);
    });

    // проёмы между залами: разрыв в стене и открытое полотно
    for (let i = 0; i < R.length - 1; i++) {
      const bx = R[i].x + R[i].w;
      g.fillStyle = '#1b1d16';
      g.fillRect(bx - 2, cyy - 11, 4, 22);
      g.strokeStyle = 'rgba(201,189,146,0.8)'; g.lineWidth = 1;
      g.beginPath();
      g.moveTo(bx, cyy - 11);
      g.lineTo(bx + 9, cyy + 7);
      g.stroke();
    }

    // служебные помещения — штриховка
    function hatch(x, y, ww, hh) {
      g.save();
      g.beginPath(); g.rect(x, y, ww, hh); g.clip();
      g.strokeStyle = 'rgba(201,189,146,0.28)'; g.lineWidth = 1;
      for (let i = -hh; i < ww; i += 6) {
        g.beginPath(); g.moveTo(x + i, y + hh); g.lineTo(x + i + hh, y); g.stroke();
      }
      g.restore();
      g.strokeStyle = 'rgba(201,189,146,0.55)'; g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, ww - 1, hh - 1);
    }
    hatch(R[0].x + 8, R[0].y + 8, 36, 26);              // касса/служба
    hatch(R[3].x + R[3].w - 44, R[3].y + 8, 34, 26);    // аппаратная
    hatch(R[4].x + 10, R[4].y + R[4].h - 34, 40, 26);   // фонды

    // экспонаты — точки по оси залов
    R.forEach(function (o, i) {
      const n = 1 + (i % 2);
      for (let k = 0; k < n; k++) {
        g.fillStyle = 'rgba(201,189,146,0.85)';
        const dx = o.x + o.w * (0.45 + k * 0.25);
        g.fillRect(dx - 2, cyy - 18 + k * 36 - 2, 4, 4);
      }
    });
    // подиум с кристаллом — ромб
    g.fillStyle = LINE;
    g.beginPath();
    const qx = R[1].x + R[1].w * 0.5, qy = cyy;
    g.moveTo(qx, qy - 5); g.lineTo(qx + 5, qy); g.lineTo(qx, qy + 5); g.lineTo(qx - 5, qy);
    g.closePath(); g.fill();

    // номера залов
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 9px ' + UI_FONT;
    R.forEach(function (o, i) {
      const cx = o.x + 13, cy2 = o.y + 13;
      g.fillStyle = 'rgba(201,189,146,0.9)';
      g.beginPath(); g.arc(cx, cy2, 8, 0, 6.2832); g.fill();
      g.fillStyle = '#1b1d16';
      g.fillText('0' + (i + 1), cx, cy2 + 0.5);
    });

    /* ---------- рамка-заголовок ---------- */
    g.textAlign = 'left';
    g.font = 'bold 15px ' + UI_FONT;
    g.fillStyle = '#ddd0a4';
    g.fillText('FLOOR PLAN', 36, 32);
    g.font = '8px ' + UI_FONT;
    g.fillStyle = 'rgba(201,189,146,0.68)';
    g.fillText('SECTOR C · LEVEL 3 · SCALE 1:200', 36, 47);
    g.strokeStyle = 'rgba(201,189,146,0.45)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(36, 58.5); g.lineTo(476, 58.5); g.stroke();

    // север
    const nx = 458, ny = 34;
    g.strokeStyle = 'rgba(201,189,146,0.7)';
    g.beginPath(); g.arc(nx, ny, 12, 0, 6.2832); g.stroke();
    g.beginPath(); g.moveTo(nx, ny + 8); g.lineTo(nx, ny - 9); g.stroke();
    g.beginPath(); g.moveTo(nx - 4, ny - 4); g.lineTo(nx, ny - 10); g.lineTo(nx + 4, ny - 4); g.stroke();
    g.textAlign = 'center';
    g.font = 'bold 7px ' + UI_FONT;
    g.fillStyle = 'rgba(201,189,146,0.85)';
    g.fillText('N', nx, ny + 20);

    // легенда залов
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = 'bold 7px ' + UI_FONT;
    g.fillStyle = 'rgba(201,189,146,0.6)';
    g.fillText('EXHIBITION', 36, 250);
    const names = ['VESTIBULE · ENTRANCE', 'GALLERY I · CRYSTAL', 'XENOBIOLOGY',
                   'RESONANCE CHAMBER', 'HALL OF HEROES'];
    for (let i = 0; i < names.length; i++) {
      const y = 266 + i * 13;
      g.fillStyle = 'rgba(201,189,146,0.88)';
      g.beginPath(); g.arc(40, y, 6, 0, 6.2832); g.fill();
      g.fillStyle = '#1b1d16';
      g.textAlign = 'center';
      g.font = 'bold 7px ' + UI_FONT;
      g.fillText('0' + (i + 1), 40, y + 0.5);
      g.textAlign = 'left';
      g.font = '8px ' + UI_FONT;
      g.fillStyle = 'rgba(201,189,146,0.72)';
      g.fillText(names[i], 52, y + 1);
      g.strokeStyle = 'rgba(201,189,146,0.16)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(52, y + 6); g.lineTo(198, y + 6); g.stroke();
    }

    // масштабная линейка
    const sx = 36, sy = 338;
    g.strokeStyle = 'rgba(201,189,146,0.8)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 60, sy); g.stroke();
    for (let i = 0; i <= 3; i++) {
      g.beginPath(); g.moveTo(sx + i * 20, sy - 3); g.lineTo(sx + i * 20, sy + 3); g.stroke();
    }
    g.font = '7px ' + UI_FONT;
    g.fillStyle = 'rgba(201,189,146,0.75)';
    g.fillText('0', sx - 1, sy - 10);
    g.fillText('5', sx + 26, sy - 10);
    g.fillText('10 m', sx + 50, sy - 10);

    // штамп чертежа
    g.strokeStyle = 'rgba(201,189,146,0.30)'; g.lineWidth = 1;
    g.strokeRect(358, 320, 118, 30);
    g.font = '7px ' + UI_FONT;
    g.fillStyle = 'rgba(201,189,146,0.55)';
    g.fillText('BLACK MESA RESEARCH', 364, 330);
    g.fillText('SECTOR C · SHEET 3-04', 364, 342);

    // износ: пыль, потёртости, залом
    for (let i = 0; i < 5; i++) blob(g, rr(0, w), rr(0, h), rr(40, 130), '12,13,10', rr(0.04, 0.11));
    specks(g, w, h, 300, '16,17,13', 0.28, 2);
    specks(g, w, h, 110, '210,200,168', 0.09, 1);
    g.strokeStyle = 'rgba(240,232,200,0.05)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.63, 0); g.lineTo(w * 0.57, h); g.stroke();
  }, { levels: 8, linear: true, aniso: 8 });

  /* стекло витрины: почти прозрачное, с бликом и разводами */
  TEX.glass = mk(64, 64, function (g, w, h) {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(180,210,220,0.040)'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, 'rgba(220,240,245,0.10)');
    gr.addColorStop(0.35, 'rgba(220,240,245,0.012)');
    gr.addColorStop(0.55, 'rgba(220,240,245,0.075)');
    gr.addColorStop(1, 'rgba(220,240,245,0.00)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(200,224,230,' + rr(0.01, 0.05).toFixed(3) + ')';
      g.fillRect(rr(0, w), rr(0, h), rr(2, 16), 1);
    }
    specks(g, w, h, 24, '235,245,250', 0.14, 1);
  }, { post: false });

  /* Матовое стекло двери в галерею кристалла: ровный, без рисунка тон.
     Ни полос проката, ни зерна, ни спеклов — только мягкий вертикальный
     градиент. Полотно непрозрачное, поэтому кристалл за ним не читается,
     а гладкая заливка не рябит при движении (nearest-фильтр с шумной
     текстурой как раз и давал «муар»). */
  TEX.frost = mk(32, 64, function (g, w, h) {
    // перепад между верхом и низом — всего несколько уровней: полотно
    // читается одним тоном, но не выглядит наклейкой
    const base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#737d77');
    base.addColorStop(0.5, '#6f7873');
    base.addColorStop(1, '#68716c');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
  }, { post: false, grain: false, linear: true, aniso: 16 });

  /* Маска размытия для внутренних матовых дверей: мягкие крупные пятна
     разной прозрачности и тонкие горизонтальные размывы. Силуэт за
     стеклом не пропадает, но перестаёт читаться в деталях — как на
     старом матовом стекле, поверхность которого уже негладкая. */
  TEX.frostBlur = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#a8a8a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 44; i++) {
      const v = Math.floor(rr(85, 240));
      blob(g, rnd() * w, rnd() * h, rr(w * 0.08, w * 0.26),
        v + ',' + v + ',' + v, rr(0.22, 0.58));
    }
    for (let i = 0; i < 16; i++) {
      const v = Math.floor(rr(110, 225));
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + rr(0.05, 0.16).toFixed(3) + ')';
      g.fillRect(0, rnd() * h, w, rr(2, 8));
    }
  }, { post: false, grain: false, linear: true, aniso: 4 });

  /* ================================================================
     БОЛЬШОЙ БАННЕР В ВЕСТИБЮЛЕ
     ================================================================ */
  TEX.banner = mk(512, 160, function (g, w, h) {
    g.fillStyle = '#14150f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1d15'; g.fillRect(4, 4, w - 8, h - 8);
    g.strokeStyle = '#6f6236'; g.lineWidth = 2; g.strokeRect(7, 7, w - 14, h - 14);
    // лямбда слева
    lambda(g, 78, 82, 46, '#c8a24a', true);
    g.fillStyle = '#6f6236'; g.fillRect(142, 34, 2, h - 68);
    drawText(g, 'BLACK MESA', 322, 62, 34, '#d9cf9f', 5);
    drawText(g, 'RESEARCH FACILITY · ARCHIVE', 322, 98, 13, '#9d9270', 2);
    drawText(g, 'SECTOR C MUSEUM', 322, 120, 11, '#6f7a6a', 3);
    specks(g, w, h, 700, '10,11,8', 0.22, 2);
    scuffs(g, w, h, 30, '10,11,8', 0.3);
  }, { levels: 9, grainAmt: 6 });

  /* ================================================================
     НАСТЕННЫЕ ТАБЛИЧКИ ЗАЛОВ
     ================================================================ */
  // Шильда зала: одна строка капсом, по центру плиты. Кириллицы нет —
  // в служебной части Black Mesa подписи на английском.
  function zonePlate(en, accent) {
    return mk(512, 144, function (g, w, h) {
      g.fillStyle = '#20231c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a2d24'; g.fillRect(6, 6, w - 12, h - 12);
      g.strokeStyle = accent; g.lineWidth = 2; g.strokeRect(11, 11, w - 22, h - 22);
      drawText(g, en, w / 2, 73, 38, accent, 4);
      specks(g, w, h, 1040, '12,13,10', 0.25, 2);
    }, { levels: 8, linear: true, aniso: 8 });
  }
  // Все шильды залов — один в один: та же рамка, тот же размер букв, тот же
  // золотистый акцент (как у латуни и баннера в вестибюле). Отличается только
  // название зала, к которому ведёт дверь.
  const ZONE_ACCENT = '#c8a24a';
  TEX.zoneEntry = zonePlate('ENTRANCE HALL', ZONE_ACCENT);
  TEX.zoneGallery = zonePlate('CRYSTAL GALLERY', ZONE_ACCENT);
  TEX.zoneBio = zonePlate('XENOBIOLOGY', ZONE_ACCENT);
  TEX.zoneRes = zonePlate('RESONANCE CHAMBER', ZONE_ACCENT);
  TEX.zoneHeroes = zonePlate('HALL OF HEROES', ZONE_ACCENT);
  TEX.zoneSoon = zonePlate('COMING SOON', ZONE_ACCENT);

  /* Шильда с адресом музея — та же плита, что у табличек залов, только
     длинная: адрес в одну строку капсом с разрядкой, под ним подпись. */
  TEX.addressPlate = mk(1280, 232, function (g, w, h) {
    g.fillStyle = '#14150f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#20231c'; g.fillRect(5, 5, w - 10, h - 10);
    g.strokeStyle = '#6f6236'; g.lineWidth = 2; g.strokeRect(9, 9, w - 18, h - 18);
    drawText(g, 'KENOIDK13@GMAIL.COM', w / 2, 96, 84, '#d9cf9f', 13);
    g.fillStyle = 'rgba(200,162,74,0.34)';
    g.fillRect(170, 142, w - 340, 1);
    drawText(g, 'CORRESPONDENCE · BLACK MESA MUSEUM', w / 2, 174, 22, '#9d9270', 8);
    specks(g, w, h, 900, '10,11,8', 0.22, 2);
    scuffs(g, w, h, 26, '10,11,8', 0.26);
  }, { levels: 9, grainAmt: 5, linear: true, aniso: 8 });

  /* ================================================================
     КАРТИНЫ
     ================================================================ */

  /* 1. Испытательная камера C-33 */
  TEX.paintTest = mk(192, 144, function (g, w, h) {
    // стены и глубина
    g.fillStyle = '#0a1113'; g.fillRect(0, 0, w, h);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0d1a1e'); sky.addColorStop(0.6, '#0a1213'); sky.addColorStop(1, '#070a0b');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // ферменная конструкция
    g.strokeStyle = 'rgba(70,92,92,0.5)'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 26); g.lineTo(w, 26);
    g.moveTo(0, 66); g.lineTo(w, 66);
    g.stroke();
    for (let x = 8; x < w; x += 24) {
      g.strokeStyle = 'rgba(56,74,74,0.35)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 26); g.stroke();
    }
    // круглый пол камеры
    g.fillStyle = '#1a2220'; g.beginPath(); g.ellipse(96, 112, 64, 22, 0, 0, 6.28); g.fill();
    g.strokeStyle = 'rgba(120,140,130,0.35)'; g.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      g.beginPath(); g.ellipse(96, 112, 64 * i / 4, 22 * i / 4, 0, 0, 6.28); g.stroke();
    }
    // платформа
    g.fillStyle = '#2b3532'; g.fillRect(78, 96, 36, 12);
    g.fillStyle = '#3a4742'; g.fillRect(78, 94, 36, 3);
    // луч
    const beam = g.createLinearGradient(0, 8, 0, 104);
    beam.addColorStop(0, 'rgba(160,255,190,0.95)');
    beam.addColorStop(0.45, 'rgba(120,255,160,0.35)');
    beam.addColorStop(1, 'rgba(80,220,120,0.02)');
    g.fillStyle = beam;
    g.beginPath(); g.moveTo(86, 8); g.lineTo(106, 8); g.lineTo(112, 104); g.lineTo(80, 104); g.closePath(); g.fill();
    blob(g, 96, 104, 34, '150,255,180', 0.55);
    blob(g, 96, 44, 26, '150,255,190', 0.25);
    // устройство сверху
    g.fillStyle = '#28322f'; g.fillRect(80, 0, 32, 12);
    g.fillStyle = '#4d5a54'; g.fillRect(84, 10, 24, 3);
    // фигуры
    function person(x, y, coat, hgt) {
      g.fillStyle = coat;
      g.fillRect(x - 3, y - hgt, 6, hgt);
      g.fillRect(x - 4, y - hgt * 0.8, 8, hgt * 0.4);
      g.fillStyle = '#c9b28e'; g.fillRect(x - 2, y - hgt - 4, 4, 4);
      g.fillStyle = '#1a1a1a'; g.fillRect(x - 2, y - 1, 2, 2); g.fillRect(x + 1, y - 1, 2, 2);
    }
    person(58, 104, '#b45c22', 16);   // HEV
    person(134, 106, '#d8d4c4', 15);  // халат
    // красные лампы
    blob(g, 22, 58, 12, '240,70,40', 0.5); blob(g, 170, 58, 12, '240,70,40', 0.5);
    g.fillStyle = '#ef5530'; g.fillRect(21, 57, 2, 2); g.fillRect(169, 57, 2, 2);
    specks(g, w, h, 260, '120,200,150', 0.10, 1);
    scuffs(g, w, h, 20, '0,0,0', 0.4);
  }, { levels: 9, grainAmt: 8 });

  /* 2. Небо Ксена */
  TEX.paintXen = mk(192, 144, function (g, w, h) {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1c1030');
    sky.addColorStop(0.42, '#4a1c3c');
    sky.addColorStop(0.72, '#a8442a');
    sky.addColorStop(1, '#2a1414');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    // звёзды
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(240,220,190,' + rr(0.1, 0.7).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, 60), 1, 1);
    }
    // планета
    g.fillStyle = '#3a2030'; g.beginPath(); g.arc(146, 26, 14, 0, 6.28); g.fill();
    g.fillStyle = 'rgba(220,140,90,0.30)'; g.beginPath(); g.arc(149, 22, 12, 0, 6.28); g.fill();
    // парящие острова
    function island(cx, cy, rx, ry, col) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(cx - rx, cy);
      g.quadraticCurveTo(cx, cy - ry * 2.0, cx + rx, cy);
      g.quadraticCurveTo(cx + rx * 0.5, cy + ry * 1.4, cx, cy + ry * 2.0);
      g.quadraticCurveTo(cx - rx * 0.5, cy + ry * 1.4, cx - rx, cy);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(230,140,80,0.25)';
      g.fillRect(cx - rx * 0.8, cy - 2, rx * 1.6, 2);
    }
    island(52, 76, 30, 8, '#241424');
    island(130, 92, 38, 10, '#2c1826');
    island(24, 110, 22, 6, '#20111f');
    // шпили на нижнем острове
    g.fillStyle = '#180d18';
    g.beginPath(); g.moveTo(112, 92); g.lineTo(120, 58); g.lineTo(126, 92); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(138, 92); g.lineTo(144, 70); g.lineTo(150, 92); g.closePath(); g.fill();
    // туман у горизонта
    const fog = g.createLinearGradient(0, 96, 0, 144);
    fog.addColorStop(0, 'rgba(120,60,40,0.0)');
    fog.addColorStop(1, 'rgba(70,30,30,0.75)');
    g.fillStyle = fog; g.fillRect(0, 96, w, 48);
    // ветви-щупальца на переднем плане
    g.strokeStyle = '#0e0810'; g.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      const x0 = rr(0, w);
      g.beginPath(); g.moveTo(x0, h);
      g.bezierCurveTo(x0 + rr(-20, 20), h - 30, x0 + rr(-30, 30), h - 52, x0 + rr(-18, 18), h - 70);
      g.stroke();
    }
    specks(g, w, h, 200, '255,190,140', 0.10, 1);
  }, { levels: 10, grainAmt: 10 });

  /* 3. Резонансный каскад */
  TEX.paintCascade = mk(192, 144, function (g, w, h) {
    g.fillStyle = '#04070a'; g.fillRect(0, 0, w, h);
    // расходящиеся трещины
    g.strokeStyle = 'rgba(140,230,255,0.65)'; g.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const a = rr(0, 6.28), len = rr(30, 100);
      let x = 96, y = 62;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += Math.cos(a + rr(-0.5, 0.5)) * len / 4;
        y += Math.sin(a + rr(-0.5, 0.5)) * len / 4;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // ядро
    blob(g, 96, 62, 54, '120,240,255', 0.30);
    blob(g, 96, 62, 30, '200,255,255', 0.55);
    blob(g, 96, 62, 13, '255,255,255', 0.95);
    // осколки
    for (let i = 0; i < 16; i++) {
      const a = rr(0, 6.28), d = rr(18, 78);
      const x = 96 + Math.cos(a) * d, y = 62 + Math.sin(a) * d;
      g.save(); g.translate(x, y); g.rotate(rr(0, 6.28));
      g.fillStyle = 'rgba(180,240,255,' + rr(0.2, 0.7).toFixed(2) + ')';
      g.fillRect(-2, -1, rr(3, 7), rr(2, 4));
      g.restore();
    }
    // силуэт человека внизу
    g.fillStyle = '#080a0c';
    g.fillRect(86, 120, 6, 14);
    g.fillRect(84, 132, 10, 4);
    g.fillRect(90, 126, 6, 3);
    // зелёная кайма
    g.strokeStyle = 'rgba(90,220,140,0.18)'; g.lineWidth = 2;
    g.strokeRect(3, 3, w - 6, h - 6);
    specks(g, w, h, 180, '150,240,255', 0.12, 1);
  }, { levels: 10, grainAmt: 10 });

  /* 4. Образец 07 — хедкраб (ботаническая таблица) */
  TEX.paintSpecimen = mk(192, 144, function (g, w, h) {
    g.fillStyle = '#131a18'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#18211e'; g.fillRect(10, 10, w - 20, h - 20);
    // сетка
    g.strokeStyle = 'rgba(120,160,140,0.14)'; g.lineWidth = 1;
    for (let x = 10; x <= w - 10; x += 12) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, h - 10); g.stroke(); }
    for (let y = 10; y <= h - 10; y += 12) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
    // подпись сверху
    drawText(g, 'SPECIMEN 07 · XEN', w / 2, 24, 9, '#8fb79a', 2);
    // тело
    g.fillStyle = '#cdbfa2';
    g.beginPath(); g.ellipse(96, 78, 26, 20, 0, 0, 6.28); g.fill();
    g.fillStyle = '#b8a889';
    g.beginPath(); g.ellipse(96, 84, 20, 13, 0, 0, 6.28); g.fill();
    // рот
    g.fillStyle = '#3a2418'; g.beginPath(); g.ellipse(96, 96, 9, 4, 0, 0, 6.28); g.fill();
    g.fillStyle = '#7a5a40';
    for (let i = -2; i <= 2; i++) g.fillRect(96 + i * 3, 93, 1, 4);
    // лапы
    g.strokeStyle = '#b0a084'; g.lineWidth = 3;
    function leg(x, y, x2, y2, x3, y3) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.lineTo(x3, y3); g.stroke();
    }
    leg(78, 70, 54, 56, 40, 60);
    leg(114, 70, 138, 56, 152, 60);
    leg(78, 84, 52, 90, 36, 102);
    leg(114, 84, 140, 90, 156, 102);
    // тени под лапами
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(34, 104, 18, 2); g.fillRect(140, 104, 18, 2);
    // выноски
    g.strokeStyle = 'rgba(150,190,160,0.5)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(122, 78); g.lineTo(146, 68); g.lineTo(160, 68); g.stroke();
    g.beginPath(); g.moveTo(70, 96); g.lineTo(46, 110); g.lineTo(34, 110); g.stroke();
    drawText(g, 'ABDOMEN', 158, 64, 6, '#8fb79a', 1);
    drawText(g, 'CLAW', 30, 114, 6, '#8fb79a', 1);
    // штамп
    g.strokeStyle = 'rgba(200,90,60,0.65)'; g.lineWidth = 2;
    g.beginPath(); g.arc(156, 120, 14, 0, 6.28); g.stroke();
    drawText(g, 'XEN', 156, 120, 6, 'rgba(210,100,70,0.8)', 1);
    scuffs(g, w, h, 16, '0,0,0', 0.3);
  }, { levels: 8, grainAmt: 7 });

  /* 5. Антимасс-спектрометр — чертёж */
  TEX.paintBlueprint = mk(192, 144, function (g, w, h) {
    g.fillStyle = '#0b1720'; g.fillRect(0, 0, w, h);
    // сетка
    g.strokeStyle = 'rgba(80,180,200,0.12)'; g.lineWidth = 1;
    for (let x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = 'rgba(140,225,240,0.8)'; g.lineWidth = 1;
    // кольца ускорителя
    for (let i = 1; i <= 3; i++) g.strokeRect(52 - i * 12, 88 - i * 8, 88 + i * 24, 26 + i * 16);
    // центральная труба
    g.strokeRect(82, 36, 28, 74);
    g.beginPath(); g.moveTo(96, 36); g.lineTo(96, 20); g.stroke();
    g.beginPath(); g.moveTo(88, 20); g.lineTo(104, 20); g.stroke();
    // катушки
    for (let i = 0; i < 4; i++) g.strokeRect(84, 42 + i * 16, 24, 8);
    // лучи
    g.strokeStyle = 'rgba(140,225,240,0.35)';
    g.beginPath(); g.moveTo(96, 36); g.lineTo(50, 10); g.moveTo(96, 36); g.lineTo(144, 12); g.stroke();
    // размерные линии
    g.strokeStyle = 'rgba(200,160,90,0.8)';
    g.beginPath(); g.moveTo(20, 128); g.lineTo(20, 136); g.moveTo(172, 128); g.lineTo(172, 136);
    g.moveTo(20, 132); g.lineTo(172, 132); g.stroke();
    drawText(g, 'λ = 4.2 M', 96, 138, 6, 'rgba(200,160,90,0.9)', 1);
    drawText(g, 'ANTIMASS SPECTROMETER', w / 2, 10, 8, '#9fdbe8', 2);
    drawText(g, 'REV 03 · C-33', 150, 26, 5, 'rgba(159,219,232,0.7)', 1);
    // штамп «утв.»
    g.strokeStyle = 'rgba(140,200,160,0.5)'; g.strokeRect(12, 112, 34, 14);
    drawText(g, 'APPROVED', 29, 119, 5, 'rgba(160,210,170,0.8)', 1);
    specks(g, w, h, 200, '120,200,220', 0.08, 1);
  }, { levels: 10, grainAmt: 6 });

  /* 6. Плакат с лямбдой */
  TEX.paintLambda = mk(192, 144, function (g, w, h) {
    g.fillStyle = '#16140f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) blob(g, rr(0, w), rr(0, h), rr(10, 60), i % 3 ? '30,28,20' : '8,8,6', rr(0.1, 0.3));
    lambda(g, 96, 66, 42, '#d08a30', true);
    drawText(g, 'BLACK MESA', 96, 112, 13, '#c8a24a', 3);
    drawText(g, 'RESEARCH FACILITY', 96, 128, 7, '#7f7a62', 2);
    g.strokeStyle = 'rgba(200,162,74,0.35)'; g.lineWidth = 1;
    g.strokeRect(10, 10, w - 20, h - 20);
    scuffs(g, w, h, 34, '0,0,0', 0.5);
    specks(g, w, h, 300, '220,190,120', 0.10, 1);
  }, { levels: 8, grainAmt: 8 });

  /* 7. Портрет неизвестного научного сотрудника */
  TEX.paintPortrait = mk(192, 144, function (g, w, h) {
    // фон с овальной виньеткой
    g.fillStyle = '#2a2118'; g.fillRect(0, 0, w, h);
    const bg = g.createRadialGradient(96, 60, 8, 96, 74, 110);
    bg.addColorStop(0, '#5a4a30');
    bg.addColorStop(0.7, '#302518');
    bg.addColorStop(1, '#171109');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // плечи/халат
    g.fillStyle = '#c9c3b0';
    g.beginPath(); g.moveTo(52, 144); g.quadraticCurveTo(60, 96, 96, 92);
    g.quadraticCurveTo(132, 96, 140, 144); g.closePath(); g.fill();
    g.fillStyle = '#a9a390';
    g.fillRect(90, 104, 12, 40);
    g.fillStyle = '#3d4a66'; g.fillRect(92, 104, 8, 9);
    // голова
    g.fillStyle = '#c39a72';
    g.beginPath(); g.ellipse(96, 62, 20, 25, 0, 0, 6.28); g.fill();
    g.fillStyle = '#b08a64';
    g.beginPath(); g.ellipse(96, 74, 16, 12, 0, 0, 6.28); g.fill();
    // волосы
    g.fillStyle = '#5a4a3a';
    g.beginPath(); g.ellipse(96, 42, 21, 12, 0, 0, 6.28); g.fill();
    // очки с бликом
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 1;
    g.strokeRect(69, 56, 12, 7); g.strokeRect(85, 56, 12, 7);
    g.beginPath(); g.moveTo(81, 59); g.lineTo(85, 59); g.stroke();
    g.fillStyle = 'rgba(210,235,245,0.55)'; g.fillRect(86, 57, 3, 2); g.fillRect(70, 57, 3, 2);
    // тени лица
    g.fillStyle = 'rgba(60,40,24,0.25)'; g.fillRect(88, 70, 16, 2);
    // рама-овал
    g.strokeStyle = 'rgba(120,90,50,0.8)'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(96, 74, 60, 62, 0, 0, 6.28); g.stroke();
    // табличка
    g.fillStyle = '#8a743e'; g.fillRect(52, 132, 88, 8);
    drawText(g, 'DR. — · SECTOR C', 96, 136, 5, '#241c0c', 1);
    specks(g, w, h, 240, '200,180,140', 0.08, 1);
    scuffs(g, w, h, 18, '0,0,0', 0.35);
  }, { levels: 9, grainAmt: 8 });

  /* мягкая «ванна» света для полотен: ярче сверху, плавно гаснет книзу
     и к краям — чтобы подсветка картины не читалась резким пятном */
  TEX.wash = mk(64, 64, function (g, w, h) {
    const im = g.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) {
      const fy = 1 - y / (h - 1);
      const top = Math.pow(fy, 1.25);
      const bottomFade = Math.min(1, fy / 0.18);
      for (let x = 0; x < w; x++) {
        const fx = 1 - Math.abs((x / (w - 1)) * 2 - 1);
        const side = Math.pow(Math.min(1, fx * 2.1), 1.5);
        const v = top * bottomFade * side;
        const i = (y * w + x) * 4;
        d[i] = 255; d[i + 1] = 250; d[i + 2] = 235;
        d[i + 3] = Math.round(v * 255);
      }
    }
    g.putImageData(im, 0, 0);
  }, { post: false });

  /* ---------- портреты героев Black Mesa ---------- */
  /* Реальные портреты персонажей с Combine OverWiki, заранее приведённые
     к палитре музея скриптом tools/make_portraits.py. Вшиты в portraits.js
     как data-URL: внешних запросов нет, страница работает и по file://. */
  const HERO_TEX = {
    portraitGordon: 'Gordon', portraitAlyx: 'Alyx', portraitEli: 'Eli',
    portraitKleiner: 'Kleiner', portraitBarney: 'Barney', portraitGman: 'Gman',
    portraitShephard: 'Shephard', portraitMossman: 'Mossman'
  };
  Object.keys(HERO_TEX).forEach(function (texName) {
    const key = HERO_TEX[texName];
    const src = (window.HERO_IMG || {})[key];
    if (!src) return;
    const t = new THREE.TextureLoader().load(src);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 1;
    TEX[texName] = t;
  });

  /* ---------- полотна Галереи I ---------- */
  /* Настоящие произведения искусства из общественного достояния
     (У. Тёрнер, Дж. Мартин, Дж. Райт, Э. Геккель, Леонардо, Я. Вермер,
     Ю. Сустерманс), скачанные с Wikimedia Commons и приведённые к палитре
     музея скриптом tools/make_gallery_art.py. Тоже data-URL. */
  Object.keys(window.GALLERY_ART || {}).forEach(function (texName) {
    const src = window.GALLERY_ART[texName];
    if (!src) return;
    const t = new THREE.TextureLoader().load(src);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 1;
    TEX[texName] = t;
  });

  /* ================================================================
     МЕЛОЧИ
     ================================================================ */
  /* музейная табличка с настоящим названием экспоната (читается вблизи).
     Ширина полотна подбирается под надпись, поэтому у всех табличек
     галереи поля до оклада одинаковые, а длинные имена не липнут к краю. */
  const LABEL_PAD = 60;   // поле от внутреннего края оклада до текста, px
  TEX.labelWidth = function (title, code) {
    const g = document.createElement('canvas').getContext('2d');
    const tw = textWidth(g, String(title).toUpperCase(), 34, 2.2);
    const cw = code ? textWidth(g, String(code), 20, 3.2) : 0;
    return Math.max(280, Math.round(Math.max(tw, cw) + LABEL_PAD * 2));
  };
  TEX.label = function (title, code, widthPx) {
    const wpx = Math.max(200, Math.round(widthPx || 480));
    return mk(wpx, 160, function (g, w, h) {
      // тёмная пластина в тонком латунном окладе
      g.fillStyle = '#0b0b0e'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#b99a52'; g.fillRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#141419'; g.fillRect(10, 10, w - 20, h - 20);
      g.fillStyle = 'rgba(185,154,82,0.22)'; g.fillRect(10, 10, w - 20, 2);
      // сколы и потёртости оклада
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(18, h - 18, 44, 4); g.fillRect(w - 68, 16, 28, 4);
      drawText(g, String(title).toUpperCase(), w / 2, 66, 34, '#e4dcc2', 2.2, LABEL_PAD);
      if (code) drawText(g, code, w / 2, 114, 20, '#a2925f', 3.2, LABEL_PAD);
      // винтики по углам
      g.fillStyle = '#8c7434';
      [[22, 22], [w - 23, 22], [22, h - 23], [w - 23, h - 23]].forEach(function (p) {
        g.fillRect(p[0] - 2, p[1] - 2, 6, 6);
      });
      specks(g, w, h, 104, '220,210,180', 0.10, 2);
    }, { levels: 10, grainAmt: 3, linear: true, aniso: 8 });
  };

  /* лист с объявлением (мелкий текст для настроения) */
  TEX.notice = mk(64, 88, function (g, w, h) {
    g.fillStyle = '#d8d0b4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2a26';
    g.fillRect(6, 8, 40, 2);
    for (let i = 0; i < 14; i++) {
      g.fillStyle = 'rgba(50,50,44,' + rr(0.35, 0.7).toFixed(2) + ')';
      g.fillRect(6, 16 + i * 4, rr(20, 50), 1);
    }
    g.fillStyle = 'rgba(150,60,40,0.6)'; g.fillRect(44, 66, 12, 12);
    scuffs(g, w, h, 10, '80,70,50', 0.2);
  }, { levels: 6, grainAmt: 5 });
})();
