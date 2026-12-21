import re, hashlib, base64
import os
ROOT = os.environ.get('NEVIO_ROOT', '/home/user/Nevio/'); SK = ROOT + 'tools/sky/'
# The source is classic.html (the dark site, kept as the backup); the output is the live home page, index.html.
s = open(ROOT + 'classic.html').read()


def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (s.count(a), a[:100])
    s = s.replace(a, b)


def cut(start, end, new):
    global s
    i = s.index(start); j = s.index(end, i)
    s = s[:i] + new + s[j:]


# ---------- head ----------
rep("var t=null;try{t=localStorage.getItem('nevio-theme-choice');}catch(e){}if(t==='light'||(t!=='dark'&&window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches))document.documentElement.dataset.theme='light';",
    "document.documentElement.dataset.theme='light';")
s = re.sub(r'<meta name="theme-color" content="[^"]*">', '<meta name="theme-color" content="#FFFFFF">', s, count=1)
s = s.replace('Nevio: know which skin lesions need a dermatologist first, over an illustrated skin cross-section"', 'Nevio: the headline Which lesion can\u2019t wait? over a Chinese ink landscape printed in cobalt"')
rep('<meta name="robots" content="noindex">\n', '')  # the source is kept out of search; the home page is not

# ---------- styles: hard-coded colors follow the tokens ----------
i = s.index('<style>'); j = s.index('</style>', i)
css = s[i:j]
def mix(var):
    return lambda m: f'color-mix(in srgb, var({var}) {round(float(m.group(1)) * 100)}%, transparent)'
css = re.sub(r'rgba\(226, 240, 236, ([0-9.]+)\)', mix('--text'), css)
css = re.sub(r'rgba\(10, 2[02], (?:20|18), ([0-9.]+)\)', mix('--text'), css)
css = re.sub(r'rgba\(127, 140, 137, ([0-9.]+)\)', mix('--accent-text'), css)
css = re.sub(r'rgba\(5, 8, 10, ([0-9.]+)\)', mix('--ground'), css)
css = css.replace('#121B1E', 'var(--raised-2)').replace('#0A0F11', 'var(--raised)').replace('#24302F', 'var(--line-2)')
css = css.replace('</style>', '')
css += open(SK + 'sky.css').read()
s = s[:i] + css + s[j:]

# ---------- body: duotone filters for photos ----------
DUO = '''<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <filter id="duo-day" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table" tableValues="0.24 1"/><feFuncG type="table" tableValues="0.37 1"/><feFuncB type="table" tableValues="0.70 1"/></feComponentTransfer></filter>
  <filter id="duo-night" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table" tableValues="0.02 0.83"/><feFuncG type="table" tableValues="0.05 0.89"/><feFuncB type="table" tableValues="0.16 1"/></feComponentTransfer></filter>
</svg>
'''
rep('<canvas id="scan" aria-hidden="true"></canvas>', DUO + '<div class="ground" aria-hidden="true"><img src="img/art/sky-ground.webp" width="1200" height="2844" alt="" decoding="async"></div>\n')
s = re.sub(r'\s*<button class="nav-theme"[^>]*>.*?</button>', '', s, count=1, flags=re.S)
s = re.sub(r'\s*<button class="theme-btn"[^>]*>.*?</button>', '', s, count=1, flags=re.S)

# ---------- header: a sign-in for enrolled clinics ----------
rep('      <a href="#faq">FAQ</a>\n', '      <a href="#faq">FAQ</a>\n      <a href="signin.html" class="nav-in">Sign in</a>\n')

