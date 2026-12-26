import { t, tn } from '../../utils/i18n';

// a dart as the visits show it: a miss of the board as Miss
const dartLabel = (dart) => (dart === '0' || dart === 'M' ? t('Miss') : dart);

const WIDTH = 100;
const HEIGHT = 40;

/**
 * The course of the targets, attempt by attempt: a dot per attempt at its target, green when it
 * was checked out, red when not, the highest checkout in gold and larger; the start (121) as a
 * dashed line. The dots are lines of no length with round caps, so they stay round however the
 * curve is stretched to the width.
 */
const AttemptCourse = ({ attempts, start }) => {
    const ended = attempts.filter(attempt => attempt.ended);
    if (ended.length < 2) return null;
    const targets = ended.map(attempt => attempt.target);
    const low = Math.min(...targets, start) - 1;
    const high = Math.max(...targets, start) + 1;
    const x = (index) => ((index + 0.5) / ended.length) * WIDTH;
    const y = (target) => HEIGHT - ((target - low) / (high - low)) * HEIGHT;
    const best = Math.max(0, ...ended.filter(attempt => attempt.done).map(attempt => attempt.target));
    const done = ended.filter(attempt => attempt.done).length;
    return (
        <figure className="rules-course">
            <div className="rules-course-plot">
                {/* the highest and the lowest target, each at its height */}
                <span className="rules-course-axis" aria-hidden="true">
                    {[high - 1, low + 1].map(value => <span key={value} style={{ top: `${(y(value) / HEIGHT) * 100}%` }}>{value}</span>)}
                </span>
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img"
                    aria-label={t('The targets attempt by attempt: {{done}} of {{count}} checked out, the highest {{best}}', { done, count: ended.length, best: best || '–' })}>
                    <line className="rules-course-start" x1="0" x2={WIDTH} y1={y(start)} y2={y(start)} />
                    <polyline className="rules-course-line" points={ended.map((attempt, index) => `${x(index)},${y(attempt.target)}`).join(' ')} />
                    {ended.map((attempt, index) => (
                        <line key={index}
                            className={`rules-course-dot ${attempt.done ? (attempt.target === best ? 'is-best' : 'is-out') : 'is-missed'}`}
                            x1={x(index)} x2={x(index)} y1={y(attempt.target)} y2={y(attempt.target)} />
                    ))}
                </svg>
            </div>
            <figcaption className="rules-course-legend">
                <span><i className="rules-course-key is-out" aria-hidden="true" />{t('Checked out')}</span>
                <span><i className="rules-course-key is-missed" aria-hidden="true" />{t('Not checked out')}</span>
                {best > 0 && <span><i className="rules-course-key is-best" aria-hidden="true" />{t('Highest checkout')}</span>}
                <span><i className="rules-course-key is-start" aria-hidden="true" />{t('Start {{target}}', { target: start })}</span>
            </figcaption>
        </figure>
    );
};

/**
 * A training of attempts at a target (121 Checkout) on the scoreboard: the course of the targets,
 * then a line per attempt: its number, the target, how it ended (checked out in so many darts
 * green, a bust red, not checked out faint) and its visits, each with its darts and what it left.
 */
const AttemptSheet = ({ definition, training }) => {
    const attempts = definition.attemptSheet(training.darts ?? [], training.settings ?? {});
    const best = Math.max(0, ...attempts.filter(attempt => attempt.done).map(attempt => attempt.target));
    return (
        <div className="rules-attempts">
            <AttemptCourse attempts={attempts} start={attempts[0]?.target ?? 121} />
            <ol className="rules-attempt-list list-unstyled" aria-label={t('Attempts')}>
                {attempts.map((attempt, index) => (
                    <li key={index} className={`rules-attempt ${attempt.done ? 'is-out' : ''} ${attempt.done && attempt.target === best ? 'is-best' : ''}`}>
                        <span className="rules-attempt-number">{index + 1}</span>
                        <span className="rules-attempt-target tabular-nums">{attempt.target}</span>
                        <span className="rules-attempt-visits">
                            {attempt.visits.map((visit, number) => (
                                <span key={number} className="rules-attempt-visit">
                                    {visit.darts.map((dart, d) => (
                                        <span key={d} className={`rules-board-dart ${dart === '0' ? 'is-miss' : d === visit.darts.length - 1 && visit.out ? 'is-hit' : d === visit.darts.length - 1 && visit.bust ? 'is-bust' : ''}`}>{dartLabel(dart)}</span>
                                    ))}
                                    {/* what the visit left; checked out or bust the result at the end says it */}
                                    {!visit.out && !visit.bust && <span className="rules-attempt-left tabular-nums">{visit.left}</span>}
                                </span>
                            ))}
                        </span>
                        <span className={`rules-attempt-result ${attempt.done ? 'is-out' : attempt.bust ? 'is-bust' : ''}`}>
                            {attempt.done
                                ? <><i className="pi pi-check" aria-hidden="true" />{tn(attempt.darts, '{{count}} dart', '{{count}} darts')}</>
                                : attempt.ended ? (attempt.bust ? t('Bust') : '–') : ''}
                        </span>
                    </li>
                ))}
            </ol>
        </div>
    );
};

export default AttemptSheet;
