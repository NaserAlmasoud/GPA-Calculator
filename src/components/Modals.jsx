import { useMemo, useState } from 'react';
import { useI18n, fmtGpa } from '../i18n.js';
import { parseDistribution } from '../lib/distribution.js';
import { graduationNeeded, toNum } from '../lib/grades.js';
import { Icon, Modal, NumInput, Segmented } from './ui.jsx';
import { parseBackup } from '../store.js';
import { searchCatalog, useCatalog } from '../lib/catalog.js';
import DistEditor, { draftFromRaw, rawFromDraft, draftProblems } from './DistEditor.jsx';

function DistStatus({ text }) {
  const { t } = useI18n();
  const r = useMemo(() => (text.trim() ? parseDistribution(text) : null), [text]);
  if (!r) return null;
  if (!r.ok) return <p className="status-line danger">{t('invalidJson', { msg: r.error })}</p>;
  return (
    <p className="status-line success" dir="auto">
      ✓ {r.dist.course && `${r.dist.course} · `}{r.dist.components.map((c) => c.name.en).join(' · ')} · {r.dist.total}
      {r.warning && <span className="warning-text"> — {t('warning', { msg: r.warning })}</span>}
    </p>
  );
}

export function TermNameModal({ title, initial = '', onSave, onClose }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial);
  const submit = (e) => { e.preventDefault(); if (name.trim()) { onSave(name.trim()); onClose(); } };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>{t('termName')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('termNameHint')} dir="auto" />
        </label>
        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

export function AddTermModal({ onSave, onClose }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [kind, setKind] = useState('courses');
  const [credits, setCredits] = useState('');
  const [gpa, setGpa] = useState('');
  const summary = kind === 'summary';
  const creditsOk = toNum(credits) !== null && toNum(credits) > 0;
  const gpaOk = toNum(gpa) !== null && toNum(gpa) >= 0 && toNum(gpa) <= 4;
  const ok = name.trim() && (!summary || (creditsOk && gpaOk));
  const submit = (e) => {
    e.preventDefault();
    if (!ok) return;
    onSave(summary ? { name: name.trim(), kind, credits, gpa } : { name: name.trim(), kind });
    onClose();
  };
  return (
    <Modal title={t('addTerm')} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>{t('termName')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('termNameHint')} dir="auto" />
        </label>
        <Segmented label={t('termKind')} value={kind} onChange={setKind}
          options={[{ value: 'courses', label: t('termWithCourses') }, { value: 'summary', label: t('termGpaOnly') }]} />
        {summary && (
          <>
            <p className="muted">{t('termGpaOnlyHint')}</p>
            <div className="form-row">
              <label className="field">
                <span>{t('creditsLabel')}</span>
                <NumInput value={credits} onChange={setCredits} max={60} />
              </label>
              <label className="field">
                <span>{t('termGpa')}</span>
                <NumInput value={gpa} onChange={setGpa} max={4} />
              </label>
            </div>
          </>
        )}
        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={!ok}>{t('add')}</button>
        </div>
      </form>
    </Modal>
  );
}

// Add a course (name + credits) or edit an existing one. The distribution is added later via Syllabus.
export function CourseModal({ title, initial = { name: '', credits: '' }, submitLabel, onSave, onClose, withCatalog = false }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial.name);
  const [credits, setCredits] = useState(initial.credits);
  const [tried, setTried] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(null);
  const catalog = useCatalog();
  const results = withCatalog && !picked ? searchCatalog(catalog, query) : [];
  const pick = (c) => { setPicked(c); setName(c.name); if (c.credits != null) setCredits(String(c.credits)); setQuery(''); };
  const creditsOk = toNum(credits) !== null && toNum(credits) >= 0 && toNum(credits) <= 30;
  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (!name.trim() || !creditsOk) return;
    onSave({ name: name.trim(), credits: String(toNum(credits)), ...(picked ? { distText: picked.text } : {}) });
    onClose();
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="form">
        {withCatalog && (picked ? (
          <p className="status-line success picked" dir="auto">
            ✓ {t('readyPicked', { name: picked.name, term: picked.term || '—' })}
            <button type="button" className="btn btn-ghost small" onClick={() => setPicked(null)}>{t('readyRemove')}</button>
          </p>
        ) : (
          <div className="field">
            <span>{t('readySearch')}</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('readySearchHint')} dir="auto" />
            {query.trim() && (results.length ? (
              <div className="catalog-results">
                {results.map((c) => (
                  <button type="button" key={c.key} className="catalog-item" onClick={() => pick(c)}>
                    <b dir="ltr">{c.name}</b>{c.title && <span dir="auto">{c.title}</span>}
                    <span className="faint">{c.term && `${t('termShort')} ${c.term}`}{c.credits != null && ` · ${t('credits', { n: c.credits })}`}{c.dist.pastTerms.length ? ` · ${t('hasPastTerms')}` : ''}</span>
                  </button>
                ))}
              </div>
            ) : <span className="faint">{catalog.length ? t('readyNone') : t('readyEmpty')}</span>)}
          </div>
        ))}
        <div className="form-row">
          <label className="field grow">
            <span>{t('courseName')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('courseNameHint')} dir="auto"
              aria-invalid={(tried && !name.trim()) || undefined} />
          </label>
          <label className="field narrow">
            <span>{t('creditsLabel')}</span>
            <NumInput value={credits} onChange={setCredits} max={30} aria-invalid={(tried && !creditsOk) || undefined} />
          </label>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary">{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

