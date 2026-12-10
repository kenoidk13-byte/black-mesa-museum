#!/usr/bin/env python3
"""make_hologram_data.py — вшивает ролик голограммы в src/hologram_data.js.

Тот же приём, что и у кинескопа на стойке (tools/make_reception_tv.py):
кадр локального файла, открытого по file://, браузер считает «испорченным»
и не отдаёт в WebGL. Поэтому ролик лежит в JS в виде data-URL — страница
работает и с диска, и с сервера.

Запуск:  python3 tools/make_hologram_data.py
"""

import base64
import os
import textwrap

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'media', 'hologram.mp4')
DST = os.path.join(ROOT, 'src', 'hologram_data.js')

HEADER = (
    '/* hologram_data.js — сгенерировано tools/make_hologram_data.py.\n'
    '   Ролик голограммы в вестибюле, вшит data-URL: иначе при открытии\n'
    '   index.html прямо с диска (file://) кадр локального видео «пачкает»\n'
    '   WebGL-текстуру и проекция остаётся чёрной. */\n'
    "window.HOLO_VIDEO = 'data:video/mp4;base64,' +\n"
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
