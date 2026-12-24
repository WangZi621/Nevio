# The Nevio pilot kit

Everything for running a Nevio research pilot, from a clinic's first request to knowing whether Nevio works. The team's admin view (nevio-admin, behind Cloudflare Access) follows the same steps; its Playbook page links here.

Nevio is an investigational device. It is not FDA-cleared, it does not diagnose, and it may be used on patients only inside the approved study, by enrolled clinicians who make every decision.

## The documents

| Document | For | What it is |
| --- | --- | --- |
| [study-protocol.md](study-protocol.md) | The principal investigator and the IRB | The study outline: aims, design, measures, data handling, risk |
| [irb-checklist.md](irb-checklist.md) | The team and the principal investigator | What the IRB application needs, and in what order |
| [letter-of-interest.md](letter-of-interest.md) | Each clinic | A one-page letter to sign after the call; it goes in with the IRB application |
| [participant-information.md](participant-information.md) | Patients | A plain-language information sheet, to adapt into the IRB's consent form |
| [training-guide.md](training-guide.md) | Clinicians at each site | How to use the pilot app, from setup to the monthly export |
| [equipment-guide.md](equipment-guide.md) | The team | Choosing, testing, and lending dermatoscopes |
| [photo-test.md](photo-test.md) | The principal investigator and the IRB | A study without patients: do clinicians choose better on archive photos after seeing Nevio? |
| [data-dictionary.md](data-dictionary.md) | The team and the statistician | Every column of the app's study export |

## From request to results

1. **Request.** A clinic sends the pilot form on nevio.systems. It appears in the admin view as **New** and in the team inbox. Reply within two business days with the *First reply* draft and set **Replied**.
2. **Call.** About 20 minutes. Show Nevio on a real case (the demo page), answer questions, and check the fit: primary care in southeastern Pennsylvania, one clinician who will lead it at the site, and a way to learn the dermatologist's decision and the biopsy result for each patient. Set **Call held**.
3. **Letter of interest.** Send the *After the call* draft with [letter-of-interest.md](letter-of-interest.md) attached. When it comes back signed, set **Letter of interest**.
4. **IRB approval.** One protocol covers every site, led by a clinician principal investigator. See [irb-checklist.md](irb-checklist.md). No patient is seen before approval.
5. **Enroll.** In the admin view, open the request and choose Enroll. The clinic becomes site S01, S02, and so on, and its page has a checklist:
   - add the clinic's app users (work emails) on the site page, then to the **Nevio pilot sites** policy in Cloudflare Zero Trust (Access, Policies). Only those emails can open the app;
   - send the welcome email (drafted on the site page);
   - visit, install the app on the clinic's devices, enter the site code, and run the practice case together, following [training-guide.md](training-guide.md).
6. **Run.** Clinicians record each consenting patient in the pilot app at https://nevio.systems/app/: the photo, the details, their own decision, Nevio's suggestion, their final decision. They write the case ID in the patient's record and add the dermatologist's decision and the biopsy result when they come back. Set the site **Active**.
7. **Results.** Each month the site exports its file from the app (Data, Export for the study) and sends it as the study agreement says. Open the app, choose Results, and add every site's file: it shows Nevio's sensitivity and specificity against biopsy, agreement with dermatologists, whether clinicians decided better with Nevio than without, and the same by skin type.
8. **Close.** A final export from each device, a summary for the clinic, and the site set to **Closed**. The admin view deletes closed sites two years later, the study-record period in 21 CFR 812.140.

## Where the data lives

- **Pilot requests** (name, role, clinic, work email, city, message): Cloudflare D1, for the team. Deleted after two years, or sooner on request (the admin view has a Delete).
- **Sites** (clinic, contact, IRB protocol number, app users): the same database, deleted two years after a site closes.
- **Cases:** only on the clinic's own devices, in the app. Photos are scored on the device and never stored. The monthly export is de-identified the HIPAA Safe Harbor way (no names, dates of birth, record numbers, or photos; the year is the only date; ages of 90 or more are grouped), and the clinic keeps the link from case ID to patient in its own records.
