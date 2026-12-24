# Photo test tools

How the photo test's photos were picked and scored. The test itself is `app/photo-test.js`; the study plan is `pilot-kit/photo-test.md`.

1. `python3 tools/photo-test/pick.py WORK_DIR` rebuilds the model's training split from the ISIC Archive's public records, checks it against the training notebook's counts, and draws 40 held-out photos by fixed rules and a fixed seed.
2. `node tools/photo-test/build.js WORK_DIR` scores each photo with the pilot app's own code and writes `app/photo-set.js`, `app/photos/`, and the `PHOTOS` list in `app/sw.js`.

Never pick or drop a photo because of how Nevio scores it. A photo dropped after a look goes in `SKIP` with its reason. For a new set, change the seed, `SET_ID` in `build.js`, and `PHOTO_CACHE` in `app/sw.js`: files from different sets are never mixed.

If the model changes, its training split changes too: rebuild the split for the new model before using this set with it.
