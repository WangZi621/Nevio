// ---- the engravings far down the page load only when they come near (their masks are most of the weight) ----
(() => {
  const art = $$('.plate-head > i, .fw-mask'); if (!art.length) return;
  if (!('IntersectionObserver' in window)) { art.forEach(a => a.classList.add('art-in')); return; }
  const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('art-in'); near.unobserve(e.target); } }), { rootMargin: '1400px 0px' });
  art.forEach(a => near.observe(a));
})();

// ---- the hero window: the patient network demo, small. Eight samples, photo only or with the patient's details,
// the research model's real layer outputs sweeping through layer by layer, then the scores and the suggestion. ----
// (Runs after the rest of the page script, which defines SPECIMENS, MAP_KEY, ramp and paintEye.)
setTimeout(() => {
  const card = $('#hero-card'); if (!card) return;
  const ORDER = ['5700648', '1464567', '9154271', '6249262', '3099700', '9178598', '8821098', '6991057'];
  const NAMES = { 5700648: ['Melanoma in situ', 'melanoma'], 1464567: ['Basal cell carcinoma', 'other skin cancer'], 9154271: ['Basal cell carcinoma', 'other skin cancer'], 6249262: ['Basal cell carcinoma', 'other skin cancer'],
                  3099700: ['Seborrheic keratosis', 'benign'], 9178598: ['Seborrheic keratosis', 'benign'], 8821098: ['Seborrheic keratosis', 'benign'], 6991057: ['Seborrheic keratosis', 'benign'] };
  const L = ['img', 'm1', 'm2', 'm3', 'h1', 'h2', 'h3'];
  const cv = {}; L.forEach(k => { cv[k] = { el: card.querySelector(`canvas[data-l="${k}"]`) }; });
  const rows = [...card.querySelectorAll('.hc-scores li')], word = $('#hp-word'), verdict = card.querySelector('.hc-verdict'), count = $('#hp-count');
  const modeBtns = [...card.querySelectorAll('.hc-seg button')], pick = $('#hp-pick'), map = $('#hp-map');
  const given = id => {
    const pt = SPECIMENS[id].patient, bits = [pt.age, pt.sex, ((typeof SITE_WORDS !== 'undefined' && SITE_WORDS[pt.site]) || 'site not given').toLowerCase()];
    if (pt.diameterMm) bits.push(pt.diameterMm + ' mm');
    if (pt.melanocytic === 'yes') bits.push('looks like a mole'); else if (pt.melanocytic === 'no') bits.push('doesn\u2019t look like a mole');
    return bits.join(', ');
  };
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const paint = s => paintStrip(s.el, s, dpr(), '#1E3E8E');
  const size = () => L.forEach(k => { const s = cv[k], w = s.el.clientWidth, h = s.el.clientHeight; s.el.width = Math.max(1, Math.round(w * dpr())); s.el.height = Math.max(1, Math.round(h * dpr())); paint(s); });
  const sweep = (k, to, dur, delay) => new Promise(res => {
    const s = cv[k]; s.a = s.b || to; s.b = to; s.p = 0;
    if (!dur || reduce.matches) { s.p = 1; paint(s); return res(); }
    setTimeout(() => { const t0 = performance.now(); const f = t => { s.p = Math.min(1, (t - t0) / dur); paint(s); if (s.p < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }, delay || 0);
  });
  let srT = 0;
  const scores = (p, w) => {
    const tone = TONE[w] || 'review';
    card.dataset.tone = tone; verdict.dataset.tone = tone;
    word.textContent = w;
    // Screen readers hear the settled result once, not the numbers counting.
    clearTimeout(srT); srT = setTimeout(() => { const sr = $('#hp-sr'); if (sr) sr.textContent = `Melanoma ${Math.round(p[0] * 100)}%, benign ${Math.round(p[1] * 100)}%, other skin cancer ${Math.round(p[2] * 100)}%: ${w}.`; }, 1000);
    rows.forEach((li, i) => li.querySelector('.fill').style.setProperty('--v', p[i].toFixed(3)));
    rows.forEach((li, i) => { li.querySelector('.hc-n').textContent = Math.round(p[i] * 100); });
  };
  let D = null, cur = '5700648', mode = 'details', run = 0, played = false;
  // Live: the real model, loaded once and run here. LIVE holds each sample's live outputs once computed.
  const LIVE = {}; let live = null, liveState = 'idle';
  const body = card.querySelector('.app-body'), load = $('#hp-load'), loadT = $('#hp-load-t'), loadS = $('#hp-load-s'), bar = $('#hp-bar'), loadN = $('#hp-load-n'), cap = $('#hp-cap'), runBtn = $('#hp-run');
  const mb = n => (n / 1048576).toFixed(1);
  const captionLive = r => { cap.firstChild.textContent = `Computed on this device just now: ${r.runs} runs of the research model in ${(r.ms / 1000).toFixed(1)} s, and nothing was uploaded. The same model as our live demo, on biopsy-confirmed sample photos from the ISIC Archive. Pick a sample, then switch. `; };
  const compute = async id => { if (!LIVE[id]) { count.textContent = 'running here'; LIVE[id] = await live.run(id); count.textContent = ''; } captionLive(LIVE[id]); return LIVE[id]; };
  const beginLive = async () => {
    if (liveState !== 'idle') return; liveState = 'loading'; runBtn.hidden = true;
    load.hidden = false; card.classList.add('loading'); body.inert = true;
    loadT.textContent = 'Loading the research model'; loadS.textContent = 'Downloading it once (about 21 MB). It runs here, on this device, and nothing is uploaded.';
    try {
      live = await import('/assets/hero-live.js?v=20261222');
      await live.prepare({
        onProgress: (got, total) => { const f = Math.min(1, got / total); bar.style.transform = `scaleX(${f.toFixed(3)})`; loadN.textContent = `${mb(got)} of ${mb(total)} MB`; },
        onPreparing: () => { bar.style.transform = 'scaleX(1)'; loadT.textContent = 'Preparing it on this device'; loadS.textContent = `Starting the runtime (about ${live.RUNTIME_MB} MB, also once).`; loadN.textContent = ''; },
      });
      loadT.textContent = 'Running on this device'; loadS.textContent = 'Scoring the sample photo alone, then with the patient\u2019s details.'; loadN.textContent = '';
      await compute(cur);
      liveState = 'ready'; load.hidden = true; card.classList.remove('loading'); body.inert = false;
      played = true; show(cur, 'photo', 'instant'); setTimeout(() => { if (mode === 'photo') show(cur, 'details', 'add'); }, 900);
    } catch (e) {
      liveState = 'failed'; loadT.textContent = 'The model could not load here'; loadS.textContent = `${e && e.message ? e.message + ' ' : ''}Showing the outputs recorded from the same model instead.`; loadN.textContent = '';
      setTimeout(() => { load.hidden = true; card.classList.remove('loading'); body.inert = false; show(cur, 'photo', 'instant'); setTimeout(() => show(cur, 'details', 'add'), 900); }, 2600);
    }
  };
  runBtn.addEventListener('click', () => beginLive());
  const sample = id => { const im = new Image(); im.src = `img/specimens/ISIC_${id}.webp`; return im; };
  const setHead = id => {
    $('#hp-name').textContent = NAMES[id][0]; $('#hp-bx').textContent = `Biopsy-confirmed ${NAMES[id][1]}, ISIC Archive`; $('#hp-case').textContent = `Sample ISIC_${id}`;
    showEye(() => sample(id), id, map, 'tint');
    [...pick.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  };
  const show = async (id, next, how) => {
    if (!D) return; const my = ++run;
    if (liveState === 'ready' && !LIVE[id]) { try { await compute(id); } catch (e) {} if (my !== run) return; }
    const src = LIVE[id], r = src ? { img: src.img } : D[id], st = src ? src[next] : r[next], motion = how !== 'instant' && !reduce.matches;
    if (src) captionLive(src);
    if (id !== cur || how === 'instant') { setHead(id); }
    cur = id; mode = next; card.dataset.mode = next;
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
    $('#hp-given').textContent = next === 'photo' ? 'Left blank' : given(id);
    const w = src ? src[next].w : SPECIMENS[id][next === 'photo' ? 'pt' : 'dt'], p = src ? src[next].p : SPECIMENS[id][next === 'photo' ? 'photo' : 'details'];
    if (!motion) { L.forEach(k => sweep(k, k === 'img' ? r.img : st[k], 0)); scores(p, w); count.textContent = ''; return; }
    if (how === 'add') {
      await sweep('img', r.img, cv.img.b ? 0 : 300);
      const seq = ['m1', 'm2', 'm3', 'h1', 'h2', 'h3'];
      for (let i = 0; i < seq.length; i++) {
        if (my !== run) return;
        count.textContent = `layer ${i + 2} of 7`;
        await sweep(seq[i], st[seq[i]], 340, i === 3 ? 160 : 40);
      }
      if (my !== run) return;
      count.textContent = ''; scores(p, w); return;
    }
    count.textContent = '';
    await Promise.all(L.map(k => sweep(k, k === 'img' ? r.img : st[k], 420)));
    if (my === run) scores(p, w);
  };
  modeBtns.forEach(b => b.addEventListener('click', () => { played = true; if (b.dataset.mode !== mode) show(cur, b.dataset.mode, b.dataset.mode === 'details' ? 'add' : 'quick'); }));
  // The sample picker: each sample shown as the model's map, never the photo.
  pick.innerHTML = ORDER.map(id => `<button type="button" data-id="${id}" aria-pressed="${id === cur}" aria-label="${NAMES[id][0]}"><canvas width="96" height="96"></canvas></button>`).join('');
  // All eight thumbnails come in one small picture.
  const sheet = new Image();
  sheet.onload = () => [...pick.children].forEach((b, i) => b.querySelector('canvas').getContext('2d').drawImage(sheet, i * 96, 0, 96, 96, 0, 0, 96, 96));
  sheet.onerror = () => [...pick.children].forEach(b => { const im = sample(b.dataset.id); im.onload = () => { try { paintEye(im, b.dataset.id, b.querySelector('canvas'), 'tint'); } catch (e) { /* no map */ } }; });
  sheet.src = 'img/eyes/picks.webp';
  [...pick.children].forEach(b => {
    b.addEventListener('click', () => { played = true; show(b.dataset.id, 'photo', 'quick').then(() => setTimeout(() => { if (cur === b.dataset.id && mode === 'photo') show(cur, 'details', 'add'); }, 700)); });
  });
  setHead(cur);
  layerRuns().then(runs => {
    D = runs;
    size(); if (window.ResizeObserver) new ResizeObserver(size).observe($('#hp-layers'));
    const start = () => {
      // The real outputs, recorded from the same model, play at once for everyone. Running the model here takes a
      // download of about 35 MB and some seconds of work, so it waits to be asked (the button under the window).
      runBtn.hidden = false;
      if (reduce.matches || played) { show(cur, 'details', 'instant'); return; }
      show(cur, 'photo', 'instant');
      whenNear(card, () => setTimeout(() => { if (!played) show(cur, 'details', 'add'); }, 1100), '-25% 0px -25% 0px');
    };
    start();
  }).catch(() => {});
}, 0);

