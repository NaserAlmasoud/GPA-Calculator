import { useCallback, useEffect, useRef, useState } from 'react';
import { storage } from './lib/storage.js';
import { defaultCutoffs, itemsFor } from './lib/grades.js';
import { parseDistribution } from './lib/distribution.js';

export const uid = () => Math.random().toString(36).slice(2, 10);

function initialState() {
  const ar = typeof navigator !== 'undefined' && /^ar\b/i.test(navigator.language || '');
  return {
    version: 1,
    savedAt: 0,
    settings: {
      accountId: '',
      universityId: '',
      lang: ar ? 'ar' : 'en',
      theme: 'system',
      unit: 'points',
      drawerOpen: true,
      grad: { target: '', totalCredits: '', useCurrent: true, gpa: '', credits: '' },
    },
    terms: [],
  };
}

// Fills in fields added in later versions so older saved data keeps working. Never drops data.
function normalizeCourse(c) {
  return {
    distText: '', dist: null, scores: {}, items: {}, complete: {}, adjust: {},
    letterMode: 'cutoffs', manualLetter: '', ...c,
    credits: c.credits == null ? '' : String(c.credits),
    cutoffs: { ...defaultCutoffs(), ...(c.cutoffs || {}) },
  };
}

function normalizeTerm(t) {
  return {
    kind: 'courses', ...t,
    summary: { credits: '', gpa: '', ...(t.summary || {}) },
    courses: Array.isArray(t.courses) ? t.courses.map(normalizeCourse) : [],
  };
}

export function normalizeState(saved) {
  const base = initialState();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    version: base.version,
    settings: { ...base.settings, ...saved.settings, grad: { ...base.settings.grad, ...saved.settings?.grad } },
    terms: Array.isArray(saved.terms) ? saved.terms.map(normalizeTerm) : [],
  };
}

// ---- backup file ----
export function exportBackup(state) {
  const data = JSON.stringify({ app: 'gpa-calculator', exportedAt: new Date().toISOString(), ...state }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `gpa-calculator-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Returns the normalized state, or null if the text is not a backup from this app.
export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || typeof data !== 'object' || !Array.isArray(data.terms)) return null;
  const { app, exportedAt, ...state } = data;
  return normalizeState(state);
}

export function newTerm({ name, kind = 'courses', credits = '', gpa = '' }) {
  return { id: uid(), name, kind, summary: { credits: String(credits), gpa: String(gpa) }, courses: [] };
}

export function newCourse({ name, credits, distText }) {
  const course = {
    id: uid(),
    name: name.trim(),
    credits: String(credits ?? ''),
    distText: '',
    dist: null,
    scores: {},
    items: {},
    complete: {},
    adjust: {},
    letterMode: 'cutoffs',
    cutoffs: defaultCutoffs(),
    manualLetter: '',
  };
  if (distText && distText.trim()) applyDistribution(course, distText);
  return course;
}

// Sets a course's distribution; keeps scores whose component ids still exist.
export function applyDistribution(course, text) {
  const r = parseDistribution(text);
  if (!r.ok) return r;
  course.distText = text;
  course.dist = r.dist;
  // Fixed lists of parts: follow the new count and maxes, keep scores already entered.
  for (const comp of r.dist.components) {
    const saved = course.items?.[comp.id];
    if (!comp.items?.count || !saved) continue;
    const fresh = itemsFor(comp, { items: {} });
    course.items[comp.id] = fresh.map((it, i) => ({
      ...it,
      id: saved[i]?.id || it.id,
      score: saved[i]?.score ?? '',
      max: comp.items.maxes ? it.max : saved[i]?.max ?? it.max,
    }));
  }
  if (!course.name && r.dist.course) course.name = r.dist.course;
  if ((course.credits === '' || course.credits == null) && r.dist.credits != null) course.credits = String(r.dist.credits);
  if (r.dist.letter.mode === 'fixed' && Object.keys(r.dist.letter.cutoffs).length) {
    course.cutoffs = { ...defaultCutoffs(), ...r.dist.letter.cutoffs };
  }
  return r;
}

// Edit a course's distribution as JSON: fn(raw) changes { total, components, ... }; scores are kept.
export function editDistribution(course, fn) {
  let raw = null;
  try { raw = course.distText ? JSON.parse(course.distText) : null; } catch { raw = null; }
  if (!raw || typeof raw !== 'object') raw = { total: 100, components: [] };
  if (!Array.isArray(raw.components)) raw.components = [];
  if (raw.total == null) raw.total = raw.components.reduce((t, c) => t + (c.bonus ? 0 : Number(c.max) || 0), 0) || 100;
  fn(raw);
  if (!raw.components.length) { course.distText = ''; course.dist = null; return { ok: true }; }
  return applyDistribution(course, JSON.stringify(raw, null, 2));
}

export function useAppStore() {
  const [state, setState] = useState(null);
  const loaded = useRef(false);

  useEffect(() => {
    storage.load().then((saved) => {
      setState(normalizeState(saved));
      loaded.current = true;
    });
  }, []);

  useEffect(() => {
    if (!loaded.current || !state) return;
    storage.save(state);
  }, [state]);

  // update(draft => { ...mutate... }); savedAt tells which copy is newer when syncing devices
  const update = useCallback((fn) => {
    setState((prev) => {
      const draft = structuredClone(prev);
      fn(draft);
      draft.savedAt = Date.now();
      return draft;
    });
  }, []);

  // Replace everything (data from the account or a backup), without marking it as a new change.
  const replace = useCallback((next) => setState(normalizeState(next)), []);

  return [state, update, replace];
}

export function findCourse(state, termId, courseId) {
  const term = state.terms.find((t) => t.id === termId);
  return term ? term.courses.find((c) => c.id === courseId) : null;
}

// ---- hash routing: #t-<termId> and #t-<termId>-c-<courseId> (plain #name so it works on any host) ----
function parseHash() {
  if (window.location.hash === '#admin') return { page: 'admin', termId: null, courseId: null };
  const m = window.location.hash.match(/^#t-([a-z0-9]+)(?:-c-([a-z0-9]+))?$/i);
  return { page: null, termId: m ? m[1] : null, courseId: m ? m[2] || null : null };
}

export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(termId, courseId) {
  window.location.hash = termId ? `t-${termId}${courseId ? `-c-${courseId}` : ''}` : '';
}
