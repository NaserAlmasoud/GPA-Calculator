// Grade math: course totals, adjustments, letters, GPA and the "what do I need" calculators.
import { evalFormula } from './expr.js';

// 4.0 scale (KFUPM). Edit here to change the scale.
export const SCALE = [
  { letter: 'A+', points: 4.0, defaultMin: 95 },
  { letter: 'A', points: 3.75, defaultMin: 90 },
  { letter: 'B+', points: 3.5, defaultMin: 85 },
  { letter: 'B', points: 3.0, defaultMin: 80 },
  { letter: 'C+', points: 2.5, defaultMin: 75 },
  { letter: 'C', points: 2.0, defaultMin: 70 },
  { letter: 'D+', points: 1.5, defaultMin: 65 },
  { letter: 'D', points: 1.0, defaultMin: 60 },
  { letter: 'F', points: 0, defaultMin: 0 },
];
export const LETTERS = SCALE.map((s) => s.letter);
export const MANUAL_LETTERS = [...LETTERS, 'DN'];
export const MAX_GPA = 4;

export function defaultCutoffs() {
  const c = {};
  for (const s of SCALE) if (s.letter !== 'F') c[s.letter] = s.defaultMin;
  return c;
}

export function gradePoints(letter) {
  if (letter === 'DN') return 0;
  const s = SCALE.find((x) => x.letter === letter);
  return s ? s.points : null;
}

export function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

// ---------- components ----------

export function itemsFor(comp, course) {
  const list = course.items?.[comp.id];
  if (list) return list;
  if (comp.items?.count) {
    return Array.from({ length: comp.items.count }, (_, i) => ({ id: `i${i + 1}`, score: '', max: String(comp.items.maxes?.[i] ?? comp.items.defaultMax) }));
  }
  return [];
}

// Every box is a share of the component: entered boxes are earned, empty boxes are still open.
// `closed` (the "All items entered" tick) counts empty boxes as 0.
// best/drop keep the K highest boxes (by %), so K boxes make up the component.
// The student can override, per course, how many boxes are dropped and whether boxes are weighted by their max.
export function itemsConfig(comp, course) {
  const cfg = comp.items;
  const drop = toNum(course?.drop?.[comp.id]);
  const combine = course?.combine?.[comp.id];
  return {
    ...cfg,
    drop: drop !== null && drop >= 0 ? Math.floor(drop) : cfg.drop,
    combine: combine === 'points' || combine === 'average' ? combine : cfg.combine,
  };
}

function combineItems(comp, items, closed, cfg = comp.items) {
  const slots = items
    .map((it) => ({ s: toNum(it.score), m: toNum(it.max) }))
    .filter((x) => x.m !== null && x.m > 0);
  const n = slots.length;
  const entered = slots.filter((x) => x.s !== null).length;
  if (!n) return null;
  let k = n;
  if (cfg.best) k = Math.min(k, cfg.best);
  if (cfg.drop) k = Math.max(1, k - cfg.drop);
  let pool = slots.map((x) => (x.s === null && closed ? { ...x, s: 0 } : x)).filter((x) => x.s !== null);
  if (!pool.length) return { earned: 0, gradedMax: 0, used: 0, entered, slots: k };
  pool = pool.map((x) => ({ ...x, pct: x.s / x.m })).sort((p, q) => q.pct - p.pct).slice(0, k);
  let earned;
  let gradedMax;
  if (cfg.combine === 'average') {
    earned = (pool.reduce((t, x) => t + x.pct, 0) / k) * comp.max;
    gradedMax = (pool.length / k) * comp.max;
  } else {
    // Max points of the K boxes that count: the kept boxes, plus (while some are empty) the empty boxes' average max.
    const keptMax = pool.reduce((t, x) => t + x.m, 0);
    const empty = slots.filter((x) => x.s === null && !closed);
    const emptyAvg = empty.length ? empty.reduce((t, x) => t + x.m, 0) / empty.length : 0;
    const denom = keptMax + Math.max(0, k - pool.length) * emptyAvg;
    earned = (pool.reduce((t, x) => t + x.s, 0) / denom) * comp.max;
    gradedMax = Math.min((keptMax / denom) * comp.max, comp.max);
  }
  if (pool.length >= k) gradedMax = comp.max;
  return { earned: Math.min(earned, comp.max), gradedMax, used: pool.length, entered, slots: k };
}

