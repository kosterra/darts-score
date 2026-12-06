import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { FaRobot } from 'react-icons/fa6';
import { PiClockCountdownBold } from 'react-icons/pi';

import { GAMES } from '../../rules/games';
import { TRAININGS } from '../../rules/trainings';
import { rulesIcon } from './rules.icons';
import { t } from '../../utils/i18n';
import { useAuth } from '../../utils/auth.context';
import { isEnabled } from '../../rules/club.rules';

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

/**
 * The games (or trainings) of the rules engine as cards: what each is about,
 * and a tap to set one up.
 */
const MoreGamesPage = ({ trainings = false }) => {
    const { activeClub } = useAuth();
    // all the trainings, X01 against the bot and Around the Clock first; the games the club plays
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
                <div className="rules-cards">
                    {definitions.map(definition => {
                        const { Icon } = definition;
                        return (
                            <Link key={definition.id} to={definition.to} className="rules-card">
                                <span className="rules-card-head">
                                    <span className="rules-card-icon" aria-hidden="true"><Icon /></span>
                                    {definition.title}
                                </span>
                                <p className="rules-card-text">{definition.description}</p>
                                {!trainings && <span className="rules-card-foot">{playersLine(definition)}</span>}
                            </Link>
                        );
                    })}
                </div>
            </Panel>
        </div>
    );
};

export default MoreGamesPage;
