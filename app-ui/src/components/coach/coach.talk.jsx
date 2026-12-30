import CoachAdvice from './coach.advice';
import CoachFace from './coach.face';
import { tipOf } from './coach.tips';
import { t } from '../../utils/i18n';

/**
 * The coach talking: his portrait, the advice on one finding in a speech
 * bubble pointing at him, and what else he saw under the bubble (the tip's
 * title over its finding). He smiles when the finding got better over the
 * last trainings. compact: the dashboard (fewer steps, no why).
 */
const CoachTalk = ({ finding, progress = null, others = [], compact = false }) => (
    <div className="coach-talk-frame">
        <div className="coach-talk">
            <CoachFace mood={progress?.better ? 'happy' : 'idle'} className="coach-talk-face" />
            <div className="coach-bubble">
                <CoachAdvice finding={finding} progress={progress} compact={compact} />
            </div>
            {others.length > 0 &&
                <div className="coach-others coach-talk-others">
                    <p className="coach-advice-label is-section">{t('Also noticed')}</p>
                    <ul>
                        {others.map(other => (
                            <li key={`${other.id}-${other.params?.kind ?? ''}-${other.params?.number ?? ''}`}>
                                <span className="coach-others-title">{tipOf(other).title}</span>
                                <span className="coach-others-finding">{tipOf(other).finding}</span>
                            </li>
                        ))}
                    </ul>
                </div>}
        </div>
    </div>
);

export default CoachTalk;
