import { useState } from 'react';
import { useI18n, fmt } from '../i18n.js';
import { courseResult, courseLetter, neededFor, itemsFor, defaultCutoffs, toNum, closestPastTerm, itemsConfig, SCALE, MANUAL_LETTERS } from '../lib/grades.js';
import { pastTermsFor, useCatalog } from '../lib/catalog.js';
import { uid, editDistribution } from '../store.js';
import { Confirm, Icon, IconButton, NumInput, Segmented } from './ui.jsx';

export default function CourseView({ term, course, unit, onUnit, updateCourse, onSyllabus, onEdit, onDelete, onBack }) {
  const { t, lang } = useI18n();
  const result = courseResult(course);
  const letter = courseLetter(course, result);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(null);
  const editDist = (fn) => updateCourse((c) => { editDistribution(c, fn); });
  const total = course.dist?.total ?? 100;
  const sum = course.dist ? course.dist.components.reduce((s, c) => s + (c.bonus ? 0 : c.max), 0) : 0;
  const addSection = () => editDist((raw) => {
    const used = raw.components.reduce((s, c) => s + (c.bonus ? 0 : Number(c.max) || 0), 0);
    raw.components.push({ id: `s${uid()}`, name: t('newSection'), max: raw.total - used > 0 ? raw.total - used : 10 });
  });
  const addBonus = () => editDist((raw) => {
    raw.components.push({ id: `b${uid()}`, name: t('bonusName'), max: 2, bonus: true });
  });
  const sectionEditor = (comp) => editing && (
    <SectionEdit comp={comp} total={total} lang={lang} onRemove={() => setRemoving(comp)}
      onChange={(patch) => editDist((raw) => {
        const rc = raw.components.find((x) => (x.id || '') === comp.id) || raw.components[course.dist.components.indexOf(comp)];
        if (!rc) return;
        if (patch.name !== undefined) rc.name = rc.name && typeof rc.name === 'object' ? { ...rc.name, [lang]: patch.name } : patch.name;
        if (patch.max !== undefined) rc.max = patch.max;
        if (patch.type === 'single') delete rc.items;
        if (patch.type === 'parts' && !rc.items) rc.items = { addable: true, combine: 'points' };
        if (patch.bonus !== undefined) { if (patch.bonus) rc.bonus = true; else delete rc.bonus; }
      })} />
  );

  return (
    <section className="view">
      <button type="button" className="btn btn-ghost back" onClick={onBack}>
        <Icon name="back" />{t('back', { name: term.name })}
      </button>
      <header className="view-head">
        <div className="title-row">
          <h1 dir="auto">{course.name}</h1>
          <span className="tag tag-pill">{t('credits', { n: course.credits || 0 })}</span>
          <IconButton icon="edit" label={t('editCourse')} onClick={onEdit} />
          <span className="spacer" />
          {course.dist && (
            <button type="button" className={`btn ${editing ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setEditing(!editing)}>
              <Icon name="edit" />{editing ? t('doneEditing') : t('editSections')}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onSyllabus}><Icon name="book" />{t('syllabus')}</button>
          <IconButton icon="trash" label={t('deleteCourse')} onClick={onDelete} />
        </div>
      </header>

      {!course.dist ? (
        <div className="card empty">
          <h3>{t('noDistribution')}</h3>
          <p>{t('noDistributionHint')}</p>
          <button type="button" className="btn btn-primary" onClick={() => { addSection(); setEditing(true); }}><Icon name="plus" />{t('addSection')}</button>
          <LetterBox course={course} letter={letter} updateCourse={updateCourse} />
        </div>
      ) : (
        <>
          <Summary result={result} unit={unit} onUnit={onUnit} />
          <div className="card summary-2">
            <LetterBox course={course} letter={letter} updateCourse={updateCourse} />
            <NeedBox course={course} result={result} updateCourse={updateCourse} />
          </div>
          {editing && <SectionsTotal sum={sum} total={total} />}
          <div className="components">
            {course.dist.components.map((comp, i) => (
              <ComponentRow key={comp.id} comp={comp} part={result.parts[i]} course={course} updateCourse={updateCourse} lang={lang} head={sectionEditor(comp)} />
            ))}
          </div>
          {editing && (
            <div className="sections-foot">
              <button type="button" className="btn btn-secondary" onClick={addSection}><Icon name="plus" />{t('addSection')}</button>
              <button type="button" className="btn btn-secondary" onClick={addBonus}><Icon name="plus" />{t('addBonus')}</button>
              <SectionsTotal sum={sum} total={total} />
            </div>
          )}
          <PastTerms course={course} updateCourse={updateCourse} />
        </>
      )}
      {removing && (
        <Confirm text={t('deleteSectionConfirm', { name: removing.name[lang] || removing.name.en })} onClose={() => setRemoving(null)}
          onYes={() => editDist((raw) => { raw.components = raw.components.filter((x, i) => (x.id || `c${i + 1}`) !== removing.id); })} />
      )}
    </section>
  );
}

function SectionsTotal({ sum, total }) {
  const { t } = useI18n();
  const ok = Math.abs(sum - total) < 1e-9;
  return (
    <p className={`status-line sections-total ${ok ? 'success' : 'danger'}`}>
      {t('distTotal', { sum: fmt(sum), total: fmt(total) })}{ok ? ' ✓' : ` — ${sum < total ? t('sumShort', { n: fmt(total - sum) }) : t('sumOver', { n: fmt(sum - total) })}`}
    </p>
  );
}

// Name, weight and type of one section, edited in place on the course page.
function SectionEdit({ comp, total, lang, onChange, onRemove }) {
  const { t } = useI18n();
  const [name, setName] = useState(comp.name[lang] || comp.name.en);
  const [max, setMax] = useState(String(comp.max));
  const pct = toNum(max) !== null && total > 0 ? (toNum(max) / total) * 100 : null;
  return (
    <div className="section-edit">
      <div className="form-row">
        <label className="field grow">
          <span>{t('sectionName')}</span>
          <input value={name} dir="auto" onChange={(e) => { setName(e.target.value); onChange({ name: e.target.value }); }} />
        </label>
        <label className="field narrow">
          <span>{t('sectionWeight')}{pct !== null && total !== 100 ? ` (${fmt(pct, 1)}%)` : ''}</span>
          <NumInput value={max} aria-invalid={!(toNum(max) > 0) || undefined}
            onChange={(v) => { setMax(v); if (toNum(v) > 0) onChange({ max: toNum(v) }); }} />
        </label>
        <IconButton icon="trash" label={t('deleteSection')} className="dist-del" onClick={onRemove} />
      </div>
      <Segmented label={t('sectionType')} value={comp.items ? 'parts' : 'single'} onChange={(type) => onChange({ type })}
        options={[{ value: 'single', label: t('typeSingle') }, { value: 'parts', label: t('typeParts') }]} />
      <label className="check">
        <input type="checkbox" checked={!!comp.bonus} onChange={(e) => onChange({ bonus: e.target.checked })} />
        {t('bonusToggle')}
      </label>
    </div>
  );
}

function Summary({ result, unit, onUnit }) {
  const { t } = useI18n();
  const show = (pts) => (unit === 'percent' ? `${fmt((pts / result.total) * 100, 1)}%` : fmt(pts));
  const of = unit === 'percent' ? '100%' : fmt(result.total);
  return (
    <div className="card summary">
      <div className="stat">
        <span className="label-sm">{t('earned')}</span>
        <span className="stat-num" dir="ltr">{show(result.earned)}</span>
        <span className="faint">{t('ofTotal', { n: of })}</span>
        {result.bonusEarned > 0 && <span className="faint bonus-line" dir="ltr">{t('inclBonus', { n: show(result.bonusEarned) })}</span>}
      </div>
      <div className="stat">
        <span className="label-sm">{t('maxPossible')}</span>
        <span className="stat-num" dir="ltr">{show(result.maxPossible)}</span>
        <span className="faint">{t('ofTotal', { n: of })}</span>
      </div>
      <Segmented label={t('points')} value={unit} onChange={onUnit}
        options={[{ value: 'points', label: t('points') }, { value: 'percent', label: '%' }]} />
    </div>
  );
}

function LetterBox({ course, letter, updateCourse }) {
  const { t } = useI18n();
  const [showCut, setShowCut] = useState(false);
  const cut = course.cutoffs || defaultCutoffs();
  const mode = course.dist ? course.letterMode : 'manual';
  return (
    <div className="letter-box">
      <div className="row-between">
        <span className="label-sm">{t('letter')}</span>
        {course.dist && (
          <Segmented label={t('letter')} value={mode} onChange={(v) => updateCourse((c) => { c.letterMode = v; })}
            options={[{ value: 'cutoffs', label: t('fromCutoffs') }, { value: 'manual', label: t('pickLetter') }]} />
        )}
      </div>
      {mode === 'manual' ? (
        <select className="letter-select" value={course.manualLetter || ''} aria-label={t('letter')}
          onChange={(e) => updateCourse((c) => { c.manualLetter = e.target.value; if (!c.dist) c.letterMode = 'manual'; })}>
          <option value="">{t('chooseLetter')}</option>
          {MANUAL_LETTERS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      ) : (
        <>
          <div className="letter-line">
            <span className="letter-big" dir="ltr">{letter ? letter.letter : '—'}</span>
            {letter?.projected && <span className="faint">{t('projected')}</span>}
            <span className="spacer" />
            <button type="button" className="btn btn-ghost small" onClick={() => setShowCut(!showCut)}>
              {showCut ? t('hideCutoffs') : t('editCutoffs')}
            </button>
          </div>
          {showCut && (
            <div className="cutoffs">
              {SCALE.filter((s) => s.letter !== 'F').map((s) => (
                <label key={s.letter} className="cutoff">
                  <span dir="ltr">{s.letter} ≥</span>
                  <NumInput value={cut[s.letter] ?? ''} max={100}
                    onChange={(v) => updateCourse((c) => { c.cutoffs = { ...(c.cutoffs || defaultCutoffs()), [s.letter]: v }; c.cutoffsTerm = ''; })} />
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function NeedBox({ course, result, updateCourse }) {
  const { t } = useI18n();
  const cut = course.cutoffs || defaultCutoffs();
  const target = course.target ?? '';
  const pct = toNum(target);
  const n = pct !== null ? neededFor(result, pct) : null;
  return (
    <div className="need-box">
      <span className="label-sm">{t('need')}</span>
      <div className="chips">
        {SCALE.filter((s) => s.letter !== 'F' && toNum(cut[s.letter]) !== null).slice(0, 6).map((s) => (
          <button key={s.letter} type="button" dir="ltr"
            className={`chip ${String(toNum(cut[s.letter])) === String(pct) ? 'on' : ''}`}
            onClick={() => updateCourse((c) => { c.target = String(toNum(cut[s.letter])); })}>{s.letter}</button>
        ))}
      </div>
      <label className="field-inline">
        <span>{t('targetPct')}</span>
        <NumInput value={target} max={100} onChange={(v) => updateCourse((c) => { c.target = v; })} />
      </label>
      {n && (
        <p className={`need-result ${n.status}`}>
          {n.status === 'secured' && t('needSecured')}
          {n.status === 'ok' && t('needOk', { need: iso(fmt(n.need)), of: iso(fmt(n.of)), pct: iso(`${fmt(n.pct, 1)}%`) })}
          {n.status === 'unreachable' && t('needUnreachable', { need: iso(fmt(n.need)), of: iso(fmt(n.of)) })}
        </p>
      )}
    </div>
  );
}

function ComponentRow({ comp, part, course, updateCourse, lang, head }) {
  const { t } = useI18n();
  const name = comp.name[lang] || comp.name.en;

  if (!comp.items) {
    const outOf = toNum(course.outOf?.[comp.id]);
    const converted = outOf !== null && outOf > 0 && Math.abs(outOf - comp.max) > 1e-9;
    return (
      <div className={`comp card ${head ? 'editing' : ''}`}>
        {head}
        <label className="comp-head" htmlFor={`s-${comp.id}`}>
          <span className="comp-name">{name}{comp.bonus && !/^(bonus|بونص)$/i.test(name.trim()) && <span className="tag tag-pill bonus-tag">{t('bonusTag')}</span>}</span>
          <span className="score" dir="ltr">
            <NumInput id={`s-${comp.id}`} value={course.scores?.[comp.id] ?? ''} max={toNum(course.outOf?.[comp.id]) || comp.max}
              onChange={(v) => updateCourse((c) => { c.scores = { ...c.scores, [comp.id]: v }; })} />
            <span className="faint">/</span>
            <NumInput className="item-max" aria-label={t('outOf', { name })} value={course.outOf?.[comp.id] ?? ''} placeholder={fmt(comp.max)}
              onChange={(v) => updateCourse((c) => { c.outOf = { ...c.outOf, [comp.id]: v }; })} />
          </span>
        </label>
        {converted && part.graded && (
          <p className="faint converted" dir="ltr">= <b>{fmt(part.raw)}</b> / {fmt(comp.max)}</p>
        )}
        {comp.adjust && <AdjustBox comp={comp} part={part} course={course} updateCourse={updateCourse} lang={lang} />}
      </div>
    );
  }

  const items = itemsFor(comp, course);
  const setItems = (fn) => updateCourse((c) => {
    const list = structuredClone(itemsFor(comp, c));
    fn(list);
    c.items = { ...c.items, [comp.id]: list };
  });
  const lastMax = items.length ? items[items.length - 1].max : String(comp.items.defaultMax);
  const cfg = itemsConfig(comp, course);
  const filtered = cfg.drop || cfg.best;

  return (
    <div className={`comp card ${head ? 'editing' : ''}`}>
      {head}
      <div className="comp-head">
        <span className="comp-name">{name}{comp.bonus && !/^(bonus|بونص)$/i.test(name.trim()) && <span className="tag tag-pill bonus-tag">{t('bonusTag')}</span>}</span>
        <span className="comp-value" dir="ltr">
          <b>{part.graded ? fmt(part.value) : '—'}</b> <span className="faint">/ {fmt(comp.max)}</span>
        </span>
      </div>
      <div className="items">
        {items.map((it, idx) => (
          <div className="item" dir="ltr" key={it.id || idx}>
            <NumInput aria-label={`${name} ${idx + 1}`} value={it.score} max={toNum(it.max) ?? undefined}
              onChange={(v) => setItems((l) => { l[idx].score = v; })} />
            <span className="faint">/</span>
            <NumInput className="item-max" aria-label={`${name} ${idx + 1} max`} value={it.max} min={0}
              onChange={(v) => setItems((l) => { l[idx].max = v; })} />
            {comp.items.addable && (
              <button type="button" className="item-x" aria-label={t('removeItem')} title={t('removeItem')}
                onClick={() => setItems((l) => { l.splice(idx, 1); })}><Icon name="close" /></button>
            )}
          </div>
        ))}
        {comp.items.addable && (
          <button type="button" className="round-add round-add-sm" aria-label={t('addItem')} title={t('addItem')}
            onClick={() => setItems((l) => { l.push({ id: uid(), score: '', max: lastMax }); })}><Icon name="plus" /></button>
        )}
      </div>
      <div className="comp-foot">
        {comp.items.addable && (
          <label className="check">
            <input type="checkbox" checked={!!course.complete?.[comp.id]}
              onChange={(e) => updateCourse((c) => { c.complete = { ...c.complete, [comp.id]: e.target.checked }; })} />
            {t('allEntered')}
          </label>
        )}
        {part.graded && !part.complete && (
          <span className="faint">{t('itemsSoFar', { pct: iso(`${fmt((part.raw / part.gradedMax) * 100, 1)}%`), open: iso(fmt(comp.max - part.gradedMax)) })}</span>
        )}
        {filtered && part.itemInfo && part.complete && <span className="faint">{t('itemsUsed', { used: part.itemInfo.used, entered: part.itemInfo.entered })}</span>}
      </div>
      <div className="comp-opts">
        <label className="field-inline">
          <span>{t('dropWorst')}</span>
          <NumInput value={course.drop?.[comp.id] ?? ''} placeholder={String(comp.items.drop || 0)} max={Math.max(items.length - 1, 0)}
            onChange={(v) => updateCourse((c) => { c.drop = { ...c.drop, [comp.id]: v }; })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={cfg.combine === 'points'}
            onChange={(e) => updateCourse((c) => { c.combine = { ...c.combine, [comp.id]: e.target.checked ? 'points' : 'average' }; })} />
          {t('weighted')}
        </label>
      </div>
      {comp.adjust && <AdjustBox comp={comp} part={part} course={course} updateCourse={updateCourse} lang={lang} />}
    </div>
  );
}

// Keeps numbers left-to-right inside Arabic sentences.
const iso = (s) => `\u2066${s}\u2069`;

function AdjustBox({ comp, part, course, updateCourse, lang }) {
  const { t } = useI18n();
  const vals = course.adjust?.[comp.id] || {};
  const info = part.adjust;
  const ofVal = toNum(vals[comp.adjust.of]);
  let msg = t('adjustMissing');
  if (info?.status === 'ok') {
    msg = info.inRange && Math.abs(info.delta) < 1e-9 ? t('adjustInRange') : t('adjustInfo', {
      lo: iso(fmt(info.lo)), hi: iso(fmt(info.hi)), y: iso(`y = ${fmt(info.y)}`), delta: iso(`${info.delta >= 0 ? '+' : ''}${fmt(info.delta)}`),
    });
  } else if (info?.status === 'error') msg = t('adjustError');
  else if (info?.status === 'pending') msg = t('adjustPending');
  else if (!part.graded && comp.adjust.inputs.every(({ key }) => toNum(vals[key]) !== null)) msg = '';
  return (
    <div className="adjust">
      <span className="label-sm">{t('adjustment')}</span>
      <div className="adjust-fields">
        {comp.adjust.inputs.map(({ key, label }) => (
          <label key={key} className="field">
            <span>{label[lang] || label.en}</span>
            <NumInput value={vals[key] ?? ''}
              max={key === comp.adjust.of ? comp.max : 100}
              onChange={(v) => updateCourse((c) => { c.adjust = { ...c.adjust, [comp.id]: { ...(c.adjust?.[comp.id] || {}), [key]: v } }; })} />
          </label>
        ))}
      </div>
      {msg && <p className="faint adjust-msg" dir="auto">{msg}</p>}
      {info?.status === 'ok' && ofVal !== null && (
        <p className="adjust-result" dir="ltr"><span className="faint">{fmt(part.raw)} →</span> <b>{fmt(part.value)}</b> <span className="faint">/ {fmt(comp.max)}</span></p>
      )}
    </div>
  );
}

const CUT_LETTERS = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D'];

function PastTerms({ course, updateCourse }) {
  const { t } = useI18n();
  const terms = pastTermsFor(useCatalog(), course);
  if (!terms.length) return null;
  const closest = closestPastTerm(terms, course.classAverage);
  const use = (p) => updateCourse((c) => {
    c.cutoffs = { ...defaultCutoffs(), ...Object.fromEntries(Object.entries(p.cutoffs).map(([k, v]) => [k, String(v)])) };
    c.letterMode = 'cutoffs';
    c.cutoffsTerm = p.term;
  });
  return (
    <div className="card past-terms">
      <span className="label-sm">{t('pastTerms')}</span>
      <p className="muted">{t('pastTermsHint')}</p>
      <label className="field-inline">
        <span>{t('classAverage')}</span>
        <NumInput value={course.classAverage ?? ''} max={100} onChange={(v) => updateCourse((c) => { c.classAverage = v; })} />
      </label>
      <div className="past-list">
        {terms.map((p, i) => {
          const inUse = course.letterMode === 'cutoffs' && course.cutoffsTerm === p.term;
          return (
            <div key={p.term + i} className={`past-row ${i === closest ? 'closest' : ''}`}>
              <div className="past-head">
                <b dir="ltr">{p.term}</b>
                <span className="faint">{t('termAvg', { n: iso(p.average === null ? '—' : `${fmt(p.average, 1)}%`) })}</span>
                {i === closest && <span className="tag tag-pill">{t('closest')}</span>}
                <span className="spacer" />
                {inUse
                  ? <span className="status-line success">✓ {t('inUse')}</span>
                  : <button type="button" className="btn btn-secondary small" onClick={() => use(p)}>{t('useTerm')}</button>}
              </div>
              <div className="past-cuts" dir="ltr">
                {CUT_LETTERS.filter((l) => p.cutoffs[l] != null).map((l) => <span key={l}><b>{l}</b> {fmt(p.cutoffs[l])}</span>)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
