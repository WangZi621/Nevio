"""Puts the one header, footer, and shared styles on every page.

    python3 tools/site/pages.py        # after changing header.html, footer.html, or shared.css

The home page takes the same files when it is built (tools/sky/build.py calls top() and bottom()).
"""
import hashlib, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..', '')
PAGES = ['demo', 'research', 'pilot', 'hardware', 'about', 'signin', 'privacy', 'terms', 'accessibility', '404']
read = lambda name: open(os.path.join(HERE, name)).read()


def top(page=''):
    """The header, with the page the visitor is on marked."""
    html = read('header.html').rstrip('\n')
    return f'<!-- top -->\n{html}\n<!-- /top -->'.replace(f'<a href="/{page}.html">', f'<a href="/{page}.html" aria-current="page">') if page else f'<!-- top -->\n{html}\n<!-- /top -->'


def bottom(credits=''):
    return '<!-- foot -->\n' + read('footer.html').rstrip('\n').replace('    <!-- credits -->\n', credits) + '\n<!-- /foot -->'


def swap(s, start, end, new, old):
    """Replaces what is between the markers, or `old` (a pattern) the first time."""
    if start in s:
        i, j = s.index(start), s.index(end) + len(end)
        return s[:i] + new + s[j:]
    out, n = re.subn(old, lambda m: new, s, count=1, flags=re.S)
    assert n == 1, old
    return out


def main():
    path = f'{ROOT}assets/page.css'; s = open(path).read(); a, b = '/* shared: from tools/site/shared.css */', '/* end shared */'
    block = f'{a}\n{read("shared.css").rstrip()}\n{b}'
    s = s[:s.index(a)] + block + s[s.index(b) + len(b):] if a in s else s.rstrip() + '\n\n' + block + '\n'
    open(path, 'w').write(s)
    # Browsers and Cloudflare keep the style file for four hours, so its address changes whenever its content does.
    version = hashlib.sha256(s.encode()).hexdigest()[:8]
    for page in PAGES:
        path = f'{ROOT}{page}.html'; s = open(path).read()
        s = swap(s, '<!-- top -->', '<!-- /top -->', top(page), r'(<a class="skip"[^\n]*\n+)?<header class="head">.*?</header>')
        s = swap(s, '<!-- foot -->', '<!-- /foot -->', bottom(), r'<footer class="foot">.*?</footer>')
        if '<body id="top">' not in s:
            s = s.replace('<body>', '<body id="top">', 1)
        s = re.sub(r'(href="/assets/page\.css)(\?v=\w+)?"', rf'\1?v={version}"', s)
        open(path, 'w').write(s)
    print('header, footer, and styles placed on', len(PAGES), 'pages')


if __name__ == '__main__':
    main()
