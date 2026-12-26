import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evalFormula } from '../src/lib/expr.js';
import { parseDistribution } from '../src/lib/distribution.js';
import { courseResult, courseLetter, neededFor, termSummary, cumulativeSummary, graduationNeeded, defaultCutoffs } from '../src/lib/grades.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const math208 = readFileSync(new URL('../syllabi/MATH208-261.json', import.meta.url), 'utf8');

test('formula evaluator', () => {
  near(evalFormula('9/40 * (m1 + m2)', { m1: 60, m2: 70 }), 29.25);
  near(evalFormula('-2^2 + max(1, 3) * clamp(5, 0, 2)', {}), 2);
  assert.throws(() => evalFormula('alert(1)', {}));
  assert.throws(() => evalFormula('m1 +', { m1: 1 }));
});

test('parses MATH 208', () => {
  const r = parseDistribution(math208);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.dist.total, 300);
  assert.equal(r.dist.credits, 3);
  assert.equal(r.dist.components.length, 4);
  assert.equal(r.warning, null);
});

test('rejects bad distributions', () => {
  assert.equal(parseDistribution('{').ok, false);
  assert.equal(parseDistribution('{"components":[]}').ok, false);
  assert.equal(parseDistribution('{"components":[{"id":"a","max":10,"adjust":{"inputs":{"x":"x"},"target":"y*2","of":"x"}}]}').ok, false);
});

function mathCourse(extra = {}) {
  return { dist: parseDistribution(math208).dist, scores: {}, items: {}, complete: {}, adjust: {}, letterMode: 'cutoffs', cutoffs: defaultCutoffs(), credits: '3', ...extra };
}

test('MATH 208 totals and class-work shift', () => {
  const c = mathCourse({
    scores: { exam1: '60', exam2: '' },
    items: { classwork: [{ id: 'a', score: '8', max: '10' }, { id: 'b', score: '9', max: '10' }] },
    adjust: { classwork: { m1: '60', m2: '60', avg: '30' } },
  });
  const r = courseResult(c);
  const cw = r.parts.find((p) => p.id === 'classwork');
  near(cw.raw, 38.25); // 17/20 * 45
  // y = 9/40*120 = 27, range [25.5, 28.5], avg 30 -> shift -1.5
  near(cw.adjust.y, 27);
  near(cw.value, 36.75);
  near(r.earned, 60 + 36.75);
  // every class-work box is filled -> counted; open = exam2 + final
  near(r.secured, 96.75);
  near(r.openMax, 75 + 105);
  near(r.maxPossible, 276.75);
  // needed for 80% = 240 pts -> need 143.25 of 180
  const n = neededFor(r, 80);
  assert.equal(n.status, 'ok');
  near(n.need, 143.25);
});

test('shift is capped to component max and avg in range means no change', () => {
  const c = mathCourse({ items: { classwork: [{ id: 'a', score: '45', max: '45' }] }, adjust: { classwork: { m1: '90', m2: '90', avg: '20' } } });
  const cw = courseResult(c).parts.find((p) => p.id === 'classwork');
  near(cw.value, 45);
  const c2 = mathCourse({ items: { classwork: [{ id: 'a', score: '30', max: '45' }] }, adjust: { classwork: { m1: '60', m2: '60', avg: '27' } } });
  near(courseResult(c2).parts.find((p) => p.id === 'classwork').value, 30);
});

test('drop lowest / best of and averaging', () => {
  const dist = parseDistribution(JSON.stringify({ components: [
    { id: 'q', max: 20, items: { count: 4, drop: 1, combine: 'average' } },
    { id: 'h', max: 10, items: { best: 2 } },
  ] })).dist;
  const c = { dist, items: {
    q: [{ score: '10', max: '10' }, { score: '5', max: '10' }, { score: '8', max: '10' }, { score: '0', max: '5' }],
    h: [{ score: '1', max: '10' }, { score: '10', max: '10' }, { score: '6', max: '10' }],
  }, complete: { h: true } };
  const r = courseResult(c);
  near(r.parts[0].value, 20 * (1 + 0.5 + 0.8) / 3); // dropped the 0/5
  assert.equal(r.parts[0].complete, true);
  near(r.parts[1].value, 10 * 16 / 20);
});

