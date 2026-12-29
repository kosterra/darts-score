import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import dayjs from 'dayjs';

import GamePlayers from './game.players';
import GameTypeTag from '../../elements/game.type.tag';
import { formatBesideType } from '../../../utils/game.format';
import GameTypeIcon from '../../elements/game.type.icon';
import { t } from '../../../utils/i18n';

const INITIAL_GAMES = 8;

// the heading of a day in a timeline: Today, Yesterday or its date
export const dayLabel = (date) => {
    const day = dayjs(date).startOf('day');
    const today = dayjs().startOf('day');
    if (day.isSame(today)) return t('Today');
    if (day.isSame(today.subtract(1, 'day'))) return t('Yesterday');
    return day.format('dddd, DD.MM.YYYY');
};

/**
 * The club's latest finished games as a timeline, grouped by day.
 */
const TimelineWidget = ({ widget, games, players, empty = t('No games played yet.') }) => {
    const navigate = useNavigate();
    const [showAll, setShowAll] = useState(false);

    const visible = showAll ? games : games.slice(0, INITIAL_GAMES);
    // consecutive games of the same day share one heading
    const days = [];
    for (const game of visible) {
        const label = dayLabel(game.playedAt);
        if (days.at(-1)?.label !== label) days.push({ label, games: [] });
        days.at(-1).games.push(game);
    }

    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {games.length === 0
                ? <p className="text-subtle fs-7 m-0 p-2">{empty}</p>
                : (
                    <div className="d-flex flex-column gap-3">
                        {days.map(day => (
                            <section key={day.label}>
                                <h3 className="fs-7 fw-semibold text-subtle text-uppercase mb-2" style={{ letterSpacing: '0.05em' }}>{day.label}</h3>
                                <ol className="timeline list-unstyled m-0">
                                    {day.games.map(game => (
                                        <li key={game.id} className="timeline-entry">
                                            <span className="timeline-time text-faint fs-8">{dayjs(game.playedAt).format('HH:mm')}</span>
                                            <GameTypeIcon type={game.type} />
                                            <div className="timeline-body">
                                                <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                                                    <GameTypeTag type={game.type} />
                                                    {formatBesideType(game.type, game.format) && <span className="text-faint fs-8">{game.format}</span>}
                                                </div>
                                                <GamePlayers game={game} players={players} />
                                            </div>
                                            {/* finished games only (running ones wait in Up next and Running games): the way to the statistics */}
                                            <div className="timeline-side">
                                                <div className="row-actions">
                                                    <Button type="button" icon="pi pi-chart-bar" severity="secondary" aria-label={t('Statistics of this game')} title={t('Show statistics')} onClick={() => navigate(`/stats/games/${game.type}/${game.id}`)} />
                                                </div>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </section>
                        ))}
                        {games.length > INITIAL_GAMES &&
                            <div className="d-flex justify-content-center">
                                <Button
                                    label={showAll ? t('Show fewer') : t('Show all {{length}}', { length: games.length })}
                                    size="small"
                                    text
                                    onClick={() => setShowAll(!showAll)}
                                />
                            </div>
                        }
                    </div>
                )
            }
        </Panel>
    );
};

export default TimelineWidget;
