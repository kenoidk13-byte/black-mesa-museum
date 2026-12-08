# tools/preview.py — текстовый предпросмотр скриншота (ASCII + цветовая сетка).
# Запуск: python3 tools/preview.py shot.png [cols]
import sys
from PIL import Image
import numpy as np

path = sys.argv[1]
cols = int(sys.argv[2]) if len(sys.argv) > 2 else 96

im = Image.open(path).convert('RGB')
W, H = im.size
rows = max(8, int(cols * H / W * 0.5))
sm = im.resize((cols, rows), Image.LANCZOS)
a = np.asarray(sm).astype(np.float32) / 255.0
lum = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

ramp = ' .:-=+*#%@'
print(f'{path}  {W}x{H}  mean={lum.mean():.3f}')
for y in range(rows):
    line = ''.join(ramp[min(len(ramp) - 1, int(lum[y, x] * (len(ramp) - 1) * 1.9))] for x in range(cols))
    print(line)

# цветовая сетка 12x8: доминирующий оттенок
print()
letters = {
    'k': (0.10, 0.10, 0.10), 'w': (0.75, 0.75, 0.72),
    'r': (0.60, 0.20, 0.16), 'o': (0.72, 0.48, 0.20),
    'y': (0.78, 0.70, 0.34), 'g': (0.28, 0.55, 0.34),
    'c': (0.30, 0.62, 0.62), 'b': (0.24, 0.34, 0.58),
    'm': (0.56, 0.28, 0.48),
}
gx, gy = 24, 14
sm2 = np.asarray(im.resize((gx, gy), Image.LANCZOS)).astype(np.float32) / 255.0
for y in range(gy):
    row = ''
    for x in range(gx):
        r, g, b = sm2[y, x]
        mx = max(r, g, b)
        if mx < 0.10:
            row += '.'; continue
        best, bd = 'w', 9
        for ch, ref in letters.items():
            d = (r - ref[0]) ** 2 + (g - ref[1]) ** 2 + (b - ref[2]) ** 2
            if d < bd: bd, best = d, ch
        row += best
    print(row)
