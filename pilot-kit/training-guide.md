# Training guide for clinicians

About 30 minutes, at the setup visit. Run the practice case together before the first patient.

## Before the first patient

1. Open **https://nevio.systems/app/** on the device you'll use and sign in with your work email. You'll get a one-time code by email. (Only emails the Nevio team added for your site can sign in.)
2. Install it, so it opens like an app and works without internet:
   - Chrome or Edge on a computer or Android: choose **Install** in the address bar or the browser menu.
   - iPhone or iPad: tap **Share**, then **Add to Home Screen**.
   - Safari on a Mac: **File**, then **Add to Dock**.
3. Set up: enter the **site code** from the welcome email (S01, S02, and so on) and, if you like, your initials or a clinician code. Check the box saying this is a test.

**Trying Nevio out before the study is approved:** use your own test photos, not patients', and don't use any result for anyone's care. Before the study starts, erase the test cases (**Data**, then **Erase this device**).

4. Stay online until the Home page says **Ready to work without internet**. The model (about 35 MB with its runtime) downloads once.
5. Choose **Practice with a sample photo** (before setup, the same case is **Try the practice case first**). It runs a biopsy-confirmed melanoma from the ISIC Archive through every step and saves nothing. With the recorded details it should say **Refer urgently**, melanoma 82%.

## Each patient

1. **Consent.** Only patients who agreed to take part, as the study's consent process says. Check the consent box.
2. **Photo.** Choose **Take a photo** (a dermatoscope on a phone or tablet), **Use the dermatoscope** (one plugged in by USB), or **Choose a photo** (saved from the dermatoscope's own software). Through the dermatoscope, spot in the middle, polarized light on, lens flat on the skin, the round view filling the screen.
   - Say whether it was taken through a dermatoscope. Study photos should be: Nevio does worse on ordinary camera photos, warns about them beside the result, and counts them apart.
   - The app checks focus, exposure, contrast, and resolution. If a check fails, retake it. Use **Use this photo anyway** only when a retake isn't possible; it's recorded.
3. **Details.** Age, sex, body site, whether it looks like a mole, diameter, skin type. All optional. **Never type a name, date of birth, or record number anywhere in the app.**
4. **Your decision, before Nevio.** What you'd do without Nevio. Be honest: the study compares this with your final decision.
5. **Nevio's suggestion.** Three scores and one suggestion, computed on the device. The line on the melanoma bar is the 27.8% cutoff. It also shows where the model looked on the photo (not an outline of the lesion) and how each detail moved the melanoma score.
6. **Your final decision.** What you'll actually do. If you're concerned about a spot, refer it, whatever Nevio says.
7. **Case ID.** Write it in the patient's record (for example, "Nevio study case S01-KV-0007"). Print the referral note if your site uses it.

## When results come back

Open **Cases**, filter **Needs an outcome**, open the case, and add:
- whether a dermatologist saw it, and how urgently they think it needed seeing;
- the dermatologist's diagnosis;
- the biopsy result, if there was a biopsy.

A case counts in the results once it has a biopsy result or the dermatologist's diagnosis.

## Each month

Open **Data**, choose **Export for the study**, and send the file as your study agreement says. It holds no names, dates of birth, record numbers, or photos.

Also choose **Back up this device** now and then, and keep that file at the clinic: it is a full copy, with dates, in case the browser's data is cleared. Don't send the backup to the Nevio team.

## Good to know

- Each device keeps its own cases, numbered with the site code and a two-letter device code. Two devices at one site never clash.
- **Results** shows how Nevio and your decisions are doing against the outcomes so far. Small numbers say "too few to estimate".
- Remove a case only if the patient withdraws or it was entered by mistake (open the case, **Remove case**).
- Problems or questions: hello@nevio.systems.

CAUTION: Investigational device. Limited by Federal (or United States) law to investigational use.
