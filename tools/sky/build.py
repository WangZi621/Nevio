import re, hashlib, base64
ROOT = '/home/user/Nevio/'; SK = ROOT + 'tools/sky/'
s = open(ROOT + 'index.html').read()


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
    "var t=null;try{t=localStorage.getItem('nevio-sky');}catch(e){}if(t!=='night')document.documentElement.dataset.theme='light';")
s = re.sub(r'<meta name="theme-color" content="[^"]*">', '<meta name="theme-color" content="#FFFFFF">', s, count=1)
s = re.sub(r'<link rel="canonical"[^>]*>\n?', '', s, count=1)
rep('<meta name="viewport"', '<meta name="robots" content="noindex, nofollow">\n<meta name="viewport"')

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
  <filter id="duo-day" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table" tableValues="0.055 1"/><feFuncG type="table" tableValues="0.11 1"/><feFuncB type="table" tableValues="0.32 1"/></feComponentTransfer></filter>
  <filter id="duo-night" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="table" tableValues="0.02 0.83"/><feFuncG type="table" tableValues="0.05 0.89"/><feFuncB type="table" tableValues="0.16 1"/></feComponentTransfer></filter>
</svg>
'''
rep('<canvas id="scan" aria-hidden="true"></canvas>', '<canvas id="scan" aria-hidden="true"></canvas>\n' + DUO)

# ---------- hero ----------
i = s.index('<section class="hero" id="top"'); j = s.index('</section>', i) + len('</section>')
old = s[i:j]
h1 = re.search(r'<h1 id="hero-h">.*?</h1>', old).group(0)
sub = re.search(r'<p class="hero-sub">.*?</p>', old, re.S).group(0)
acts = re.search(r'<div class="actions">.*?</div>', old, re.S).group(0)
HERO = f'''<section class="hero" id="top" aria-labelledby="hero-h">
  <div class="sky" aria-hidden="true"><img class="sky-day" src="img/sky/clouds-day.webp" width="1280" height="758" alt="" fetchpriority="high"><img class="sky-night" src="img/sky/deep-field.webp" width="1280" height="1280" alt="" loading="lazy"></div>
  <div class="wrap hero-grid">
    <div class="hero-top">
    {h1}
    <div class="hero-row">
      {sub}
      {acts}
    </div>
    </div>
    <figure class="lens-plate" id="lens-plate">
      <svg class="speed" id="speed" viewBox="-520 -520 1040 1040" aria-hidden="true" focusable="false"></svg>
      <div class="lens" aria-hidden="true"><i class="moon"></i></div>
      <svg class="lens-ring" viewBox="0 0 100 100" data-ticks="47.6" aria-hidden="true" focusable="false"></svg>
      <figcaption>Galileo's drawing of the moon, 1610. He found its spots by looking closer.</figcaption>
    </figure>
  </div>
  <p class="wrap hero-foot">Runs in your browser, with no uploads. Research stage, not FDA-cleared.</p>
