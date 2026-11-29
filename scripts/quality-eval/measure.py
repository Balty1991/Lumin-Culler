"""
Măsurătorile de calitate ale aplicației (claritate, claritatea celor mai clare zone,
expunere, zone arse/înfundate), refăcute în Python la fel ca partea nativă
(ImageMath.kt: imagine 320×320, laplacian pe gri, 1 din 4 pixeli pentru expunere),
pe poze reale cu licență liberă din docs/real-photo-samples și pe variante stricate
controlat din ele: neclare, mișcate, întunecate, de noapte (cu luminile aprinse),
cu fundal topit (subiect clar) și cadre negre (din buzunar).

Ieșirea (src/core/qualityEval.fixture.json) e citită de qualityJudge.eval.test.ts,
care trece cifrele prin judecata REALĂ din aplicație — evaluarea nu are o a doua
copie a regulilor. Nu intră în aplicație: doar testul o citește.

  python3 -m venv .venv && .venv/bin/pip install Pillow numpy
  .venv/bin/python -I scripts/quality-eval/measure.py docs/real-photo-samples src/core/qualityEval.fixture.json
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

SIDE = 320
GRID = 4


def lum(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


def laplacian(g):
    return g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] - 4 * g[1:-1, 1:-1]


def score(var):
    """varianceToSharpnessScore din ImageMath.kt / faceAnalysis.worker.ts."""
    return min(100, int(np.floor(np.sqrt(max(0.0, var)) * 2.2 + 0.5)))


def peak(g):
    """peakTileSharpness: media celor mai clare două zone dintr-o grilă 4×4."""
    h, w = g.shape
    tw, th = w // GRID, h // GRID
    lap = np.zeros_like(g)
    lap[1:-1, 1:-1] = laplacian(g)
    vs = []
    for gy in range(GRID):
        for gx in range(GRID):
            y0, y1 = max(1, gy * th), min(h - 1, (gy + 1) * th)
            x0, x1 = max(1, gx * tw), min(w - 1, (gx + 1) * tw)
            vs.append(float(lap[y0:y1, x0:x1].var()))
    vs.sort()
    return score((vs[-1] + vs[-2]) / 2)


def motion_ratio(g):
    """motionRatio: energia derivatei a doua pe cea mai slabă direcție (din 4) față de cea mai puternică."""
    c = g[1:-1, 1:-1]
    dirs = [
        g[1:-1, :-2] + g[1:-1, 2:] - 2 * c,
        g[:-2, 1:-1] + g[2:, 1:-1] - 2 * c,
        g[:-2, :-2] + g[2:, 2:] - 2 * c,
        g[:-2, 2:] + g[2:, :-2] - 2 * c,
    ]
    e = [float((d ** 2).mean()) for d in dirs]
    hi = max(e)
    return round(min(e) / hi, 3) if hi > 1e-9 else 1.0


def bright_level(sample):
    """brightLevel: luminanța sub care stau 99% din pixeli (0..100), din histograma cu 256 de trepte."""
    hist = np.bincount(np.clip(sample.astype(int), 0, 255), minlength=256)
    need = int(np.ceil(len(sample) * 0.99))
    level = int(np.searchsorted(np.cumsum(hist), need))
    return int(np.floor(level / 255 * 100 + 0.5))


def measure(img):
    small = np.asarray(img.convert('RGB').resize((SIDE, SIDE), Image.BILINEAR), dtype=np.float64)
    g = lum(small)
    sample = g.reshape(-1)[::4]
    return {
        'sharpness': score(float(laplacian(g).var())),
        'peakSharpness': peak(g),
        'motionRatio': motion_ratio(g),
        'brightLevel': bright_level(sample),
        'exposure': int(np.floor(sample.mean() / 255 * 100 + 0.5)),
        'highlightClipping': round(float((sample >= 250).mean()), 4),
        'shadowClipping': round(float((sample <= 5).mean()), 4),
    }


def darken(img, k):
    a = np.asarray(img.convert('RGB'), dtype=np.float64) / 255
    lin = a ** 2.2 * k
    return Image.fromarray(np.clip(lin ** (1 / 2.2) * 255, 0, 255).astype(np.uint8))


def night(img):
    """Noaptea: scena întunecată, dar luminile rămân aprinse (cele mai luminoase 2% din cadru)."""
    a = np.asarray(img.convert('RGB'), dtype=np.float64)
    d = np.asarray(darken(img, 0.06), dtype=np.float64)
    l = lum(a)
    lights = l >= np.percentile(l, 98)
    d[lights] = np.clip(a[lights] * 1.3 + 40, 0, 255)
    return Image.fromarray(d.astype(np.uint8))


def motion(img, px, diagonal=False):
    """Mișcat (aparatul a tremurat): urma în linie dreaptă, orizontală sau pe diagonală."""
    k = max(3, int(px) | 1)
    a = np.asarray(img.convert('RGB'), dtype=np.float64)
    out = np.zeros_like(a)
    for s in range(-(k // 2), k // 2 + 1):
        out += np.roll(np.roll(a, s, axis=1), s, axis=0) if diagonal else np.roll(a, s, axis=1)
    return Image.fromarray((out / k).astype(np.uint8))


def bokeh(img, r):
    """Fundal topit: o zonă centrală (~15% din cadru) rămâne clară, restul e estompat ca de obiectiv."""
    w, h = img.size
    blurred = img.filter(ImageFilter.GaussianBlur(r))
    box = (int(w * 0.33), int(h * 0.28), int(w * 0.67), int(h * 0.72))
    blurred.paste(img.crop(box), box[:2])
    return blurred


def variants(img):
    w, h = img.size
    s = w / SIDE  # rază la scara pozei mari, echivalentă cu pixeli din imaginea de 320
    black = np.clip(np.random.default_rng(1).normal(4, 2, (h, w, 3)), 0, 255).astype(np.uint8)
    return {
        'original': img,
        'blur': img.filter(ImageFilter.GaussianBlur(2.2 * s)),
        'shake': motion(img, 7 * s),
        'shakeSmall': motion(img, 4 * s),
        'shakeDiagonal': motion(img, 6 * s, diagonal=True),
        'dark': darken(img, 0.12),
        'night': night(img),
        'darkBlur': darken(img.filter(ImageFilter.GaussianBlur(2.2 * s)), 0.12),
        'bokeh': bokeh(img, 3.5 * s),
        'black': Image.fromarray(black),
    }


def main(src, out):
    files = []
    for root, _, names in os.walk(src):
        if 'rendered' in root.split(os.sep):
            continue
        files += [os.path.join(root, n) for n in names if n.lower().endswith('.jpg') and n != 'preview.jpg']
    rows = []
    for f in sorted(files, key=os.path.basename):
        img = Image.open(f).convert('RGB')
        if max(img.size) > 1600:
            img.thumbnail((1600, 1600), Image.LANCZOS)
        for name, v in variants(img).items():
            rows.append({'image': os.path.basename(f), 'variant': name, **measure(v)})
    with open(out, 'w') as fh:
        json.dump({'note': 'generat de scripts/quality-eval/measure.py', 'rows': rows}, fh, indent=1)
        fh.write('\n')
    print(f'{len(files)} poze, {len(rows)} măsurători -> {out}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
