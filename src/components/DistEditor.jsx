import { useI18n, fmt } from '../i18n.js';
import { toNum } from '../lib/grades.js';
import { uid } from '../store.js';
import { draftProblems } from '../lib/distDraft.js';
import { Icon, IconButton, NumInput, Segmented } from './ui.jsx';

// Editor for a course's grade distribution (sections, parts, drop the worst, total check).
export { draftFromRaw, rawFromDraft, draftProblems } from '../lib/distDraft.js';

export default function DistEditor({ draft, onChange }) {
  const { t } = useI18n();
  const set = (i, patch) => onChange({ ...draft, sections: draft.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const remove = (i) => onChange({ ...draft, sections: draft.sections.filter((_, j) => j !== i) });
  const add = () => onChange({ ...draft, sections: [...draft.sections, { key: uid(), src: null, name: '', max: '', mode: 'single', parts: [], drop: '' }] });
  const p = draftProblems(draft);

  return (
    <div className="dist-editor">
      {draft.sections.map((s, i) => (
        <div className="card dist-section" key={s.key}>
          <div className="form-row">
            <label className="field grow">
              <span>{t('sectionName')}</span>
              <input value={s.name} dir="auto" placeholder={t('sectionNameHint')}
                aria-invalid={!s.name.trim() || undefined} onChange={(e) => set(i, { name: e.target.value })} />
            </label>
            <label className="field narrow">
              <span>{t('sectionPoints')}</span>
              <NumInput value={s.max} onChange={(v) => set(i, { max: v })} aria-invalid={!(toNum(s.max) > 0) || undefined} />
            </label>
            <IconButton icon="trash" label={t('deleteSection')} className="dist-del" onClick={() => remove(i)} />
          </div>
          <Segmented label={t('sectionType')} value={s.mode}
            onChange={(mode) => set(i, { mode, parts: mode === 'parts' && !s.parts.length ? ['10'] : s.parts })}
            options={[{ value: 'single', label: t('typeSingle') }, { value: 'parts', label: t('typeParts') }, { value: 'open', label: t('typeOpen') }]} />
          {s.mode === 'parts' && (
            <div className="items">
              {s.parts.map((m, k) => (
                <span className="item" dir="ltr" key={k}>
                  <span className="faint part-no">{k + 1}</span>
                  <span className="faint">/</span>
                  <NumInput value={m} aria-label={t('partMax', { n: k + 1 })}
                    onChange={(v) => set(i, { parts: s.parts.map((x, j) => (j === k ? v : x)) })} />
                  <button type="button" className="item-x" aria-label={t('removeItem')} title={t('removeItem')}
                    onClick={() => set(i, { parts: s.parts.filter((_, j) => j !== k) })}><Icon name="close" /></button>
                </span>
              ))}
              <button type="button" className="round-add round-add-sm" aria-label={t('addPart')} title={t('addPart')}
                onClick={() => set(i, { parts: [...s.parts, s.parts[s.parts.length - 1] || '10'] })}><Icon name="plus" /></button>
            </div>
          )}
          {s.mode === 'open' && <p className="faint dist-note">{t('typeOpenHint')}</p>}
          <label className="check">
            <input type="checkbox" checked={!!s.bonus} onChange={(e) => set(i, { bonus: e.target.checked })} />
            {t('bonusToggle')}
          </label>
          {s.mode !== 'single' && (
            <label className="field-inline">
              <span>{t('dropWorst')}</span>
              <NumInput value={s.drop} onChange={(v) => set(i, { drop: v })} max={s.mode === 'parts' ? Math.max(s.parts.length - 1, 0) : 50} />
            </label>
          )}
        </div>
      ))}
      <button type="button" className="btn btn-secondary dist-add" onClick={add}><Icon name="plus" />{t('addSection')}</button>
      <p className={`status-line ${p.sumOk ? 'success' : 'danger'}`}>
        {t('distTotal', { sum: fmt(p.sum), total: fmt(draft.total) })}
        {!p.sumOk && !p.empty && ` — ${t('distTotalOff')}`}
      </p>
    </div>
  );
}
