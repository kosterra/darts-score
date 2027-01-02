import { Avatar } from 'primereact/avatar';
import { FaTrophy } from 'react-icons/fa6';

import { PLAYER_COLORS } from '../charts/chart.theme';
import SideBySide from './side.by.side';
import PlayLevelTag from '../../elements/play.level.tag';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { t } from '../../../utils/i18n';
import FigureValue from '../../elements/figure.value';

/**
 * The top of a finished game: what was played ("title", "subtitle"), the
 * players with their score and a line under it, their key figures side by
 * side ("rows" of figures, { [playerId]: { [key]: value } }) with the best
 * ones marked, and what to do next ("actions"). "celebrate": right after the
 * game was won, the winner glows gold. A player alone has the figures beside
 * them instead of a table ("solo": a layout of its own there instead of the figures). "footer": what else belongs to the result, at the end.
 * rows: [{ key, label, format?, detail?, lowerIsBetter?, neutral?, long? (a long text, smaller beside a player alone), record? (a new best, in gold) }]
 * levelOf(player): the level the player played at, { level, by, value } of
 * judgeLevel (rules/levels.play.js), or null; shown as an estimate under the score.
 * rulesOf(player): the rules the player played by when not everyone's (a handicap, e.g. "301 · SI/SO"), under the name.
 */
// even rows of tiles, none alone on a row: 9 figures as 3 × 3, 7 as 4 + 3
const figureColumns = (count) => (count <= 4 ? Math.max(count, 1) : Math.ceil(count / Math.ceil(count / 4)));

