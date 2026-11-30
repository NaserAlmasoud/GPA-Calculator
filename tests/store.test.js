import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState } from '../src/store.js';

test('older saved data is kept and filled with new defaults', () => {
  const saved = {
    version: 1,
    settings: { lang: 'ar' },
    terms: [{ id: 't1', name: '261', courses: [{ id: 'c1', name: 'MATH 208', credits: 3, scores: { exam1: '60' } }] }],
  };
  const s = normalizeState(saved);
  assert.equal(s.settings.lang, 'ar');
  assert.equal(s.settings.theme, 'system');
  assert.equal(s.terms[0].kind, 'courses');
  assert.deepEqual(s.terms[0].summary, { credits: '', gpa: '' });
  const c = s.terms[0].courses[0];
  assert.equal(c.credits, '3');
  assert.equal(c.scores.exam1, '60');
  assert.equal(c.letterMode, 'cutoffs');
  assert.ok(c.cutoffs.A);
});

test('a different version number does not wipe data', () => {
  const s = normalizeState({ version: 7, terms: [{ id: 'x', name: 'old', courses: [] }] });
  assert.equal(s.terms.length, 1);
});

test('backup files are read back; other files are rejected', async () => {
  const { parseBackup } = await import('../src/store.js');
  const s = parseBackup(JSON.stringify({ app: 'gpa-calculator', exportedAt: 'x', version: 1, terms: [{ id: 'a', name: '261', courses: [] }] }));
  assert.equal(s.terms[0].name, '261');
  assert.equal(s.app, undefined);
  assert.equal(parseBackup('not json'), null);
  assert.equal(parseBackup('{"components": []}'), null);
});
