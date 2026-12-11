import { useCallback, useEffect, useState } from 'react';
import { useI18n, fmt } from '../i18n.js';
import * as cloud from '../lib/cloud.js';
import { toNum, defaultCutoffs } from '../lib/grades.js';
import { parseDistribution } from '../lib/distribution.js';
import DistEditor, { draftFromRaw, rawFromDraft, draftProblems } from './DistEditor.jsx';
import { Confirm, Icon, IconButton, Modal, NumInput } from './ui.jsx';
import { authError } from './Account.jsx';

const LETTERS = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D'];
const str = (o) => Object.fromEntries(LETTERS.map((l) => [l, o?.[l] != null ? String(o[l]) : '']));
const nums = (o) => Object.fromEntries(LETTERS.filter((l) => toNum(o[l]) !== null).map((l) => [l, toNum(o[l])]));

// Admin page: universities and their ready-made courses (distribution, expected cutoffs, previous terms).
export default function AdminView({ account, onBack }) {
  const { t, lang } = useI18n();
  const [uniId, setUniId] = useState('');
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(null); // row | {} for new
  const [deleting, setDeleting] = useState(null);
  const [newUni, setNewUni] = useState(null);

  const unis = account.universities;
  useEffect(() => { if (!uniId && unis.length) setUniId(unis[0].id); }, [unis, uniId]);

  const load = useCallback(async () => {
    if (!uniId) return;
    try { setRows(await cloud.listCourses(uniId)); setErr(''); } catch (e) { setErr(authError(t, e)); }
  }, [uniId, t]);
  useEffect(() => { load(); }, [load]);

  const afterChange = () => { load(); account.reloadCatalog(); };

  if (!account.admin) return <section className="view"><p className="muted">{t('adminOnly')}</p></section>;

  return (
    <section className="view">
      <button type="button" className="btn btn-ghost back" onClick={onBack}><Icon name="back" />{t('home')}</button>
      <header className="view-head"><h1>{t('admin')}</h1></header>

      <div className="card form">
        <label className="field">
          <span>{t('university')}</span>
          <select value={uniId} onChange={(e) => setUniId(e.target.value)}>
            {unis.map((u) => <option key={u.id} value={u.id}>{u.code} · {lang === 'ar' ? u.name_ar : u.name_en}</option>)}
          </select>
        </label>
        {newUni ? (
          <form className="form" onSubmit={async (e) => {
            e.preventDefault();
            try {
              const u = await cloud.saveUniversity({ code: newUni.code.trim(), name_en: newUni.en.trim(), name_ar: newUni.ar.trim() });
              await account.reloadUniversities(); setUniId(u.id); setNewUni(null);
            } catch (er) { setErr(authError(t, er)); }
          }}>
            <div className="form-row">
              <label className="field narrow"><span>{t('uniCode')}</span><input dir="ltr" required value={newUni.code} onChange={(e) => setNewUni({ ...newUni, code: e.target.value })} placeholder="KSU" /></label>
              <label className="field"><span>{t('uniNameEn')}</span><input dir="ltr" required value={newUni.en} onChange={(e) => setNewUni({ ...newUni, en: e.target.value })} /></label>
              <label className="field"><span>{t('uniNameAr')}</span><input dir="rtl" required value={newUni.ar} onChange={(e) => setNewUni({ ...newUni, ar: e.target.value })} /></label>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-secondary" onClick={() => setNewUni(null)}>{t('cancel')}</button>
              <button type="submit" className="btn btn-primary">{t('add')}</button>
            </div>
          </form>
        ) : (
          <button type="button" className="btn btn-ghost small dist-add" onClick={() => setNewUni({ code: '', en: '', ar: '' })}><Icon name="plus" />{t('addUniversity')}</button>
        )}
      </div>

      {err && <p className="status-line danger">{err}</p>}

      <div className="course-list admin-list">
        {rows.length === 0 && <p className="muted">{t('adminNoCourses')}</p>}
        {rows.map((r) => (
          <div key={r.id} className="course-bar">
            <button type="button" className="course-bar-open" onClick={() => setEditing(r)}>
              <span className="course-bar-name" dir="ltr">{r.code}</span>
              <span className="faint">{r.term && `${t('termShort')} ${r.term}`}{r.name && r.name !== r.code ? ` · ${r.name}` : ''}{(r.distribution?.pastTerms?.length) ? ` · ${t('hasPastTerms')}` : ''}</span>
            </button>
            <span className="course-bar-credits">{r.credits ?? '—'}</span>
            <IconButton icon="trash" label={t('delete')} onClick={() => setDeleting(r)} />
          </div>
        ))}
      </div>
      {uniId && (
        <button type="button" className="round-add" aria-label={t('addCourse')} title={t('addCourse')} onClick={() => setEditing({})}><Icon name="plus" /></button>
      )}

      {editing && <AdminCourseModal row={editing} universityId={uniId} onClose={() => setEditing(null)} onSaved={afterChange} />}
      {deleting && (
        <Confirm text={t('deleteCourseConfirm', { name: deleting.code })} onClose={() => setDeleting(null)}
          onYes={async () => { try { await cloud.deleteCourse(deleting.id); afterChange(); } catch (e) { setErr(authError(t, e)); } }} />
      )}
    </section>
  );
}

