# Recolors the museum art for the Sky design system. Sources are CC0 / public domain:
# Cleveland Museum of Art Open Access and the Art Institute of Chicago (see the footer credits).
import numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFilter
SRC = '/tmp/claude-0/museum/raw/'; OUT = '/home/user/Nevio/img/art/'
def hexrgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)
def save(im, name, q=78):
    im.save(OUT + name, 'WEBP', quality=q, method=6); print(name, im.size)
def trim(im, f):
    w, h = im.size; return im.crop((int(w * f), int(h * f), int(w * (1 - f)), int(h * (1 - f))))
def duo(im, dark, light, gamma=1.0, lo_hi=(1, 99.5)):
    g = np.asarray(ImageOps.grayscale(im), float); lo, hi = np.percentile(g, lo_hi)
    t = np.clip((g - lo) / max(1, hi - lo), 0, 1) ** gamma; d, l = hexrgb(dark), hexrgb(light)
    return Image.fromarray((d + (l - d) * t[..., None]).astype(np.uint8), 'RGB')
def cool(im, amount=0.35):
    # Pull warm tones toward the sky: keep the painting, lose the orange.
    a = np.asarray(im.convert('RGB'), float); g = a.mean(axis=2, keepdims=True)
    warm = np.clip((a[..., 0:1] - a[..., 2:3]) / 80, 0, 1)
    sky = g * np.array([0.93, 0.97, 1.06])
    return Image.fromarray(np.clip(a * (1 - warm * amount) + sky * warm * amount, 0, 255).astype(np.uint8))
def fit(im, w): im = im.copy(); im.thumbnail((w, w * 4), Image.LANCZOS); return im

# Hero: Boudin's open sky, cooled a little
b = trim(Image.open(SRC + 'boudin-hq.jpg').convert('RGB'), 0.035)
save(fit(cool(b, 0.5), 2400), 'boudin-sky.webp', 76)
# Sky bands: watercolor cloud studies and Marville's sky, as blue duotone
save(fit(duo(trim(Image.open(SRC + 'cloudc-hq.jpg'), 0.03), '#5C83C8', '#FFFFFF', 0.8), 2400), 'clouds-study-1.webp')
c2 = Image.open(SRC + 'cloude-hq.jpg'); w, h = c2.size
save(fit(duo(c2.crop((int(w * 0.115), int(h * 0.31), int(w * 0.885), int(h * 0.82))), '#5C83C8', '#FFFFFF', 0.8), 2400), 'clouds-study-2.webp')
save(fit(duo(Image.open(SRC + 'marville-hq.jpg'), '#24417C', '#F2F7FD', 1.15), 2400), 'marville-sky.webp')
# Figures in clouds: Domenico Tiepolo's cupids and G. B. Tiepolo's ceiling, printed in cobalt
save(fit(duo(Image.open(SRC + 'dtiepolo-hq.jpg'), '#2B54B8', '#FFFFFF', 1.25, (1, 97)), 2000), 'tiepolo-cupids.webp')
save(fit(duo(Image.open(SRC + 'tiepolo-hq.jpg'), '#22458F', '#F2F7FD', 0.9), 1400), 'tiepolo-ceiling.webp')
save(fit(duo(Image.open(SRC + 'ferretti-ceiling.jpg'), '#22458F', '#F2F7FD', 0.9), 1400), 'ferretti-ceiling.webp')
# The moon, photographed in 1896, in cobalt
m = Image.open(SRC + 'loewy-hq.jpg'); w, h = m.size
moon = m.crop((int(w * 0.13), int(h * 0.12), int(w * 0.87), int(h * 0.80)))
save(fit(duo(moon, '#1E3A7A', '#F4F8FE', 0.95, (2, 99.8)), 1100), 'moon-photo.webp')
# Hygieia in Wedgwood jasper: the medallion cut out on a transparent ground, colors as made
for name, out, r in (('hygieia-medallion.jpg', 'hygieia.webp', 0.282), ('hygieia-button.jpg', 'hygieia-small.webp', 0.3)):
    im = Image.open(SRC + name).convert('RGB'); w, h = im.size; s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    a, b = int(s * (0.5 - r)), int(s * (0.5 + r))
    mk = Image.new('L', (s, s), 0); ImageDraw.Draw(mk).ellipse((a, b - (b - a), b, b), fill=255)
    im.putalpha(mk.filter(ImageFilter.GaussianBlur(1.5)))
    im = im.crop((a - 4, a - 4, b + 4, b + 4))
    save(fit(im, 900), out, 84)
# Turner's clouds on blue paper, for the footer, as made
save(fit(trim(Image.open(SRC + 'turner-clouds.jpg').convert('RGB'), 0.06), 2000), 'turner-clouds.webp')
