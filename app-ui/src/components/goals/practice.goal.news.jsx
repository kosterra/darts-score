import { Message } from 'primereact/message';
import { Tag } from 'primereact/tag';
import { locale, t } from '../../utils/i18n';

const formatNumber = (value) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value ?? 0);

/**
 * What a training just saved did for the player's own weekly goals (as the
 * API answers the save): a goal it reached as a success, the others it
 * counts for named once ("Counts for your goals"), each as a tag with how far
 * it is now ("Bob's 27: 3 times · 1/3"). Nothing without.
 */
const PracticeGoalNews = ({ goals = [], reached = [], className = '' }) => {
    const open = goals.filter(goal => !goal.reached);
    if (!open.length && !reached.length) return null;
    return (
        <div className={`d-flex flex-column gap-2 ${className}`}>
            {reached.map(goal => (
                <Message key={goal.id} severity="success" className="w-100 justify-content-start" text={t('Goal reached: {{goal}}', { goal: goal.description })} />
            ))}
            {open.length > 0 &&
                <div className="d-flex flex-wrap align-items-center gap-2">
                    <span className="text-faint fs-8">{open.length === 1 ? t('Counts for your goal') : t('Counts for your goals')}</span>
                    {open.map(goal => (
                        <Tag
                            key={goal.id}
                            severity="secondary"
                            className="text-wrap text-start"
                            value={`${goal.description} · ${goal.progress == null ? '–' : formatNumber(goal.progress)}/${formatNumber(goal.target)}`}
                        />
                    ))}
                </div>}
        </div>
    );
};

export default PracticeGoalNews;
