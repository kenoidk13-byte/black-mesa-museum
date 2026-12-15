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
    """Тихий реалистичный шаг: мягкий каблук + запаздывающий шорох подошвы."""
    rate = 22050
    dur = 0.16
    n = int(rate * dur)
    random.seed(7)
    # два каскада низкочастотной фильтрации для мягкого «веса» шага
    a_low = 1 - math.exp(-2 * math.pi * 190 / rate)
    # высокочастотный каскад — чтобы выделить средний диапазон шороха
    a_hi = 1 - math.exp(-2 * math.pi * 2200 / rate)
    lo1 = lo2 = hi = 0.0
    frames = []
    for i in range(n):
        t = i / rate
        w = random.random() * 2 - 1
        lo1 += a_low * (w - lo1)
        lo2 += a_low * (lo1 - lo2)
        hi += a_hi * (w - hi)
        mid = hi - lo1
        # низкий удар каблука и короткий «корпус» шага
        heel = math.sin(2 * math.pi * 74 * t) * math.exp(-t * 30)
        thud = lo2 * math.exp(-t * 26) * 1.5
        # шорох приходит чуть позже удара и быстро стихает
        scuff = mid * math.exp(-((t - 0.022) ** 2) / (2 * 0.032 ** 2)) * 0.45
        s = thud + heel * 0.22 + scuff
        # мягкое начало и конец, чтобы не было щелчка на краях файла
        s *= min(1.0, i / (rate * 0.003))
        s *= min(1.0, (n - 1 - i) / (rate * 0.01))
        frames.append(s)
    peak = max(abs(x) for x in frames) or 1.0
    frames = [x * (0.22 / peak) for x in frames]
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
