import { Link, useNavigate } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';
import { FaRobot } from 'react-icons/fa6';
import { PiClockCountdownBold } from 'react-icons/pi';

import { GAMES } from '../../rules/games';
import { TRAININGS } from '../../rules/trainings';
import { rulesIcon } from './rules.icons';
import { t } from '../../utils/i18n';
import { useAuth } from '../../utils/auth.context';
import { isEnabled } from '../../rules/club.rules';
import { groupTrainings, resultLines, trainingResult } from './training.groups';
import { useCoach } from '../coach/use.coach';
import CoachFace from '../coach/coach.face';
import { drillLine, tipOf } from '../coach/coach.tips';

const playersLine = (definition) => definition.minPlayers === definition.maxPlayers
    ? t('{{count}} players', { count: definition.minPlayers })
    : definition.minPlayers === 1
        ? t('Alone or with up to {{max}} players', { max: Math.min(definition.maxPlayers, 4) })
        : t('{{min}} to {{max}} players', { min: definition.minPlayers, max: Math.min(definition.maxPlayers, 4) });

// the trainings with pages of their own, first among all trainings
const OWN_TRAININGS = () => [
    { id: 'x01', to: '/training/x01', title: t('X01 against the bot'), description: t('X01 against a bot as strong as you, or as strong as you want to be. Your average and checkouts compared with your games.'), Icon: FaRobot },
    { id: 'atc', to: '/training/atc', title: t('Around the Clock'), description: t('Every number from 1 to 20 and the bull, against the stopwatch or with the fewest darts.'), Icon: PiClockCountdownBold },
];

// a card: the game or training, what it is about, and below how many play it or what you did in it
const RulesCard = ({ definition, foot }) => {
    const { Icon } = definition;
    return (
        <Link to={definition.to} className="rules-card">
            <span className="rules-card-head">
                <span className="rules-card-icon" aria-hidden="true"><Icon /></span>
                {definition.title}
            </span>
            <p className="rules-card-text">{definition.description}</p>
            {foot}
        </Link>
    );
};

// the exercise the coach gives now, from the player's trainings, to start with one tap
const Recommended = ({ coach }) => {
    const navigate = useNavigate();
    const drill = coach?.focus?.drill;
    const tip = drill ? tipOf(coach.focus) : null;
    if (!tip) return null;
    return (
        <div className="training-recommended mb-4">
            <CoachFace className="training-recommended-face" />
            <div className="d-flex flex-column gap-1 min-w-0 flex-grow-1">
                <span className="training-recommended-label">{t('Recommended by the coach')}</span>
                <span className="text-default fw-semibold">{drillLine(drill)}</span>
                <span className="text-faint fs-8">{tip.title}{tip.goal ? ` · ${t('Goal: {{goal}}', { goal: tip.goal })}` : ''}</span>
            </div>
            <Button type="button" icon="pi pi-play" label={t('Train')} size="small" className="flex-shrink-0" onClick={() => navigate(`/training/${drill.kind}`, { state: { settings: drill.settings } })} />
        </div>
    );
};

/**
 * All trainings: what the coach recommends, then the trainings by what they
 * train (doubles, checkout, scoring, accuracy, match practice), each with the
 * player's last and best result, how often and when last.
 */
const TrainingCatalogue = ({ definitions }) => {
    const { player, coach, stats } = useCoach();
    const summary = player ? stats?.trainingSummary : null;
    return (
        <>
            <Recommended coach={coach} />
            <div className="d-flex flex-column gap-4">
                {groupTrainings(definitions).map(group => (
                    <section key={group.id}>
                        <h2 className="stats-section-title">{group.title}</h2>
                        <div className={`rules-cards ${group.cards.length % 2 === 0 ? 'is-pairs' : ''}`}>
                            {group.cards.map(definition => {
                                const [first, second] = resultLines(trainingResult(definition.id, summary));
                                return (
                                    <RulesCard
                                        key={definition.id}
                                        definition={definition}
                                        foot={first && (
                                            <span className="rules-card-foot d-flex flex-column">
                                                <span className={second ? 'rules-card-result' : ''}>{first}</span>
                                                {second && <span>{second}</span>}
                                            </span>
                                        )}
                                    />
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </>
    );
};

/**
 * The games (or trainings) of the rules engine as cards: what each is about,
 * and a tap to set one up; the trainings grouped by what they train.
 */
const MoreGamesPage = ({ trainings = false }) => {
    const { activeClub } = useAuth();
    // all the trainings, X01 against the bot and Around the Clock with them; the games the club plays
    const definitions = trainings
        ? [...OWN_TRAININGS(), ...TRAININGS.map(definition => ({ ...definition, to: `/training/${definition.id}`, Icon: rulesIcon(definition.id) }))]
        : GAMES.filter(definition => isEnabled(definition.id, activeClub?.gameRules)).map(definition => ({ ...definition, to: `/play/${definition.id}`, Icon: rulesIcon(definition.id) }));
    return (
        <div className="container-fluid p-4 border-0">
            <Panel header={trainings ? t('All trainings') : t('More games')} className="page-reading">
                <p className="text-subtle fs-7 mt-0 mb-4">
                    {trainings
                        ? t('Practise one thing at a time: the doubles, the checkouts or your scoring. Every attempt is kept, with your best on the scoreboard of the club.')
                        : t('Party and club games beyond X01 and Cricket. They count for your games, wins, XP and flight points like the others.')}
                </p>
                {trainings
                    ? <TrainingCatalogue definitions={definitions} />
                    : (
                        <div className="rules-cards">
                            {definitions.map(definition => <RulesCard key={definition.id} definition={definition} foot={<span className="rules-card-foot">{playersLine(definition)}</span>} />)}
                        </div>
                    )}
            </Panel>
        </div>
    );
};

export default MoreGamesPage;