# ---------- hero ----------
i = s.index('<section class="hero" id="top"'); j = s.index('</section>', i) + len('</section>')
old = s[i:j]
h1 = '<h1 id="hero-h">Look closer</h1>'
sub = '<p class="hero-sub">Most skin AI scores only the photo. Nevio adds a second neural network for the patient\'s details, then suggests how soon to refer. The clinician decides.</p>'
acts = re.search(r'<div class="actions">.*?</div>', old, re.S).group(0)
HERO = f'''<section class="hero" id="top" aria-labelledby="hero-h">
 <div class="hz-stage">
  <div class="sky" aria-hidden="true"><img src="img/art/shen-clouds.webp" width="2600" height="1887" alt="" fetchpriority="high"></div>
  <div class="sky-color" aria-hidden="true"><img src="img/art/shen-clouds-color.webp" width="2600" height="1887" alt="" decoding="async"></div>
  <canvas class="swarm" id="swarm" aria-hidden="true"></canvas>
  <svg class="speed hero-speed" id="speed" viewBox="-320 -320 640 640" aria-hidden="true" focusable="false"></svg>
  <div class="wrap hero-head">
    <h1 id="hero-h"><span class="hz-l">Which lesion</span> <span class="hz-r">can\u2019t wait?</span></h1>
    <p class="hero-sub">Most skin AI scores only the photo. Nevio adds a second neural network for the patient\u2019s details, then suggests how soon to refer. The clinician decides.</p>
    {acts}
  </div>
  <div class="hz-ring" aria-hidden="true"></div>
  <div class="hz-portal" id="hz-portal">
   <div class="hz-inside">
    <div class="hz-disc" aria-hidden="true"><canvas id="hz-map" width="640" height="640"></canvas></div>
  <div class="wrap hero-stage">
    <figure class="app" id="hero-card" data-mode="details" data-tone="urgent">
      <div class="app-bar" aria-hidden="true"><i></i><i></i><i></i><span class="app-title"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22.5" style="fill:var(--cobalt)"/><circle cx="24" cy="24" r="18" fill="none" stroke="#fff" stroke-width="1.4"/><circle cx="26" cy="18.4" r="4.4" fill="#fff"/><path d="M11.5 27h21M17 31.5h19M14 36h12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>Nevio</span><span class="app-case" id="hp-case">Sample ISIC_5700648</span></div>
      <div class="app-body">
        <div class="app-lens">
          <div class="app-scope"><canvas class="hc-map" id="hp-map" width="300" height="300" aria-hidden="true"></canvas><svg class="app-ticks" viewBox="0 0 100 100" data-ticks="47.6" aria-hidden="true" focusable="false"></svg></div>
          <p><b id="hp-name">Melanoma in situ</b><span id="hp-bx">Biopsy-confirmed melanoma, ISIC Archive</span></p>
          <div class="hp-pick" id="hp-pick" role="group" aria-label="Pick one of eight biopsy-confirmed samples"></div>
        </div>
        <div class="app-model">
          <div class="seg hc-seg" role="group" aria-label="What the model is given"><button type="button" data-mode="photo" aria-pressed="false">Photo only</button><button type="button" data-mode="details" aria-pressed="true">With patient details</button></div>
          <p class="hp-given"><span>Patient details</span><b id="hp-given">65, female, head or neck, looks like a mole</b></p>
          <div class="hp-layers" id="hp-layers">
            <p class="hp-lh">Image network<span>1,792</span></p><canvas data-l="img" aria-hidden="true"></canvas>
            <p class="hp-lh">Patient network<span>256, 128, 64</span></p><canvas data-l="m1" aria-hidden="true"></canvas><canvas data-l="m2" aria-hidden="true"></canvas><canvas data-l="m3" aria-hidden="true"></canvas>
            <p class="hp-lh">Combining layers<span>768, 384, 128</span></p><canvas data-l="h1" aria-hidden="true"></canvas><canvas data-l="h2" aria-hidden="true"></canvas><canvas data-l="h3" aria-hidden="true"></canvas>
          </div>
        </div>
        <div class="app-result">
          <p class="app-h">Scores <span class="hp-count" id="hp-count" aria-hidden="true"></span></p>
          <ul class="hc-scores" aria-hidden="true">
            <li data-k="0"><span>Melanoma</span><b><span class="hc-n">82</span>%</b><span class="track"><span class="fill" style="--v:0.82"></span><span class="cut" aria-hidden="true"></span></span></li>
            <li data-k="1"><span>Benign</span><b><span class="hc-n">17</span>%</b><span class="track"><span class="fill" style="--v:0.17"></span></span></li>
            <li data-k="2"><span>Other skin cancer</span><b><span class="hc-n">2</span>%</b><span class="track"><span class="fill" style="--v:0.02"></span></span></li>
          </ul>
          <p class="hc-verdict" data-tone="urgent" aria-hidden="true"><strong id="hp-word">Refer urgently</strong></p>
          <p class="vh" id="hp-sr" aria-live="polite">Melanoma 82%, benign 17%, other skin cancer 2%: Refer urgently.</p>
        </div>
      </div>
      <figcaption id="hp-cap">Real layer outputs and scores of the research model in our live demo, on eight biopsy-confirmed samples, with the patient\u2019s details left blank and then added. Pick a sample, then switch. <button type="button" class="hp-run" id="hp-run" hidden>Run it live on this device</button></figcaption>
      <div class="hp-load" id="hp-load" role="status" aria-live="polite" hidden>
        <div class="hp-load-in">
          <p class="hp-load-t" id="hp-load-t">Loading the research model</p>
          <p class="hp-load-s" id="hp-load-s">Downloading it once. It runs here, on this device, and nothing is uploaded.</p>
          <div class="hp-bar" aria-hidden="true"><i id="hp-bar"></i></div>
          <p class="hp-load-n" id="hp-load-n" aria-hidden="true"></p>
        </div>
      </div>
    </figure>
  </div>
   </div>
  </div>
  <p class="hz-hint" aria-hidden="true">Scroll to look closer</p>
  <div class="wrap hero-foot"><p>Runs in your browser, with no uploads. Research stage, not FDA-cleared.</p><p class="label"><span class="medium">Room I \u00b7 Ink painting</span><b>The Thousand Acres of Clouds</b>, from Twelve Views of Tiger Hill, Shen Zhou, China, after 1490. Ink on paper, printed here in cobalt; under the pointer it shows its own ink. Cleveland Museum of Art.</p></div>
 </div>
</section>'''
s = s[:i] + HERO + s[j:]