function AdminCourseModal({ row, universityId, onClose, onSaved }) {
  const { t, lang } = useI18n();
  const d = row.distribution || {};
  const [code, setCode] = useState(row.code || '');
  const [term, setTerm] = useState(row.term || '');
  const [name, setName] = useState(row.name && row.name !== row.code ? row.name : '');
  const [credits, setCredits] = useState(row.credits != null ? String(row.credits) : '');
  const [draft, setDraft] = useState(() => draftFromRaw(d, lang));
  const [expected, setExpected] = useState(d.letter?.mode === 'fixed' ? str(d.letter.cutoffs) : null);
  const [past, setPast] = useState(() => (d.pastTerms || []).map((p) => ({ term: p.term, average: p.average != null ? String(p.average) : '', cutoffs: str(p.cutoffs) })));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const p = draftProblems(draft);
  const ok = code.trim() && !p.empty && !p.bad && p.sumOk;

  const save = async () => {
    const raw = rawFromDraft(draft, lang);
    raw.course = code.trim();
    if (toNum(credits) !== null) raw.credits = toNum(credits); else delete raw.credits;
    raw.letter = expected ? { mode: 'fixed', cutoffs: nums(expected) } : { mode: 'curve' };
    raw.pastTerms = past.filter((x) => x.term.trim() && Object.keys(nums(x.cutoffs)).length)
      .map((x) => ({ term: x.term.trim(), average: toNum(x.average), cutoffs: nums(x.cutoffs) }));
    if (!raw.pastTerms.length) delete raw.pastTerms;
    const r = parseDistribution(JSON.stringify(raw));
    if (!r.ok) { setErr(r.error); return; }
    setBusy(true);
    try {
      await cloud.saveCourse({ id: row.id, university_id: universityId, code: code.trim(), term: term.trim(), name: name.trim() || code.trim(), credits: toNum(credits), distribution: raw });
      onSaved();
      onClose();
    } catch (e) { setErr(authError(t, e)); setBusy(false); }
  };

  const setPastRow = (i, patch) => setPast(past.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Modal title={row.id ? `${t('editCourse')} · ${row.code}` : t('addCourse')} onClose={onClose} wide
      footer={<>
        <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="btn btn-primary" disabled={!ok || busy} onClick={save}>{t('save')}</button>
      </>}>
      <div className="form">
        <div className="form-row">
          <label className="field narrow"><span>{t('courseCode')}</span><input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="MATH 208" /></label>
          <label className="field narrow"><span>{t('termShort')}</span><input dir="ltr" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="262" /></label>
          <label className="field narrow"><span>{t('creditsLabel')}</span><NumInput value={credits} onChange={setCredits} max={30} /></label>
        </div>
        <label className="field"><span>{t('courseTitle')}</span><input dir="auto" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('courseTitleHint')} /></label>

        <h3 className="admin-h">{t('syllabusTitle')}</h3>
        <DistEditor draft={draft} onChange={setDraft} />

        <h3 className="admin-h">{t('expectedCutoffs')}</h3>
        <label className="check">
          <input type="checkbox" checked={!!expected} onChange={(e) => setExpected(e.target.checked ? str(defaultCutoffs()) : null)} />
          {t('expectedCutoffsHint')}
        </label>
        {expected && <CutoffInputs value={expected} onChange={setExpected} />}

        <h3 className="admin-h">{t('pastTerms')}</h3>
        {past.map((x, i) => (
          <div key={i} className="card dist-section">
            <div className="form-row">
              <label className="field narrow"><span>{t('termShort')}</span><input dir="ltr" value={x.term} onChange={(e) => setPastRow(i, { term: e.target.value })} placeholder="251" /></label>
              <label className="field narrow"><span>{t('termAverage')}</span><NumInput value={x.average} max={100} onChange={(v) => setPastRow(i, { average: v })} /></label>
              <IconButton icon="trash" label={t('delete')} className="dist-del" onClick={() => setPast(past.filter((_, j) => j !== i))} />
            </div>
            <CutoffInputs value={x.cutoffs} onChange={(c) => setPastRow(i, { cutoffs: c })} />
          </div>
        ))}
        <button type="button" className="btn btn-secondary dist-add" onClick={() => setPast([...past, { term: '', average: '', cutoffs: str({}) }])}>
          <Icon name="plus" />{t('addPastTerm')}
        </button>
        {err && <p className="status-line danger">{err}</p>}
        {!code.trim() && <p className="faint">{t('needCode')}</p>}
        {p.sumOk && !p.bad && !p.empty && <p className="faint">{t('distTotal', { sum: fmt(p.sum), total: fmt(draft.total) })} ✓</p>}
      </div>
    </Modal>
  );
}

function CutoffInputs({ value, onChange }) {
  return (
    <div className="cutoffs">
      {LETTERS.map((l) => (
        <label key={l} className="cutoff">
          <span dir="ltr">{l} ≥</span>
          <NumInput value={value[l]} max={100} onChange={(v) => onChange({ ...value, [l]: v })} />
        </label>
      ))}
    </div>
  );
}
