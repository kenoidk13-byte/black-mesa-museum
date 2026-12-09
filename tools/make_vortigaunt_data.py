#!/usr/bin/env python3
"""make_vortigaunt_data.py — собирает src/vortigaunt_data.js из assets/models/vortigaunt.glb.

По http модель грузится напрямую из .glb. При открытии музея двойным кликом
(file://) браузер не даёт читать бинарные файлы, поэтому рядом лежит та же
модель data-URL'ом в виде JS. Файл подключается только на file://,
на обычной загрузке он не скачивается.

    python3 tools/make_vortigaunt_data.py
"""
import base64
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "models" / "vortigaunt.glb"
OUT = ROOT / "src" / "vortigaunt_data.js"


def main() -> None:
    raw = SRC.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    with OUT.open("w", encoding="utf-8", newline="\n") as f:
        f.write("/* vortigaunt_data.js — та же модель, что assets/models/vortigaunt.glb,\n")
        f.write("   но data-URL'ом: нужна только при открытии страницы по file://,\n")
        f.write("   где браузер запрещает читать бинарные файлы. Генерируется\n")
        f.write("   скриптом tools/make_vortigaunt_data.py. */\n")
        f.write('window.VORTIGAUNT_GLB="')
        f.write(b64)
        f.write('";\n')
    print(f"{SRC.name}: {len(raw)} байт -> {OUT.name}: {OUT.stat().st_size} байт")


if __name__ == "__main__":
    main()