MARK_OLD = '<circle cx="24" cy="24" r="18.5" fill="none" style="stroke:var(--text)" stroke-width="3"/><path d="M10 28.5h28" style="stroke:var(--accent-text)" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="19.5" r="4" style="fill:var(--text)"/>'
MARK_NEW = '<circle cx="24" cy="24" r="22.5" style="fill:var(--cobalt)"/><circle cx="24" cy="24" r="18" fill="none" stroke="#fff" stroke-width="1.4"/><circle cx="26" cy="18.4" r="4.4" fill="#fff"/><path d="M11.5 27h21M17 31.5h19M14 36h12" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>'
rep(MARK_OLD, MARK_NEW, 3)
rep('<link rel="icon" href="img/mark.svg" type="image/svg+xml">', '<link rel="icon" href="img/sky/mark.svg" type="image/svg+xml">')

# ---------- privacy: Hooke's microscope inside the room ----------
i = s.index('<div class="band band-2" id="band2"'); j = s.index('</div>', s.index('edge-tag', i)) + len('</div>')
s = s[:i] + '''<figure class="room" id="band2">
    <i aria-hidden="true"></i>
    <span class="room-in" aria-hidden="true">On the clinic's device</span>
    <span class="room-edge" aria-hidden="true">No patient data crosses this line</span>
    <figcaption><span class="medium">Room VII \u00b7 Engraving</span>Hooke's microscope, 1665. It also did its work where the sample was.</figcaption>
  </figure>''' + s[j:]

# ---------- plates: one engraving under each section's heading ----------
def plate(section, art, ratio, caption):
    global s
    i = s.index(f'<section class="{section}"'); j = s.index('</div>', s.index('sec-head', i))
    s = s[:j] + f'\n    <figure class="plate plate-head"><i style="--art:url(img/sky/{art});aspect-ratio:{ratio}" aria-hidden="true"></i><figcaption>{caption}</figcaption></figure>\n  ' + s[j:]
plate('sites', 'ursa-major.webp', '1200/843', '<span class="medium">Room IV \u00b7 Star atlas</span>Star atlases mapped a figure in points, as a body map does. Ursa Major, from Urania\'s Mirror, 1824.')
i = s.index('<p class="pilot-email">'); j = s.index('</p>', i) + 4
s = s[:j] + '\n      <figure class="plate plate-head plate-pilot"><i style="--art:url(img/sky/hevelius-sky.webp);aspect-ratio:2/1" aria-hidden="true"></i><figcaption><span class="medium">Room XII \u00b7 Book engraving</span>From Johannes Hevelius\'s Selenographia, 1647, an early atlas of the spots on the moon.</figcaption></figure>' + s[j:]

i = s.index('<section class="pnet"'); j = s.index('</div>', s.index('sec-head', i))
s = s[:j] + '\n    <figure class="plate plate-head"><img class="medallion" src="img/art/hygieia.webp" width="900" height="900" loading="lazy" alt="Wedgwood jasper medallion: white classical figures in relief on blue, offering to Hygieia"><figcaption><span class="medium">Room V \u00b7 Jasperware</span>Medallion with Sacrifice to Hygieia, the Greek goddess of health. Wedgwood, late 18th century. Art Institute of Chicago.</figcaption></figure>\n  ' + s[j:]

