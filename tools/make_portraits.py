# tools/make_portraits.py — собрать портреты героев из скачанных картинок.
#
# Источник: Combine OverWiki (combineoverwiki.net) — портреты персонажей
# Half-Life. Скрипт приводит их к «музейной» палитре (низкая палитра, зерно,
# тёплая виньетка), режет под рамку 3:4 и вшивает в src/portraits.js как
# data-URL, чтобы страница оставалась самодостаточной (в т.ч. по file://).
#
# Запуск: python3 tools/make_portraits.py
import base64
import io
import os

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'heroes', 'src')
OUT = os.path.join(ROOT, 'assets', 'heroes')
JS = os.path.join(ROOT, 'src', 'portraits.js')

# имя в TEX -> (файл, вертикальный сдвиг кадра 0..1, яркость)
ITEMS = [
    ('Gordon',  'gordon.jpg',  0.40, 1.02),
    ('Alyx',    'alyx.jpg',    0.40, 1.02),
    ('Eli',     'eli.jpg',     0.40, 1.00),
    ('Kleiner', 'kleiner.jpg', 0.40, 1.02),
    ('Barney',  'barney.jpg',  0.38, 1.02),
    ('Gman',    'gman.png',    0.42, 0.98),
    ('Shephard','shephard.jpg',0.40, 1.02),
    ('Mossman', 'mossman.jpg', 0.40, 1.02),
]

TW, TH = 240, 320          # текстура 3:4
LEVELS = 26                # мягкая постеризация, чтобы фото не выбивалось
GRAIN = 7.0


def cover(im, tw, th, bias):
    """вписать с обрезкой, bias — куда смещать кадр по вертикали."""
    w, h = im.size
    s = max(tw / w, th / h)
    nw, nh = int(round(w * s)), int(round(h * s))
    im = im.resize((nw, nh), Image.LANCZOS)
    x = (nw - tw) // 2
    y = int(round((nh - th) * bias))
    y = max(0, min(nh - th, y))
    return im.crop((x, y, x + tw, y + th))


def grade(im):
    a = np.asarray(im).astype(np.float32)
    # мягкая десатурация
    lum = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    a = lum[..., None] * 0.14 + a * 0.86
    # тёплый музейный оттенок
    a[..., 0] *= 1.045
    a[..., 2] *= 0.955
    # лёгкая постеризация без бандинга: сначала шум, потом квантование
    rng = np.random.default_rng(20261208)
    a += rng.normal(0.0, 2.6, a.shape)
    step = 255.0 / (LEVELS - 1)
    a = np.round(a / step) * step
    a = np.clip(a, 0, 255)
    return Image.fromarray(a.astype(np.uint8))


def vignette(im, power=1.5, strength=0.42):
    w, h = im.size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    r = np.sqrt(((xx - cx) / cx) ** 2 + ((yy - cy) / cy) ** 2)
    v = np.clip(1.0 - strength * (r ** power), 0.0, 1.0)
    a = np.asarray(im).astype(np.float32) * v[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def main():
    os.makedirs(OUT, exist_ok=True)
    entries = []
    for name, fn, bias, bright in ITEMS:
        im = Image.open(os.path.join(SRC, fn)).convert('RGB')
        im = cover(im, TW, TH, bias)
        im = ImageEnhance.Contrast(im).enhance(1.06)
        im = ImageEnhance.Brightness(im).enhance(bright)
        im = grade(im)
        im = vignette(im)
        # зерно
        a = np.asarray(im).astype(np.float32)
        rng = np.random.default_rng(hash(name) & 0xFFFFFFFF)
        a += rng.normal(0.0, GRAIN, a.shape[:2])[..., None]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        # лёгкое «стекло»: чуть мыла по краям не нужно — оставляем резкость
        out = os.path.join(OUT, name.lower() + '.jpg')
        im.save(out, quality=86, optimize=True)
        data = base64.b64encode(open(out, 'rb').read()).decode('ascii')
        entries.append((name, data))
        print(f'{name:9s} {os.path.getsize(out) / 1024:5.1f} KB  -> {os.path.relpath(out, ROOT)}')

    with open(JS, 'w') as f:
        f.write('/* portraits.js — сгенерировано tools/make_portraits.py.\n'
                '   Реальные портреты героев Half-Life с Combine OverWiki\n'
                '   (combineoverwiki.net), приведённые к палитре музея.\n'
                '   Вшиты data-URL, чтобы страница работала и по file://. */\n')
        f.write('window.HERO_IMG = {\n')
        for i, (name, data) in enumerate(entries):
            comma = ',' if i < len(entries) - 1 else ''
            f.write(f"  {name}: 'data:image/jpeg;base64,{data}'{comma}\n")
        f.write('};\n')
    print(f'\n{JS}: {os.path.getsize(JS) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
