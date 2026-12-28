// Tests for the plain "why" beside the result, and the feedback form's email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeMetadata, SKIN_SCORED } from '../../assets/nevio-model.js';
import { isDark, moves, whereLooked, whyLevel, whyRows } from '../explain.js';

const grid = hot => { const values = new Float32Array(144); for (const [x, y, v = 1] of hot) values[y * 12 + x] = v; return { values, width: 12, height: 12 }; };
const step = (label, mel, oth = 0.1) => ({ label, probs: [mel, 1 - mel - oth, oth] });

test('the reason follows the triage rule, and never rounds a score onto a cutoff it missed', () => {
  assert.match(whyLevel([0.82, 0.16, 0.02]), /^Melanoma scored 82%\. At 27\.8% or above, Nevio suggests an urgent referral\.$/);
  assert.match(whyLevel([0.06, 0.18, 0.76]), /under the 27\.8% cutoff\. But the two cancer scores add up to 82%, and at 30% or above/);
  assert.match(whyLevel([0.02, 0.9, 0.08]), /add up to 10%, under the 30% for a review/);
  assert.match(whyLevel([0.276, 0.7, 0.024]), /scored 27\.6%, under/);
  assert.match(whyLevel([0.05, 0.704, 0.246]), /add up to 29\.6%, under the 30%/);
  assert.match(whyLevel([0.06, 0.8, 0.14], { yes: [0.36, 0.6, 0.04], no: [0.01, 0.9, 0.09] }), /left unsure.*36%, which would mean Refer urgently/);
});

test('where it looked: one place, two places, the edge, and nowhere in particular', () => {
  assert.deepEqual(whereLooked(grid([[5, 5], [6, 5], [5, 6], [6, 6]])), { places: ['the middle'], rim: false });
  assert.deepEqual(whereLooked(grid([[5, 5], [6, 5], [5, 6], [6, 6], [10, 0], [11, 0], [11, 1]])), { places: ['the middle', 'the top right corner'], rim: true });
  assert.deepEqual(whereLooked(grid([[5, 5], [6, 5], [5, 6], [6, 6], [7, 6], [7, 5], [0, 11, 0.6]])), { places: ['the middle'], rim: false }, 'a speck in a corner is left out');
  assert.deepEqual(whereLooked(grid([[2, 5], [2, 6], [2, 7]])).places, ['the left side']);
  assert.deepEqual(whereLooked(grid([])).places, []);
});

test('the details: what raised and lowered the score most, and nothing said that was not run', () => {
  const steps = [step('Photo alone', 0.06, 0.75), step('Looks like a mole: yes', 0.74, 0.02), step('Age 65, female', 0.72, 0.02), step('Head or neck', 0.82, 0.02)];
  assert.deepEqual(moves(steps).map(m => m.by), [68, -2, 10]);
  const w = { probs: steps[3].probs, photoOnly: steps[0].probs, given: true, map: grid([[5, 5]]) };
  const rows = Object.fromEntries(whyRows({ ...w, steps }));
  assert.match(rows['The details'], /^They raised the melanoma score from 6% to 82%\. What raised it most: “Looks like a mole: yes”, up 68 points\. What lowered it most: “Age 65, female”, down 2 points\.$/);
  assert.match(rows['The photo alone'], /^Melanoma 6%, other skin cancer 75%, benign 19%: Refer for review\.$/);
  assert.equal(Object.fromEntries(whyRows(w))['The details'], 'They raised the melanoma score from 6% to 82%.', 'before the extra runs finish');
  assert.match(Object.fromEntries(whyRows({ ...w, given: false }))['The details'], /^None were given/);
  // other skin cancer decided it, so that is the score the details are followed on
  const o = [step('Photo alone', 0.03, 0.88), step('Arm', 0.02, 0.72)];
  assert.match(Object.fromEntries(whyRows({ probs: o[1].probs, photoOnly: o[0].probs, given: true, map: w.map, steps: o }))['The details'], /lowered the other skin cancer score from 88% to 72%/);
  // the model never named a feature, so the page must not either
  assert.doesNotMatch(JSON.stringify(whyRows({ ...w, steps })), /border|asymmetr|color|network|irregular/i);
});

test('skin types V and VI never reach the model; I to IV do', () => {
  const p = { age: 65, sex: 'female', site: 'head/neck', melanocytic: 'yes' }, blank = [...encodeMetadata(p)];
  for (const skin of [5, 6]) { assert.deepEqual([...encodeMetadata({ ...p, fitzpatrick: skin })], blank); assert.ok(isDark(skin)); }
  for (const skin of [1, 2, 4]) { assert.notDeepEqual([...encodeMetadata({ ...p, fitzpatrick: skin })], blank); assert.ok(!isDark(skin)); }
  assert.equal(SKIN_SCORED, 4);
  assert.ok(!isDark(undefined) && !isDark(0));
  const w = { probs: [0.02, 0.92, 0.06], photoOnly: [0.06, 0.81, 0.13], map: grid([[5, 5]]), details: { fitzpatrick: 6 } };
  assert.match(Object.fromEntries(whyRows({ ...w, given: true }))['The details'], /The skin type was left out\.$/);
  assert.match(Object.fromEntries(whyRows({ ...w, given: false }))['The details'], /^Only the skin type was given, and it was left out/);
});