test('letters, term and cumulative GPA', () => {
  const full = mathCourse({ scores: { exam1: '75', exam2: '75', final: '105' }, items: { classwork: [{ score: '45', max: '45' }] }, complete: { classwork: true } });
  const l = courseLetter(full);
  assert.deepEqual([l.letter, l.projected], ['A+', false]);
  const manual = { letterMode: 'manual', manualLetter: 'B+', credits: '4' };
  const t1 = { courses: [full, manual, { credits: '3' }] };
  const s = termSummary(t1);
  assert.equal(s.credits, 10);
  near(s.gpa, (4 * 3 + 3.5 * 4) / 7);
  const cum = cumulativeSummary([t1, { courses: [{ letterMode: 'manual', manualLetter: 'C', credits: '3' }] }]);
  near(cum.gpa, (12 + 14 + 6) / 10);
});

test('graduation calculator', () => {
  const r = graduationNeeded({ target: 3.5, totalCredits: 130, currentGpa: 3.2, currentCredits: 60 });
  near(r.needed, (3.5 * 130 - 3.2 * 60) / 70);
  assert.equal(graduationNeeded({ target: 3.9, totalCredits: 130, currentGpa: 2, currentCredits: 100 }).status, 'unreachable');
  assert.equal(graduationNeeded({ target: 2, totalCredits: 130, currentGpa: 3.9, currentCredits: 125 }).status, 'secured');
});

test('GPA-only terms count in the cumulative GPA', () => {
  const summary = { id: 's', name: '251', kind: 'summary', summary: { credits: '15', gpa: '3.2' }, courses: [] };
  const empty = { id: 'e', name: '252', kind: 'summary', summary: { credits: '', gpa: '' }, courses: [] };
  const withCourse = { id: 'c', name: '261', courses: [{ credits: '3', letterMode: 'manual', manualLetter: 'A+' }] };
  const s = termSummary(summary);
  assert.equal(s.gpa, 3.2);
  assert.equal(s.gpaCredits, 15);
  assert.equal(termSummary(empty).gpa, null);
  const cum = cumulativeSummary([summary, empty, withCourse]);
  assert.equal(cum.gpaCredits, 18);
  assert.ok(Math.abs(cum.gpa - (3.2 * 15 + 4 * 3) / 18) < 1e-9);
});

test('empty item boxes are remaining points, not ignored', () => {
  const dist = parseDistribution(JSON.stringify({ total: 100, components: [
    { id: 'q', name: 'Quizzes', max: 44, items: { addable: true } },
    { id: 'x', name: 'Rest', max: 56 }] })).dist;
  const box = (s) => ({ id: String(Math.random()), score: s, max: '10' });
  const items = { q: ['7.5', '7.5', '6.7', '10', '', '', '', '', ''].map(box) };
  const r = courseResult({ dist, scores: {}, items, complete: {}, adjust: {} });
  const q = r.parts[0];
  near(q.value, (31.7 / 90) * 44);      // 15.50 earned so far
  near(q.gradedMax, (40 / 90) * 44);    // 4 of 9 boxes graded
  assert.equal(q.complete, false);
  near(r.openMax, 44 - (40 / 90) * 44 + 56);
  near(r.pctSoFar, 79.25);              // projection uses graded work only
  // ticking "All items entered" counts empty boxes as 0
  const done = courseResult({ dist, scores: {}, items, complete: { q: true }, adjust: {} }).parts[0];
  assert.equal(done.complete, true);
  near(done.value, (31.7 / 90) * 44);
});

