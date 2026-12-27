import { useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';

import { drillLine, formatMeasure, tipOf } from './coach.tips';
import { t } from '../../utils/i18n';

/**
 * One finding of the coach: what stands out, why, what to do, and the
 * exercise with a button to start it. progress: { from, to, count, better }
 * over the trainings since (see coach.js): when it has not got better after
 * four trainings, the coach suggests the other way. compact: the dashboard
 * (fewer steps).
 */
const CoachAdvice = ({ finding, progress = null, compact = false }) => {
    const navigate = useNavigate();
    const tip = tipOf(finding);
    if (!tip) return null;
    const stuck = progress && !progress.better && progress.count >= 4 && tip.alternative;
    const steps = stuck ? tip.alternative.steps : tip.steps;
    const drill = finding.drill ? drillLine(finding.drill) : null;
    return (
        <div className="coach-advice">
            <div className="coach-advice-main">
                <h3 className="coach-advice-title">{tip.title}</h3>
                <p className="coach-advice-finding">{tip.finding}</p>
                {!compact && <p className="coach-advice-why">{tip.why}</p>}
                {progress &&
                    <p className={`coach-advice-progress ${progress.better ? 'is-better' : ''}`} role="status">
                        <i className={`pi ${progress.better ? 'pi-arrow-down-right' : 'pi-minus'}`} aria-hidden="true" />
                        <span>
                            {t('Over your last {{count}} trainings: {{from}} → {{to}}.', { count: progress.count, from: formatMeasure(progress.from), to: formatMeasure(progress.to) })}
                            {' '}
                            {progress.better ? t('It works: keep going.') : stuck ? t('No change yet: try it another way.') : t('Keep at it for a few more trainings.')}
                        </span>
                    </p>}
            </div>
            <div className="coach-advice-plan">
                <p className="coach-advice-label is-section">{stuck ? tip.alternative.title : t('What to do')}</p>
                <ol className="coach-advice-steps">
                    {(compact ? steps.slice(0, 2) : steps).map(step => <li key={step}>{step}</li>)}
                </ol>
                {drill &&
                    <div className="coach-advice-drill">
                        <span className="d-flex flex-column gap-1 min-w-0">
                            <span className="coach-advice-label m-0">{t('Exercise')}</span>
                            <span className="text-default fw-semibold">{drill}</span>
                            {tip.goal && <span className="text-faint fs-8">{t('Goal: {{goal}}', { goal: tip.goal })}</span>}
                        </span>
                        <Button
                            type="button"
                            label={t('Practise it')}
                            icon="pi pi-play"
                            size="small"
                            className="flex-shrink-0"
                            onClick={() => navigate(`/training/${finding.drill.kind}`, { state: { settings: finding.drill.settings } })}
                        />
                    </div>}
            </div>
        </div>
    );
};

export default CoachAdvice;
