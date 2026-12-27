import { useEffect, useMemo, useState } from 'react';
import { Panel } from 'primereact/panel';

import DartBoard from '../games/common/dartboard';
import RulesService from '../../services/rules.service';
import CoachAdvice from './coach.advice';
import { aimFiguresOf, aimFindings, isDirected, progressOf } from './coach';
import { tipOf } from './coach.tips';
import { t } from '../../utils/i18n';

// how many earlier trainings the coach compares with
const HISTORY = 20;

const SIDES = () => [
    ['left', t('To the left')],
    ['right', t('To the right')],
    ['high', t('Too high')],
    ['low', t('Too low')],
];

/**
 * The coach after a training of Singles or Treble practice: in the Coach
 * mode all the darts on the board where they landed and where the misses
 * went; then what stands out, with a tip and an exercise, and whether it got
 * better over the player's last trainings of the same number. training: the
 * training just finished ({ settings, darts, positions, saved }).
 */
const CoachCard = ({ kind, training, playerId }) => {
    const [history, setHistory] = useState(null);
    const savedId = training.saved?.id;

    // the player's last trainings of this kind, once this one is saved (so it is among them)
    useEffect(() => {
        if (!playerId || !savedId) return undefined;
        let current = true;
        RulesService.loadTrainings(kind, null, { player: playerId, limit: HISTORY })
            .then(loaded => { if (current) setHistory(loaded ?? []); })
            .catch(() => { if (current) setHistory([]); });
        return () => { current = false; };
    }, [kind, playerId, savedId]);

    const figures = useMemo(() => aimFiguresOf({ kind, settings: training.settings, darts: training.darts, positions: training.positions }), [kind, training]);
    const findings = useMemo(() => aimFindings(figures), [figures]);
    const focus = findings[0] ?? null;
    // a run of poor visits belongs to this training: always said (Scoring)
    const poorRun = findings.slice(3).find(finding => finding.id === 'poorRun');
    const others = [...findings.slice(1, 3), ...(poorRun ? [poorRun] : [])].filter(finding => finding.id !== 'steady');
    // the same number in the same mode, oldest first
    const progress = useMemo(() => {
        if (!focus?.metric || !history) return null;
        const same = history
            .filter(entry => entry.settings?.number === training.settings?.number)
            .map(aimFiguresOf)
            .filter(entry => isDirected(entry) === isDirected(figures))
            .reverse();
        return progressOf(focus.metric, same);
    }, [focus, history, training.settings?.number, figures]);

    if (!focus) return null;
    const directed = isDirected(figures);
    const markers = directed ? (training.positions ?? []).map((position, index) => position && { x: position[0], y: position[1], dart: training.darts[index] }) : [];

    return (
        <Panel header={t('Coach')} className="coach-card">
            <div className={`coach-card-body ${directed ? 'has-board' : ''}`}>
                {directed &&
                    <div className="coach-card-board">
                        {/* every dart of the training where it landed: only to look at */}
                        <div className="coach-board" aria-hidden="true">
                            <DartBoard handleClick={() => {}} canThrow={false} markers={markers} />
                        </div>
                        <dl className="coach-sides">
                            {SIDES().map(([side, label]) => (
                                <div key={side}><dt>{label}</dt><dd className="tabular-nums">{figures.sides[side]}</dd></div>
                            ))}
                        </dl>
                        <span className="visually-hidden">{t('Where the misses went: {{sides}}', { sides: SIDES().map(([side, label]) => `${label} ${figures.sides[side]}`).join(', ') })}</span>
                    </div>}
                <div className="coach-card-advice">
                    <CoachAdvice finding={focus} progress={progress} />
                    {others.length > 0 &&
                        <div className="coach-others">
                            <p className="coach-advice-label is-section">{t('Also noticed')}</p>
                            <ul>
                                {others.map(finding => <li key={finding.id}><span className="coach-others-title">{tipOf(finding).title}</span><span className="coach-others-finding">{tipOf(finding).finding}</span></li>)}
                            </ul>
                        </div>}
                </div>
            </div>
        </Panel>
    );
};

export default CoachCard;
