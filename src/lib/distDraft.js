// Draft model for the grade-distribution editor. Maps to the JSON format in distribution.js;
// fields the editor doesn't show (adjust, letter, pastTerms, combine, best...) are kept.
import { toNum } from './grades.js';

const uid = () => Math.random().toString(36).slice(2, 10);

const nameText = (name, lang) => (typeof name === 'string' ? name : name?.[lang] || name?.en || name?.ar || '');

export function draftFromRaw(raw, lang) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const sections = (Array.isArray(base.components) ? base.components : []).map((c) => {
    const it = c.items === true ? {} : c.items;
    const parts = it?.maxes?.length ? it.maxes.map(String)
      : it?.count ? Array.from({ length: it.count }, () => String(it.defaultMax ?? 10)) : [];
    const mode = !it ? 'single' : parts.length ? 'parts' : 'open';
    return { key: uid(), src: c, name: nameText(c.name, lang), max: String(c.max ?? c.weight ?? ''), mode, parts, drop: it?.drop ? String(it.drop) : '', bonus: c.bonus === true };
  });
  return { base, total: toNum(base.total) ?? 100, sections };
}

export function rawFromDraft(draft, lang) {
  const components = draft.sections.map((s) => {
    const { items: oldItems, weight, ...rest } = s.src || {};
    const c = { ...rest, id: rest.id || `s${uid()}` };
    const old = rest.name;
    c.name = old && typeof old === 'object' ? { ...old, [lang]: s.name.trim() } : s.name.trim();
    c.max = toNum(s.max) ?? 0;
    if (s.bonus) c.bonus = true; else delete c.bonus;
    const drop = toNum(s.drop);
    if (s.mode === 'parts' || s.mode === 'open') {
      const { count, maxes, ...keep } = oldItems && oldItems !== true ? oldItems : {};
      const items = { ...keep, combine: keep.combine || 'points' };
      if (s.mode === 'parts') { items.maxes = s.parts.map((p) => toNum(p) ?? 0); items.addable = false; }
      else items.addable = true;
      if (drop) items.drop = drop; else delete items.drop;
      c.items = items;
    }
    return c;
  });
  return { ...draft.base, total: draft.total, components };
}

export function draftProblems(draft) {
  const sum = draft.sections.reduce((t, s) => t + (s.bonus ? 0 : toNum(s.max) ?? 0), 0);
  const bad = draft.sections.some((s) => !s.name.trim() || !(toNum(s.max) > 0)
    || (s.mode === 'parts' && (!s.parts.length || s.parts.some((p) => !(toNum(p) > 0))))
    || (s.drop !== '' && (toNum(s.drop) === null || toNum(s.drop) < 0 || (s.mode === 'parts' && toNum(s.drop) >= s.parts.length))));
  return { sum, sumOk: Math.abs(sum - draft.total) < 1e-9, bad: bad || (draft.sections.length > 0 && draft.sections.every((s) => s.bonus)), empty: !draft.sections.length };
}

