// Turns the picked photos into the photo test's files: scores each one with the pilot app's own code in a real
// browser (the same cropping, resizing, and model), for every answer to "does it look like a mole", then
// writes app/photo-set.js, app/photos/*.webp, and the PHOTOS list in app/sw.js.
//
//   cd desktop && npm ci        (once, for the browser driver)
//   CHROMIUM=/path/to/chromium node tools/photo-test/build.js WORK_DIR     (after pick.py)
//
// Two of the app's own samples are the practice photos: one Nevio gets right and one it gets wrong.
const fs = require('fs'), path = require('path');
const L = require('../../desktop/test/browser/lib.js');
const work = path.resolve(process.argv[2]), app = path.join(L.ROOT, 'app');
const SET_ID = 'A';
const PRACTICE = [
  { id: 'ISIC_5700648', truth: 'melanoma', dx: 'Melanoma in situ', age: 65, sex: 'female', site: 'head/neck', credit: 'Memorial Sloan Kettering Cancer Center', license: 'CC BY' },
  { id: 'ISIC_8821098', truth: 'benign', dx: 'Seborrheic keratosis', credit: 'Dr. Cristian Navarrete et al.', license: 'CC BY' },
];

(async () => {
  const picked = JSON.parse(fs.readFileSync(path.join(work, 'picked.json')));
  const samples = JSON.parse(fs.readFileSync(path.join(__dirname, 'practice.json')));
  for (const p of PRACTICE) Object.assign(p, samples[p.id]);
  const srv = await L.serve(), browser = await L.chromium.launch();
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await page.goto(srv.url);
  const make = async (p, original, file) => {
    const b64 = fs.readFileSync(original).toString('base64');
    const out = await page.evaluate(async ({ b64, patient }) => {
      const [M, Q, E] = await Promise.all([import('/assets/nevio-model.js'), import('/app/quality.js'), import('/app/engine.js')]);
      const blob = await (await fetch(`data:image/jpeg;base64,${b64}`).catch(() => null) || { blob: () => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }) }).blob();
      const bitmap = await Q.trimBlack(await createImageBitmap(blob, { imageOrientation: 'from-image' }));
      const tensor = M.toTensor(bitmap), scores = {};
      for (const mole of ['yes', 'no', 'unsure']) {
        const r = await E.score(tensor, { ...patient, melanocytic: mole }), t = M.triage(r.probs, r.alts), note = r.alts ? M.unsureNote(t) : '';
        scores[mole] = { level: t.level, scores: r.probs.map(v => Math.round(v * 1e4) / 1e4), ...(note ? { note } : {}) };
      }
      // what the clinician sees: 1,000 px on the longer side
      const k = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
      c.width = Math.round(bitmap.width * k); c.height = Math.round(bitmap.height * k);
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bitmap, 0, 0, c.width, c.height);
      return { scores, webp: c.toDataURL('image/webp', 0.82).split(',')[1] };
    }, { b64, patient: { age: p.age, sex: p.sex, site: p.site } });
    fs.writeFileSync(path.join(app, 'photos', file), Buffer.from(out.webp, 'base64'));
    process.stdout.write('.');
    return { id: p.id, file: `/app/photos/${file}`, truth: p.truth, dx: p.dx, age: p.age, sex: p.sex, site: p.site, ...out.scores, credit: p.credit, license: p.license };
  };
  fs.rmSync(path.join(app, 'photos'), { recursive: true, force: true });
  fs.mkdirSync(path.join(app, 'photos'));
  const practice = [], photos = [];
  for (const [i, p] of PRACTICE.entries()) practice.push(await make(p, path.join(L.IMG, `${p.id}.jpg`), `p${i + 1}.webp`));
  for (const [i, p] of picked.entries()) photos.push(await make(p, path.join(work, 'photos', `${p.id}.jpg`), `${SET_ID.toLowerCase()}${String(i + 1).padStart(2, '0')}.webp`));
  await browser.close(); srv.close();

  const list = name => `[\n${name.map(p => `  ${JSON.stringify(p)},`).join('\n')}\n]`;
  fs.writeFileSync(path.join(app, 'photo-set.js'), `// Written by tools/photo-test/build.js: don't edit by hand. The photo test's photos from the ISIC Archive, each with
// its biopsy and Nevio's scores [melanoma, benign, other skin cancer] for each answer to "does it look like a mole".
// None of these patients is in the model's training photos. A new set of photos needs a new id.
export const PRACTICE_PHOTOS = ${list(practice)};
export const SET = { id: '${SET_ID}', model: 'nevio-research-v3', photos: ${list(photos)} };
`);
  const files = [...practice, ...photos].map(p => `'${p.file}'`), rows = [];
  while (files.length) rows.push(`  ${files.splice(0, 8).join(', ')},`);
  const sw = path.join(app, 'sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const PHOTOS = \[[\s\S]*?\];/, `const PHOTOS = [\n${rows.join('\n')}\n];`));
  const bytes = fs.readdirSync(path.join(app, 'photos')).reduce((s, f) => s + fs.statSync(path.join(app, 'photos', f)).size, 0);
  console.log(`\n${photos.length} photos, ${(bytes / 1048576).toFixed(1)} MB`);
})().catch(e => { console.error(e); process.exit(1); });
