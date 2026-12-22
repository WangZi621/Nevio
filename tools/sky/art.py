import numpy as np
from PIL import Image, ImageOps, ImageFilter
SRC='/tmp/claude-0/art_raw/'; OUT='/home/user/Nevio/img/sky/'
def hexrgb(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],float)
def mask(im, lo, hi, size=None, name=None, q=82, aq=100):
    g = ImageOps.grayscale(im)
    if size: g.thumbnail(size, Image.LANCZOS)
    a = np.asarray(g, float)
    alpha = np.clip((hi - a) / (hi - lo), 0, 1) ** 0.9
    rgba = np.zeros(a.shape + (4,), np.uint8); rgba[..., 3] = (alpha * 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(OUT + name, 'WEBP', quality=q, alpha_quality=aq, method=6)
    print(name, g.size)
def duo(im, dark, light, size=None, name=None, gamma=1.0, contrast=(2, 98), q=80):
    g = ImageOps.grayscale(im.convert('RGB'))
    if size: g = g.resize(size, Image.LANCZOS) if isinstance(size, tuple) and size[1] else g
    a = np.asarray(g, float); lo, hi = np.percentile(a, contrast); t = np.clip((a - lo) / (hi - lo), 0, 1) ** gamma
    d, l = hexrgb(dark), hexrgb(light)
    rgb = d + (l - d) * t[..., None]
    Image.fromarray(rgb.astype(np.uint8), 'RGB').save(OUT + name, 'WEBP', quality=q, method=6)
    print(name, g.size)
gal = Image.open(SRC + 'Galileos_sketches_of_the_moon.png')
cx, cy, r = 1662, 1512, 522
moon = gal.crop((cx - r, cy - r, cx + r, cy + r))
mask(moon, 60, 225, (900, 900), 'moon.webp')
# the first, crescent moon too, for the footer
mask(gal.crop((1020 - 470, 500 - 470, 1020 + 470, 500 + 470)), 60, 225, (520, 520), 'moon-crescent.webp')
mask(Image.open(SRC + 'Hooke-microscope.png'), 50, 235, (675, 750), 'hooke.webp', q=70, aq=60)
mask(Image.open(SRC + 'Gray940.png'), 40, 235, None, 'skin-section.webp')
ur = Image.open(SRC + 'Sidney_Hall_-_Uranias_Mirror_-_Ursa_Major.jpg')
mask(ur, 40, 215, (900, 675), 'ursa-major.webp', q=70, aq=60)
cl = Image.open(SRC + 'John_Constable_-_Cloud_Study_-_Google_Art_Project.jpg')
duo(cl, '#5F8FE0', '#FFFFFF', None, 'clouds-day.webp', gamma=0.85, contrast=(1, 99.5))
duo(cl, '#06102F', '#7E9CE0', None, 'clouds-night.webp', gamma=1.4, contrast=(1, 99.5))
hu = Image.open(SRC + 'Hubble_ultra_deep_field.jpg')
duo(hu, '#040A22', '#E4ECFF', None, 'deep-field.webp', gamma=0.9, contrast=(30, 99.8))

# ---- second pass: cork cells, Hevelius's sky, and Galileo's five phases as step markers ----
cork = Image.open(SRC + 'Cork_Micrographia_Hooke.png')
mask(cork.crop((0, 120, 1280, 1300)), 50, 230, (900, 830), 'cork.webp')
hev = Image.open(SRC + 'Hevelius_Selenographia_frontispiece.png')
mask(hev.crop((0, 0, 1280, 640)), 45, 225, (900, 450), 'hevelius-sky.webp', q=70, aq=60)
centres = [(1080, 500, 488), (590, 1478, 478), (1650, 1500, 478), (576, 2350, 478), (1640, 2385, 478)]
for n, (x, y, r) in enumerate(centres, 1):
    mask(gal.crop((x - r, y - r, x + r, y + r)), 60, 225, (160, 160), f'phase-{n}.webp')