test('best-of with some boxes still empty', () => {
  const dist = parseDistribution(JSON.stringify({ components: [
    { id: 'q', max: 10, items: { count: 4, best: 3, combine: 'average' } }] })).dist;
  const items = { q: [{ score: '10', max: '10' }, { score: '5', max: '10' }, { score: '', max: '10' }, { score: '', max: '10' }] };
  const q = courseResult({ dist, scores: {}, items, complete: {}, adjust: {} }).parts[0];
  near(q.value, 5);                  // (1 + 0.5) / 3 * 10
  near(q.gradedMax, 20 / 3);         // 2 of the 3 counted boxes
  items.q[2].score = '9'; items.q[3].score = '2';
  const full = courseResult({ dist, scores: {}, items, complete: {}, adjust: {} }).parts[0];
  near(full.value, 8);               // best 3: 10, 9, 5
  assert.equal(full.complete, true);
});

test('score entered out of a different number is converted', () => {
  const dist = parseDistribution(JSON.stringify({ components: [{ id: 'final', max: 25 }, { id: 'rest', max: 75 }] })).dist;
  const r = courseResult({ dist, scores: { final: '78' }, outOf: { final: '100' }, items: {}, complete: {}, adjust: {} });
  near(r.parts[0].value, 19.5);
  const plain = courseResult({ dist, scores: { final: '20' }, items: {}, complete: {}, adjust: {} });
  near(plain.parts[0].value, 20);
});

test('student overrides drop count and weighting', () => {
  const dist = parseDistribution(JSON.stringify({ components: [
    { id: 'q', max: 10, items: { maxes: [50, 20, 20], drop: 1, combine: 'points' } }] })).dist;
  const items = { q: [{ score: '25', max: '50' }, { score: '20', max: '20' }, { score: '10', max: '20' }] };
  const run = (extra) => courseResult({ dist, scores: {}, items, complete: {}, adjust: {}, ...extra }).parts[0].value;
  near(run({}), 10 * (45 / 70));                                    // drop 1 (10/20), weighted: 45/70
  near(run({ drop: { q: '0' } }), 10 * (55 / 90));                  // no drop, weighted
  near(run({ drop: { q: '0' }, combine: { q: 'average' } }), 10 * ((0.5 + 1 + 0.5) / 3)); // equal weight
});

test('bonus sections add points outside the total, with no cap', () => {
  const r0 = parseDistribution(JSON.stringify({ components: [{ id: 'mid', max: 40 }, { id: 'fin', max: 60 }, { id: 'b', max: 5, bonus: true }] }));
  assert.ok(r0.ok);
  assert.equal(r0.dist.total, 100);           // bonus max is not part of the total
  assert.equal(r0.warning, null);
  const dist = r0.dist;
  const run = (scores) => courseResult({ dist, scores, items: {}, complete: {}, adjust: {} });
  let r = run({ mid: '30' });
  near(r.openMax, 60);                        // bonus is never "remaining"
  near(r.maxPossible, 30 + 60 + 5);
  assert.equal(r.allDone, false);
  r = run({ mid: '38', fin: '60', b: '4' });
  assert.equal(r.allDone, true);
  near(r.bonusEarned, 4);
  near(r.finalPct, 102);                      // above 100%, no cap
  r = run({ mid: '38', fin: '60' });          // bonus not entered: course is still complete
  assert.equal(r.allDone, true);
  near(r.finalPct, 98);
  assert.equal(parseDistribution(JSON.stringify({ components: [{ id: 'b', max: 5, bonus: true }] })).ok, false);
});

test('excluded terms are left out of the cumulative GPA', () => {
  const t1 = { id: 'a', name: '251', kind: 'summary', summary: { credits: '15', gpa: '3' }, courses: [] };
  const t2 = { id: 'b', name: '262', kind: 'summary', summary: { credits: '15', gpa: '4' }, courses: [] };
  near(cumulativeSummary([t1, t2]).gpa, 3.5);
  const c = cumulativeSummary([t1, { ...t2, excluded: true }]);
  near(c.gpa, 3);
  assert.equal(c.gpaCredits, 15);
});
