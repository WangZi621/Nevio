# Study protocol outline

A starting point for the principal investigator and the IRB. The final protocol is the principal investigator's document; change anything here that the IRB or the investigator asks for.

**Working title:** Nevio, an on-device AI triage aid for skin lesions in primary care: a prospective multi-site pilot study

**Sponsor:** Nevio (nevio.systems). **Principal investigator:** a licensed clinician with an academic or health-system affiliation (to be named). **Sites:** primary care practices and community health centers in southeastern Pennsylvania.

## 1. Background

Primary care clinicians see most skin concerns first and decide which spots need a dermatologist, and how soon. Nevio is research software that reads a dermoscopic photo of a skin lesion and up to 17 patient details, returns three scores (melanoma, other skin cancer, benign) and suggests one of three actions: refer urgently, refer for review, or routine follow-up. It runs in a web browser on the clinic's own device and sends nothing anywhere.

On 1,473 biopsy-confirmed ISIC Archive images of patients it never trained on, the melanoma score had an AUC of 0.900, and at a 27.8% cutoff it flagged 80.3% of melanomas (sensitivity) while leaving 80.8% of other lesions unflagged (specificity). (The full test set of 9,080 images gave 0.940, 90.0%, and 81.5%, but it shares lesions with the training images.) Those are retrospective results on public images, with few images of darker skin. They are not clinical evidence; this pilot is the first test in clinics. These figures are for v3, the model the pilot app runs. A newer model, v11, caught 81.9% of cancers on dermatoscope photos at 80% specificity in a held-out half of the MIDAS dataset (dermatologists in that study: 78%); if v11 replaces v3 before the pilot, this section will be updated.

## 2. Aims

**Primary:** the sensitivity and specificity of Nevio's "refer urgently" suggestion for melanoma, against the reference standard, in lesions primary care clinicians consider assessing.

**Secondary:**
- sensitivity and specificity of any referral (urgent or review) for any skin cancer;
- the same measures for the clinicians' own decision before seeing Nevio, and their final decision after it (does Nevio change decisions, and for better or worse);
- agreement between Nevio's suggestion and the dermatologist's view of how urgently the lesion needed seeing (linear weighted kappa);
- all of the above by Fitzpatrick skin type group (I and II, III and IV, V and VI);
- feasibility: enrollment rate, photo quality failures, time per case, completeness of outcomes, and clinicians' feedback.

## 3. Design

Prospective, multi-site, paired design. For each lesion the clinician records their own triage decision first, then sees Nevio's suggestion, then records a final decision. Patients receive standard care whatever Nevio suggests: the clinician makes every decision, and any lesion the clinician is concerned about is referred as it would be without the study.

## 4. Participants

**Inclusion:** adults (18 or older) seen at a participating site with at least one skin lesion the clinician decides to assess, who give informed consent.

**Exclusion:** lesions that cannot be photographed with the dermatoscope (for example on mucosa, under nails, or ulcerated and bleeding); a lesion already biopsied or treated; patients unable to consent.

One lesion per patient visit, chosen by the clinician before any photo is taken, to avoid selecting lesions by the score.

## 5. Procedures

1. Consent by the study's consent process.
2. A dermoscopic photo through a clip-on polarized dermatoscope, in the Nevio pilot app. The app checks focus, exposure, and contrast; the clinician retakes a photo that fails, or records that it was used anyway.
3. Patient details the model reads (age, sex, body site, whether the lesion looks like a mole, diameter, Fitzpatrick skin type), each optional.
4. The clinician's own triage decision, before Nevio.
5. Nevio's three scores and suggestion, shown on the device.
6. The clinician's final decision, which decides the patient's care.
7. The app gives a case ID, which the clinician writes in the patient's record.
8. **Reference standard.** Every enrolled lesion is assessed by a study dermatologist (in person or by store-and-forward teledermatology under the site's usual process) within eight weeks, blinded to Nevio's suggestion, who records how urgently it needed seeing and a clinical diagnosis. Lesions biopsied on clinical grounds have the histopathology result recorded. The reference class is the biopsy result where there is one, otherwise the dermatologist's diagnosis. Assessing every lesion, not only referred ones, avoids verification bias in specificity.
9. The site records these outcomes against the case ID in the app.

## 6. Measures and analysis

All proportions with Wilson 95% confidence intervals; agreement as linear weighted kappa over the three triage levels. Changes from the first to the final decision are counted, and classed as better or worse against the reference standard (melanoma should be sent urgently; other skin cancer referred; benign lesions kept to routine follow-up). The pilot app computes these from the sites' exports, and the statistician repeats them from the same files.

**Sample size.** This is a feasibility pilot, not powered for a definitive accuracy claim. A target of 300 lesions across sites is suggested; with melanoma making up a small share of lesions seen in primary care, the melanoma sensitivity estimate will have a wide interval, and the protocol should say so. The pilot's results size the next study.

## 7. Data

- No photos are stored. The app scores the photo on the device and keeps only the scores.
- Cases are kept on the clinic's devices. The monthly export contains no names, dates of birth, record numbers, photos, or full dates (the year only; ages of 90 or more grouped), meeting the HIPAA Safe Harbor standard for de-identified data.
- The link between case ID and patient stays in the clinic's own records and is never sent to the sponsor.
- Exports are sent to the sponsor as the data agreement with each site says, and kept for two years after the study ends (21 CFR 812.140).
- The column definitions are in [data-dictionary.md](data-dictionary.md).

## 8. Risk

Proposed determination: **non-significant risk** under 21 CFR 812.3(m). Nevio is not implanted, does not support or sustain life, and is not of substantial importance in diagnosing disease or preventing impairment of health in this study, because the clinician makes every decision with standard care unchanged, every lesion is also assessed by a study dermatologist, and Nevio's output is advisory. The main risk is that a clinician is falsely reassured by a "routine follow-up" suggestion; the clinician's first decision is recorded before Nevio is shown, the protocol instructs that any lesion the clinician is concerned about is referred regardless, and every lesion gets a dermatologist's assessment. A second risk is loss of privacy, minimized by the de-identified design above.

The IRB makes the significant or non-significant risk decision. If it decides the study is significant risk, an IDE application to FDA is needed before the study starts.

## 9. Regulatory

- Investigational device labeling, shown in the app, on the referral note, and here: "CAUTION: Investigational device. Limited by Federal (or United States) law to investigational use." (21 CFR 812.5)
- Informed consent under 21 CFR 50; IRB review under 21 CFR 56; the abbreviated requirements of 21 CFR 812.2(b) for a non-significant risk study.
- No promotion or commercialization of Nevio during the study (21 CFR 812.7). Nevio is free to sites.
- Adverse events: any missed cancer found later, or any harm the clinician links to the study, is reported to the principal investigator within 5 business days and to the IRB as it requires.

## 10. Stopping and review

The principal investigator reviews outcomes after every 50 lesions with a reference result. If Nevio's "routine follow-up" suggestion is given to two or more biopsy-confirmed melanomas within any 50 lesions, the investigator and the IRB review whether to continue.
