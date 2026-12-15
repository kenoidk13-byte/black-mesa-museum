#!/usr/bin/env python3
"""Генерация короткого неслышного wav для разблокировки звука на iOS.

На iOS Safari WebAudio часто остаётся заблокированным, а обычные <audio>
играют нормально (как ролик голограммы). Чтобы элементы можно было запускать
не только прямо в жесте, в первом жесте проигрывается этот почти тихий файл.
Фонового гула больше нет: шаги и остальные звуки берутся из обычных mp3.
"""
import math
import os
import struct
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'audio')


def write_wav(path, frames, rate):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(s * 32767))))
                               for s in frames))


def make_unlock(path):
    """0.08 с почти тишины — достаточно, чтобы Safari разрешил media."""
    rate = 22050
    n = int(rate * 0.08)
    frames = []
    for i in range(n):
        fade = min(1.0, i / (rate * 0.01), (n - 1 - i) / (rate * 0.01))
        frames.append(0.0001 * fade)
    write_wav(path, frames, rate)


if __name__ == '__main__':
    make_unlock(os.path.join(OUT, 'unlock.wav'))
    print('ok')
