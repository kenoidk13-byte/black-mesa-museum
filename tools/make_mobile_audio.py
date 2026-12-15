#!/usr/bin/env python3
"""Генерация маленьких wav-файлов для звука на мобильных.

На iOS Safari WebAudio часто остаётся заблокированным, а обычные <audio>
играют нормально (как ролик голограммы). Эти файлы — запасной путь:
короткий шаг и спокойный фоновый гул зала.

Фон сделан только из низких тонов с частотными компонентами, кратными
1/длительность петли, поэтому стык петли бесшовный — без щелчка и без
«шипения с перерывом», которое давал высокочастотный шум в первой версии.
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
    """Двухсекундный зацикленный гул вентиляции/трансформатора.

    Только низкие тоны, все частоты кратны 0.5 Гц (= 1/2 c), поэтому
    на стыке петли фазы совпадают и нет ни щелчка, ни амплитудного провала.
    Никакого широкополосного шума — он давал шипение.
    """
    rate = 22050
    dur = 2.0
    n = int(rate * dur)
    # (частота, амплитуда) — все частоты кратны 0.5 Гц
    tones = [(24.5, 0.10), (49.0, 0.16), (73.5, 0.05), (98.5, 0.06)]
    frames = []
    for i in range(n):
        t = i / rate
        # медленное «дыхание» зала, тоже с периодом, кратным петле
        breath = 0.88 + 0.12 * math.sin(2 * math.pi * 0.5 * t)
        s = sum(a * math.sin(2 * math.pi * f * t) for f, a in tones) * breath
        frames.append(s)
    write_wav(path, frames, rate)


if __name__ == '__main__':
    make_step(os.path.join(OUT, 'step.wav'))
    make_ambient(os.path.join(OUT, 'ambient.wav'))
    print('ok')
