import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Tag } from 'primereact/tag';
import { Avatar } from 'primereact/avatar';
import { Tooltip } from 'primereact/tooltip';
import { formatDate } from '../../utils/dates';
import { resolvePlayerImg, resolvePlayerInitials } from '../../utils/image.utils';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';
import { FaRobot } from 'react-icons/fa6';
import { PiClockCountdownBold } from 'react-icons/pi';

import { GAMES } from '../../rules/games';
import { playMenu, useFavourites } from '../navigation/navigation.items';
import { TRAININGS } from '../../rules/trainings';
import { rulesIcon } from './rules.icons';
import { t } from '../../utils/i18n';
import { useAuth } from '../../utils/auth.context';
import { isEnabled } from '../../rules/club.rules';
import { clubBest, clubLeader, favouriteOf, gameFigures, gameResult, groupTrainings, recordsQuery, trainingFigures, trainingResult } from './training.groups';
import StatsService from '../../services/stats.service';
import { describeFavourite } from '../dashboard/widgets/favourite.words';
import { useMyPlayers, playerInClub } from '../../utils/use.my.players';
import { usePlayerStats } from '../dashboard/widgets/use.player.stats';
import { loadSetup, saveSetup } from '../../utils/setup.memory';
import { useCoach } from '../coach/use.coach';
import CoachFace from '../coach/coach.face';
import { drillLine, tipOf } from '../coach/coach.tips';

// how many play it, short beside the title ("2–4"), the words on hover
const PlayersChip = ({ definition }) => {
    const words = playersLine(definition);
    const max = Math.min(definition.maxPlayers, 4);
    return (
        <span className="rules-card-players" title={words} aria-label={words}>
            <i className="pi pi-users" aria-hidden="true" />
            <span aria-hidden="true">{definition.minPlayers === max ? max : `${definition.minPlayers}–${max}`}</span>
        </span>
    );
};

const playersLine = (definition) => definition.minPlayers === definition.maxPlayers
    ? t('{{count}} players', { count: definition.minPlayers })
    : definition.minPlayers === 1
        ? t('Alone or with up to {{max}} players', { max: Math.min(definition.maxPlayers, 4) })
        : t('{{min}} to {{max}} players', { min: definition.minPlayers, max: Math.min(definition.maxPlayers, 4) });

// the trainings with pages of their own, first among all trainings
const OWN_TRAININGS = () => [
    { id: 'x01', to: '/training/x01', title: t('X01 against the bot'), description: t('X01 against a bot as strong as you, or as strong as you want to be. Your average and checkouts next to those of your games.'), Icon: FaRobot },
    { id: 'atc', to: '/training/atc', title: t('Around the Clock'), description: t('Every number from 1 to 20 and then the bull, against the stopwatch or in as few darts as you can.'), Icon: PiClockCountdownBold },
];

// the games with pages of their own, first among all games (those the club plays)
const OWN_GAMES = () => ({
    x01: t('Count down from 501 or another start to exactly zero, the last dart on a double. Legs and sets, one against one or in pairs.'),
    cricket: t('Close 15 to 20 and the bull with three marks each, and score on the numbers the others still have open.'),
    elimination: t('Count up to the target score, exactly. Land on someone else\'s score and they go back to zero.'),
    clock: t('Hit 1 to 20 in order, then the bull. The first to finish wins.'),
});

// a card: the game, what it is about, and below how many play it or what you did in it; the whole
// card opens the setup (its title is the link), an action (Train again) sits beside the lines
const RulesCard = ({ definition, foot, action = null, tag = null, figures = null }) => {
    const { Icon } = definition;
    return (
        <div className="rules-card">
            <span className="d-flex align-items-start justify-content-between gap-2">
                <Link to={definition.to} className="rules-card-head rules-card-link">
                    <span className="rules-card-icon" aria-hidden="true"><Icon /></span>
                    {definition.title}
                </Link>
                {tag}
            </span>
            <p className="rules-card-text">{definition.description}</p>
            {figures}
            {(foot || action) && <div className="rules-card-bottom">{foot}{action}</div>}
        </div>
    );
};