function applyAdjust(comp, raw, course) {
  const a = comp.adjust;
  const vals = course.adjust?.[comp.id] || {};
  const vars = {};
  for (const { key } of a.inputs) {
    const n = toNum(vals[key]);
    if (n === null) return { value: raw, info: { status: 'missing' } };
    vars[key] = n;
  }
  let y;
  try {
    y = evalFormula(a.target, vars);
  } catch {
    return { value: raw, info: { status: 'error' } };
  }
  const lo = y - a.range;
  const hi = y + a.range;
  const of = vars[a.of];
  const target = clamp(of, lo, hi);
  let value;
  let delta;
  if (a.type === 'scale') {
    const factor = of > 0 ? target / of : 1;
    value = clamp(raw * factor, 0, comp.max);
    delta = value - raw;
  } else {
    value = clamp(raw + (target - of), 0, comp.max);
    delta = value - raw;
  }
  return { value, info: { status: 'ok', y, lo, hi, inRange: of >= lo && of <= hi, delta } };
}

export function componentResult(comp, course) {
  let raw = null;
  let gradedMax = 0;
  let itemInfo = null;
  if (comp.items) {
    const c = combineItems(comp, itemsFor(comp, course), !!course.complete?.[comp.id], itemsConfig(comp, course));
    itemInfo = c;
    if (c && c.gradedMax > 0) { raw = c.earned; gradedMax = c.gradedMax; }
  } else {
    // The score can be entered out of any number (e.g. 78 / 100 for a final worth 25): it is converted to the component's max.
    const n = toNum(course.scores?.[comp.id]);
    const outOf = toNum(course.outOf?.[comp.id]);
    const scale = outOf !== null && outOf > 0 ? comp.max / outOf : 1;
    if (n !== null) { raw = clamp(n * scale, 0, comp.max); gradedMax = comp.max; }
  }
  const complete = raw !== null && gradedMax >= comp.max - 1e-9;
  let value = raw;
  let adjust = null;
  if (raw !== null && comp.adjust) {
    // The adjustment compares the full component score with the class average, so it waits for every item.
    if (complete) {
      const r = applyAdjust(comp, raw, course);
      value = r.value;
      adjust = r.info;
    } else {
      adjust = { status: 'pending' };
    }
  }
  return { id: comp.id, max: comp.max, raw, value, gradedMax, graded: raw !== null, complete, adjust, itemInfo };
}

// Past term whose class average is closest to `avg` (index into pastTerms), or -1.
export function closestPastTerm(pastTerms, avg) {
  const a = toNum(avg);
  if (a === null || !pastTerms?.length) return -1;
  let best = -1;
  let diff = Infinity;
  pastTerms.forEach((p, i) => {
    if (p.average === null) return;
    const d = Math.abs(p.average - a);
    if (d < diff) { diff = d; best = i; }
  });
  return best;
}

// ---------- course ----------

export function courseResult(course) {
  const dist = course.dist;
  if (!dist) return null;
  const parts = dist.components.map((c) => componentResult(c, course));
  let earned = 0;
  let gradedMax = 0;
  let secured = 0;
  let openMax = 0;
  let bonusEarned = 0;
  let bonusOpen = 0;
  // Bonus sections add points but aren't part of the total: they never count as "remaining" or block completion.
  dist.components.forEach((c, i) => {
    const p = parts[i];
    if (c.bonus) {
      if (p.graded) { earned += p.value; secured += p.value; bonusEarned += p.value; }
      bonusOpen += p.max - p.gradedMax;
      return;
    }
    if (p.graded) { earned += p.value; gradedMax += p.gradedMax; secured += p.value; }
    openMax += p.max - p.gradedMax;
  });
  const total = dist.total;
  const allDone = parts.every((p, i) => dist.components[i].bonus || p.complete);
  return {
    parts,
    total,
    earned,
    gradedMax,
    secured,
    openMax,
    bonusEarned,
    // no cap: bonus points can take the course above 100%
    maxPossible: secured + openMax + bonusOpen,
    allDone,
    // performance on what has been graded so far, in %
    pctSoFar: gradedMax > 0 ? (earned / gradedMax) * 100 : null,
    finalPct: allDone ? (secured / total) * 100 : null,
  };
}