def plate_img(section, src, w, h, alt, caption, cls=''):
    global s
    i = s.index(f'<section class="{section}"'); j = s.index('</div>', s.index('sec-head', i))
    s = s[:j] + f'\n    <figure class="plate plate-head plate-art {cls}"><img src="img/art/{src}" width="{w}" height="{h}" loading="lazy" alt="{alt}"><figcaption>{caption}</figcaption></figure>\n  ' + s[j:]
plate_img('specimens', 'atkins-fern.webp', 900, 1321, "Cyanotype by Anna Atkins: white silhouettes of fern fronds on Prussian blue",
          '<span class="medium">Room II \u00b7 Cyanotype</span><b>Scolopendrium Vulgare</b>, Anna Atkins, 1852 to 1854. She laid specimens on light-sensitive paper to record them exactly. Cleveland Museum of Art.', 'as-made')
plate_img('inside', 'iznik-tiles.webp', 900, 893, "Four Iznik wall tiles painted with blue, turquoise, and green flowers",
          '<span class="medium">Room IX \u00b7 Iznik tile</span><b>Wall Tiles</b>, Iznik, Ottoman Turkey, 1600s. A whole wall built from a few repeated motifs, as early layers learn small ones. Cleveland Museum of Art.', 'as-made')
# Evidence: Urania, the muse of astronomy, who measures
i = s.index('<section class="evidence"'); j = s.index('</div>', s.index('sec-head', i))
s = s[:j] + '\n    <figure class="plate plate-head plate-art"><img src="img/art/urania.webp" width="900" height="1422" loading="lazy" alt="Engraving of Urania, the muse of astronomy, holding a sphere"><figcaption><span class="medium">Room VIII \u00b7 Italian prints and drawings</span><b>Urania</b>, the muse of astronomy, holding the heavens up to measure them. Tarocchi engraving, before 1467. Cleveland Museum of Art.</figcaption></figure>\n  ' + s[j:]
# Questions: a Wedgwood jasper plaque beside the answers
i = s.index('<div class="faq" id="faq">')
s = s[:i] + '''<figure class="plaque" data-room="XIII" data-medium="Porcelain">
      <img src="img/art/immortals-plate.webp" width="1000" height="897" loading="lazy" alt="Porcelain plate painted with a pavilion on an island in waves, cranes, and immortals">
      <figcaption class="label"><span class="medium">Room XIII \u00b7 Porcelain</span><b>Plate with Isle of the Immortals</b>, Jingdezhen kilns, China, 1723 to 1735. Painted in underglaze cobalt blue, the color this page is printed in. Cleveland Museum of Art.</figcaption>
    </figure>

    ''' + s[i:]

def band(before, art, w, h, label, room, medium):
    global s
    rep(f'<section class="{before}"', f'''<figure class="band-art" aria-label="{label}" data-room="{room}" data-medium="{medium}"><img src="img/art/{art}" width="{w}" height="{h}" alt="" loading="lazy"><figcaption class="label"><span class="medium">Room {room} \u00b7 {medium}</span>{label}</figcaption></figure>

<section class="{before}"''')
band('how', 'hiroshige-rain.webp', 2400, 1171, 'Night Rain at the Azuma Shrine, Utagawa Hiroshige, mid-1830s. Woodblock print, printed here in cobalt. Cleveland Museum of Art.', 'VI', 'Woodblock print')
band('evidence', 'tiepolo-cupids.webp', 2000, 1499, 'Cupid in the Clouds with Attendant Cherubs, Giovanni Domenico Tiepolo, 1757 or after. Pen and wash. Cleveland Museum of Art.', 'VIII', 'Italian prints and drawings')
band('team', 'marville-sky.webp', 2400, 1718, 'Sky Study, Paris, Charles Marville, 1856 to 1857. Albumen print from a glass negative. Cleveland Museum of Art.', 'X', 'Photograph')
band('runs', 'boudin-sky.webp', 2400, 1811, 'Seascape with Open Sky, Eug\u00e8ne Boudin, France, 1860. Oil on wood. Cleveland Museum of Art.', 'XI', 'Oil painting')

for sec, room, medium in (('hero', 'I', 'Ink painting'), ('specimens', 'II', 'Cyanotype'), ('case', 'III', 'Dermoscopy'), ('sites', 'IV', 'Star atlas'),
                          ('pnet', 'V', 'Jasperware'), ('how', 'VI', 'Woodblock print'), ('privacy', 'VII', 'Engraving'), ('evidence', 'VIII', 'Italian prints and drawings'),
                          ('inside', 'IX', 'Iznik tile'), ('team', 'X', 'Photograph'), ('runs', 'XI', 'Oil painting'), ('pilot', 'XII', 'Book engraving')):
    rep(f'<section class="{sec}"', f'<section data-room="{room}" data-medium="{medium}" class="{sec}"')
