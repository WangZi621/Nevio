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
# Marville's sky, as blue duotone, for the band before the team
save(fit(duo(Image.open(SRC + 'marville-hq.jpg'), '#24417C', '#F2F7FD', 1.15), 2400), 'marville-sky.webp')
# Figures in clouds: Domenico Tiepolo's cupids, printed in cobalt
save(fit(duo(Image.open(SRC + 'dtiepolo-hq.jpg'), '#2B54B8', '#FFFFFF', 1.25, (1, 97)), 2000), 'tiepolo-cupids.webp')
# Hygieia in Wedgwood jasper: the medallion cut out on a transparent ground, colors as made
for name, out, r in (('hygieia-medallion.jpg', 'hygieia.webp', 0.282),):
    im = Image.open(SRC + name).convert('RGB'); w, h = im.size; s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    a, b = int(s * (0.5 - r)), int(s * (0.5 + r))
    mk = Image.new('L', (s, s), 0); ImageDraw.Draw(mk).ellipse((a, b - (b - a), b, b), fill=255)
    im.putalpha(mk.filter(ImageFilter.GaussianBlur(1.5)))
    im = im.crop((a - 4, a - 4, b + 4, b + 4))
    save(fit(im, 900), out, 84)

# ---- v4: the lens, the page's sky and more pieces ----
# The page's sky: watercolor cloud studies stacked into one tall, very pale strip that the whole page scrolls through
def pale(im, w=1600):
    im = fit(im.convert('RGB'), w); im = im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)
    return duo(im, '#7A9FD7', '#F4F8FE', 0.78, (1, 99.5))
def crop(n, box): im = Image.open(SRC + n); w, h = im.size; return im.crop((int(w * box[0]), int(h * box[1]), int(w * box[2]), int(h * box[3])))
parts = [pale(crop(*a)) for a in (('marville-hq.jpg', (.04, .04, .96, .7)), ('cloudc-hq.jpg', (.11, .1, .89, .88)), ('cloude-hq.jpg', (.115, .31, .885, .82)),
                                    ('turner-clouds.jpg', (.08, .08, .92, .92)), ('cloud-b.jpg', (.05, .08, .95, .92)), ('marville-hq.jpg', (.04, .3, .96, .96)))]
W = 1600; ov = 360
H = sum(p.height for p in parts) - ov * (len(parts) - 1) + ov
canvas = np.full((H, W, 3), hexrgb('#F7FAFE'), float); y = ov
for p in parts:
    a = np.asarray(p, float); h = a.shape[0]
    # Each study fades in over the one before it, so the sky runs on without white seams
    ramp = np.ones(h); ramp[:ov] = np.linspace(0, 1, ov) ** 1.2; ramp = ramp[:, None, None]
    canvas[y:y + h] = canvas[y:y + h] * (1 - ramp) + a * ramp
    y += h - ov
# A collector's stamp on one study would read as a mark on the page: fill it with the paper around it
yy, xx = np.ogrid[:H, :W]
for cx, cy, r in ((1553, 2373, 46),):
    ring = ((xx - cx) ** 2 + (yy - cy) ** 2 < (r + 30) ** 2) & ((xx - cx) ** 2 + (yy - cy) ** 2 >= r ** 2)
    canvas[(xx - cx) ** 2 + (yy - cy) ** 2 < r ** 2] = canvas[ring].mean(axis=0)
