# tools/make_gallery_art.py — реальные портреты физиков для Галереи I.
#
# Раньше картины в галерее рисовались кодом. Теперь это настоящие
# изображения из общественного достояния (Wikimedia Commons): Ньютон,
# Эйнштейн, Кюри, Бор, Максвелл и два Сольвеевских конгресса (1911, 1927).
# Скрипт скачивает их, приводит к палитре музея (низкая палитра, зерно,
# виньетка), режет под рамки и вшивает в src/galleryart.js как data-URL,
# чтобы страница работала и по file://.
#
# Запуск: python3 tools/make_gallery_art.py
import base64
import io
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'gallery', 'src')
OUT = os.path.join(ROOT, 'assets', 'gallery')
JS = os.path.join(ROOT, 'src', 'galleryart.js')

UA = {'User-Agent': 'black-mesa-museum/1.0 (educational demo)'}

# ключ текстуры -> (файл на Commons, ширина текстуры, высота текстуры, сдвиг кадра 0..1)
# пропорции текстуры = пропорции рамки в museum.js (galleryPaintings)
ITEMS = [
    ('paintTest',
     'Solvay conference 1927 Version2.jpg',
     320, 237, 0.52),
    ('paintXen',
     'Niels Bohr Albert Einstein3 by Ehrenfest.jpg',
     320, 231, 0.55),
    ('paintCascade',
     'First solvay conference updated.png',
     320, 207, 0.50),
    ('paintSpecimen',
     'Marie Curie c. 1920s.jpg',
     200, 287, 0.30),
    ('paintBlueprint',
     'James Clerk Maxwell, G.J. Stodart, 1890.jpg',
     300, 215, 0.28),
    ('paintLambda',
     'Albert Einstein 1921 by F Schmutzer.jpg',
     232, 265, 0.26),
    ('paintPortrait',
     'Portrait of Sir Isaac Newton, 1689.jpg',
     220, 280, 0.24),
]

LEVELS = 24
GRAIN = 5.0


def fetch(url, timeout=60):
    """аккуратно скачать с повторами: Commons отдаёт 429 при частых запросах."""
    last = None
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers=UA)
            return urllib.request.urlopen(req, timeout=timeout).read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 503):
                wait = 8 + attempt * 6
                print('   ... %s, ждём %s c' % (e.code, wait))
                time.sleep(wait)
                continue
            raise
    raise last


def imageinfo(title):
    url = 'https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode({
        'action': 'query', 'titles': 'File:' + title,
        'prop': 'imageinfo', 'iiprop': 'url|size|mime|extmetadata',
        'iiurlwidth': '1400', 'format': 'json'
    })
    data = json.loads(fetch(url))
    pages = (data.get('query') or {}).get('pages') or {}
    for page in pages.values():
        info = (page.get('imageinfo') or [{}])[0]
        if info.get('thumburl'):
            return info
    raise RuntimeError('not found: ' + title)


def cover(im, tw, th, bias):
    w, h = im.size
    s = max(tw / w, th / h)
    nw, nh = int(round(w * s)), int(round(h * s))
    im = im.resize((nw, nh), Image.LANCZOS)
    x = (nw - tw) // 2
    y = int(round((nh - th) * bias))
    y = max(0, min(nh - th, y))
    return im.crop((x, y, x + tw, y + th))


def grade(im):
    im = ImageEnhance.Color(im).enhance(0.90)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    a = np.asarray(im).astype(np.float32)
    a[..., 0] *= 1.035          # тёплый музейный оттенок
    a[..., 2] *= 0.965
    rng = np.random.default_rng(20261209)
    a += rng.normal(0.0, 2.2, a.shape)
    step = 255.0 / (LEVELS - 1)
    a = np.round(a / step) * step
    a = np.clip(a, 0, 255)
    im = Image.fromarray(a.astype(np.uint8))
    # зерно
    a = np.asarray(im).astype(np.float32)
    a += rng.normal(0.0, GRAIN, a.shape)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def tone(im, target=0.24):
    """Выровнять среднюю яркость гаммой: тёмные гравюры не тонут, светлые фото
    не выжигаются — в отличие от умножения, гамма не срезает света."""
    a = np.asarray(im).astype(np.float32) / 255.0
    m = float(a.mean())
    if m <= 0.002:
        return im
    lo, hi = 0.2, 3.0
    for _ in range(40):
        g = (lo + hi) * 0.5
        if float((a ** g).mean()) > target:
            lo = g
        else:
            hi = g
    b = np.clip(a ** ((lo + hi) * 0.5), 0.0, 1.0)
    return Image.fromarray((b * 255.0).round().astype(np.uint8))


def vignette(im, power=1.6, strength=0.30):
    w, h = im.size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    r = np.sqrt(((xx - cx) / cx) ** 2 + ((yy - cy) / cy) ** 2)
    v = np.clip(1.0 - strength * (r ** power), 0.0, 1.0)
    a = np.asarray(im).astype(np.float32) * v[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def main():
    os.makedirs(SRC, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    entries = []
    credits = []
    for key, title, tw, th, bias in ITEMS:
        raw_path = os.path.join(SRC, key + '.jpg')
        if os.path.exists(raw_path) and os.path.getsize(raw_path) > 2000:
            print('cached', key)
            raw = open(raw_path, 'rb').read()
        else:
            info = imageinfo(title)
            src_url = info['thumburl']
            print('downloading', key, '<-', title)
            raw = fetch(src_url, timeout=120)
            with open(raw_path, 'wb') as f:
                f.write(raw)
            time.sleep(4)
        im = Image.open(io.BytesIO(raw)).convert('RGB')
        im = cover(im, tw, th, bias)
        im = tone(vignette(grade(im)))
        out_path = os.path.join(OUT, key + '.jpg')
        im.save(out_path, 'JPEG', quality=90, optimize=True)
        b64 = base64.b64encode(open(out_path, 'rb').read()).decode('ascii')
        entries.append((key, 'data:image/jpeg;base64,' + b64))
        credits.append((key, title,
                        'https://commons.wikimedia.org/wiki/File:' +
                        urllib.parse.quote(title.replace(' ', '_'))))
        print('  ->', out_path, im.size)

    with open(JS, 'w') as f:
        f.write('/* galleryart.js — сгенерировано tools/make_gallery_art.py.\n'
                '   Реальные полотна из общественного достояния (Wikimedia Commons),\n'
                '   приведённые к палитре музея. Вшиты data-URL для работы по file://. */\n')
        f.write('window.GALLERY_ART = {\n')
        for key, data in entries:
            f.write("  %s: '%s',\n" % (key, data))
        f.write('};\n')
    print('wrote', JS)

    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as f:
        f.write('# Галерея I — источники полотен\n\n'
                'Все изображения — общественное достояние (public domain), Wikimedia Commons.\n'
                'Скачаны и приведены к палитре музея скриптом `tools/make_gallery_art.py`.\n\n')
        for key, title, url in credits:
            f.write('* **%s** — `%s`  \n  %s\n' % (key, title, url))
    print('wrote credits')


if __name__ == '__main__':
    main()
