/* ------------------------------------------------------------------
   textures.js — все текстуры рисуются кодом (ни одного внешнего файла)
   Стиль: 1998, 128x128, низкая палитра, грязь и потёки.
   ------------------------------------------------------------------ */
(function () {
  'use strict';
  const TEX = (window.TEX = {});

  let _s = 987654321 >>> 0;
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
      g.lineWidth = rnd() < 0.75 ? 1 : 2;
      const x = rnd() * w, y = rnd() * h, l = rr(4, 26), an = rr(0, 6.28);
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
  function mk(w, h, draw, opts) {
    opts = opts || {};
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    if (opts.post !== false) posterize(g, w, h, opts.levels || 7);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    // анизотропия: пол под острым углом не смазывается в полосу
    t.anisotropy = 4;
    return t;
  }
  /* Таблички: Inter Bold (тот же, что в UI). */
  const UI_FONT = '"Inter", "Trebuchet MS", "Segoe UI", Tahoma, Verdana, sans-serif';
  function textWidth(g, txt, size, spacing) {
    g.font = '700 ' + size + 'px ' + UI_FONT;
    let total = 0;
    for (const ch of txt) total += g.measureText(ch).width + spacing;
    return total - spacing;
  }
  function drawText(g, txt, cx, y, size, color, spacing) {
    const maxW = g.canvas.width - 10;
    let sz = size;
    while (sz > 5 && textWidth(g, txt, sz, spacing) > maxW) sz -= 0.5;
    g.font = '700 ' + sz + 'px ' + UI_FONT;
    g.textBaseline = 'middle';
    const total = textWidth(g, txt, sz, spacing);
    let x = cx - total / 2;
    g.fillStyle = color;
    for (const ch of txt) { g.fillText(ch, x, y); x += g.measureText(ch).width + spacing; }
  }

  /* ---------------- бетон (верх стен / коридор) ---------------- */
  TEX.wall = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#4b4c41'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) blob(g, rr(0, w), rr(0, h), rr(8, 44), i % 3 ? '96,98,84' : '36,38,32', rr(0.05, 0.2));
    // швы панелей
    g.strokeStyle = 'rgba(26,28,22,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 64.5); g.lineTo(w, 64.5); g.moveTo(64.5, 0); g.lineTo(64.5, h); g.stroke();
    g.strokeStyle = 'rgba(160,162,142,0.16)';
    g.beginPath(); g.moveTo(0, 63.5); g.lineTo(w, 63.5); g.stroke();
    // трещина
    g.strokeStyle = 'rgba(22,24,19,0.65)'; g.lineWidth = 1;
    let x = rr(24, 60), y = 8;
    g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < 7; i++) { x += rr(-7, 11); y += rr(8, 17); g.lineTo(x, y); }
    g.stroke();
    specks(g, w, h, 900, '18,20,16', 0.35, 2);
    specks(g, w, h, 500, '198,198,176', 0.12, 1);
    scuffs(g, w, h, 26, '24,26,20', 0.28);
    // вертикальные подтёки: грязь стекает по панелям, а не размазана пятнами
    for (let i = 0; i < 16; i++) {
      const x = rr(0, w), y0 = rr(0, h * 0.7), len = rr(10, 46);
      const st = g.createLinearGradient(x, y0, x, y0 + len);
      st.addColorStop(0, 'rgba(18,20,15,' + rr(0.10, 0.24).toFixed(3) + ')');
      st.addColorStop(1, 'rgba(18,20,15,0)');
      g.fillStyle = st; g.fillRect(x, y0, rr(1, 3), len);
    }
  });

  /* ---------------- панель-вагонка (низ стен) ---------------- */
  TEX.lower = mk(128, 64, function (g, w, h) {
    g.fillStyle = '#5f5a41'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) blob(g, rr(0, w), rr(0, h), rr(6, 30), '124,116,84', rr(0.07, 0.22));
    for (let i = 0; i < 18; i++) blob(g, rr(0, w), rr(0, h), rr(6, 26), '42,40,28', rr(0.06, 0.16));
    // вертикальные швы и фаска
    for (let x = 0; x <= w; x += 32) {
      g.fillStyle = 'rgba(30,30,22,0.6)'; g.fillRect(x, 0, 1, h);
      g.fillStyle = 'rgba(170,164,124,0.18)'; g.fillRect(x + 1, 0, 1, h);
    }
    // верхняя кромка
    g.fillStyle = 'rgba(24,24,18,0.5)'; g.fillRect(0, 0, w, 2);
    g.fillStyle = 'rgba(186,180,140,0.14)'; g.fillRect(0, 2, w, 1);
    // грязь снизу
    const gr = g.createLinearGradient(0, h * 0.45, 0, h);
    gr.addColorStop(0, 'rgba(20,20,14,0)');
    gr.addColorStop(1, 'rgba(16,16,12,0.6)');
    g.fillStyle = gr; g.fillRect(0, h * 0.45, w, h * 0.55);
    specks(g, w, h, 500, '20,20,14', 0.3, 2);
    scuffs(g, w, h, 22, '16,16,12', 0.3);
  });

  /* ---------------- пол ---------------- */
  TEX.floor = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#45463c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) {
      const x = (i % 2) * 64, y = Math.floor(i / 2) * 64;
      g.fillStyle = 'rgba(' + (i % 2 ? '92,94,82' : '80,82,72') + ',' + rr(0.1, 0.4) + ')';
      g.fillRect(x, y, 64, 64);
    }
    g.strokeStyle = 'rgba(22,23,18,0.75)'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(0, 65); g.lineTo(w, 65);
    g.moveTo(1, 0); g.lineTo(1, h); g.moveTo(65, 0); g.lineTo(65, h); g.stroke();
    g.strokeStyle = 'rgba(150,152,132,0.1)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 3); g.lineTo(w, 3); g.moveTo(3, 0); g.lineTo(3, h); g.stroke();
    // пятна масла / воды
    for (let i = 0; i < 14; i++) blob(g, rr(0, w), rr(0, h), rr(10, 50), '26,27,22', rr(0.1, 0.3));
    for (let i = 0; i < 6; i++) blob(g, rr(0, w), rr(0, h), rr(6, 20), '14,16,14', rr(0.15, 0.4));
    specks(g, w, h, 1200, '16,17,13', 0.35, 2);
    scuffs(g, w, h, 40, '20,21,17', 0.3);
    scuffs(g, w, h, 30, '150,148,126', 0.10);   // потёртости на проходах
  });

  /* ---------------- потолок (плитка) ---------------- */
  TEX.ceil = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#585a4e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) blob(g, rr(0, w), rr(0, h), rr(10, 40), '110,112,96', rr(0.05, 0.16));
    g.strokeStyle = 'rgba(28,30,24,0.7)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 64); g.lineTo(w, 64); g.moveTo(64, 0); g.lineTo(64, h); g.stroke();
    g.strokeStyle = 'rgba(158,160,140,0.12)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 66); g.lineTo(w, 66); g.stroke();
    specks(g, w, h, 700, '30,32,26', 0.25, 3);
    // подтёк
    for (let i = 0; i < 3; i++) {
      const x = rr(0, w);
      const gr = g.createLinearGradient(x, 0, x + rr(6, 20), rr(20, 90));
      gr.addColorStop(0, 'rgba(30,28,18,0.4)'); gr.addColorStop(1, 'rgba(30,28,18,0)');
      g.fillStyle = gr; g.fillRect(x, 0, 18, h);
    }
  });

  /* ---------------- лампа (эмиссив) ---------------- */
  TEX.light = mk(64, 32, function (g, w, h) {
    g.fillStyle = '#2b2c24'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fdf6d8'; g.fillRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#e8dfb2';
    for (let i = 0; i < 4; i++) g.fillRect(5 + i * 14, 5, 10, h - 10);
    g.fillStyle = 'rgba(255,255,240,0.85)';
    for (let i = 0; i < 4; i++) g.fillRect(6 + i * 14, 6, 8, 3);
  }, { post: false });

  /* ---------------- металл ---------------- */
  TEX.metal = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#4d534a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '108,114,104' : '40,44,38') + ',' + rr(0.04, 0.12) + ')';
      g.fillRect(0, rr(0, h), w, rr(1, 3));
    }
    g.fillStyle = 'rgba(24,27,22,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
    // заклёпки
    for (let x = 5; x < w; x += 12) {
      for (const y of [7, h - 7]) {
        g.fillStyle = 'rgba(140,146,132,0.5)'; g.fillRect(x, y, 2, 2);
        g.fillStyle = 'rgba(20,22,18,0.6)'; g.fillRect(x, y + 2, 2, 1);
      }
    }
    specks(g, w, h, 300, '20,22,18', 0.3, 2);
    scuffs(g, w, h, 14, '26,29,24', 0.35);
  });

  TEX.metalDark = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#33372f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '78,84,74' : '28,31,26') + ',' + rr(0.05, 0.14) + ')';
      g.fillRect(0, rr(0, h), w, rr(1, 4));
    }
    g.strokeStyle = 'rgba(16,18,14,0.7)'; g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, w - 1, h - 1);
    specks(g, w, h, 400, '16,18,14', 0.3, 2);
  });

  /* ---------------- дверь (комнатная, уезжает вверх) ---------------- */
  TEX.door = mk(64, 128, function (g, w, h) {
    g.fillStyle = '#5d6656'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      g.fillStyle = 'rgba(24,28,22,0.45)'; g.fillRect(x, 0, 1, h);
      g.fillStyle = 'rgba(150,158,138,0.16)'; g.fillRect(x + 1, 0, 1, h);
    }
    // окно с матовым стеклом
    g.fillStyle = '#1b1e1a'; g.fillRect(12, 26, w - 24, 46);
    g.fillStyle = '#c3d2c4'; g.fillRect(14, 28, w - 28, 42);
    g.fillStyle = '#a6bda9'; g.fillRect(14, 28, w - 28, 10);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(16, 30, w - 32, 4);
    g.fillStyle = 'rgba(20,26,22,0.85)'; g.fillRect(31, 28, 2, 42);
    g.fillStyle = 'rgba(20,26,22,0.5)'; g.fillRect(14, 48, w - 28, 1);
    // табличка
    g.fillStyle = '#2a2f27'; g.fillRect(18, 82, 28, 9);
    g.fillStyle = '#c9c3a0'; g.font = 'bold 7px ' + UI_FONT; g.textBaseline = 'top';
    g.fillText('C-18', 22, 83);
    // нижняя полоса опасности
    g.fillStyle = '#1e201a'; g.fillRect(0, h - 18, w, 18);
    for (let x = -18; x < w + 18; x += 18) {
      g.fillStyle = '#c4a43e';
      g.beginPath(); g.moveTo(x, h); g.lineTo(x + 9, h - 18); g.lineTo(x + 18, h - 18); g.lineTo(x + 9, h); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(20,22,18,0.35)'; g.fillRect(0, h - 19, w, 2);
    specks(g, w, h, 400, '18,20,16', 0.3, 2);
    scuffs(g, w, h, 18, '18,20,16', 0.35);
  });

  /* ---------------- тяжёлая дверь (конец коридора) ---------------- */
  TEX.heavyDoor = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#4a5048'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = 'rgba(22,26,20,0.5)'; g.fillRect(x, 0, 2, h);
      g.fillStyle = 'rgba(130,138,120,0.14)'; g.fillRect(x + 2, 0, 2, h);
    }
    g.fillStyle = '#2a2e27'; g.fillRect(6, 8, w - 12, 40);
    g.fillStyle = '#3c4440'; g.fillRect(9, 11, w - 18, 34);
    g.fillStyle = 'rgba(120,150,130,0.1)'; g.fillRect(10, 12, w - 20, 8);
    // табличка
    g.fillStyle = '#c9c3a0'; g.fillRect(38, 20, 52, 10);
    g.fillStyle = '#2a2a22';
    g.font = 'bold 8px ' + UI_FONT; g.textBaseline = 'middle';
    g.fillText('C - 17', 46, 25);
    // траверса и болты
    g.fillStyle = '#3a4038'; g.fillRect(0, 56, w, 12);
    for (let x = 8; x < w; x += 14) { g.fillStyle = '#767c6e'; g.fillRect(x, 59, 3, 3); }
    specks(g, w, h, 700, '18,20,16', 0.3, 2);
    scuffs(g, w, h, 24, '16,18,14', 0.35);
    for (let i = 0; i < 8; i++) blob(g, rr(0, w), rr(0, h), rr(8, 30), '58,36,22', rr(0.05, 0.16));
  });

  /* ---------------- ящик ---------------- */
  TEX.crate = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#6a4c2f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = 'rgba(' + (y % 32 ? '120,88,54' : '86,62,38') + ',0.75)';
      g.fillRect(0, y + 1, w, 14);
      g.fillStyle = 'rgba(38,26,16,0.6)'; g.fillRect(0, y, w, 1);
      g.fillStyle = 'rgba(160,124,78,0.2)'; g.fillRect(0, y + 1, w, 1);
    }
    // металлические уголки
    g.fillStyle = '#4a4a42';
    g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
    g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
    g.fillStyle = 'rgba(130,130,116,0.4)';
    for (let y = 6; y < h; y += 10) { g.fillRect(1, y, 2, 2); g.fillRect(w - 3, y, 2, 2); }
    // трафарет
    g.strokeStyle = 'rgba(210,205,180,0.5)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(30, 34); g.lineTo(38, 22); g.lineTo(46, 34); g.moveTo(38, 22); g.lineTo(38, 44); g.stroke();
    specks(g, w, h, 300, '30,20,12', 0.3, 2);
  });

  /* ---------------- труба ---------------- */
  TEX.pipe = mk(32, 64, function (g, w, h) {
    g.fillStyle = '#5a5c50'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x++) {
      const v = 0.5 + 0.5 * Math.cos((x / w) * Math.PI * 2);
      g.fillStyle = 'rgba(' + Math.round(30 + v * 110) + ',' + Math.round(32 + v * 108) + ',' + Math.round(26 + v * 92) + ',0.55)';
      g.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 10; i++) blob(g, rr(0, w), rr(0, h), rr(4, 14), '96,58,32', rr(0.1, 0.35));
    for (let y = 0; y < h; y += 21) { g.fillStyle = 'rgba(20,22,18,0.55)'; g.fillRect(0, y, w, 3); }
    specks(g, w, h, 200, '24,26,20', 0.3, 2);
  });

  /* ---------------- бочка ---------------- */
  TEX.barrel = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#5c4432'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) blob(g, rr(0, w), rr(0, h), rr(4, 18), i % 2 ? '122,72,40' : '40,30,22', rr(0.08, 0.3));
    g.fillStyle = 'rgba(26,22,18,0.7)'; g.fillRect(0, 10, w, 4); g.fillRect(0, h - 14, w, 4);
    g.fillStyle = 'rgba(150,120,90,0.25)'; g.fillRect(0, 11, w, 1); g.fillRect(0, h - 13, w, 1);
    g.fillStyle = 'rgba(200,180,60,0.55)'; g.fillRect(0, 26, w, 8);
    g.fillStyle = '#2a2a22'; g.font = 'bold 7px ' + UI_FONT; g.fillText('FLAMMABLE', 6, 33);
    specks(g, w, h, 300, '22,18,14', 0.3, 2);
  });

  /* ---------------- решётка вентиляции ---------------- */
  TEX.vent = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#2b2e28'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4b5147'; g.fillRect(2, 2, w - 4, h - 4);
    for (let y = 6; y < h - 4; y += 7) {
      g.fillStyle = 'rgba(20,22,18,0.9)'; g.fillRect(5, y, w - 10, 3);
      g.fillStyle = 'rgba(140,146,130,0.25)'; g.fillRect(5, y - 1, w - 10, 1);
    }
    g.strokeStyle = 'rgba(16,18,14,0.8)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
    specks(g, w, h, 250, '18,20,16', 0.35, 2);
  });

  /* ---------------- кровь (лужа на полу, альфа) ---------------- */
  TEX.blood = mk(128, 128, function (g, w, h) {
    const cx = w / 2, cy = h / 2;
    // основное пятно — неровный контур
    g.fillStyle = 'rgba(74,9,8,0.94)';
    g.beginPath();
    for (let a = 0; a < 6.2832; a += 0.16) {
      const r = 27 + rnd() * 20 + Math.sin(a * 3 + 1.1) * 7 + Math.cos(a * 5) * 4;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.88;
      if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.fill();
    // тёмное ядро и блики
    blob(g, cx, cy, 33, '38,4,4', 0.9);
    blob(g, cx - 9, cy - 7, 18, '110,18,14', 0.35);
    blob(g, cx + 12, cy + 8, 14, '24,2,2', 0.55);
    // брызги вокруг
    for (let i = 0; i < 70; i++) {
      const a = rr(0, 6.2832), d = rr(30, 60);
      g.fillStyle = 'rgba(' + (52 + Math.floor(rnd() * 36)) + ',' + (3 + Math.floor(rnd() * 12)) + ',5,' + rr(0.45, 0.95).toFixed(2) + ')';
      g.beginPath();
      g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.92, rr(0.7, 3.4), 0, 6.2832);
      g.fill();
    }
    // потёки
    for (let i = 0; i < 9; i++) {
      const x = cx + rr(-40, 40);
      g.strokeStyle = 'rgba(60,6,6,' + rr(0.4, 0.8).toFixed(2) + ')';
      g.lineWidth = rr(1, 2);
      g.beginPath(); g.moveTo(x, cy + rr(-10, 10)); g.lineTo(x + rr(-4, 4), cy + rr(24, 50)); g.stroke();
    }
  }, { levels: 6 });

  /* ---------------- кровь на стене (потёки вниз) ---------------- */
  TEX.bloodWall = mk(128, 128, function (g, w, h) {
    const cx = w / 2, cy = h * 0.32;
    g.fillStyle = 'rgba(68,8,7,0.9)';
    g.beginPath();
    for (let a = 0; a < 6.2832; a += 0.2) {
      const r = 16 + rnd() * 15 + Math.sin(a * 4) * 6;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.8;
      if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.fill();
    blob(g, cx, cy, 16, '34,3,3', 0.85);
    // длинные потёки
    for (let i = 0; i < 14; i++) {
      const x = cx + rr(-18, 18), y0 = cy + rr(2, 14), len = rr(20, 74);
      g.strokeStyle = 'rgba(' + (48 + Math.floor(rnd() * 26)) + ',4,4,' + rr(0.45, 0.85).toFixed(2) + ')';
      g.lineWidth = rr(1, 2.6);
      g.beginPath(); g.moveTo(x, y0);
      g.quadraticCurveTo(x + rr(-4, 4), y0 + len * 0.5, x + rr(-3, 3), y0 + len);
      g.stroke();
    }
    for (let i = 0; i < 34; i++) {
      g.fillStyle = 'rgba(' + (50 + Math.floor(rnd() * 30)) + ',4,5,' + rr(0.5, 0.9).toFixed(2) + ')';
      g.beginPath(); g.arc(cx + rr(-34, 34), cy + rr(-16, 30), rr(0.7, 2.6), 0, 6.2832); g.fill();
    }
  }, { levels: 6 });

  /* ---------------- ткань / кожа (охранник) ---------------- */
  TEX.guard = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#2c3c50'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '68,88,116' : '22,30,44') + ',' + rr(0.05, 0.16).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, h), rr(2, 8), rr(1, 4));
    }
    // швы и складки
    g.strokeStyle = 'rgba(16,22,32,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 12.5); g.lineTo(w, 12.5); g.moveTo(0, 44.5); g.lineTo(w, 44.5); g.stroke();
    g.strokeStyle = 'rgba(110,132,160,0.16)';
    g.beginPath(); g.moveTo(0, 11.5); g.lineTo(w, 11.5); g.stroke();
    specks(g, w, h, 160, '14,20,30', 0.3, 2);
  });

  TEX.skin = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#a97f64'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) blob(g, rr(0, w), rr(0, h), rr(3, 16), i % 2 ? '196,152,120' : '128,90,70', rr(0.08, 0.2));
    specks(g, w, h, 90, '90,60,44', 0.28, 2);
  });

  /* ---------------- зомби: гнилая кожа, пальто, штаны ---------------- */
  TEX.zSkin = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#6f7a52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) blob(g, rr(0, w), rr(0, h), rr(4, 18), i % 2 ? '150,158,116' : '74,84,54', rr(0.10, 0.24));
    // вздутые вены и трупные пятна
    g.strokeStyle = 'rgba(52,48,40,0.55)'; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      let x = rr(0, w), y = rr(0, h);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += rr(-7, 7); y += rr(3, 9); g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 7; i++) blob(g, rr(0, w), rr(0, h), rr(3, 8), '96,20,16', rr(0.20, 0.45));
    specks(g, w, h, 120, '44,44,34', 0.35, 2);
  }, { levels: 6 });

  TEX.zCoat = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#96917f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = 'rgba(' + (i % 3 ? '182,177,158' : '92,88,74') + ',' + rr(0.05, 0.17).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, h), rr(2, 10), rr(1, 5));
    }
    // шов и складки
    g.strokeStyle = 'rgba(58,55,46,0.55)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(32.5, 0); g.lineTo(32.5, h); g.moveTo(0, 20.5); g.lineTo(w, 20.5); g.stroke();
    // прорехи
    for (let i = 0; i < 5; i++) {
      const x = rr(4, w - 8), y = rr(4, h - 14);
      g.fillStyle = 'rgba(30,28,22,0.85)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(4, 9), y + rr(2, 6)); g.lineTo(x + rr(1, 6), y + rr(9, 16)); g.closePath(); g.fill();
    }
    // кровь
    for (let i = 0; i < 6; i++) blob(g, rr(0, w), rr(0, h), rr(3, 12), '104,16,12', rr(0.25, 0.6));
    specks(g, w, h, 180, '46,44,36', 0.3, 2);
  }, { levels: 6 });

  TEX.zPants = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#313a42'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '74,84,94' : '22,28,34') + ',' + rr(0.05, 0.16).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, h), rr(1, 5), rr(2, 10));
    }
    g.strokeStyle = 'rgba(16,20,26,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 31.5); g.lineTo(w, 31.5); g.stroke();
    for (let i = 0; i < 5; i++) blob(g, rr(0, w), rr(0, h), rr(3, 10), '52,44,30', rr(0.15, 0.35));
    specks(g, w, h, 120, '14,18,22', 0.3, 2);
  }, { levels: 6 });

  /* ---------------- пистолет ---------------- */
  TEX.gun = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#3b4045'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '108,116,124' : '22,25,29') + ',' + rr(0.05, 0.15).toFixed(2) + ')';
      g.fillRect(0, rr(0, h), w, rr(1, 2));
    }
    g.fillStyle = 'rgba(150,160,168,0.28)'; g.fillRect(0, 6, w, 1);
    scuffs(g, w, h, 12, '14,16,20', 0.4);
    specks(g, w, h, 160, '12,14,18', 0.35, 2);
  });

  /* ---------------- пистолет в руке: воронёная сталь, рукоять, перчатка ---------------- */
  TEX.vmSteel = mk(128, 128, function (g, w, h) {
    g.fillStyle = '#858c92'; g.fillRect(0, 0, w, h);
    // вертикальная шлифовка
    for (let i = 0; i < 190; i++) {
      g.fillStyle = 'rgba(' + (i % 3 ? '172,180,188' : '46,50,56') + ',' + rr(0.05, 0.20).toFixed(2) + ')';
      g.fillRect(Math.floor(rnd() * w), 0, 1, h);
    }
    // потёртости по краям и мелкие царапины
    for (let i = 0; i < 16; i++) {
      const y = rr(0, h);
      g.fillStyle = 'rgba(214,222,230,' + rr(0.06, 0.20).toFixed(2) + ')';
      g.fillRect(rr(0, w), y, rr(4, 22), rr(1, 2));
    }
    scuffs(g, w, h, 22, '20,23,27', 0.55);
    specks(g, w, h, 240, '22,25,30', 0.35, 2);
    // тёмный низ и светлый верх — объём
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(180,190,198,0.20)');
    gr.addColorStop(0.45, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { levels: 9 });

  TEX.vmGrip = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#26221e'; g.fillRect(0, 0, w, h);
    // насечка «ромбиком»
    g.strokeStyle = 'rgba(96,88,76,0.55)'; g.lineWidth = 1;
    for (let i = -h; i < w + h; i += 4) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i - h, h); g.stroke();
    }
    g.strokeStyle = 'rgba(10,9,8,0.65)';
    for (let i = -h; i < w + h; i += 8) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
    }
    specks(g, w, h, 120, '12,11,10', 0.4, 2);
  }, { levels: 8 });

  TEX.vmGlove = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#4c3d2e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '104,86,64' : '38,30,22') + ',' + rr(0.05, 0.2).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, h), rr(1, 6), rr(1, 3));
    }
    // шов
    g.strokeStyle = 'rgba(28,22,16,0.7)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(4, 20.5); g.lineTo(w - 4, 20.5); g.stroke();
    g.strokeStyle = 'rgba(126,104,78,0.45)';
    for (let x = 5; x < w - 4; x += 4) { g.beginPath(); g.moveTo(x, 19); g.lineTo(x + 2, 22); g.stroke(); }
    scuffs(g, w, h, 16, '24,19,14', 0.5);
    specks(g, w, h, 200, '26,20,15', 0.35, 2);
  }, { levels: 8 });

  TEX.vmSleeve = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#25404a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = 'rgba(' + (i % 2 ? '72,104,116' : '18,30,36') + ',' + rr(0.06, 0.22).toFixed(2) + ')';
      g.fillRect(rr(0, w), rr(0, h), 1, rr(2, 7));
    }
    // манжета
    g.fillStyle = 'rgba(12,22,27,0.75)'; g.fillRect(0, 0, w, 9);
    g.fillStyle = 'rgba(120,150,162,0.22)'; g.fillRect(0, 9, w, 2);
    specks(g, w, h, 160, '14,24,29', 0.35, 2);
  }, { levels: 8 });

  /* ---------------- мягкое свечение (ореол подбираемого предмета) ---------------- */
  TEX.glow = mk(64, 64, function (g, w, h) {
    const cx = w / 2, cy = h / 2;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, cx);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.62, 'rgba(255,255,255,0.14)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { post: false });

  /* ---------------- кость (череп на ящиках) ---------------- */
  TEX.bone = mk(64, 64, function (g, w, h) {
    g.fillStyle = '#c8bc9c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 42; i++) blob(g, rr(0, w), rr(0, h), rr(3, 15), '234,224,197', rr(0.10, 0.30));
    for (let i = 0; i < 26; i++) blob(g, rr(0, w), rr(0, h), rr(4, 17), '92,80,58', rr(0.06, 0.18));
    // трещинки и швы
    g.strokeStyle = 'rgba(58,50,36,0.5)'; g.lineWidth = 1;
    for (let i = 0; i < 11; i++) {
      let x = rr(0, w), y = rr(0, h);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += rr(-9, 9); y += rr(3, 9); g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 5; i++) blob(g, rr(0, w), rr(0, h), rr(2, 6), '58,50,36', rr(0.25, 0.5));
    specks(g, w, h, 240, '60,54,40', 0.35, 1);
  }, { levels: 6 });

  /* ---------------- полосы опасности ---------------- */
  // Разметка на полу у проёмов. Отдельная от TEX.hazard: там штрих шириной
  // 24 px не делит ширину 64 px, поэтому при повторе штрихи сбивались в пары
  // (в шаге 8 px вместо 24) и разметка читалась «заломанной»; плюс кляксы
  // разъедали края. Здесь период 32 px делит текстуру ровно, наклон и ширина
  // штриха прежние, шума нет.
  TEX.hazardFloor = mk(64, 32, function (g, w, h) {
    g.fillStyle = '#b79a34'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#22241e';
    const P = 32, W = 16, S = 12;          // период, ширина штриха, наклон
    for (let x = -P; x <= w + P; x += P) {
      g.beginPath();
      g.moveTo(x, h); g.lineTo(x + S, 0); g.lineTo(x + S + W, 0); g.lineTo(x + W, h);
      g.closePath(); g.fill();
    }
  }, { post: false });
  // фильтрация мягкая: на полу полоса лежит под острым углом, nearest давал бы
  // «лесенку» и дёрганье при ходьбе
  TEX.hazardFloor.magFilter = THREE.LinearFilter;
  TEX.hazardFloor.minFilter = THREE.LinearMipmapLinearFilter;
  TEX.hazardFloor.anisotropy = 16;

  // Штрихи через 24 px не делили ширину 64 px: на стыке повторов два штриха
  // сходились вплотную (шаг 8 px вместо 24), и разметка читалась заломанной.
  // Период 32 px делит текстуру ровно. Крупные кляксы убраны — они разъедали
  // края штрихов; грязь осталась только мелкой.
  TEX.hazard = mk(64, 32, function (g, w, h) {
    g.fillStyle = '#b79a34'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#22241e';
    const P = 32, W = 16, S = 12;          // период, ширина штриха, наклон
    for (let x = -P; x <= w + P; x += P) {
      g.beginPath();
      g.moveTo(x, h); g.lineTo(x + S, 0); g.lineTo(x + S + W, 0); g.lineTo(x + W, h);
      g.closePath(); g.fill();
    }
    specks(g, w, h, 160, '24,24,18', 0.22, 2);
    scuffs(g, w, h, 8, '24,24,18', 0.22);
  });
  // разметка лежит на полу под острым углом: nearest давал бы «лесенку»
  TEX.hazard.magFilter = THREE.LinearFilter;
  TEX.hazard.minFilter = THREE.LinearMipmapLinearFilter;
  TEX.hazard.anisotropy = 16;

  /* ---------------- мониторы: живые зелёные терминалы ---------------- */
  // Экран — единственное место, где остаётся моноширинный шрифт: это
  // терминал, а не вывеска. Содержимое перерисовывается ~10 раз в
  // секунду: журнал ползёт вверх, код сеанса меняется, курсор мигает,
  // по кинескопу идёт строка развёртки.
  const SCR_W = 64, SCR_H = 48;
  const screenStates = [];
  const SCR_LOG = [
    'DIAG OK', 'PRES 101.3', 'TEMP 21.4', 'DOOR C-17 OK', 'CORE IDLE',
    'FLUX 0.02', 'SCAN CH-3', 'NO FAULT', 'PURGE 0.0', 'LINK C-33',
    'AMPS 12.6', 'SECTOR C OK', 'COOLANT OK', 'FIELD 0.0', 'LOG 00-31'
  ];
  // набор символов для матричного дождя и «сбоев»: латиница, цифры, знаки
  const SCR_GLYPHS = '0123456789ABCDEF<>[]{}/\\=+*#$%&@!?ILOSTXZ';
  // детерминированный «шум»: одно и то же время даёт одну и ту же картинку,
  // поэтому кадры не дёргаются при перерисовке
  function scrHash(n) {
    n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0;
    n ^= n >>> 12;
    n = Math.imul(n, 0x297a2d39) >>> 0;
    n ^= n >>> 15;
    return (n >>> 0) / 4294967296;
  }
  function drawScreen(st, time) {
    const g = st.g, w = SCR_W, h = SCR_H;
    const step = Math.floor(time / 1.35) + st.seed * 17;
    g.fillStyle = '#0a130c'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(110,230,135,0.055)'; g.fillRect(0, 0, w, h);
    g.font = '7px "Courier New", monospace';
    g.textBaseline = 'top';
    // шапка: код сеанса меняется вместе с прокруткой журнала
    const hex = '0123456789ABCDEF';
    const code = hex[Math.floor(scrHash(step) * 16)] + hex[Math.floor(scrHash(step + 7) * 16)];
    g.fillStyle = '#a8f0b2';
    g.fillText('> DIAG ' + code, 3, 2);
    // журнал: свежая строка снизу, старые уходят вверх и тускнеют
    const rows = 3;
    for (let i = 0; i < rows; i++) {
      const n = step - (rows - 1 - i);
      const msg = SCR_LOG[Math.floor(scrHash(n * 3 + st.seed * 101) * SCR_LOG.length)];
      const a = 0.45 + 0.55 * (i + 1) / rows;
      g.fillStyle = 'rgba(141,224,154,' + a.toFixed(2) + ')';
      g.fillText(msg, 3, 11 + i * 9);
    }
    // приглашение с мигающим курсором
    const on = Math.floor(time * 1.7) % 2 === 0;
    g.fillStyle = '#8de09a';
    g.fillText('>', 3, 38);
    if (on) { g.fillStyle = '#b6ffc2'; g.fillRect(13, 38, 5, 7); }

    // ---- «матрица»: раз в ~13 секунд экран на пару секунд превращается
    // в дождь из символов, потом возвращается к журналу.
    const phase = (time + st.seed * 4.3) % 13.5;
    const rain = phase < 2.7 ? Math.min(1, Math.min(phase / 0.32, (2.7 - phase) / 0.55)) : 0;
    if (rain > 0) {
      g.fillStyle = 'rgba(3,10,5,' + (0.88 * rain).toFixed(3) + ')';
      g.fillRect(0, 0, w, h);
      g.globalAlpha = rain;
      // сетка на весь экран: 10 столбцов × 7 строк. Яркость клетки зависит
      // от того, насколько «голова» столбца её уже прошла — получается
      // плотный дождь без дыр, как в матрице.
      const cw = 6.3, ch = 6.8, cols = 10, rows = 7, span = h + 34;
      for (let c = 0; c < cols; c++) {
        const sx = 1 + c * cw;
        const spd = 22 + scrHash(c * 31 + st.seed * 77) * 26;
        const off = scrHash(c * 57 + st.seed * 13) * span;
        const head = (time * spd + off) % span;
        for (let r = 0; r < rows; r++) {
          let d = head - r * ch;
          d = ((d % span) + span) % span;
          if (d < 5) {
            g.fillStyle = '#e6ffe9';
          } else {
            const tail = 0.28 + 0.72 * Math.max(0, 1 - (d - 5) / 30);
            g.fillStyle = 'rgba(130,255,150,' + tail.toFixed(2) + ')';
          }
          const gi = Math.floor(scrHash(
            (r + c * 19) * 13 + Math.floor(time * 5) * 131 + st.seed
          ) * SCR_GLYPHS.length);
          g.fillText(SCR_GLYPHS[gi], sx, r * ch);
        }
      }
      g.globalAlpha = 1;
    }

    // ---- редкий «сбой»: на долю секунды отдельные символы подменяются,
    // по строке проходит бледный блик
    const gTick = Math.floor(time * 3);
    if (scrHash(gTick + st.seed * 613) < 0.12) {
      for (let i = 0; i < 4; i++) {
        const x = Math.floor(scrHash(gTick * 7 + i * 53 + st.seed) * (w - 8));
        const y = 10 + Math.floor(scrHash(gTick * 11 + i * 97 + st.seed) * 32);
        g.fillStyle = i % 2 ? '#d8ffdd' : '#7ff08f';
        g.fillText(SCR_GLYPHS[Math.floor(scrHash(gTick + i * 31 + st.seed) * SCR_GLYPHS.length)], x, y);
      }
      g.fillStyle = 'rgba(180,255,190,0.10)';
      g.fillRect(0, 10 + Math.floor(scrHash(gTick * 5 + st.seed) * 34), w, 7);
    }

    // бегущая полоса развёртки
    const band = Math.floor(((time * 15) % (h + 14)) - 7);
    g.fillStyle = 'rgba(150,255,170,0.09)'; g.fillRect(0, band, w, 4);
    // строки кинескопа
    g.fillStyle = 'rgba(0,0,0,0.32)';
    for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
    // редкое мерцание всей картинки
    if (scrHash(Math.floor(time * 7) + st.seed * 991) < 0.045) {
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 0, w, h);
    }
  }
  function screenState(seed) {
    const c = document.createElement('canvas');
    c.width = SCR_W; c.height = SCR_H;
    const g = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const st = { g: g, tex: tex, seed: seed || 1, next: 0 };
    screenStates.push(st);
    drawScreen(st, 0);
    return st;
  }
  TEX.screenState = screenState;
  TEX.screens = screenStates;
  // вызывается из кадрового цикла: обновляем не чаще 11 раз в секунду
  TEX.tickScreens = function (time) {
    for (let i = 0; i < screenStates.length; i++) {
      const st = screenStates[i];
      if (time < st.next) continue;
      st.next = time + 0.09;
      drawScreen(st, time);
      st.tex.needsUpdate = true;
    }
  };
  TEX.screen = screenState(3).tex;

  /* ---------------- телевизор в вестибюле ----------------
     На стойке смотрителя стоит ЭЛТ-монитор, и на его кинескоп зациклено
     короткое видео без звука. Кадр ролика каждый раз перерисовывается
     в маленький canvas: так картинка получает тот же вид, что и остальные
     экраны музея — приглушённые цвета, зелёный «фосфор», виньетка по краям
     и редкие срывы развёртки. Если файл не открылся (нет рядом с index.html
     или браузер не даёт видео), экран возвращается к терминальному журналу. */
  const TV_W = 136, TV_H = 96;                 // пропорции кинескопа на стойке
  const tvCanvas = document.createElement('canvas');
  tvCanvas.width = TV_W; tvCanvas.height = TV_H;
  const tvG = tvCanvas.getContext('2d');
  const tvTex = new THREE.CanvasTexture(tvCanvas);
  tvTex.magFilter = THREE.LinearFilter;
  tvTex.minFilter = THREE.LinearFilter;
  tvTex.generateMipmaps = false;
  tvTex.wrapS = tvTex.wrapT = THREE.ClampToEdgeWrapping;
  TEX.tv = tvTex;

  const tvVideo = document.createElement('video');
  tvVideo.muted = true;
  tvVideo.defaultMuted = true;
  tvVideo.loop = true;
  tvVideo.playsInline = true;
  tvVideo.autoplay = true;
  tvVideo.preload = 'auto';
  tvVideo.setAttribute('muted', '');
  tvVideo.setAttribute('playsinline', '');
  tvVideo.setAttribute('webkit-playsinline', '');
  tvVideo.setAttribute('disablepictureinpicture', '');
  // ролик вшит в src/reception_tv_data.js: data-URL не «пачкает» canvas,
  // поэтому экран работает и при открытии музея прямо с диска
  tvVideo.src = window.RECEPTION_TV || 'assets/media/reception-tv.mp4';
  // сам элемент в разметке не нужен: он только источник кадров
  tvVideo.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;' +
    'opacity:0;pointer-events:none;z-index:-1;';
  document.body.appendChild(tvVideo);

  let tvFailed = false;
  tvVideo.addEventListener('error', function () { tvFailed = true; });
  function tvPlay() {
    if (tvFailed) return;
    const p = tvVideo.play();
    if (p && p.catch) p.catch(function () {});
  }
  tvPlay();
  // если браузер не пустил автозапуск без звука — включаем по первому действию
  document.addEventListener('pointerdown', tvPlay, { passive: true });
  document.addEventListener('keydown', tvPlay);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) tvPlay();
  });

  // виньетка кинескопа: считается один раз, дальше только накладывается
  const tvVig = tvG.createRadialGradient(TV_W / 2, TV_H / 2, TV_H * 0.30,
                                         TV_W / 2, TV_H / 2, TV_H * 0.86);
  tvVig.addColorStop(0, 'rgba(0,0,0,0)');
  tvVig.addColorStop(0.72, 'rgba(0,0,0,0.18)');
  tvVig.addColorStop(1, 'rgba(0,0,0,0.55)');

  function drawTV(time) {
    const w = TV_W, h = TV_H;
    const vw = tvVideo.videoWidth, vh = tvVideo.videoHeight;
    const live = !tvFailed && vw > 0 && vh > 0 && tvVideo.readyState >= 2;

    tvG.globalAlpha = 1;
    tvG.globalCompositeOperation = 'source-over';
    tvG.fillStyle = '#050c08';
    tvG.fillRect(0, 0, w, h);

    if (live) {
      // кадр вписываем целиком: ролик квадратный, по бокам остаются поля
      const k = Math.min(w / vw, h / vh);
      const dw = Math.round(vw * k), dh = Math.round(vh * k);
      const dx = (w - dw) >> 1, dy = (h - dh) >> 1;
      tvG.imageSmoothingEnabled = true;
      // ролик снят очень темным — на маленьком кинескопе его приходится
      // чуть поднять по яркости, иначе экран читается как чёрный
      tvG.filter = 'brightness(1.30) contrast(1.06) saturate(1.05)';
      tvG.drawImage(tvVideo, dx, dy, dw, dh);
      tvG.filter = 'none';
      // мягкое свечение люминофора: размытая копия кадра поверх резкой
      if (tvG.filter !== undefined) {
        tvG.globalCompositeOperation = 'lighter';
        tvG.globalAlpha = 0.22;
        tvG.filter = 'blur(2px)';
        tvG.drawImage(tvCanvas, dx, dy, dw, dh, dx, dy, dw, dh);
        tvG.filter = 'none';
        tvG.globalAlpha = 1;
        tvG.globalCompositeOperation = 'source-over';
      }
      // зелёный налёт — ролик попадает в палитру музея, а не светит
      tvG.fillStyle = 'rgba(104,214,144,0.06)';
      tvG.fillRect(0, 0, w, h);
    } else {
      // запасной вариант — прежний терминальный журнал
      const term = TEX.screens[0] && TEX.screens[0].g.canvas;
      if (term) {
        tvG.imageSmoothingEnabled = false;
        tvG.drawImage(term, 0, 0, w, h);
        tvG.imageSmoothingEnabled = true;
      }
    }

    // бегущая полоса развёртки
    const band = ((time * 0.42) % 1) * (h + 18) - 9;
    const bg = tvG.createLinearGradient(0, band - 9, 0, band + 9);
    bg.addColorStop(0, 'rgba(150,255,180,0)');
    bg.addColorStop(0.5, 'rgba(150,255,180,0.055)');
    bg.addColorStop(1, 'rgba(150,255,180,0)');
    tvG.fillStyle = bg;
    tvG.fillRect(0, band - 9, w, 18);

    // редкий срыв строки: полоса кадра уезжает вбок
    const gt = Math.floor(time * 5);
    if (scrHash(gt * 3 + 11) < 0.14) {
      const gy = Math.floor(scrHash(gt * 7 + 3) * (h - 7));
      tvG.drawImage(tvCanvas, 0, gy, w, 6, 2, gy, w, 6);
    }
    // и такое же редкое притухание всего кадра
    if (scrHash(Math.floor(time * 9) + 31) < 0.05) {
      tvG.fillStyle = 'rgba(0,0,0,0.20)';
      tvG.fillRect(0, 0, w, h);
    }

    tvG.fillStyle = tvVig;
    tvG.fillRect(0, 0, w, h);
  }

  let tvNext = 0;
  TEX.tickTV = function (time) {
    if (time < tvNext) return;
    tvNext = time + 0.04;                       // 25 кадров в секунду
    drawTV(time);
    tvTex.needsUpdate = true;
  };
  drawTV(0);
  tvTex.needsUpdate = true;



  /* ---------------- таблички ---------------- */
  function signPlate(title, sub, accent) {
    return mk(256, 64, function (g, w, h) {
      g.fillStyle = '#23251d'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2e3126'; g.fillRect(3, 3, w - 6, h - 6);
      g.strokeStyle = accent || '#7d7a5e'; g.lineWidth = 2; g.strokeRect(4, 4, w - 8, h - 8);
      drawText(g, title, w / 2, sub ? 24 : 33, sub ? 22 : 26, accent || '#d6d2b4', 1);
      if (sub) drawText(g, sub, w / 2, 47, 11, '#8f8c72', 1);
      for (let i = 0; i < 6; i++) blob(g, rr(0, w), rr(0, h), rr(6, 26), '18,19,15', rr(0.05, 0.2));
      specks(g, w, h, 300, '16,17,13', 0.25, 2);
      scuffs(g, w, h, 10, '16,17,13', 0.3);
    });
  }
  TEX.signSector = signPlate('SECTOR C', 'ANOMALOUS MATERIALS');
  TEX.signExit = signPlate('EXIT', '', '#b79a34');
  TEX.signDoNotEnter = signPlate('NO ENTRY', 'AUTHORIZED ONLY', '#b04a32');
  TEX.signArrow = mk(128, 64, function (g, w, h) {
    g.fillStyle = '#23251d'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6f6c52'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#c9c5a8';
    g.beginPath(); g.moveTo(30, 22); g.lineTo(74, 22); g.lineTo(74, 14); g.lineTo(100, 32);
    g.lineTo(74, 50); g.lineTo(74, 42); g.lineTo(30, 42); g.closePath(); g.fill();
    for (let i = 0; i < 4; i++) blob(g, rr(0, w), rr(0, h), rr(6, 22), '18,19,15', rr(0.06, 0.2));
  });
})();