# The room sign: which room of the museum of blue the visitor is standing in
rep('<main id="main">', '<p class="room-sign" id="room-sign" aria-hidden="true"><b>I</b><span>Ink painting</span></p>\n<main id="main">')

# ---------- the case: its readout is a mounted card, from the steps to the verdict ----------
i = s.index('<div class="inputs"'); s = s[:i] + '<div class="case-card">\n          ' + s[i:]
i = s.index('<div class="verdict"'); j = s.index('</div>', i) + len('</div>'); s = s[:j] + '\n          </div>' + s[j:]

# ---------- the collection: every work on the page, hung salon style on one cobalt wall before the footer ----------
WORKS = [  # (room anchor, numeral, file, kind, cols, rows, title, maker)
    ('#top', 'I', 'img/art/shen-clouds.webp', 'img', 5, 6, 'The Thousand Acres of Clouds', 'Shen Zhou, China, after 1490'),
    ('#how', 'VI', 'img/art/hiroshige-rain.webp', 'img', 4, 3, 'Night Rain at the Azuma Shrine', 'Utagawa Hiroshige, Japan, 1830s'),
    ('#specimens', 'II', 'img/art/atkins-fern.webp', 'img', 2, 5, 'Scolopendrium Vulgare', 'Anna Atkins, England, 1852 to 1854'),
    ('#runs', 'XI', 'img/art/boudin-sky.webp', 'img', 4, 5, 'Seascape with Open Sky', 'Eug\u00e8ne Boudin, France, 1860'),
    ('#faq', 'XIII', 'img/art/immortals-plate.webp', 'obj', 3, 4, 'Plate with Isle of the Immortals', 'Jingdezhen kilns, China, 1723 to 1735'),
    ('#inside', 'IX', 'img/art/iznik-tiles.webp', 'img', 3, 5, 'Wall Tiles', 'Iznik, Ottoman Turkey, 1600s'),
    ('#evidence', 'VIII', 'img/art/urania.webp', 'img', 2, 5, 'Urania', 'Tarocchi engraving, Italy, before 1467'),
    ('#evidence', 'VIII', 'img/art/tiepolo-cupids.webp', 'img', 4, 5, 'Cupid in the Clouds', 'Domenico Tiepolo, Venice, 1757 or after'),
    ('#patient-network', 'V', 'img/art/hygieia.webp', 'obj', 2, 3, 'Medallion with Sacrifice to Hygieia', 'Wedgwood, England, late 1700s'),
    ('#sites', 'IV', 'img/sky/ursa-major.webp', 'mask', 3, 3, 'Ursa Major', "Urania's Mirror, London, 1824"),
    ('#team', 'X', 'img/art/marville-sky.webp', 'img', 3, 3, 'Sky Study, Paris', 'Charles Marville, France, 1856 to 1857'),
    ('#privacy', 'VII', 'img/sky/hooke.webp', 'mask', 2, 3, 'Microscope', 'Robert Hooke, Micrographia, London, 1665'),
    ('#pilot', 'XII', 'img/sky/hevelius-sky.webp', 'mask', 4, 3, 'Selenographia', 'Johannes Hevelius, Danzig, 1647'),
    ('#case', 'III', 'img/specimens/ISIC_5700648.webp', 'duo', 2, 3, 'Melanoma in situ', 'Dermoscopic photograph, ISIC Archive, MSK'),
]
def hang(w, i):
    a, n, src, kind, c, r, title, maker = w
    art = f'<i class="fw-mask" style="--art:url({src})"></i>' if kind == 'mask' else f'<img src="{src}" alt="" loading="lazy" decoding="async">'
    return (f'<a class="fw fw-k-{kind}" href="{a}" style="--fc:{c};--fr:{r};--i:{i}" data-s="{[-0.07, 0.05, -0.03, 0.08, -0.05, 0.03][i % 6]}">'
            f'<span class="fw-frame">{art}</span><span class="fw-label"><b>{title}</b>{maker}<span class="fw-room">Room {n}</span></span></a>')
