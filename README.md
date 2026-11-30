# Nevio website

Static site: the home page (index.html) plus plain reading pages (research.html, pilot.html, about.html,
privacy.html) that share assets/page.css. No build step.

Deploy: GitHub Pages, Settings > Pages > Deploy from branch > main / (root).

Pilot form: requests are stored by the signup API in `api/` (Cloudflare Worker + D1); set it up with
`api/README.md`, then point the page at it with `node api/configure-page.mjs --api <url>`. Until then the
form emails requests through FORM_ENDPOINT (FormSubmit). Privacy notice: `privacy.html`.

Security: see SECURITY.md. If you edit an inline script in index.html, run `node api/configure-page.mjs --hashes`
to refresh the script hashes in its Content-Security-Policy, or the page's scripts will not run.
