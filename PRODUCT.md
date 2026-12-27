# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: leads of primary care practices and community health centers in southeastern Pennsylvania who could run a free research pilot starting 2027. They are deciding whether Nevio is real enough, safe enough and simple enough to try in their clinic.

Also reading the same page: competition judges (Conrad and Diamond Challenge, December 2026) and dermatologists checking whether the science is honest.

## Product Purpose

Nevio is an AI skin-lesion triage tool for primary care. A clinician photographs a skin spot through a clip-on dermatoscope and enters up to 17 patient details. Nevio returns three scores (melanoma, other skin cancer, benign) and one triage suggestion: Refer urgently, Refer for review, or Routine follow-up. The clinician decides.

The website's one job: get a clinic to request a free research pilot after believing the result is real.

## Positioning

The model reads the photo together with the patient's details (an EfficientNet-B4 image branch plus a 17-feature patient branch), and it runs entirely on the clinic's own computer or phone in the browser, so photos and patient details never leave the room. About 21 MB, offline after the first load.

## Operating Context

Used during a normal primary care visit: photograph the spot through a clip-on dermatoscope, add the patient's details, read the scores and suggestion, print a referral note. Pilot clinics get a dermatoscope for the study, in-person setup and staff training, and a summary comparing Nevio's suggestions with dermatologists' decisions and biopsy results.

## Capabilities and Constraints

- Research stage. Not FDA-cleared or approved, not for sale, does not diagnose. Say triage, scores, suggests.
- Classes, with these names: melanoma; other skin cancer (basal and squamous cell carcinoma); benign.
- The site is one static index.html with inline CSS and vanilla JS, no build step or framework, served by GitHub Pages. It must load fast on a clinic computer and a phone.
- The pilot form posts to the FORM_ENDPOINT setting (FormSubmit) with a copyable fallback; the endpoint does not change without Jason's say-so.
- Never on the site: pricing, revenue, funding needs or FDA cost plans; the patent; "backed by" or "funded by" (the one approved wording is "awards and funding from" Thermo Fisher Scientific, Johnson & Johnson and Merck); head-to-head claims against other products; "diagnoses", "detects cancer", "93% accurate", "FDA approved"; a personal email address in visible text.

## Brand Commitments

- Name: Nevio.
- Team, first names only: Jason (CEO and CTO), Daisy (marketing and outreach), Kenny (COO), James (CFO).
- Jason asked to keep the real app phone scene and a short intro animation on first load.
- No lesion photo as the first thing on load.

## Evidence on Hand

