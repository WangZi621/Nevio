"""Draws the footer's landscape, img/land.svg: the page climbs down from its sky to this valley.
Original artwork made by this script (fixed seeds, so it always draws the same picture).
Run: python3 tools/sky/land.py"""
import math, os, random
W, H = 1920, 460
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'img', 'land.svg')


def ridge(seed, base, amp, rough, step=16, peaks=()):
    r = random.Random(seed)
    ph = [(r.uniform(0, 6.28), f, a) for f, a in ((1.1, 1), (2.3, .55), (4.7, .3), (9.1, .16), (19, .08), (41, .045))]
    pts = []
    for x in range(-step, W + 2 * step, step):
        u = x / W
        y = sum(math.sin(u * f * 6.28 + p) * a * (rough if f > 6 else 1) for p, f, a in ph)
        y = base - amp * (0.5 + 0.32 * y)
        for px, ph_, w in peaks:  # a named mountain: a soft triangle that joins the range
            d = abs(x - px) / w
            if d < 1:
                y -= ph_ * (1 - d) ** 1.35
        pts.append((x, y))
    return pts


def at(pts, x):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x0 <= x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


def fill(pts, color, extra=''):
    d = 'M' + ' '.join(f'{x},{y:.0f}' for x, y in pts) + f' V{H} H{pts[0][0]}Z'
    return f'<path d="{d}" fill="{color}"{extra}/>'


def strokes(pts, seed, n, color, width, length, lo=0, hi=W, op=.5):
    """Short brush strokes that fall down the slope, the way ink landscapes model rock."""
    r = random.Random(seed); out = []
    for _ in range(n):
        x = r.uniform(lo, hi); y = at(pts, x) + r.uniform(2, 10)
        s = (at(pts, min(W, x + 10)) - at(pts, max(0, x - 10))) / 20
        L = length * r.uniform(.4, 1); dx = L * (.35 + .5 * max(-1, min(1, s))) * (1 if s >= 0 else 1)
        dx = L * .55 * (1 if s > 0 else -1); dy = L * (.75 + min(.6, abs(s)))
        out.append(f'M{x:.0f},{y:.0f}q{dx * .3:.0f},{dy * .6:.0f} {dx:.0f},{dy:.0f}')
    return f'<path d="{"".join(out)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" opacity="{op}"/>'


def pine(x, y, h, r):
    """One pine: a trunk and five tiers of boughs, a little uneven, as if brushed."""
    d = f'M{x:.0f},{y:.0f}v{-h * .2:.0f}'
    t = []
    for k in range(5):
        w = h * (.27 - .042 * k) * r.uniform(.88, 1.1); y0 = y - h * (.14 + .165 * k); y1 = y0 - h * .27
        t.append(f'M{x - w:.1f},{y0:.1f}Q{x:.1f},{y0 - h * .05:.1f} {x + w:.1f},{y0:.1f}L{x:.1f},{y1:.1f}Z')
    return d, ''.join(t)


def pines(pts, seed, groups, hmin, hmax, color):
    r = random.Random(seed); trunks, boughs = [], []
    for cx, spread, n in groups:
        for _ in range(n):
            x = r.gauss(cx, spread)
            a, b = pine(x, at(pts, max(0, min(W, x))) + 5, r.uniform(hmin, hmax), r); trunks.append(a); boughs.append(b)
    return f'<path d="{"".join(trunks)}" stroke="{color}" stroke-width="2" fill="none"/><path d="{"".join(boughs)}" fill="{color}"/>'


far = ridge(4, 250, 70, 1, peaks=((560, 118, 330), (760, 60, 240), (1490, 92, 300)))
mid = ridge(11, 292, 66, 1, peaks=((250, 74, 260), (1130, 62, 300), (1780, 82, 260)))
low = ridge(23, 330, 44, .8, peaks=((40, 40, 260), (1360, 30, 320)))
shore = ridge(31, 392, 26, .5, peaks=((330, 40, 420), (1700, 58, 420)))
near = ridge(47, 438, 30, .5, peaks=((90, 44, 380), (1840, 40, 340)))

o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMax slice">',
     '<defs>',
     '<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C3D5EE"/><stop offset="1" stop-color="#EDF3FB"/></linearGradient>',
     '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8FAEDC"/><stop offset="1" stop-color="#DCE8F7"/></linearGradient>',
     '<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5F86CB"/><stop offset=".8" stop-color="#BCD0EC"/></linearGradient>',
     '<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6EFFA"/><stop offset="1" stop-color="#9FBBE4"/></linearGradient>',
     '</defs>']
# the sun, drawn as the mark's lens: a disc in a thin ring
o.append('<circle cx="1010" cy="104" r="44" fill="#FFFFFF"/><circle cx="1010" cy="104" r="52" fill="none" stroke="#9DB9E0" stroke-width="1.5"/>')
o.append(fill(far, 'url(#a)')); o.append(strokes(far, 5, 150, '#8FAEDC', 1.3, 30, op=.55))
o.append(fill(mid, 'url(#b)')); o.append(strokes(mid, 6, 190, '#5C83C8', 1.4, 30, op=.45))
o.append(fill(low, 'url(#c)')); o.append(strokes(low, 7, 170, '#2A52B5', 1.4, 24, op=.35))
o.append(pines(low, 8, ((150, 60, 16), (520, 70, 13), (930, 46, 9), (1390, 80, 18), (1800, 50, 12)), 20, 36, '#3F67B8'))
# the lake
o.append(f'<rect x="0" y="366" width="{W}" height="{H - 366}" fill="url(#w)"/>')
r = random.Random(9)
lines = ''.join(f'M{r.uniform(500, 1400):.0f},{y}h{r.uniform(40, 220):.0f}' for y in range(374, 430, 4) for _ in range(3))
o.append(f'<path d="{lines}" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>')
o.append('<path d="M985,380h50M976,388h68M990,396h40M970,404h76" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".9"/>')
o.append(fill(shore, '#2A52B5')); o.append(strokes(shore, 12, 160, '#9DB9E0', 1.3, 18, op=.35))
o.append(pines(shore, 13, ((130, 80, 15), (430, 60, 11), (1540, 50, 10), (1790, 70, 17)), 44, 78, '#1E3E8E'))
# the clinic: a small house with a light on, by the lake
hx, hy = 1392, at(shore, 1412) + 5
o.append(f'<path d="M{hx},{hy:.0f}v-26h54v26z" fill="#F4F8FC"/><path d="M{hx - 8},{hy - 25:.0f}l35,-20 35,20z" fill="#13265A"/>'
         f'<path d="M{hx + 9},{hy - 18:.0f}h11v10h-11zM{hx + 35},{hy - 18:.0f}h11v10h-11z" fill="#9DB9E0"/><path d="M{hx + 23},{hy:.0f}v-15h9v15z" fill="#2A52B5"/>')
o.append(fill(near, '#13265A'))
o.append(pines(near, 17, ((50, 60, 9), (300, 50, 5), (1660, 40, 4), (1880, 60, 9)), 70, 118, '#13265A'))
o.append('</svg>')
open(OUT, 'w').write(''.join(o))
print('img/land.svg', os.path.getsize(OUT), 'bytes')
