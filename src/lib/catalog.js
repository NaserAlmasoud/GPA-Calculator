// Ready-made courses: every syllabi/*.json file is bundled into the site at build time.
// File name: <COURSE>-<TERM>.json, e.g. MATH208-261.json.
import { parseDistribution } from './distribution.js';

const files = import.meta.glob('../../syllabi/*.json', { eager: true, query: '?raw', import: 'default' });

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const catalog = Object.entries(files)
  .map(([path, text]) => {
    const file = path.split('/').pop().replace(/\.json$/, '');
    const r = parseDistribution(text);
    if (!r.ok) return null;
    const term = (file.match(/-(\d{3})$/) || [])[1] || '';
    return { file, term, name: r.dist.course || file, credits: r.dist.credits, text, dist: r.dist };
  })
  .filter(Boolean)
  .sort((a, b) => a.name.localeCompare(b.name) || b.term.localeCompare(a.term));

export function searchCatalog(q) {
  const n = norm(q);
  if (!n) return [];
  return catalog.filter((c) => norm(c.name).includes(n) || norm(c.file).includes(n)).slice(0, 8);
}

// Previous terms' cutoffs for a course: from its own distribution, else from the catalog files of the same course.
export function pastTermsFor(course) {
  if (course.dist?.pastTerms?.length) return course.dist.pastTerms;
  const key = norm(course.dist?.course || course.name);
  const seen = new Set();
  const out = [];
  for (const c of catalog) {
    if (norm(c.name) !== key) continue;
    for (const p of c.dist.pastTerms) if (!seen.has(p.term)) { seen.add(p.term); out.push(p); }
  }
  return out.sort((a, b) => b.term.localeCompare(a.term));
}
