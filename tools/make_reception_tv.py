#!/usr/bin/env python3
"""make_reception_tv.py — вшивает ролик для кинескопа в src/reception_tv_data.js.

Браузер считает canvas «испорченным» (tainted), если в него нарисован кадр
из локального файла, открытого по file://. Испорченный canvas нельзя отдать
в WebGL — экран монитора остался бы чёрным. Поэтому ролик, как и портреты
героев, лежит в JS в виде data-URL: такая страница работает и с диска,
и с сервера.

Запуск:  python3 tools/make_reception_tv.py
"""

import base64
import os
import textwrap

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'media', 'reception-tv.mp4')
DST = os.path.join(ROOT, 'src', 'reception_tv_data.js')

HEADER = (
    '/* reception_tv_data.js — сгенерировано tools/make_reception_tv.py.\n'
    '   Бесшумный зацикленный ролик для кинескопа в вестибюле. Вшит data-URL,\n'
    '   чтобы экран работал и при открытии index.html прямо с диска (file://):\n'
    '   canvas с кадром из локального файла браузер считает «испорченным»\n'
    '   и отказывается отдавать его в WebGL. */\n'
    "window.RECEPTION_TV = 'data:video/mp4;base64,' +\n"
)


def main():
    with open(SRC, 'rb') as f:
        raw = f.read()
    b64 = base64.b64encode(raw).decode('ascii')
    lines = textwrap.wrap(b64, 100)
    body = "  '" + "' +\n  '".join(lines) + "';\n"
    with open(DST, 'w', encoding='utf-8') as f:
        f.write(HEADER)
        f.write(body)
    print('src:', SRC, len(raw), 'байт')
    print('dst:', DST, os.path.getsize(DST), 'байт')


if __name__ == '__main__':
    main()
