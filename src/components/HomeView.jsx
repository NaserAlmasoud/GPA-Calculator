import { useI18n, fmtGpa } from '../i18n.js';
import { termSummary } from '../lib/grades.js';
import { Icon, IconButton } from './ui.jsx';

export default function HomeView({ terms, cumulative, onOpenTerm, onAddTerm, onOpenGrad, onToggleExcluded }) {
  const { t } = useI18n();
  return (
    <section className="view">
      <header className="view-head">
        <p className="eyebrow">{t('cumulative')}</p>
        <div className="home-cgpa">
          <span className="home-cgpa-value" dir="ltr">{fmtGpa(cumulative.gpa)}</span>
          <span className="muted">{t('credits', { n: cumulative.gpaCredits })}</span>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onOpenGrad}><Icon name="cap" />{t('graduation')}</button>
        </div>
      </header>

      <h2 className="home-terms-title">{t('allTerms')}</h2>
      {terms.length === 0 && (
        <div className="card empty">
          <h3>{t('noTerms')}</h3>
          <p>{t('noTermsHint')}</p>
        </div>
      )}
      <div className="term-grid">
        {terms.map((term) => {
          const s = termSummary(term);
          return (
            <div key={term.id} className={`term-card-wrap ${term.excluded ? 'excluded' : ''}`}>
              <button type="button" className="term-card" onClick={() => onOpenTerm(term.id)}>
                <span className="term-card-name" dir="auto">{term.name}</span>
                <span className="term-card-gpa" dir="ltr">{fmtGpa(s.gpa)}</span>
                <span className="faint term-card-meta">{t('credits', { n: s.credits })} · {term.kind === 'summary' ? t('termGpaOnly') : t('coursesCount', { n: term.courses.length })}</span>
                {term.excluded && <span className="tag tag-pill excluded-tag">{t('termExcluded')}</span>}
              </button>
              <IconButton icon={term.excluded ? 'eyeOff' : 'eye'} label={term.excluded ? t('includeTerm') : t('excludeTerm')}
                className="term-card-toggle" aria-pressed={!!term.excluded} onClick={() => onToggleExcluded(term.id)} />
            </div>
          );
        })}
      </div>
      <button type="button" className="round-add" aria-label={t('addTerm')} title={t('addTerm')} onClick={onAddTerm}>
        <Icon name="plus" />
      </button>
    </section>
  );
}