WALL = ''.join(hang(w, i) for i, w in enumerate(WORKS))
i = s.index('</main>')
s = s[:i] + f'''<section class="salon" id="collection" aria-labelledby="salon-h">
  <div class="wrap">
    <div class="salon-head"><h2 class="h2" id="salon-h">The collection</h2><p class="lead">Fourteen works hang in this page\u2019s rooms, from China, Japan, Ottoman Turkey, Italy, France, Poland, and England, beside the clinic\u2019s own medium, a dermoscopic photograph. Pick one to visit its room.</p></div>
    <div class="salon-wall">{WALL}</div>
  </div>
</section>
''' + s[i:]

# ---------- walls: each room's work, printed large in the sky's tones, stays behind the room as you walk through ----------
for sec, art, w, h in (('specimens', 'wall-atkins', 1400, 2057), ('pnet', 'wall-hygieia', 1012, 1012), ('how', 'wall-hiroshige', 2000, 1004),
                       ('evidence', 'wall-tiepolo', 2000, 1499), ('inside', 'wall-iznik-night', 1400, 1390), ('pilot', 'wall-hevelius', 1280, 2157)):
    i = s.index(f'class="{sec}"'); j = s.index('>', i) + 1
    s = s[:j] + f'\n  <div class="wall wall-{sec}" aria-hidden="true"><img src="img/art/{art}.webp" width="{w}" height="{h}" alt="" loading="lazy" decoding="async"></div>' + s[j:]

# ---------- how a pilot runs: Galileo's five phases mark the five steps ----------
for n in range(1, 6):
    rep(f'<span class="run-n">{n}</span>', f'<span class="run-n" style="--art:url(img/sky/phase-{n}.webp)"><span class="vh">Step {n}</span></span>')

# ---------- the case: focus lines burst around the lens on every rescore ----------
rep('<svg viewBox="0 0 100 100" aria-hidden="true" data-ticks="44.5">', '<svg class="burst" id="burst" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false"></svg>\n            <svg viewBox="0 0 100 100" aria-hidden="true" data-ticks="44.5">')
rep("    sweep.animate([{ transform: 'translateX(0)', opacity: 1 }", "    window.dispatchEvent(new Event('nevio-rescore'));\n    sweep.animate([{ transform: 'translateX(0)', opacity: 1 }")

# ---------- footer: the horizon ----------
m = re.search(r'(<p>Dermoscopic photos via the ISIC Archive.*?</p>)', s, re.S)
s = s.replace(m.group(1), m.group(1) + '\n        <p class="art-credits">Art in the public domain, some of it printed here in cobalt. Cleveland Museum of Art (CC0): Eug\u00e8ne Boudin, Seascape with Open Sky (1860); Anna Atkins, Scolopendrium Vulgare (1852 to 1854); Shen Zhou, The Thousand Acres of Clouds (after 1490); Utagawa Hiroshige, Night Rain at the Azuma Shrine (mid-1830s); Giovanni Domenico Tiepolo, Cupid in the Clouds with Attendant Cherubs (1757 or after); Tarocchi engraving, Urania (before 1467); Wall Tiles, Iznik (1600s); Charles Marville, Sky Study, Paris (1856 to 1857); Plate with Isle of the Immortals, Jingdezhen (1723 to 1735); anonymous cloud studies (1800s). Art Institute of Chicago (CC0): Wedgwood, Medallion with Sacrifice to Hygieia (late 18th century); J. M. W. Turner, Study of Clouds. Wikimedia Commons: Galileo, Sidereus Nuncius (1610); Robert Hooke, Micrographia (1665); Johannes Hevelius, Selenographia (1647); Sidney Hall, Urania\'s Mirror (1824).</p>', 1)


# ---------- scrolling with momentum: every wheel and trackpad glides (touch keeps its own) ----------
rep("      const notched = e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));\n      if (!notched || inScroller(e.target)", "      if (inScroller(e.target)")
rep("cur += (target - cur) * (1 - Math.exp(-dt / 110));", "cur += (target - cur) * (1 - Math.exp(-dt / 150));")

# ---------- the hero runs the real model: module scripts from this site, and WebAssembly ----------
s = re.sub(r"(<meta http-equiv=\"Content-Security-Policy\" content=\"[^\"]*?script-src )", r"\1'self' 'wasm-unsafe-eval' ", s, count=1)

