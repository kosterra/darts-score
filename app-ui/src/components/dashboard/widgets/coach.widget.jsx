import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';

import RulesService from '../../../services/rules.service';
import StatsService from '../../../services/stats.service';
import { useAuth } from '../../../utils/auth.context';
import { useMyPlayers, playerInClub } from '../../../utils/use.my.players';
import { Lines } from '../../elements/skeletons';
import CoachAdvice from '../../coach/coach.advice';
import CoachFace from '../../coach/coach.face';
import { AIM_KINDS, DOUBLE_KINDS, coachOf } from '../../coach/coach';
import { tipOf } from '../../coach/coach.tips';
import { t } from '../../../utils/i18n';

// the newest trainings of each kind the coach looks at
const PER_KIND = 20;

/**
 * "Your coach" on the dashboard: the one thing to work on now, from the
 * user's own trainings in the club (Singles practice, Treble practice and
 * Scoring, best in the Coach mode, Bob's 27 and Doubles around the board, X01 against the bot),
 * with a tip, the exercise, and whether it got better; what else stands out
 * under it. Only for the user; nothing for someone who does not play in the club.
 */
const CoachWidget = ({ widget }) => {
    const navigate = useNavigate();
    const { activeClub, isGlobalAdmin } = useAuth();
    const player = playerInClub(useMyPlayers(!isGlobalAdmin), activeClub?.id);
    const [coach, setCoach] = useState(null);

    useEffect(() => {
        if (!player?.id) return undefined;
        let current = true;
        const trainings = (kind) => RulesService.loadTrainings(kind, null, { player: player.id, limit: PER_KIND }).catch(() => []);
        Promise.all([
            Promise.all(AIM_KINDS.map(trainings)),
            Promise.all(DOUBLE_KINDS.map(trainings)),
            StatsService.loadPlayerStats(player.id).catch(() => null),
        ]).then(([aim, doubles, stats]) => {
            if (!current) return;
            // newest first across the kinds
            const newest = (lists) => lists.flat().filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
            setCoach(coachOf({ aim: newest(aim), doubles: newest(doubles), bot: stats?.trainingSummary?.bot ?? null }));
        });
        return () => { current = false; };
    }, [player?.id]);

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
        // the coach talks: his portrait, the advice in a speech bubble, what else he saw under it
        return (
            <div className="coach-talk-frame">
                <div className="coach-talk">
                    <CoachFace mood={coach.progress?.better ? 'happy' : 'idle'} className="coach-talk-face" />
                    <div className="coach-bubble">
                        <CoachAdvice finding={coach.focus} progress={coach.progress} compact />
                    </div>
                    {coach.others.length > 0 &&
                        <div className="coach-others coach-talk-others">
                            <p className="coach-advice-label is-section">{t('Also noticed')}</p>
                            <ul>
                                {coach.others.map(finding => <li key={`${finding.id}-${finding.params?.kind ?? ''}-${finding.params?.number ?? ''}`}><span className="coach-others-title">{tipOf(finding).title}</span><span className="coach-others-finding">{tipOf(finding).finding}</span></li>)}
                            </ul>
                        </div>}
                </div>
            </div>
        );
    };

    return (
        <Panel header={widget.title} className="h-100">
            <div className="me-widget">{body()}</div>
        </Panel>
    );
};

export default CoachWidget;
