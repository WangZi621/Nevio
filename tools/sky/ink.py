# Ink shapes for the charts: a dry-brush stroke for bars and an ink blot for dots (alpha masks, drawn here, no source art)
import numpy as np
from PIL import Image, ImageFilter
OUT = '/home/user/Nevio/img/sky/'
rng = np.random.default_rng(11)
# Brush stroke: 1200 x 64, bristle streaks along the stroke, ragged at both ends and a little dry in places
W, H = 1200, 64
y = np.linspace(-1, 1, H)[:, None]; x = np.linspace(0, 1, W)[None, :]
bristles = rng.uniform(0.55, 1.0, (H, 1)) * (1 + 0.18 * np.sin(x * rng.uniform(8, 30, (H, 1)) + rng.uniform(0, 6, (H, 1))))
edge = 0.86 + 0.1 * np.sin(x * 23) * np.cos(x * 7) + 0.05 * rng.standard_normal((1, W)).cumsum(axis=1) / 40
body = (np.abs(y) < edge).astype(float)
streak = rng.uniform(0, 1, (H, 1)) ** 3
dry = np.clip(1 - np.maximum(0, (x - 0.82) / 0.18) * (0.4 + 1.2 * streak), 0, 1)
start = np.clip(x / 0.025 + 0.25 * rng.standard_normal((H, 1)), 0, 1)
a = np.clip(body * bristles * dry * start, 0, 1)
img = Image.fromarray((a * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.6))
rgba = Image.new('RGBA', (W, H), (0, 0, 0, 0)); rgba.putalpha(img); rgba.save(OUT + 'brush.webp', 'WEBP', lossless=True)
# Ink blot: 96 x 96, a round drop with a soft, uneven edge
N = 96; yy, xx = np.mgrid[-1:1:N * 1j, -1:1:N * 1j]; ang = np.arctan2(yy, xx); r = np.hypot(xx, yy)
edge = 0.86 + 0.035 * np.sin(ang * 2 + 1.3) + 0.02 * np.sin(ang * 3 + 0.2) + 0.008 * np.sin(ang * 9 + 0.4)
a = np.clip((edge - r) / 0.05, 0, 1) * (0.9 + 0.1 * rng.random((N, N)))
rgba = Image.new('RGBA', (N, N), (0, 0, 0, 0)); rgba.putalpha(Image.fromarray((a * 255).astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(0.5)))
rgba.save(OUT + 'blot.webp', 'WEBP', lossless=True)
print('ok')