# ---------- scripts ----------
cut('// ---- the scan layer: one fixed WebGL canvas', '// ---- intro, once a visit', open(SK + 'sky.js').read())
cut('// ---- theme: follows the system setting', '// ---- specimens: pick one to read', open(SK + 'theme.js').read())
rep("  document.documentElement.classList.add('entered');\n", "  document.documentElement.classList.add('entered');\n  window.dispatchEvent(new Event('nevio-entered'));\n")
rep('const RAMP = [[0, [11, 28, 51]], [0.2, [20, 94, 120]], [0.42, [34, 181, 160]], [0.62, [125, 214, 106]], [0.82, [215, 242, 90]], [1, [255, 251, 214]]];',
    'const RAMP = [[0, [244, 248, 252]], [0.2, [210, 224, 244]], [0.42, [157, 185, 224]], [0.62, [92, 131, 200]], [0.82, [42, 82, 181]], [1, [30, 62, 142]]];')
s = s.replace("g.fillStyle = '#D7F25A';", "g.fillStyle = '#2A52B5';")
s = s.replace("D[k] = c[0] * w; D[k + 1] = c[1] * w; D[k + 2] = c[2] * w; D[k + 3] = 255;", "D[k] = 255 + (c[0] - 255) * w; D[k + 1] = 255 + (c[1] - 255) * w; D[k + 2] = 255 + (c[2] - 255) * w; D[k + 3] = 255;")
s = s.replace("CHARS = ' .:-=+*#%@'", "CHARS = ' \u02d9\u00b7\u2219\u2022\u2726'")

s = s.replace("D[k] = D[k] + (215 - D[k]) * o; D[k + 1] = D[k + 1] + (242 - D[k + 1]) * o; D[k + 2] = D[k + 2] + (90 - D[k + 2]) * o;", "D[k] = D[k] + (42 - D[k]) * o; D[k + 1] = D[k + 1] + (82 - D[k + 1]) * o; D[k + 2] = D[k + 2] + (181 - D[k + 2]) * o;")
s = s.replace("const st = [[0, [5, 8, 10]], [0.3, [8, 40, 44]], [0.6, [18, 140, 128]], [0.85, [47, 224, 198]], [1, [255, 214, 150]]];", "const st = [[0, [250, 252, 255]], [0.3, [222, 232, 246]], [0.6, [157, 185, 224]], [0.85, [60, 98, 180]], [1, [28, 42, 71]]];")
i = s.index("      let ch;\n      if (near > 0.05 && Math.random() < near * 0.7)"); j = s.index("ctx.fillText(ch, cx, cy);", i) + len("ctx.fillText(ch, cx, cy);")
s = s[:i] + """      // A star per cell: bigger and brighter where the letter is solid; the pointer makes them twinkle.
      const tw = near > 0.05 ? Math.random() * near : 0, rr = (0.3 + c * 0.85 + tw * 1.3) * (CW / 9) * 1.7;
      ctx.fillStyle = near > 0.06 ? `rgba(${HOT}, ${(0.45 + 0.55 * near).toFixed(2)})` : `rgba(${COOL}, ${(0.22 + c * 0.62).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.fill();""" + s[j:]
# ---------- the matchup: focus lines burst behind the big figure on every pick ----------
rep('<p class="vs-big"><b><span id="vs-num">', '<p class="vs-big"><b><svg class="vs-lines" id="vs-lines" viewBox="-100 -60 200 120" aria-hidden="true" focusable="false"></svg><span id="vs-num">')
rep("    stage.dataset.mode = v.mode;\n", "    stage.dataset.mode = v.mode;\n    window.dispatchEvent(new Event('nevio-vs'));\n")