v11, the newest model (Jason's training chat, Dec 2, 2026), scored on the held-out half of MIDAS (Stanford; biopsy-confirmed; dermatoscope and camera photos), split by patient. Retrospective, not a clinical study. Specificity fixed at 80%.

- Lead with the wins over published AI (Jason, Dec 2, 2026: lead with the strongest numbers): beats ADAE (ISIC 2020 winner), Han et al. 2020 and ModelDerm on the same outside datasets; melanoma AUC 0.92 on MIDAS dermatoscope photos; on par with dermatologists using a dermatoscope. Keep each number tied to its dataset and keep the camera-photo gap as one short clause.
- Never claim 0.95 AUC, beating DermaSensor or beating Stanford: no source for any of them (re-checked Dec 3, 2026: v11's results log has no AUC of 0.95+; its best is 0.941 on validation; Korea melanoma is about 0.933). Since Dec 3 (Jason's ask) the site shows both side by side, never as "beats": Stanford's DDI study (Daneshjou et al., Sci Adv 2022: three published AIs fell from 0.88-0.94 on their own tests to 0.56-0.67 on DDI) vs v11 0.79 on MIDAS camera photos; DermaSensor (DERM-SUCCESS, 1,579 lesions: 95.5% sensitivity, 20.7% specificity) vs v11 on Derm7pt lesions (97.6% referred, 35.4% benign cleared). Always say the photos and patients differ.
- v11's dedicated patient-data branch (built into the network, trained with details randomly blanked) beat the ISIC 2024 winners' recipe (separate gradient-boosted model on image score + patient fields) on all three outside tests, cancer AUC ours vs theirs: PAD 0.886 vs 0.814, Korea 0.922 vs 0.913, MIDAS 0.821 vs 0.787 (gaps +0.072/+0.008/+0.035, significant, their recipe tuned on each test set; photo-only 0.844/0.901/0.806; runs/stack_probe.txt in the training chat). Lead with the absolute AUCs, not the gaps (Jason, Dec 3: the gaps read as tiny). Fine to lead with. Don't say v11 refers 97%+ of cancers on every outside test: Derm7pt is 92.5% from the dermatoscope photo alone (97.6% referred, 35.4% of benign cleared, with both photos per lesion). v10's 0.955 Korea melanoma AUC belongs to a dropped model; leave it out unless Jason asks.
- Dermatoscope photos: cancer AUC 0.881; 81.9% of cancers caught. Dermatologists in the MIDAS study: 78%. Different subsets, so say "on par" or "about as often", never "better than dermatologists".
- All MIDAS photos, camera photos included: cancer AUC 0.828, 66.8% caught (cropped from full-size photos; 0.821 and 64.5% from the stored smaller copies). Always say camera photos still trail dermatologists.
- Against published AI on the same datasets (side by side, not head-to-head): ModelDerm 0.68 vs v11 0.79 (MIDAS camera, cancer AUC); ADAE, ISIC 2020 winner, 0.82 vs 0.92 (MIDAS dermatoscope, melanoma AUC); Han et al. 2020 0.86 vs 0.92 (Korea, cancer AUC).
- The home evidence grids: 164 of 200 cancers (v11, 81.9%, dermatoscope) beside 156 of 200 (dermatologists, 78%, MIDAS study). Natural frequencies, not counts.
- v11 is not packaged for the browser yet. The demo and app run v3, so v3's numbers below stay wherever they describe what the demo or app does, labelled as v3.

v3, the model in the demo and app:
v3's results, corrected in December 2026: lead with the 1,473 held-out ISIC images whose patient and lesion appear nowhere in training. The full test set (9,080 images; 36,320 for training) shares lesions with training. It is not a clinical study.

- New patients: melanoma AUC 0.900, three-class AUC 88.2% (an AUC, never "accuracy"), three-class accuracy 72.8%. Full test set: 0.940, 93.2%, 78.6%.
- At a 27.8% cutoff on new patients: melanoma sensitivity 80.3%, specificity 80.8% (full test set 90.0% and 81.5%).
- One real case, ISIC_5700648 (biopsy-confirmed melanoma in situ, MSK, CC BY), scored step by step by the real model: photo only 6/18/75 Refer for review; plus looks like a mole 74/24/2 Refer urgently; plus age 65, female 72/27/2 Refer urgently; plus head or neck 82/17/2 Refer urgently.
- Assets: img/app-*.webp (real research app screenshots), img/specimens/*.webp (eight biopsy-confirmed ISIC samples, CC BY credits in the footer), img/mis-5700648.jpg (the case photo).
- Recognition: first place in Computer Science, 2026 Delaware Valley Science Fair; paper accepted to IEEE HealthCom 2026.
- No customers, testimonials, clinical study results or partner logos exist. Do not invent any.

## Product Principles

1. Show the real thing: the real model's real outputs, the real app, real biopsy-confirmed images.
2. Honest about limits: research stage, one held-out split, few images of darker skin; say so plainly.
3. The clinician decides; Nevio suggests.
4. Privacy is a mechanism, not a promise: the model runs on the device.

## Accessibility & Inclusion

WCAG AA contrast, keyboard accessible with visible focus, works at 375 px wide, respects reduced motion, and reads without JavaScript.