</section>'''
s = s[:i] + HERO + s[j:]

# ---------- privacy: Hooke's microscope inside the room ----------
i = s.index('<div class="band band-2" id="band2"'); j = s.index('</div>', s.index('edge-tag', i)) + len('</div>')
s = s[:i] + '''<figure class="room" id="band2">
    <i aria-hidden="true"></i>
    <span class="room-in" aria-hidden="true">On the clinic's device</span>
    <span class="room-edge" aria-hidden="true">No patient data crosses this line</span>
    <figcaption>Hooke's microscope, 1665. It also did its work where the sample was.</figcaption>
  </figure>''' + s[j:]

# ---------- plates: one engraving under each section's heading ----------
def plate(section, art, ratio, caption):
    global s
    i = s.index(f'<section class="{section}"'); j = s.index('</div>', s.index('sec-head', i))
    s = s[:j] + f'\n    <figure class="plate plate-head"><i style="--art:url(img/sky/{art});aspect-ratio:{ratio}" aria-hidden="true"></i><figcaption>{caption}</figcaption></figure>\n  ' + s[j:]
plate('specimens', 'cork.webp', '900/830', "Cork cells, the first ever named, from Robert Hooke's Micrographia, 1665.")
plate('sites', 'ursa-major.webp', '1200/843', 'Star atlases mapped a figure in points, as a body map does. Ursa Major, from Urania\'s Mirror, 1824.')
plate('inside', 'skin-section.webp', '500/566', "Skin is read in layers too. A section of skin from Gray's Anatomy, 1918.")
i = s.index('<p class="pilot-email">'); j = s.index('</p>', i) + 4
s = s[:j] + '\n      <figure class="plate plate-head plate-pilot"><i style="--art:url(img/sky/hevelius-sky.webp);aspect-ratio:2/1" aria-hidden="true"></i><figcaption>From Johannes Hevelius\'s Selenographia, 1647, an early atlas of the spots on the moon.</figcaption></figure>' + s[j:]

# ---------- how a pilot runs: Galileo's five phases mark the five steps ----------
for n in range(1, 6):
    rep(f'<span class="run-n">{n}</span>', f'<span class="run-n" style="--art:url(img/sky/phase-{n}.webp)"><span class="vh">Step {n}</span></span>')

# ---------- the case: focus lines burst around the lens on every rescore ----------
rep('<svg viewBox="0 0 100 100" aria-hidden="true" data-ticks="44.5">', '<svg class="burst" id="burst" viewBox="-100 -100 200 200" aria-hidden="true" focusable="false"></svg>\n            <svg viewBox="0 0 100 100" aria-hidden="true" data-ticks="44.5">')
rep("    sweep.animate([{ transform: 'translateX(0)', opacity: 1 }", "    window.dispatchEvent(new Event('nevio-rescore'));\n    sweep.animate([{ transform: 'translateX(0)', opacity: 1 }")

# ---------- footer: the horizon ----------
rep('<footer class="site-foot">', '''<div class="horizon" aria-hidden="true"><img class="sky-day" src="img/sky/clouds-day.webp" width="1280" height="758" alt="" loading="lazy"><img class="sky-night" src="img/sky/clouds-night.webp" width="1280" height="758" alt="" loading="lazy"><i class="crescent"></i></div>
<footer class="site-foot">''')
m = re.search(r'(<p>Dermoscopic photos via the ISIC Archive.*?</p>)', s, re.S)
s = s.replace(m.group(1), m.group(1) + '\n        <p class="art-credits">Art in the public domain, recolored: Galileo, Sidereus Nuncius (1610); Robert Hooke, Micrographia (1665); Johannes Hevelius, Selenographia (1647); Gray\'s Anatomy (1918); Sidney Hall, Urania\'s Mirror (1824); John Constable, cloud study; Hubble Ultra Deep Field, NASA, ESA, and the HUDF Team.</p>', 1)

# ---------- labels: the toggle swaps the sky ----------
s = s.replace('data-theme-toggle aria-pressed="false">Light mode</button>', 'data-theme-toggle aria-pressed="false">Night sky</button>')
s = s.replace('data-theme-toggle aria-pressed="false" aria-label="Light mode">', 'data-theme-toggle aria-pressed="false" aria-label="Night sky">')

# ---------- scripts ----------
cut('// ---- the scan layer: one fixed WebGL canvas', '// ---- intro, once a visit', open(SK + 'sky.js').read())
cut('// ---- theme: follows the system setting', '// ---- specimens: pick one to read', open(SK + 'theme.js').read())
rep("  document.documentElement.classList.add('entered');\n", "  document.documentElement.classList.add('entered');\n  window.dispatchEvent(new Event('nevio-entered'));\n")
rep('const RAMP = [[0, [11, 28, 51]], [0.2, [20, 94, 120]], [0.42, [34, 181, 160]], [0.62, [125, 214, 106]], [0.82, [215, 242, 90]], [1, [255, 251, 214]]];',
    'const RAMP = [[0, [8, 16, 48]], [0.2, [20, 40, 122]], [0.42, [33, 71, 214]], [0.62, [91, 141, 239]], [0.82, [176, 205, 250]], [1, [255, 255, 255]]];')
s = s.replace("g.fillStyle = '#D7F25A';", "g.fillStyle = '#A9C4FF';")
s = s.replace("CHARS = ' .:-=+*#%@'", "CHARS = ' \u02d9\u00b7\u2219\u2022\u2726'")

s = s.replace("D[k] = D[k] + (215 - D[k]) * o; D[k + 1] = D[k + 1] + (242 - D[k + 1]) * o; D[k + 2] = D[k + 2] + (90 - D[k + 2]) * o;", "D[k] = D[k] + (236 - D[k]) * o; D[k + 1] = D[k + 1] + (243 - D[k + 1]) * o; D[k + 2] = D[k + 2] + (255 - D[k + 2]) * o;")
s = s.replace("const st = [[0, [5, 8, 10]], [0.3, [8, 40, 44]], [0.6, [18, 140, 128]], [0.85, [47, 224, 198]], [1, [255, 214, 150]]];", "const st = [[0, [5, 10, 32]], [0.3, [12, 28, 84]], [0.6, [33, 71, 214]], [0.85, [127, 170, 245]], [1, [236, 243, 255]]];")
i = s.index("      let ch;\n      if (near > 0.05 && Math.random() < near * 0.7)"); j = s.index("ctx.fillText(ch, cx, cy);", i) + len("ctx.fillText(ch, cx, cy);")
s = s[:i] + """      // A star per cell: bigger and brighter where the letter is solid; the pointer makes them twinkle.
      const tw = near > 0.05 ? Math.random() * near : 0, rr = (0.3 + c * 0.85 + tw * 1.3) * (CW / 9) * 1.7;
      ctx.fillStyle = near > 0.06 ? `rgba(${HOT}, ${(0.45 + 0.55 * near).toFixed(2)})` : `rgba(${COOL}, ${(0.22 + c * 0.62).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 6.2832); ctx.fill();""" + s[j:]
# ---------- the matchup: focus lines burst behind the big figure on every pick ----------
rep('<p class="vs-big"><b><span id="vs-num">', '<p class="vs-big"><b><svg class="vs-lines" id="vs-lines" viewBox="-100 -60 200 120" aria-hidden="true" focusable="false"></svg><span id="vs-num">')
rep("    stage.dataset.mode = v.mode;\n", "    stage.dataset.mode = v.mode;\n    window.dispatchEvent(new Event('nevio-vs'));\n")

# ---------- CSP: hash the inline scripts again ----------
scripts = re.findall(r'<script>(.*?)</script>', s, re.S)
hashes = ["'sha256-" + base64.b64encode(hashlib.sha256(x.encode()).digest()).decode() + "'" for x in scripts]
s = re.sub(r"script-src (?:'sha256-[^']+' ?)+", 'script-src ' + ' '.join(hashes) + ' ', s, count=1)
open(ROOT + 'sky.html', 'w').write(s)
print('sky.html', len(s), 'bytes,', len(hashes), 'script hashes')