// a training's figures as tiles: a small label over its value; the club's best in gold, who holds it as a small avatar
const FigureTiles = ({ tiles }) => tiles.length > 0 && (
    <dl className="rules-card-figures">
        {tiles.map(tile => (
            <div key={tile.key} className={`rules-card-figure is-${tile.key}`}>
                <dt>{tile.label}</dt>
                <dd>
                    {tile.player && (
                        <Avatar
                            label={tile.player.profileImg ? undefined : resolvePlayerInitials(tile.player.firstname || tile.player.nickname || '?', tile.player.lastname ?? '')}
                            image={resolvePlayerImg(tile.player.profileImg)}
                            shape="circle"
                            className="avatar-xs bg-surface-high flex-shrink-0 rules-card-avatar"
                            aria-label={tile.player.nickname}
                            // who holds it and since when, on hover (one Tooltip for all, in the catalogue)
                            data-pr-tooltip={tile.hint ?? [tile.mine ? t('You') : tile.player.nickname, tile.at && formatDate(tile.at)].filter(Boolean).join(' · ')}
                            data-pr-position="top"
                        />
                    )}
                    <span className="tabular-nums">{tile.value}</span>
                </dd>
            </div>
        ))}
    </dl>
);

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
    const { activeClub } = useAuth();
    const navigate = useNavigate();
    const { player, coach, stats } = useCoach();
    const summary = player ? stats?.trainingSummary : null;
    const favourites = useFavourites(player ? activeClub?.id : null);
    // the club's best of each training, on the board the player trains most (once their summary is known)
    const [records, setRecords] = useState(null);
    const query = summary ? recordsQuery(summary) : null;
    const queryKey = query ? `${query.boards}#${query.atc}` : null;
    useEffect(() => {
        if (!queryKey) return undefined;
        let current = true;
        StatsService.loadTrainingRecords(query).then(loaded => { if (current) setRecords(loaded); }).catch(() => {});
        return () => { current = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [queryKey]);
    // the training the coach recommends, marked on its card too
    const recommended = coach?.focus?.drill?.kind ?? null;
    // Train again: at once, set up as last time on this device, else as the player trains it most
    // (their favourite), else as it starts; the bot page works out its bot as the setup does
    const again = (definition) => {
        if (definition.id !== 'x01') {
            const memory = definition.id === 'atc' ? 'atc' : `rules.${definition.id}`;
            const favourite = favourites.find(entry => entry.type === 'training' && entry.kind === definition.id);
            if (!loadSetup(memory) && favourite) saveSetup(memory, { settings: favourite.settings, players: [player] });
        }
        navigate(definition.to, { state: { startAs: player } });
    };
    return (
        <>
            <Recommended coach={coach} />
            {/* bound to the avatars once the records are there (they come after the cards) */}
            {records && <Tooltip key={queryKey} target=".rules-card-avatar" />}
            <div className="d-flex flex-column gap-4">
                {groupTrainings(definitions).map(group => (
                    <section key={group.id}>
                        <h2 className="stats-section-title">{group.title}</h2>
                        <div className={`rules-cards ${group.cards.length % 2 === 0 ? 'is-pairs' : ''}`}>
                            {group.cards.map(definition => {
                                const result = trainingResult(definition.id, summary);
                                const figures = trainingFigures(result, clubBest(definition.id, records, player?.id));
                                return (
                                    <RulesCard
                                        key={definition.id}
                                        definition={definition}
                                        figures={figures && <FigureTiles tiles={figures.tiles} />}
                                        foot={figures && <span className="rules-card-foot">{figures.meta}</span>}
                                        tag={definition.id === recommended && <Tag value={t('Coach')} icon="pi pi-star" severity="success" className="flex-shrink-0" />}
                                        action={result?.count > 0 && (
                                            <Button type="button" icon="pi pi-replay" label={t('Train again')} size="small" outlined onClick={() => again(definition)} aria-label={`${t('Train again')}: ${definition.title}`} />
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

// all games: the classics with pages of their own, then the games of the rules engine
const GameCatalogue = ({ activeClub }) => {
    const { isGlobalAdmin } = useAuth();
    const descriptions = OWN_GAMES();
    // the player's own figures in each game: how many won of how many, when last
    const player = playerInClub(useMyPlayers(!isGlobalAdmin), activeClub?.id);
    const stats = usePlayerStats(player?.id);
    const navigate = useNavigate();
    // Play again: the most played settings and opponents of each game (last 90 days), started at once
    const [favourites, setFavourites] = useState([]);
    const [starting, setStarting] = useState(null);
    useEffect(() => {
        if (!player?.id) return undefined;
        let current = true;
        StatsService.loadFavourites({ per: 'game' }).then(list => { if (current) setFavourites(list ?? []); }).catch(() => {});
        return () => { current = false; };
    }, [player?.id]);
    // who leads each game in the club (the most wins), as a gold tile with their avatar
    const [leaders, setLeaders] = useState(null);
    useEffect(() => {
        if (!activeClub?.id) return undefined;
        let current = true;
        StatsService.loadGameLeaders().then(loaded => { if (current) setLeaders(loaded?.leaders ?? {}); }).catch(() => {});
        return () => { current = false; };
    }, [activeClub?.id]);
    const playAgain = async (definition, favourite) => {
        setStarting(definition.id);
        try {
            const game = await StatsService.startFavourite(favourite.id);
            navigate(game.path);
        } catch {
            // the club's rules no longer allow it, or it is gone: its setup instead
            navigate(definition.to);
        }
    };
    const groups = [
        {
            id: 'classics', title: t('The classics'),
            cards: playMenu(activeClub).games.filter(item => item.game).map(item => ({ id: item.game, to: item.to, title: item.label, description: descriptions[item.game], Icon: item.icon, minPlayers: 2, maxPlayers: 4 })),
        },
        {
            id: 'more', title: t('More games'),
            cards: GAMES.filter(definition => isEnabled(definition.id, activeClub?.gameRules)).map(definition => ({ ...definition, to: `/play/${definition.id}`, Icon: rulesIcon(definition.id) })),
        },
    ].filter(group => group.cards.length);
    return (
        <div className="d-flex flex-column gap-4">
            {/* bound to the avatars once the leaders are there (they come after the cards) */}
            {leaders && <Tooltip key={activeClub?.id} target=".rules-card-avatar" />}
            {groups.map(group => (
                <section key={group.id}>
                    <h2 className="stats-section-title">{group.title}</h2>
                    <div className={`rules-cards ${group.cards.length % 2 === 0 ? 'is-pairs' : ''}`}>
                        {group.cards.map(definition => {
                            const figures = gameFigures(gameResult(definition.id, player ? stats : null), clubLeader(definition.id, leaders, player?.id));
                            const favourite = favouriteOf(favourites, definition.id);
                            // what Play again starts: against whom, with which settings
                            const again = favourite && [
                                favourite.opponentNames?.length && t('against {{names}}', { names: favourite.opponentNames.filter(Boolean).join(', ') }),
                                describeFavourite(favourite),
                            ].filter(Boolean).join(' · ');
                            return (
                                <RulesCard
                                    key={definition.id}
                                    definition={definition}
                                    tag={<PlayersChip definition={definition} />}
                                    figures={figures && <FigureTiles tiles={figures.tiles} />}
                                    foot={(figures?.meta || again) && (
                                        <span className="rules-card-foot d-flex flex-column gap-1">
                                            {figures?.meta && <span>{figures.meta}</span>}
                                            {again && <span className="rules-card-again" id={`again-${definition.id}`}><i className="pi pi-replay" aria-hidden="true" />{again}</span>}
                                        </span>
                                    )}
                                    action={favourite && (
                                        <Button type="button" icon="pi pi-replay" label={t('Play again')} size="small" outlined loading={starting === definition.id} onClick={() => playAgain(definition, favourite)} aria-label={`${t('Play again')}: ${definition.title}`} aria-describedby={`again-${definition.id}`} />
                                    )}
                                />
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
};

/**
 * The games (or trainings) of the rules engine as cards: what each is about,
 * and a tap to set one up; the trainings grouped by what they train.
 */
const MoreGamesPage = ({ trainings = false }) => {
    const { activeClub } = useAuth();
    // all the trainings, X01 against the bot and Around the Clock with them
    const definitions = trainings
        ? [...OWN_TRAININGS(), ...TRAININGS.map(definition => ({ ...definition, to: `/training/${definition.id}`, Icon: rulesIcon(definition.id) }))]
        : null;
    return (
        <div className="container-fluid p-4 border-0">
            {/* the full width, as the other lists: the cards keep their lines of figures and settings on one line */}
            <Panel header={trainings ? t('All trainings') : t('All games')}>
                <p className="text-subtle fs-7 mt-0 mb-4">
                    {trainings
                        ? t('Practise one thing at a time: the doubles, the checkouts or your scoring. Every attempt is kept, with your best on the scoreboard of the club.')
                        : t('Every game your club plays, from X01 to party games. They all count for your games, wins, XP and flight points.')}
                </p>
                {trainings
                    ? <TrainingCatalogue definitions={definitions} />
                    : <GameCatalogue activeClub={activeClub} />}
            </Panel>
        </div>
    );
};

export default MoreGamesPage;
