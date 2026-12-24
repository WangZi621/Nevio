# Photo test protocol outline

Do primary care clinicians choose better after they see Nevio's answer? A reader study on archive photos, with no patients. A starting point for the principal investigator and the IRB, who own the final version.

**Not open yet.** Until an IRB approves it, or says in writing that it's exempt, only the Nevio team runs it, as a trial. The app marks those files `trial`, and they never count as results.

## What happens

1. The clinician opens the photo test in the pilot app and gives their role, field, years in practice, how often they use a dermatoscope, and whether they've taken the test before.
2. Two practice photos, which don't count. Nevio is right on one and wrong on the other.
3. 40 photos, in a different random order for each clinician. For each one:
   - they see the photo, with the patient's age, sex, and body site;
   - they say whether it looks like a mole, and whether they'd refer it, on six steps from "don't refer, sure" to "refer, sure";
   - that answer locks, and they see Nevio's suggestion and three scores;
   - they answer again.
4. They save a file and email it to the team. The app sends nothing by itself.

It takes about 20 minutes. They can stop and come back on the same device.

## The photos

40 dermatoscope photos from the public ISIC Archive, each confirmed by biopsy: 10 melanomas, 10 other skin cancers (6 basal cell, 4 squamous cell), and 20 benign spots (11 nevi, 6 seborrheic keratoses, 3 lichen planus-like keratoses).

They were picked by rules set before anyone saw Nevio's scores for them, with a fixed random seed ([tools/photo-test](../tools/photo-test)):

- held out from training, and no photo of the same patient or the same lesion was used in training;
- adults with a recorded age, sex, and body site; one photo per patient;
- an open license that allows reuse (CC0 or CC BY);
- one photo was dropped because it was too blurred to show a spot.

The scores come from the pilot app's own code and model (nevio-research-v3), worked out ahead for each answer to "does it look like a mole", so every clinician sees the same result.

## Measures

- **Primary:** the change in AUC from the first answer to the second, averaged over clinicians.
- **Secondary:** the change in sensitivity (cancers referred) and in specificity (benign spots not referred); melanoma alone; answers changed for the better and for the worse; time per photo.

The 95% intervals redraw both clinicians and photos (a two-way bootstrap, 2,000 draws, fixed seed). The app's results page works them out from the files; the statistician should repeat them from the same files.

Only finished tests by first-time takers count. Unfinished and repeat tests are reported as numbers, and left out.

## How many clinicians

Agree on the number with the statistician before the first clinician starts, and don't stop early because the results look good. For scale, the three reader studies in FDA's review of DermaSensor had 77 to 118 physicians and 50 to 138 lesions each. A first test with 10 to 20 clinicians can show whether a larger one is worth running. It can't settle the question.

## Limits

- Judging a photo isn't seeing a patient. Clinicians here can't touch the lesion, ask about it, or compare it with the others.
- Half the photos are cancers, far more than in a clinic, and people refer more when they expect more.
- The held-out photos also helped choose the model's best version and its cutoff, so Nevio may do a little better here than on new photos.
- Few photos show darker skin.
- For FDA clearance, lesions have to be chosen by the kind of clinician who will use the device. Archive photos aren't, so this is early evidence, not that study.

## The file

One row per photo. No name, no contact details, and no date but the year.

| Column | Values | Meaning |
| --- | --- | --- |
| `reader` | `R-7KQ2MA` | A random code for this test. |
| `kind` | `trial`, `study` | `study` only once an IRB has approved the test. |
| `taken_before` | `yes`, `no` | Whether they've taken this test before. |
| `year` | `2027` | |
| `photo_set`, `model` | `A`, `nevio-research-v3` | |
| `role` | `physician`, `np`, `pa`, `trainee`, `other` | |
| `field` | `family`, `internal`, `pediatrics`, `dermatology`, `other` | |
| `years_in_practice` | `0-4`, `5-14`, `15+` | |
| `dermatoscope_use` | `never`, `sometimes`, `weekly` | |
| `order` | 1 to 40 | When this clinician saw the photo. |
| `photo` | ISIC Archive ID | |
| `looks_like_mole` | `yes`, `no`, `unsure` | Their impression, which Nevio's score uses. |
| `first_answer`, `final_answer` | 1 to 6 | 1 don't refer, sure; 2 don't refer, fairly sure; 3 don't refer, leaning; 4 refer, leaning; 5 refer, fairly sure; 6 refer, sure. 4 or more is a referral. |
| `nevio_suggestion` | `urgent`, `review`, `routine` | |
| `seconds` | number | Time with the photo on screen. |

## Before it opens

- [ ] A principal investigator, and an IRB approval or a written exemption.
- [ ] The number of clinicians and the analysis, written down in advance.
- [ ] The IRB's own wording for the start page, if it wants any.
- [ ] The model in the app is the one the study is meant to test, with a photo set rebuilt for it.
- [ ] The answer key isn't on public view. While this project is public on GitHub, anyone can read the biopsies in `app/photo-set.js`.
- [ ] The privacy notice says what the test saves about the clinician and how long the team keeps the files.
- [ ] In `app/config.js`, set `PHOTO_TEST` to open with the approval's reference. Home then offers the test to every clinic, and files are marked `study`.
