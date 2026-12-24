"""Picks the photo test's photos, by fixed rules and a fixed seed, never by how Nevio scores them.

    pip install pandas pyarrow scikit-learn pillow
    python3 tools/photo-test/pick.py WORK_DIR        # then: node tools/photo-test/build.js WORK_DIR

1. Rebuilds the model's own training split from the ISIC Archive's public records: every biopsied photo that
   was there at training time, in ID order, split 80:20 as the training notebook did. The counts have to match
   the ones the notebook printed, or it stops.
2. Keeps held-out dermatoscope photos under CC0 or CC BY whose patient is known and appears nowhere in the
   training photos, of adults, with age, sex, and body site recorded, 600 px or larger.
3. Draws QUOTA at random, one photo per patient. SKIP lists photos dropped after a look, with the reason; the
   next one in the same random order takes the place.
"""
import concurrent.futures as cf, io, json, os, re, sys, urllib.parse, urllib.request
import pandas as pd
from PIL import Image
from sklearn.model_selection import train_test_split

BUCKET = 'https://isic-archive.s3.amazonaws.com/'
SEED = 20261224
TRAINED_BEFORE = '2025-10-01'  # photos added to the archive after this weren't in the training list
QUOTA = [  # diagnosis in the archive's words, how many, what the test calls it
    ('melanoma', ['Melanoma Invasive', 'Melanoma, NOS'], 6), ('melanoma', ['Melanoma in situ'], 4),
    ('other', ['Basal cell carcinoma'], 6), ('other', ['Squamous cell carcinoma, NOS', 'Squamous cell carcinoma, Invasive', 'Squamous cell carcinoma in situ'], 4),
    ('benign', ['Nevus'], 11), ('benign', ['Seborrheic keratosis'], 6), ('benign', ['Lichen planus like keratosis'], 3),
]
SKIP = {'ISIC_1275188': 'out of focus: no spot can be made out'}


def get(path, tries=5):
    for n in range(tries):
        try:
            return urllib.request.urlopen(BUCKET + path, timeout=60).read()
        except Exception:
            if n == tries - 1:
                raise


def added_dates():
    """When each photo was added to the archive's public storage."""
    def walk(prefix):
        out, token = [], ''
        while True:
            page = get(f'?list-type=2&max-keys=1000&prefix=images/ISIC_{prefix}' + (f'&continuation-token={urllib.parse.quote(token, safe="")}' if token else '')).decode()
            out += re.findall(r'<Key>images/(ISIC_\d+)\.jpg</Key><LastModified>(.*?)</LastModified>', page)
            more = re.search(r'<NextContinuationToken>(.*?)<', page)
            if not more:
                return out
            token = more.group(1)
    with cf.ThreadPoolExecutor(20) as pool:
        return dict(x for part in pool.map(walk, [f'{i:02d}' for i in range(100)]) for x in part)


def label(row):
    d2, d3 = str(row.diagnosis_2), str(row.diagnosis_3)
    if d2.startswith('Malignant melanocytic'): return 'Melanoma'
    if d3 == 'Basal cell carcinoma': return 'BCC'
    if d3.startswith('Squamous cell carcinoma'): return 'SCC'
    if 'nevus' in d3.lower(): return 'Nevus'
    if 'keratosis' in d3.lower(): return 'BKL'
    return 'DF' if d3 == 'Dermatofibroma' else 'Unknown'


def rebuild_split(work):
    cache = os.path.join(work, 'split.pkl')
    if os.path.exists(cache):
        return pd.read_pickle(cache)
    d = pd.read_parquet(io.BytesIO(get('snapshots/ISIC_metadata.parquet')))
    d = d[d.diagnosis_confirm_type.astype(str) == 'histopathology'].copy()
    dates = added_dates()
    d['added'] = pd.to_datetime(d.isic_id.map(dates))
    # Imperial College's photos were in the list; two of them were stored again later
    late = (d.added >= TRAINED_BEFORE) & ~d.attribution.str.contains('Imperial')
    d = d[~late & d.diagnosis_1.notna() & d.added.notna()]
    d['lab'] = [label(r) for r in d.itertuples()]
    d = d[d.lab != 'Unknown'].sort_values('isic_id').reset_index(drop=True)
    d['label'] = d.lab.map({'Melanoma': 0, 'Nevus': 1, 'BKL': 1, 'DF': 1, 'BCC': 2, 'SCC': 2})
    got = d.label.value_counts().sort_index().to_dict()
    assert got == {0: 10846, 1: 20344, 2: 14210}, f'the archive has changed: {got} is not the training list (45,400 photos)'
    _, held = train_test_split(d, test_size=0.20, stratify=d.label, random_state=42)
    d['held_out'] = d.index.isin(held.index)
    d.to_pickle(cache)
    return d


def site(r):
    a, b = str(r.anatom_site_1), str(r.anatom_site_2)
    if a == 'Trunk': return {'Anterior trunk': 'anterior torso', 'Posterior trunk': 'posterior torso', 'Lateral trunk': 'lateral torso'}.get(b, '')
    return {'Head and neck': 'head/neck', 'Upper extremity': 'upper extremity', 'Lower extremity': 'lower extremity', 'Anogenital region': 'oral/genital'}.get(a, '')


def main(work):
    os.makedirs(os.path.join(work, 'photos'), exist_ok=True)
    d = rebuild_split(work)
    train, held = d[~d.held_out], d[d.held_out].copy()
    held['site'] = [site(r) for r in held.itertuples()]
    seen = set(train.patient_id.dropna()), set(train.lesion_id.dropna())
    pool = held[(held.image_type.astype(str) == 'dermoscopic') & held.copyright_license.astype(str).isin(['CC-0', 'CC-BY']) & held.patient_id.notna()
                & ~held.patient_id.isin(seen[0]) & ~held.lesion_id.isin(seen[1])
                & (held.age_approx >= 18) & held.sex.astype(str).isin(['male', 'female']) & (held.site != '')]
    pool = pool.sample(frac=1, random_state=SEED).drop_duplicates('patient_id')
    print(f'{len(held)} held out, {len(pool)} fit the rules')
    out = []
    for truth, names, want in QUOTA:
        group, got = pool[pool.diagnosis_3.isin(names)], 0
        for r in group.itertuples():
            if got == want: break
            if r.isic_id in SKIP: continue
            raw = get(f'images/{r.isic_id}.jpg')
            if min(Image.open(io.BytesIO(raw)).size) < 600: continue
            open(os.path.join(work, 'photos', f'{r.isic_id}.jpg'), 'wb').write(raw)
            out.append({'id': r.isic_id, 'truth': truth, 'dx': r.diagnosis_3.replace(', NOS', '').replace('Melanoma Invasive', 'Invasive melanoma').replace(', Invasive', ''), 'age': int(r.age_approx), 'sex': str(r.sex), 'site': r.site,
                        'credit': r.attribution, 'license': {'CC-0': 'CC0', 'CC-BY': 'CC BY'}[str(r.copyright_license)]})
            got += 1
        print(f'{truth:9s} {names[0]:32s} {got} of {want}, from {len(group)}')
        assert got == want, 'not enough photos'
    out = pd.DataFrame(out).sample(frac=1, random_state=SEED + 1).to_dict('records')  # the file order says nothing about the answer
    json.dump(out, open(os.path.join(work, 'picked.json'), 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1])