export function letterFromPct(pct, cutoffs) {
  if (pct === null || pct === undefined) return null;
  for (const s of SCALE) {
    if (s.letter === 'F') return 'F';
    const min = toNum(cutoffs?.[s.letter]);
    if (min !== null && pct >= min - 1e-9) return s.letter;
  }
  return 'F';
}

// Letter for a course: picked by hand, or from cutoffs (projected until everything is graded).
export function courseLetter(course, result = courseResult(course)) {
  if (course.letterMode === 'manual') {
    return course.manualLetter ? { letter: course.manualLetter, projected: false, manual: true } : null;
  }
  if (!result) return null;
  const pct = result.allDone ? result.finalPct : result.pctSoFar;
  if (pct === null) return null;
  return { letter: letterFromPct(pct, course.cutoffs || defaultCutoffs()), projected: !result.allDone, manual: false };
}

// Points needed on everything still open to reach targetPct of the course total.
export function neededFor(result, targetPct) {
  if (!result) return null;
  const targetPts = (targetPct / 100) * result.total;
  const need = targetPts - result.secured;
  if (need <= 1e-9) return { status: 'secured', need: 0, of: result.openMax, pct: 0, targetPts };
  if (result.openMax <= 0 || need > result.openMax + 1e-9) {
    return { status: 'unreachable', need, of: result.openMax, pct: result.openMax > 0 ? (need / result.openMax) * 100 : null, targetPts };
  }
  return { status: 'ok', need, of: result.openMax, pct: (need / result.openMax) * 100, targetPts };
}

// ---------- GPA ----------

export function termSummary(term) {
  if (term.kind === 'summary') {
    const cr = toNum(term.summary?.credits) ?? 0;
    const g = toNum(term.summary?.gpa);
    const ok = g !== null && g >= 0 && g <= MAX_GPA && cr > 0;
    return { credits: cr, gpaCredits: ok ? cr : 0, quality: ok ? g * cr : 0, gpa: ok ? g : null };
  }
  let credits = 0;
  let gpaCredits = 0;
  let quality = 0;
  for (const c of term.courses) {
    const cr = toNum(c.credits) ?? 0;
    credits += cr;
    const l = courseLetter(c);
    const gp = l ? gradePoints(l.letter) : null;
    if (gp !== null && cr > 0) { gpaCredits += cr; quality += gp * cr; }
  }
  return { credits, gpaCredits, quality, gpa: gpaCredits > 0 ? quality / gpaCredits : null };
}

export function cumulativeSummary(terms) {
  let gpaCredits = 0;
  let quality = 0;
  let credits = 0;
  for (const t of terms) {
    if (t.excluded) continue; // left out of the cumulative GPA (e.g. a planned or what-if term)
    const s = termSummary(t);
    gpaCredits += s.gpaCredits;
    quality += s.quality;
    credits += s.credits;
  }
  return { credits, gpaCredits, quality, gpa: gpaCredits > 0 ? quality / gpaCredits : null };
}

// GPA needed on the remaining credits to graduate with targetCgpa.
export function graduationNeeded({ target, totalCredits, currentGpa, currentCredits }) {
  const t = toNum(target);
  const total = toNum(totalCredits);
  const g = toNum(currentGpa) ?? 0;
  const done = toNum(currentCredits) ?? 0;
  if (t === null || total === null || total <= 0) return null;
  const remaining = total - done;
  if (remaining <= 0) return { status: 'done', remaining: 0, needed: null, finalCgpa: g };
  const needed = (t * total - g * done) / remaining;
  let status = 'ok';
  if (needed > MAX_GPA + 1e-9) status = 'unreachable';
  else if (needed <= 0) status = 'secured';
  return { status, remaining, needed, maxCgpa: (g * done + MAX_GPA * remaining) / total };
}
