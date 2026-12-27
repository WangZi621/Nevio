# Nevio: AI skin lesion triage for primary care clinics

**Website: [nevio.systems](https://nevio.systems)**

Nevio is a research-stage AI skin lesion triage tool for primary care clinics. A clinician photographs a skin
spot through a clip-on dermatoscope and enters up to 17 patient details. Nevio returns three scores (melanoma,
other skin cancer, benign) and one suggestion: Refer urgently, Refer for review, or Routine follow-up. The model
runs in the browser on the clinic's own phone, so photos never leave the room. It is not FDA-cleared
and it does not diagnose; the clinician decides.

Nevio's newest model, v11, scored higher than the ISIC 2020 winner (ADAE), Han et al. 2020 and ModelDerm on the
same outside datasets, with a melanoma AUC of 0.92 on MIDAS dermatoscope photos (ADAE: 0.82). Its dedicated patient-data
branch beat the method the ISIC 2024 winners used on all three outside test sets. On held-out
patients in MIDAS it reached a cancer AUC of 0.881 on dermatoscope photos and caught 81.9% of cancers at 80% specificity, against 78% for dermatologists in the MIDAS
study. Across all photos, camera photos included, it reached 0.828 and 66.8%. The demo and app still run v3
(melanoma AUC 0.900 on ISIC images of patients it never trained on) until v11 is packaged. These are retrospective tests, not a
clinical study. [How Nevio was built and tested](https://nevio.systems/research.html) has the model, the data, the
results and their limits.

- First place in Computer Science, 2026 Delaware Valley Science Fair
- Paper accepted to IEEE HealthCom 2026 and presented in New York, October 2026
- Free research pilots for primary care practices and community health centers in southeastern Pennsylvania,
  starting 2027: [nevio.systems/pilot.html](https://nevio.systems/pilot.html)
- Contact: hello@nevio.systems

## This repository

The public website, and the pilot's working parts. No build step.

- The site: the home page (index.html), the live demo (demo.html) and plain reading pages (research.html,
  pilot.html, about.html, privacy.html, terms.html, accessibility.html) that share assets/page.css.
- `app/`: the Nevio pilot app for clinicians at enrolled sites, at https://nevio.systems/app/ behind a
  Cloudflare Access sign-in. It installs like an app, works offline, keeps cases on the device, and shows
  whether Nevio is working from the sites' de-identified exports. Tests: `node --test app/test/*.test.mjs`.
- `api/`: the pilot request API and the team's pilot pipeline (Cloudflare Workers + D1).
- `pilot-kit/`: the study protocol outline, IRB checklist, letter of interest, participant information,
  training guide and data dictionary.

Deploy: GitHub Pages, Settings > Pages > Deploy from branch > main / (root).

Pilot form: requests are stored by the signup API in `api/` (Cloudflare Worker + D1); set it up with
`api/README.md`, then point the page at it with `node api/configure-page.mjs --api <url>`. Until then the
form emails requests through FORM_ENDPOINT (FormSubmit). Privacy notice: `privacy.html`.

Security: see SECURITY.md. If you edit an inline script in index.html, run `node api/configure-page.mjs --hashes`
to refresh the script hashes in its Content-Security-Policy, or the page's scripts will not run.