g = Image.fromarray(canvas.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
save(g.resize((1200, int(H * 1200 / W)), Image.LANCZOS), 'sky-ground.webp', 70)
# Urania, muse of astronomy, engraved before 1467, in cobalt ink on paper
u = Image.open(SRC + 'urania.jpg'); w, h = u.size
save(fit(duo(u.crop((int(w * .1), int(h * .04), int(w * .9), int(h * .965))), '#1E3E8E', '#FFFFFF', 1.1, (1, 96)), 900), 'urania.webp', 80)

# ---- revision 5: a museum of blue, one tradition per room ----
R5 = '/tmp/claude-0/museum/raw5/'
# Cyanotype, as made: Anna Atkins's hart's-tongue fern, 1852-54
at = Image.open(R5 + 'atkins.jpg').convert('RGB'); w, h = at.size
save(fit(at.crop((int(w * .035), int(h * .025), int(w * .965), int(h * .975))), 900), 'atkins-fern.webp', 82)
# Jingdezhen porcelain, as made: the Isle of the Immortals plate, cut from its studio ground
pl = Image.open(R5 + 'immortals-plate.jpg').convert('RGB'); box = (575, 722, 2838, 2752)
pl = pl.crop(box); w, h = pl.size
mk = Image.new('L', (w, h), 0); ImageDraw.Draw(mk).ellipse((3, 3, w - 4, h - 4), fill=255)
pl.putalpha(mk.filter(ImageFilter.GaussianBlur(2))); save(fit(pl, 1000), 'immortals-plate.webp', 84)
# Iznik fritware, as made: four wall tiles, trimmed to the glaze
tl = Image.open(R5 + 'wall-tiles.jpg').convert('RGB'); w, h = tl.size
save(fit(tl.crop((int(w * .058), int(h * .055), int(w * .935), int(h * .94))), 900), 'iznik-tiles.webp', 82)
# Woodblock print, printed in cobalt: Hiroshige's night rain, as a band
hr = Image.open(R5 + 'hiro-night.jpg'); w, h = hr.size
save(fit(duo(hr.crop((int(w * .03), int(h * .22), int(w * .97), int(h * .93))), '#1E3E8E', '#F6F9FE', 1.0, (1, 99.5)), 2400), 'hiroshige-rain.webp', 78)

# ---- revision 6: the hero is an ink skyscape, and the controls are made of sky ----
R6 = '/tmp/claude-0/museum/raw6/'
# Shen Zhou, The Thousand Acres of Clouds (after 1490), printed in cobalt and white for the hero
sz = Image.open(R6 + 'thousand-clouds.jpg'); w, h = sz.size
save(fit(duo(sz.crop((int(w * .022), int(h * .03), int(w * .978), int(h * .97))), '#1B3A86', '#F7FAFE', 0.9, (0.6, 99.7)), 2600), 'shen-clouds.webp', 80)
# Button skies: a strip of watercolor cloud, deep for the cobalt button and pale for the ghost button
cl = Image.open(SRC + 'cloudc-hq.jpg'); w, h = cl.size; strip = cl.crop((int(w * .08), int(h * .3), int(w * .92), int(h * .62)))
save(fit(duo(strip, '#1A3780', '#4D78D4', 1.0, (1, 99)), 900), 'btn-sky.webp', 76)
save(fit(duo(strip, '#D3E0F4', '#FFFFFF', 1.0, (1, 99)), 900), 'btn-mist.webp', 76)
# Walls: each room's work printed large in the sky's own tones (never darker than the sky), so text in ink reads anywhere on it
def wall(im, w=1800, gamma=0.9):
    return fit(duo(im.convert('RGB'), '#86A8DA', '#F5F9FE', gamma, (1, 99.5)), w)
A = '/tmp/claude-0/art_raw/'
save(wall(Image.open(R5 + 'atkins.jpg').crop((80, 80, 2285, 3320)), 1400), 'wall-atkins.webp', 70)
hy = Image.open(SRC + 'hygieia-medallion.jpg'); w, h = hy.size; s0 = min(w, h)
save(wall(hy.crop(((w - s0) // 2 + int(s0 * .2), (h - s0) // 2 + int(s0 * .2), (w + s0) // 2 - int(s0 * .2), (h + s0) // 2 - int(s0 * .2))), 1400, 0.8), 'wall-hygieia.webp', 70)
hw = Image.open(R5 + 'hiro-night.jpg'); w, h = hw.size
save(wall(hw.crop((int(w * .03), int(h * .2), int(w * .97), int(h * .93))), 2000), 'wall-hiroshige.webp', 70)
save(wall(Image.open(SRC + 'dtiepolo-hq.jpg'), 2000, 1.1), 'wall-tiepolo.webp', 70)
tw = Image.open(R5 + 'wall-tiles.jpg'); w, h = tw.size
save(wall(tw.crop((int(w * .058), int(h * .055), int(w * .935), int(h * .94))), 1400, 0.85), 'wall-iznik.webp', 70)
save(wall(Image.open(A + 'Hevelius_Selenographia_frontispiece.png'), 1600, 1.0), 'wall-hevelius.webp', 70)
# The hero painting in its own colors, cooled a little, revealed under the pointer
sc = Image.open(R6 + 'thousand-clouds.jpg'); w, h = sc.size
save(fit(cool(sc.crop((int(w * .022), int(h * .03), int(w * .978), int(h * .97))).convert('RGB'), 0.55), 2600), 'shen-clouds-color.webp', 80)
# The night room: the Iznik tiles drawn in glowing cobalt on deep ink
tn = Image.open(R5 + 'wall-tiles.jpg'); w, h = tn.size
save(fit(duo(tn.crop((int(w * .058), int(h * .055), int(w * .935), int(h * .94))), '#0E1B3D', '#5D82D6', 1.2, (1, 99.5)), 1400), 'wall-iznik-night.webp', 70)