# ---------- speed and fit (Dec 21: "slow and clunky on other computers", wide monitors "don't fit") ----------
# Lite mode for phones, tablets and modest computers, sizes read once instead of every scroll frame, and the
# colour print fetched only where a mouse can reveal it. The styles are in fit.css.
rep("const fine = window.matchMedia('(hover: hover) and (pointer: fine)');",
"""const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
// Lite: phones, tablets and modest computers get the same page without the effects that redraw on every scroll frame
// (the drifting sky, painting drift, wind streaks, ink swarm, the lens portal). A slow first second turns it on too.
const LITE = (() => { try { const n = navigator, c = n.connection || {}; return !!(reduce.matches || c.saveData || !fine.matches || (n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4) || /[?&]lite\\b/.test(location.search)); } catch (e) { return false; } })();
if (LITE) document.documentElement.classList.add('lite');
const calm = { get matches() { return reduce.matches || document.documentElement.classList.contains('lite'); } };
if (!LITE && !/[?&]full\\b/.test(location.search)) addEventListener('load', () => {
  let n = 0, t0 = 0, slow = 0;
  const f = t => { if (t0) { if (t - t0 > 34) slow++; } t0 = t; if (++n < 48) requestAnimationFrame(f); else if (slow > 12) document.documentElement.classList.add('lite'); };
  setTimeout(() => requestAnimationFrame(f), 600);
}, { once: true });""")
m = re.search(r"  const img = \$\('\.ground img'\); if \(!img \|\| reduce\.matches\) return;\n  let tick = false;\n  const move = \(\) => \{.*?\};\n  window\.addEventListener\('scroll', \(\) => \{ if \(!tick\) \{ tick = true; requestAnimationFrame\(move\); \} \}, \{ passive: true \}\);\n  window\.addEventListener\('resize', move\); move\(\);", s, re.S)
rep(m.group(0), """  const img = $('.ground img'); if (!img || calm.matches) return;
  let tick = false, span = 0, doc = 1;
  // Sizes are read once and again on resize, never on every scroll frame.
  const measure = () => { span = Math.max(0, img.offsetHeight - innerHeight); doc = Math.max(1, document.documentElement.scrollHeight - innerHeight); };
  const move = () => { tick = false; if (calm.matches) { img.parentNode.style.removeProperty('--gp'); return; } img.parentNode.style.setProperty('--gp', (clamp(scrollY / doc, 0, 1) * span).toFixed(1)); };
  window.addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
  window.addEventListener('resize', () => { measure(); move(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); move(); }).observe(document.body);
  measure(); move();""")
rep("const bands = $$('.band-art'); if (!bands.length || reduce.matches) return;", "const bands = $$('.band-art'); if (!bands.length || calm.matches) return;")
rep("const move = () => { tick = false; const vh = innerHeight; bands.forEach(", "const move = () => { tick = false; if (calm.matches) return; const vh = innerHeight; bands.forEach(")
_i = s.index("// ---- speed lines: wind streaks cross the sky"); _j = s.index("if (reduce.matches) return;", _i)
s = s[:_j] + "if (calm.matches) return;" + s[_j + len("if (reduce.matches) return;"):]
rep("if (reduce.matches || !('IntersectionObserver' in window)) { wall.classList.add('hung'); return; }", "if (calm.matches || !('IntersectionObserver' in window)) { wall.classList.add('hung'); return; }")
_i = s.index("// Ink swarm: particles sit on the painting"); _j = s.rindex("if (reduce.matches) return;", 0, _i)
s = s[:_j] + "if (calm.matches) return;" + s[_j + len("if (reduce.matches) return;"):]
rep("const wideEnough = () => innerWidth >= 900 && innerHeight >= 620 && !reduce.matches;", "const wideEnough = () => innerWidth >= 900 && innerHeight >= 620 && !calm.matches;")
rep("    if (!reduce.matches) {\n      scope.style.setProperty('--zoom'", "    if (!calm.matches) {\n      scope.style.setProperty('--zoom'")
m = re.search(r'<img src="img/art/shen-clouds-color\.webp"([^>]*)>', s)
rep(m.group(0), '<img data-src="img/art/shen-clouds-color.webp"' + m.group(1) + '>')
rep("// ---- the painting under the pointer:", "// The colour print loads only where a mouse can reveal it, after the page has loaded.\naddEventListener('load', () => { const c = document.querySelector('.sky-color img[data-src]'); if (c && fine.matches && !calm.matches) setTimeout(() => { c.src = c.dataset.src; }, 400); }, { once: true });\n// ---- the painting under the pointer:")
_i = s.rindex('</style>', 0, s.index('<body'))
s = s[:_i] + open(SK + 'fit.css').read() + s[_i:]
s = s.replace('<a href="signin.html" class="nav-in">Sign in</a>', '<a href="signin.html" class="nav-in">Sign up</a>')

# ---------- CSP: hash the inline scripts again ----------
scripts = re.findall(r'<script>(.*?)</script>', s, re.S)
hashes = ["'sha256-" + base64.b64encode(hashlib.sha256(x.encode()).digest()).decode() + "'" for x in scripts]
s = re.sub(r"script-src ((?:'self' |'wasm-unsafe-eval' )*)(?:'sha256-[^']+' ?)+", lambda m: 'script-src ' + m.group(1) + ' '.join(hashes) + ' ', s, count=1)
open(ROOT + 'index.html', 'w').write(s)
print('index.html', len(s), 'bytes,', len(hashes), 'script hashes')
