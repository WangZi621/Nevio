# Data dictionary: the study export

The pilot app's **Export for the study** writes one CSV file per device: UTF-8, comma-separated, one header row, one row per case, in this column order. Empty means not recorded. The definitions are in `app/records.js`; the analysis is in `app/stats.js`, with tests in `app/test/`.

De-identification (HIPAA Safe Harbor): no names, dates of birth, record numbers, photos, or full dates. The year is the only date, and ages of 90 or more are written `90+`. A cell that starts with `=`, `+`, `-`, or `@` is prefixed with `'` so spreadsheets treat it as text.

| Column | Values | Meaning |
| --- | --- | --- |
| `case_id` | `S01-KV-0007` | Site, device, and case number. The clinic links it to the patient in its own records. |
| `site` | `S01` | The site code from enrollment. |
| `device` | two letters | Set when the device was set up, so two devices at a site never clash. |
| `clinician` | up to 6 letters or digits | The optional initials or clinician code entered at setup. |
| `year` | `2027` | Year the case was recorded. |
| `model` | `nevio-research-v3` | The model that scored the case. |
| `age` | 1 to 89, or `90+` | Optional. |
| `sex` | `female`, `male` | Optional. |
| `body_site` | `head/neck`, `anterior torso` (chest or abdomen), `lateral torso`, `posterior torso` (back), `upper extremity` (arm), `lower extremity` (leg), `palms/soles`, `oral/genital` | Optional. |
| `looks_like_mole` | `yes`, `no`, `unsure` | The clinician's impression. |
| `diameter_mm` | 0.5 to 100 | Optional. |
| `skin_type` | 1 to 6 | Fitzpatrick type. Optional. Since December 28, 2026, types 5 and 6 are recorded but not given to the model, which scores them as if skin type were blank: 7 of its 36,320 training photos were marked type V or VI. |
| `family_history`, `sun_exposure`, `cream` | `yes`, `no` | The clinician's notes: a family history of melanoma, lots of sun exposure, cream on the spot. Empty means not asked. The model never learned from these and they don't affect its scores. Asked since December 28, 2026. |
| `photo_source` | `dermatoscope`, `camera` | Whether the photo was taken through a dermatoscope or with an ordinary camera. Asked for every photo since December 23, 2026; empty before that. |
| `photo_quality_ok` | `1`, `0` | Whether the photo passed every quality check. |
| `photo_quality_override` | `1`, `0` | The photo failed a check and was used anyway. |
| `sharpness`, `brightness`, `contrast` | numbers | The quality check's measures (Laplacian variance, mean and standard deviation of brightness, on a 256 px gray copy), leaving out the black corners around a round dermatoscope view. The app cuts plain black bars off a photo before checking and scoring it. |
| `nevio_melanoma`, `nevio_other`, `nevio_benign` | 0 to 1 | Nevio's three scores with the details given. They add up to 1. |
| `nevio_suggestion` | `urgent`, `review`, `routine` | Refer urgently (melanoma 0.278 or more); refer for review (melanoma plus other skin cancer 0.30 or more, other skin cancer at least benign, or "looks like a mole" left unsure when either answer would refer); routine follow-up otherwise. |
| `photo_only_melanoma`, `photo_only_other`, `photo_only_benign`, `photo_only_suggestion` | as above | The same from the photo alone, to see what the details changed. |
| `clinician_first` | `urgent`, `review`, `routine` | The clinician's decision before seeing Nevio. |
| `clinician_final` | `urgent`, `review`, `routine` | The clinician's final decision, which decided the patient's care. |
| `next_step` | `biopsy`, `call`, `watch` | What the clinician chose to do next: biopsy here, call dermatology now, or watch it. Optional. The recheck date that goes with `watch` is a full date, so it stays on the device and is never exported. Asked since December 28, 2026. |
| `derm_seen` | `pending`, `yes`, `no` | Whether a dermatologist has seen the lesion. |
| `derm_urgency` | `urgent`, `review`, `routine` | How urgently the dermatologist thinks it needed seeing. |
| `derm_diagnosis` | `melanoma`, `other`, `benign`, `unsure` | The dermatologist's clinical diagnosis. |
| `biopsy` | `not_done`, `pending`, `melanoma`, `bcc`, `scc`, `other_cancer`, `benign` | The histopathology result, if any. |

## The reference standard

A case's reference class is its biopsy result where there is one (`melanoma`; `bcc`, `scc`, or `other_cancer` as other skin cancer; `benign`), otherwise the dermatologist's diagnosis (`melanoma`, `other`, or `benign`). Cases with neither are counted but left out of accuracy figures.

## Combining sites

Load every site's files into the app's Results (Add export files), or combine them in any tool by `case_id`: the IDs are unique across sites and devices, and a later export of the same device replaces an earlier one.
