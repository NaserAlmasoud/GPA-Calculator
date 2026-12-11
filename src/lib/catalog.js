// Ready-made courses.
// - Without accounts: every syllabi/*.json file, bundled into the site at build time.
// - With Supabase: the courses an admin added for the student's university.
import { createContext, useContext } from 'react';
import { parseDistribution } from './distribution.js';

const files = import.meta.glob('../../syllabi/*.json', { eager: true, query: '?raw', import: 'default' });

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function catalogEntry({ key, code, term = '', name, credits, text }) {
  const r = parseDistribution(text);
  if (!r.ok) return null;
  return { key, term: String(term || ''), name: code || name || r.dist.course || key, title: name || '', credits: credits ?? r.dist.credits, text, dist: r.dist };
}

export const bundledCatalog = Object.entries(files)
  .map(([path, text]) => {
    const file = path.split('/').pop().replace(/\.json$/, '');
    return catalogEntry({ key: file, term: (file.match(/-(\d{3})$/) || [])[1] || '', text });
  })
  .filter(Boolean);

// rows from gpa_courses
export function catalogFromRows(rows) {
  return rows.map((r) => {
    const dist = { ...r.distribution, course: r.distribution.course || r.code };
    if (r.credits != null && dist.credits == null) dist.credits = Number(r.credits);
    return catalogEntry({ key: r.id, code: r.code, term: r.term, name: r.name !== r.code ? r.name : '', credits: r.credits == null ? null : Number(r.credits), text: JSON.stringify(dist) });
  }).filter(Boolean);
}

export const sortCatalog = (list) => [...list].sort((a, b) => a.name.localeCompare(b.name) || b.term.localeCompare(a.term));

export function searchCatalog(list, q) {
  const n = norm(q);
  if (!n) return [];
  return list.filter((c) => norm(c.name).includes(n) || norm(c.title).includes(n)).slice(0, 8);
}

// Previous terms' cutoffs for a course: from its own distribution, else from the catalog entries of the same course.
export function pastTermsFor(list, course) {
  if (course.dist?.pastTerms?.length) return course.dist.pastTerms;
  const key = norm(course.dist?.course || course.name);
  const seen = new Set();
  const out = [];
  for (const c of list) {
    if (norm(c.name) !== key) continue;
    for (const p of c.dist.pastTerms) if (!seen.has(p.term)) { seen.add(p.term); out.push(p); }
  }
  return out.sort((a, b) => b.term.localeCompare(a.term));
}

export const CatalogContext = createContext(sortCatalog(bundledCatalog));
export const useCatalog = () => useContext(CatalogContext);