const GameResultHeader = ({ game, players, title, subtitle, scoreOf, scoreDetailOf, rows, figures, actions, levelOf = null, rulesOf = null, solo = null, footer = null, celebrate = false, className = 'mb-4' }) => {
    // the winner, or in doubles both partners
    const won = (player) => Boolean(game.playerModels?.[player.id]?.hasWonGame);
    const winner = players.find(won);
    const compare = players.length > 1;
    const levels = Object.fromEntries(players.map(player => [player.id, levelOf?.(player) ?? null]));
    const anyLevel = Object.values(levels).some(Boolean);

    // the best value of a figure, to mark it; none when all are the same
    const bestOf = (figure) => {
        if (!compare || figure.neutral) return null;
        const values = players.map(player => figures[player.id]?.[figure.key]).filter(value => value != null);
        if (values.length < 2 || values.every(value => value === values[0])) return null;
        return figure.lowerIsBetter ? Math.min(...values) : Math.max(...values);
    };

    return (
        <header className={`hero-header result-hero rounded-2 p-4 ${className}`}>
            <div className="result-hero-top">
                <div className="d-flex flex-column">
                    <span className="text-default fw-semibold">{title}</span>
                    <span className="text-faint fs-8">{subtitle}</span>
                </div>
                <div className="result-hero-actions">{actions}</div>
            </div>

            <div className={`result-hero-body ${compare ? '' : 'is-solo'}`}>
            <div className={`result-hero-players count-${players.length}`}>
                {players.map((player, index) => (
                        <div key={player.id} className={`result-hero-player ${won(player) ? 'is-winner' : ''} ${won(player) && celebrate ? 'is-celebrated' : ''}`}>
                            <span className="result-hero-portrait">
                                {won(player) && <span className="result-hero-halo" aria-hidden="true" />}
                                <Avatar
                                    label={resolvePlayerInitials(player.firstname, player.lastname)}
                                    image={resolvePlayerImg(player.profileImg)}
                                    shape="circle"
                                    className="avatar-lg bg-surface-high result-hero-avatar"
                                    style={{ '--player-colour': PLAYER_COLORS[index] }}
                                />
                                {won(player) &&
                                    <span className="result-hero-trophy" aria-hidden="true"><FaTrophy /></span>
                                }
                            </span>
                            <span className="result-hero-name fw-semibold text-default text-center text-truncate" title={player.nickname}>{player.nickname}</span>
                            {rulesOf?.(player) && <span className="result-hero-rules" title={t('Handicap')}><i className="pi pi-sliders-h" aria-hidden="true" />{rulesOf(player)}</span>}
                            {/* the others keep the space, so every score stays at the same height */}
                            {winner &&
                                <span className={`result-hero-winner ${won(player) ? '' : 'is-placeholder'}`} aria-hidden={!won(player)}>{t('Winner')}</span>
                            }
                            {/* no score here when it is on a tile beside the player */}
                            {scoreOf(player) != null && <>
                                <span className="result-hero-score">{scoreOf(player)}</span>
                                <span className="text-faint fs-8">{scoreDetailOf(player)}</span>
                            </>}
                            {/* an estimate for this game only; the others keep its room, as for the winner */}
                            {anyLevel && <PlayLevelTag estimate={levels[player.id]} placeholder className="mt-1" />}
                        </div>
                ))}
            </div>

            {/* one player alone: the figures right beside them, no table to compare */}
            {!compare && solo}
            {!compare && !solo &&
                <dl className="result-hero-solo-figures" style={{ '--figure-columns': figureColumns(rows.length) }}>
                    {rows.map(figure => {
                        const playerFigures = figures[players[0]?.id] ?? {};
                        const value = playerFigures[figure.key];
                        return (
                            <div key={figure.key} className={[figure.long && 'is-long', figure.record && 'is-record'].filter(Boolean).join(' ') || undefined}>
                                <dt>{figure.label}</dt>
                                <dd>
                                    {value == null ? '–' : <FigureValue value={figure.format ? figure.format(value, playerFigures) : value} />}
                                    {value != null && figure.detail?.(playerFigures) && <span className="text-faint fs-8 ms-1">({figure.detail(playerFigures)})</span>}
                                </dd>
                            </div>
                        );
                    })}
                </dl>}
            </div>

            {/* two players: the figures side by side, as everywhere in the statistics, under the portraits */}
            {players.length === 2 &&
            <div className="result-hero-figures-wrap">
                <SideBySide players={players} names={false} rows={rows.map(figure => {
                    const values = players.map(player => figures[player.id] ?? {});
                    const texts = values.map(own => own[figure.key] == null ? '–' : String(figure.format ? figure.format(own[figure.key], own) : own[figure.key]));
                    return {
                        key: figure.key,
                        label: figure.label,
                        values: values.map(own => Number(own[figure.key]) || 0),
                        texts,
                        details: values.map(own => (own[figure.key] != null && figure.detail?.(own)) || ''),
                        lowerIsBetter: figure.lowerIsBetter,
                        neutral: figure.neutral,
                        // a percentage leads in percentage points
                        ...(texts.some(text => text.endsWith(' %')) ? { formatLead: (difference) => `${Math.round(difference)} %` } : {}),
                    };
                })} />
            </div>}

            {/* three or four players: side by side in a table */}
            {compare && players.length > 2 &&
            <div className="result-hero-figures-wrap">
                <table className="result-hero-figures">
                    {compare &&
                        <thead>
                            <tr>
                                <th aria-label={t('Figure')} />
                                {players.map((player, index) => (
                                    <th key={player.id} scope="col">
                                        <span className="result-hero-dot" style={{ background: PLAYER_COLORS[index] }} aria-hidden="true" />
                                        {player.nickname}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                    }
                    <tbody>
                        {rows.map(figure => {
                            const best = bestOf(figure);
                            return (
                                <tr key={figure.key}>
                                    <th scope="row">{figure.label}</th>
                                    {players.map(player => {
                                        const playerFigures = figures[player.id] ?? {};
                                        const value = playerFigures[figure.key];
                                        return (
                                            <td key={player.id} className={best != null && value === best ? 'is-best' : ''}>
                                                {value == null ? '–' : <FigureValue value={figure.format ? figure.format(value, playerFigures) : value} />}
                                                {value != null && figure.detail?.(playerFigures) &&
                                                    <span className="text-faint fs-8 ms-1">({figure.detail(playerFigures)})</span>}
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>}
            {footer}
        </header>
    );
};

export default GameResultHeader;
