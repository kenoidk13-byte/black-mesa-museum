#!/usr/bin/env python3
"""Генерация двух маленьких wav-файлов для звука на мобильных.

На iOS Safari WebAudio часто остаётся заблокированным, а обычные <audio>
играют нормально (как ролик голограммы). Эти файлы — запасной путь:
короткий шаг и спокойный фоновый гул зала.
"""
import math
import os
import random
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


def make_step(path):
    """Короткий мягкий шаг: низкий удар + приглушённый шум подошвы."""
    rate = 22050
    dur = 0.13
    n = int(rate * dur)
    random.seed(7)
    lp = 0.0
    frames = []
    for i in range(n):
        t = i / rate
        env = math.exp(-t * 26)
        lp += (random.random() * 2 - 1 - lp) * 0.16
        thump = math.sin(2 * math.pi * (96 - 40 * t) * t) * math.exp(-t * 34) * 0.7
        s = (thump + lp * 0.55) * env * 0.75
        frames.append(s)
    write_wav(path, frames, rate)


def make_ambient(path):
    """Двухсекундный зацикленный гул: вентиляция, воздух, трансформатор."""
    rate = 22050
    dur = 2.0
    n = int(rate * dur)
    random.seed(11)
    lp = 0.0
    bp = 0.0
    frames = []
    for i in range(n):
        t = i / rate
        lp += (random.random() * 2 - 1 - lp) * 0.004
        white = random.random() * 2 - 1
        bp += 0.02 * (white - bp)
        air = white - bp
        hum = math.sin(2 * math.pi * 49 * t) * 0.35 + math.sin(2 * math.pi * 98.5 * t) * 0.10
        s = lp * 0.9 + hum * 0.28 + air * 0.05
        frames.append(s)
    # сглаживаем стык петли, чтобы не было щелчка
    fade = int(rate * 0.03)
    for i in range(fade):
        k = i / fade
        frames[i] *= k
        frames[n - 1 - i] *= k
    write_wav(path, frames, rate)


if __name__ == '__main__':
    make_step(os.path.join(OUT, 'step.wav'))
    make_ambient(os.path.join(OUT, 'ambient.wav'))
    print('ok')
