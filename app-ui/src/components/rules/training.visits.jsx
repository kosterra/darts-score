import { trainingHitNames, trainingVisitDetails } from '../../rules/engine';
import AttemptSheet from './attempt.sheet';
import { t, tn } from '../../utils/i18n';

// a dart as the visits of a game show it: Hit and Miss, a miss of the board as Miss
const dartLabel = (dart) => (dart === 'H' ? t('Hit') : dart === 'M' || dart === '0' ? t('Miss') : dart);

/**
 * The darts of a training, a numbered line per visit, the darts as tags in even columns: the
 * target hit green, the next best amber, a single blue, a miss faint (each training's dartTone);
 * a hit named by what it was where the training knows it (D5, Bull); at the end of the line the
 * points of the visit (Scoring) or what was left, green with a tick where it was checked out.
 * Used by the training scoreboards and fair play. training: { darts, settings }.
 */
/**
 * Shortest leg as a scoresheet, leg by leg: a line per leg (its darts, its average, the checkout;
 * the best leg marked), then its visits numbered from 1, each with its darts, what it scored (a
 * bust in red) and what it left, the checkout green with a tick.
 */
const LegSheet = ({ definition, training }) => {
    const legs = definition.legSheet(training.darts ?? []);
    const finished = legs.filter(leg => leg.done).map(leg => leg.darts);
    const best = finished.length ? Math.min(...finished) : null;
    return (
        <div className="rules-legs">
            {legs.map((leg, index) => (
                <section key={index} className={`rules-leg ${leg.done && leg.darts === best ? 'is-best' : ''}`} aria-label={t('Leg {{number}}', { number: index + 1 })}>
                    <h4 className="rules-leg-title">
                        <span className="rules-leg-name">{t('Leg {{number}}', { number: index + 1 })}</span>
                        {leg.done && leg.darts === best && <span className="rules-leg-best">{t('Best leg')}</span>}
                        <span className="rules-leg-facts">
                            <span><strong>{tn(leg.darts, '{{count}} dart', '{{count}} darts')}</strong></span>
                            <span>{t('Average')}{' '}<strong>{leg.average.toFixed(1)}</strong></span>
                            {leg.checkout != null && <span>{t('Checkout')}{' '}<strong>{leg.checkout}</strong></span>}
                        </span>
                    </h4>
                    <ol className="rules-board-visits list-unstyled">
                        {leg.visits.map((visit, number) => (
                            <li key={number} className="rules-board-visit has-score">
                                <span className="rules-board-visit-number">{number + 1}</span>
                                {[0, 1, 2].map(d => {
                                    const dart = visit.darts[d];
                                    return <span key={d} className={`rules-board-dart ${dart === undefined ? 'is-none' : dart === '0' ? 'is-miss' : visit.out && d === visit.darts.length - 1 ? 'is-hit' : ''}`}>{dart === undefined ? '' : dartLabel(dart)}</span>;
                                })}
                                <span className={`rules-board-visit-total tabular-nums ${visit.bust ? 'is-bust' : ''}`}>{visit.bust ? t('Bust') : visit.scored}</span>
                                <span className={`rules-board-visit-total tabular-nums ${visit.out ? 'is-out' : 'is-left'}`} title={visit.out ? t('Checked out!') : undefined}>
                                    {visit.out && <i className="pi pi-check" aria-hidden="true" />}
                                    {visit.left}
                                </span>
                            </li>
                        ))}
                    </ol>
                </section>
            ))}
        </div>
    );
};

const TrainingVisits = ({ definition, training }) => {
    if (definition.legSheet) return <LegSheet definition={definition} training={training} />;
    if (definition.attemptSheet) return <AttemptSheet definition={definition} training={training} />;
    const details = trainingVisitDetails(definition, training);
    const hitNames = trainingHitNames(definition, training);
    let first = 0;
    return (
        <ol className="rules-board-visits list-unstyled" aria-label={t('Darts thrown')}>
            {details.map((visit, index) => {
                const start = first;
                first += visit.darts.length;
                return (
                    <li key={index} className={`rules-board-visit ${definition.visitTotal || visit.left != null ? 'has-total' : ''}`}>
                        <span className="rules-board-visit-number">{index + 1}</span>
                        {[0, 1, 2].map(d => {
                            const dart = visit.darts[d];
                            const tone = dart === undefined ? 'is-none' : dart === 'H' ? 'is-hit' : dart === 'M' || dart === '0' ? 'is-miss' : definition.dartTone?.(dart, training.settings, start + d) ?? '';
                            return <span key={d} className={`rules-board-dart ${tone}`}>{dart === undefined ? '' : (dart === 'H' && hitNames?.[start + d]) || dartLabel(dart)}</span>;
                        })}
                        {definition.visitTotal && <span className="rules-board-visit-total tabular-nums">{definition.visitTotal(visit.darts)}</span>}
                        {visit.left != null &&
                            <span className={`rules-board-visit-total tabular-nums ${visit.out ? 'is-out' : 'is-left'}`} title={visit.out ? t('Checked out!') : undefined}>
                                {visit.out && <i className="pi pi-check" aria-hidden="true" />}
                                {visit.left}
                            </span>}
                    </li>
                );
            })}
        </ol>
    );
};

export default TrainingVisits;
