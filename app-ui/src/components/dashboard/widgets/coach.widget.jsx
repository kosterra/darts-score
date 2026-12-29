import { useNavigate } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';

import { Lines } from '../../elements/skeletons';
import CoachTalk from '../../coach/coach.talk';
import { useCoach } from '../../coach/use.coach';
import { t } from '../../../utils/i18n';

/**
 * "Your coach" on the dashboard: the one thing to work on now, from the
 * user's own trainings in the club (Singles practice, Treble practice and
 * Scoring, best in the Coach mode, Bob's 27 and Doubles around the board, X01 against the bot),
 * with a tip, the exercise, and whether it got better; what else stands out
 * under it. Only for the user; nothing for someone who does not play in the club.
 */
const CoachWidget = ({ widget }) => {
    const navigate = useNavigate();
    const { player, coach } = useCoach();

    if (!player) return null;

    const body = () => {
        if (!coach) return <Lines count={4} />;
        if (coach.empty) {
            return (
                <>
                    <p className="m-0 text-subtle fs-7">{t('Nothing for the coach yet. Play Singles practice, Treble practice or Scoring in the Coach mode: you tap where each dart landed, and the coach tells you what to work on.')}</p>
                    <Button type="button" label={t('Singles practice in the Coach mode')} icon="pi pi-play" size="small" severity="secondary" className="align-self-start" onClick={() => navigate('/training/singles', { state: { settings: { mode: 'coach' } } })} />
                </>
            );
        }
        return <CoachTalk finding={coach.focus} progress={coach.progress} others={coach.others} compact />;
    };

    return (
        <Panel header={widget.title} className="h-100">
            <div className="me-widget">{body()}</div>
        </Panel>
    );
};

export default CoachWidget;