export function SyllabusModal({ course, onApply, onClose }) {
  const { t, lang } = useI18n();
  const initialRaw = (() => { try { return course.distText ? JSON.parse(course.distText) : null; } catch { return null; } })();
  const [tab, setTab] = useState(course.distText && !initialRaw ? 'text' : 'editor');
  const [draft, setDraft] = useState(() => draftFromRaw(initialRaw, lang));
  const [text, setText] = useState(course.distText || '');
  const r = text.trim() ? parseDistribution(text) : null;
  const p = draftProblems(draft);
  const editorOk = !p.empty && !p.bad && p.sumOk;

  const switchTab = (v) => {
    if (v === tab) return;
    if (v === 'text') setText(JSON.stringify(rawFromDraft(draft, lang), null, 2));
    else if (r?.ok) setDraft(draftFromRaw(JSON.parse(text), lang));
    setTab(v);
  };
  const apply = () => {
    onApply(tab === 'editor' ? JSON.stringify(rawFromDraft(draft, lang), null, 2) : text);
    onClose();
  };
  return (
    <Modal title={`${t('syllabus')} · ${course.name}`} onClose={onClose} wide
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn btn-primary" disabled={tab === 'editor' ? !editorOk : !r?.ok} onClick={apply}>
          {t('applyDistribution')}
        </button>
      </>}>
      <div className="syllabus-tabs">
        <Segmented label={t('syllabusTitle')} value={tab} onChange={switchTab}
          options={[{ value: 'editor', label: t('distEditor') }, { value: 'text', label: t('distPaste') }]} />
      </div>
      {tab === 'editor' ? (
        <DistEditor draft={draft} onChange={setDraft} />
      ) : (
        <>
          <p className="muted">{t('syllabusHint')}</p>
          <textarea className="code-area" rows={14} dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)}
            aria-label={t('syllabusTitle')} placeholder='{ "components": [ ... ] }' />
          <DistStatus text={text} />
        </>
      )}
    </Modal>
  );
}

export function BackupModal({ terms, onExport, onImport, onClose }) {
  const { t } = useI18n();
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    const s = parseBackup(await file.text());
    if (s) setPending(s); else setError(t('backupInvalid'));
  };
  return (
    <Modal title={t('backup')} onClose={onClose}>
      <div className="form">
        <p className="muted">{t('backupHint')}</p>
        <button type="button" className="btn btn-primary" onClick={onExport} disabled={!terms.length}>
          <Icon name="save" />{t('exportData')}
        </button>
        <label className="btn btn-secondary file-btn">
          {t('importData')}
          <input type="file" accept=".json,application/json" onChange={pick} hidden />
        </label>
        {error && <p className="status-line danger">{error}</p>}
        {pending && (
          <div className="card result">
            <p>{t('importConfirm', { n: pending.terms.length })}</p>
            <div className="modal-foot">
              <button type="button" className="btn btn-secondary" onClick={() => setPending(null)}>{t('cancel')}</button>
              <button type="button" className="btn btn-danger" onClick={() => { onImport(pending); onClose(); }}>{t('replaceData')}</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function GraduationModal({ grad, cumulative, onChange, onClose }) {
  const { t } = useI18n();
  const set = (k) => (v) => onChange({ ...grad, [k]: v });
  const gpa = grad.useCurrent ? cumulative.gpa ?? 0 : grad.gpa;
  const credits = grad.useCurrent ? cumulative.gpaCredits : grad.credits;
  const r = graduationNeeded({ target: grad.target, totalCredits: grad.totalCredits, currentGpa: gpa, currentCredits: credits });
  return (
    <Modal title={t('graduation')} onClose={onClose}>
      <div className="form">
        <div className="form-row">
          <label className="field">
            <span>{t('gradTarget')}</span>
            <NumInput value={grad.target} onChange={set('target')} max={4} />
          </label>
          <label className="field">
            <span>{t('gradTotal')}</span>
            <NumInput value={grad.totalCredits} onChange={set('totalCredits')} max={400} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={grad.useCurrent} onChange={(e) => onChange({ ...grad, useCurrent: e.target.checked })} />
          {t('gradUseCurrent')}
        </label>
        <div className="form-row">
          <label className="field">
            <span>{t('gradCurrentGpa')}</span>
            {grad.useCurrent
              ? <input value={fmtGpa(cumulative.gpa)} readOnly dir="ltr" className="num" />
              : <NumInput value={grad.gpa} onChange={set('gpa')} max={4} />}
          </label>
          <label className="field">
            <span>{t('gradCurrentCredits')}</span>
            {grad.useCurrent
              ? <input value={cumulative.gpaCredits} readOnly dir="ltr" className="num" />
              : <NumInput value={grad.credits} onChange={set('credits')} max={400} />}
          </label>
        </div>
        <div className={`card result ${r?.status || ''}`}>
          {!r && <p className="muted">{t('gradFill')}</p>}
          {r?.status === 'ok' && <p>{t('gradNeeded', { g: fmtGpa(r.needed), r: r.remaining })}</p>}
          {r?.status === 'secured' && <p>{t('gradSecured')}</p>}
          {r?.status === 'unreachable' && <p>{t('gradUnreachable', { max: fmtGpa(r.maxCgpa) })}</p>}
          {r?.status === 'done' && <p>{t('gradDone')}</p>}
        </div>
      </div>
    </Modal>
  );
}
