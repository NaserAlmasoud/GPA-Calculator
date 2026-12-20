import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { draftFromRaw, rawFromDraft, draftProblems } from '../src/lib/distDraft.js';
import { parseDistribution } from '../src/lib/distribution.js';
import { courseResult, closestPastTerm } from '../src/lib/grades.js';
import { newCourse, applyDistribution } from '../src/store.js';

test('editor builds sections with parts and drop-the-worst', () => {
  const d = draftFromRaw(null, 'en');
  assert.equal(d.total, 100);
  d.sections.push(
    { key: 'a', src: null, name: 'Quizzes', max: '20', mode: 'parts', parts: ['10', '10', '20'], drop: '1' },
    { key: 'b', src: null, name: 'Final', max: '70', mode: 'single', parts: [], drop: '' },
  );
  let p = draftProblems(d);
  assert.equal(p.sum, 90);
  assert.equal(p.sumOk, false);
  d.sections[1].max = '80';
  p = draftProblems(d);
  assert.ok(p.sumOk && !p.bad);
  const r = parseDistribution(JSON.stringify(rawFromDraft(d, 'en')));
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.dist.components[0].items.maxes, [10, 10, 20]);
  assert.equal(r.dist.components[0].items.count, 3);
  assert.equal(r.dist.components[0].items.drop, 1);
  // scores: 5/10, 10/10, 20/20, worst (50%) dropped -> 30/30 -> 20 points
  const course = { dist: r.dist, scores: { [r.dist.components[1].id]: '60' }, complete: {}, adjust: {},
    items: { [r.dist.components[0].id]: [{ score: '5', max: '10' }, { score: '10', max: '10' }, { score: '20', max: '20' }] } };
  assert.equal(courseResult(course).parts[0].value, 20);
});

test('dropping more parts than exist is flagged', () => {
  const d = draftFromRaw(null, 'en');
  d.sections.push({ key: 'a', src: null, name: 'Q', max: '100', mode: 'parts', parts: ['10', '10'], drop: '2' });
  assert.equal(draftProblems(d).bad, true);
});

test('round trip keeps fields the editor does not show', () => {
  const raw = JSON.parse(readFileSync(new URL('../syllabi/MATH208-261.json', import.meta.url), 'utf8'));
  const back = rawFromDraft(draftFromRaw(raw, 'ar'), 'ar');
  assert.equal(back.total, 300);
  assert.deepEqual(back.components[3].adjust, raw.components[3].adjust);
  assert.equal(back.components[0].name.en, 'Exam I');
  assert.equal(back.components[3].items.addable, true);
  assert.ok(parseDistribution(JSON.stringify(back)).ok);
});

test('changing parts keeps scores already entered', () => {
  const c = newCourse({ name: 'X', credits: '3' });
  applyDistribution(c, JSON.stringify({ components: [{ id: 'q', max: 100, items: { maxes: [10, 10] } }] }));
  c.items.q = [{ id: 'a', score: '7', max: '10' }, { id: 'b', score: '9', max: '10' }];
  applyDistribution(c, JSON.stringify({ components: [{ id: 'q', max: 100, items: { maxes: [10, 10, 20] } }] }));
  assert.deepEqual(c.items.q.map((x) => [x.score, x.max]), [['7', '10'], ['9', '10'], ['', '20']]);
});

test('past terms: parsed and closest average picked', () => {
  const r = parseDistribution(JSON.stringify({ components: [{ id: 'f', max: 100 }], pastTerms: [
    { term: '251', average: 62, cutoffs: { 'A+': 90, A: 85 } },
    { term: '252', average: 71.5, cutoffs: { 'A+': 93, A: 88, junk: 5 } },
    { term: 'bad', cutoffs: {} }] }));
  assert.equal(r.dist.pastTerms.length, 2);
  assert.deepEqual(r.dist.pastTerms[1].cutoffs, { 'A+': 93, A: 88 });
  assert.equal(closestPastTerm(r.dist.pastTerms, '70'), 1);
  assert.equal(closestPastTerm(r.dist.pastTerms, '60'), 0);
  assert.equal(closestPastTerm(r.dist.pastTerms, ''), -1);
});

test('sections edited on the course page keep scores', async () => {
  const { editDistribution } = await import('../src/store.js');
  const c = newCourse({ name: 'X', credits: '3' });
  editDistribution(c, (raw) => { raw.components.push({ id: 'mid', name: 'Midterm', max: 40 }, { id: 'fin', name: 'Final', max: 60 }); });
  assert.equal(c.dist.total, 100);
  c.scores = { mid: '30', fin: '50' };
  editDistribution(c, (raw) => { raw.components[0].max = 30; raw.components.push({ id: 'q', name: 'Quizzes', max: 10, items: { addable: true } }); });
  assert.deepEqual(c.dist.components.map((x) => x.max), [30, 60, 10]);
  assert.equal(c.scores.mid, '30');
  editDistribution(c, (raw) => { raw.components = []; });
  assert.equal(c.dist, null);
});

test('editor keeps the bonus flag and leaves bonus out of the total check', () => {
  const d = draftFromRaw({ total: 100, components: [{ id: 'f', name: 'Final', max: 100 }, { id: 'b', name: 'Bonus', max: 3, bonus: true }] }, 'en');
  assert.equal(d.sections[1].bonus, true);
  const p = draftProblems(d);
  assert.equal(p.sum, 100);
  assert.ok(p.sumOk && !p.bad);
  const raw = rawFromDraft(d, 'en');
  assert.equal(raw.components[1].bonus, true);
  assert.equal(raw.components[0].bonus, undefined);
});
