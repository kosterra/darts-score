import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import dayjs from 'dayjs';

import ChartCard from './chart.card';
import useHiddenSeries from './use.hidden.series';
import { groupByPeriod } from '../../../utils/trend.grouping';
import ChartTooltip from './chart.tooltip';
import { averageLevelOf } from '../../../utils/average.levels';
import { AXIS, BAR_OPACITY, GRID, LEGEND, PLAYER_COLORS, TOOLTIP } from './chart.theme';
import { t } from '../../../utils/i18n';
import useMediaQuery from '../../../utils/use.media.query';

const RANGE_ORDER = ['180', '160-179', '140-159', '120-139', '100-119', '80-99', '60-79', '40-59', '20-39', '1-19', 'ZERO'];
const rangeLabel = (range) => range === 'ZERO' ? '0' : range.replace('-', '–');

/**
 * Share of visits per score range, highest scores on top.
 * data: [{ range, count }] for one player, [{ range, player1Count, … }] for several
 */
export const ScoreRangesChart = ({ data = [], players = [] }) => {
    const series = useHiddenSeries();
    const keyOf = (index) => players.length === 1 ? 'count' : `player${index + 1}Count`;
    const totals = players.map((_, index) => data.reduce((sum, entry) => sum + (Number(entry[keyOf(index)]) || 0), 0));
    const byRange = new Map(data.map(entry => [entry.range, entry]));
    const rows = RANGE_ORDER.filter(range => byRange.has(range)).map(range => {
        const row = { range: rangeLabel(range) };
        players.forEach((_, index) => {
            const count = Number(byRange.get(range)[keyOf(index)]) || 0;
            row[`p${index}`] = totals[index] ? Math.round(count / totals[index] * 1000) / 10 : 0;
        });
        return row;
    });

    return (
        <ChartCard title={t('Score per visit')} description={t('How often each score range was thrown, as a share of all visits.{{value}}', { value: players.length > 1 ? ' Click a name below the chart to show or hide that player.' : '' })}>
            {totals.every(total => !total) ? <p className="text-faint fs-7">{t('No visits yet.')}</p> : (
            <ResponsiveContainer width="100%" height={Math.max(260, rows.length * (players.length > 1 ? 30 : 26))}>
                <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 40, left: 10, bottom: 0 }} barGap={2}>
                    <CartesianGrid {...GRID} horizontal={false} vertical />
                    <XAxis type="number" {...AXIS} unit=" %" />
                    <YAxis type="category" dataKey="range" {...AXIS} width={64} interval={0} />
                    <Tooltip {...TOOLTIP} formatter={(value) => `${value} %`} />
                    {players.map((player, index) => (
                        <Bar key={player.id} dataKey={`p${index}`} name={player.nickname} fill={PLAYER_COLORS[index]} fillOpacity={BAR_OPACITY} radius={[0, 4, 4, 0]} hide={series.isHidden(`p${index}`)}>
                            {players.length === 1 && <LabelList dataKey={`p${index}`} position="right" fill={AXIS.tick.fill} fontSize={11} formatter={(value) => value ? `${value} %` : ''} />}
                        </Bar>
                    ))}
                    {players.length > 1 && <Legend {...LEGEND} onClick={series.toggle} formatter={series.legendLabel} />}
                </BarChart>
            </ResponsiveContainer>
            )}
        </ChartCard>
    );
};

/**
 * Average while scoring (start and middle of a leg) against average while
 * finishing (end of the leg).
 * scoring: [{ opening, finishing }] one per player
 */
export const ScoringFinishingChart = ({ scoring = [], players = [] }) => {
    const series = useHiddenSeries();
    const rows = [
        { phase: t('Scoring'), ...Object.fromEntries(players.map((_, index) => [`p${index}`, scoring[index]?.opening ?? 0])) },
        { phase: t('Finishing'), ...Object.fromEntries(players.map((_, index) => [`p${index}`, scoring[index]?.finishing ?? 0])) },
    ];
    return (
        <ChartCard title={t('Scoring vs. finishing')} description={t('Average at the start and in the middle of a leg, against the average at the end of the leg, where the doubles decide.')}>
            {!scoring.some(entry => entry?.opening || entry?.finishing) ? <p className="text-faint fs-7">{t('No averages yet.')}</p> : (
            <ResponsiveContainer width="100%" height={240}>
                <BarChart data={rows} margin={{ top: 20, right: 16, left: -10, bottom: 0 }} barGap={6}>
                    <CartesianGrid {...GRID} />
                    <XAxis dataKey="phase" {...AXIS} />
                    <YAxis {...AXIS} />
                    <Tooltip {...TOOLTIP} />
                    {players.map((player, index) => (
                        <Bar key={player.id} dataKey={`p${index}`} name={player.nickname} fill={PLAYER_COLORS[index]} fillOpacity={BAR_OPACITY} radius={[4, 4, 0, 0]} maxBarSize={56} hide={series.isHidden(`p${index}`)}>
                            <LabelList dataKey={`p${index}`} position="top" fill="#d4d4d4" fontSize={12} />
                        </Bar>
                    ))}
                    {players.length > 1 && <Legend {...LEGEND} onClick={series.toggle} formatter={series.legendLabel} />}
                </BarChart>
            </ResponsiveContainer>
            )}
        </ChartCard>
    );
};

/**
 * How many darts the won 501 legs needed.
 * data: [{ bucket, count }] for one player, [{ bucket, player1, … }] for several
 */
export const DartsPerLegChart = ({ data = [], players = [], description = t('Darts needed for the 501 legs won. Nine is the perfect leg.') }) => {
    const series = useHiddenSeries();
    const keyOf = (index) => players.length === 1 ? 'count' : `player${index + 1}`;
    const empty = data.every(entry => players.every((_, index) => !entry[keyOf(index)]));
    return (
        <ChartCard title={t('Darts per leg')} description={description}>
            {empty
                ? <p className="text-faint fs-7">{t('No legs won yet.')}</p>
                : (
                    <ResponsiveContainer width="100%" height={240}>
                        <BarChart data={data} margin={{ top: 20, right: 16, left: -10, bottom: 0 }} barGap={2}>
                            <CartesianGrid {...GRID} />
                            <XAxis dataKey="bucket" {...AXIS} interval={0} />
                            <YAxis {...AXIS} allowDecimals={false} />
                            <Tooltip {...TOOLTIP} />
                            {players.map((player, index) => (
                                <Bar key={player.id} dataKey={keyOf(index)} name={player.nickname} fill={PLAYER_COLORS[index]} fillOpacity={BAR_OPACITY} radius={[4, 4, 0, 0]} hide={series.isHidden(keyOf(index))} />
                            ))}
                            {players.length > 1 && <Legend {...LEGEND} onClick={series.toggle} formatter={series.legendLabel} />}
                        </BarChart>
                    </ResponsiveContainer>
                )
            }
        </ChartCard>
    );
};

// the months added up per quarter: the games and wins summed, the average weighted by the games
const byQuarter = (months) => {
    const quarters = new Map();
    for (const entry of months) {
        const [year, month] = entry.month.split('-').map(Number);
        const key = `${year}-${Math.ceil(month / 3)}`;
        const quarter = quarters.get(key) ?? { label: `Q${Math.ceil(month / 3)} ${String(year).slice(2)}`, games: 0, wins: 0, points: 0, weight: 0 };
        quarter.games += entry.games ?? 0;
        quarter.wins += entry.wins ?? 0;
        if (entry.average != null) {
            quarter.points += entry.average * (entry.games || 1);
            quarter.weight += entry.games || 1;
        }
        quarters.set(key, quarter);
    }
    return [...quarters.values()].map(({ label, games, wins, points, weight }) => ({
        label, games, wins,
        winRate: games ? Math.round((wins / games) * 100) : 0,
        average: weight ? Math.round((points / weight) * 10) / 10 : null,
    }));
};

/**
 * Win rate and X01 average per month. On a phone per quarter (the months are
 * too many for thin bars), without the dots and the win rate's scale, and the
 * games played switched off at first (a tap on their name shows them).
 * data: [{ month: 'YYYY-MM', games, wins, winRate, average }]
 */
export const FormChart = ({ data = [] }) => {
    const phone = useMediaQuery('(max-width: 575.98px)');
    const rows = phone ? byQuarter(data) : data.map(entry => ({ ...entry, label: dayjs(`${entry.month}-01`).format('MMM YY') }));
    const series = useHiddenSeries(phone ? ['games'] : []);
    const dot = (fill) => (phone ? false : { r: 2.5, fill, strokeWidth: 0 });

    return (
        <ChartCard
            title={t('Form')}
            description={phone
                ? t('Win rate (bars) and X01 average (line) per quarter. Tap an entry below the chart to show or hide it, Games played too.')
                : t('Win rate (bars), X01 average and games played (lines) per month: how the form goes with how often you play. Click an entry below the chart to show or hide it.')}
        >
            {rows.length === 0
                ? <p className="text-faint fs-7">{t('No games yet.')}</p>
                : (
                    <ResponsiveContainer width="100%" height={260}>
                        <ComposedChart data={rows} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                            <CartesianGrid {...GRID} />
                            <XAxis dataKey="label" {...AXIS} minTickGap={16} />
                            <YAxis yAxisId="rate" {...AXIS} domain={[0, 100]} unit=" %" width={48} hide={phone} />
                            <YAxis yAxisId="avg" orientation="right" {...AXIS} domain={[0, 'auto']} />
                            {/* games have their own scale, without an axis of their own */}
                            <YAxis yAxisId="games" orientation="right" hide domain={[0, (max) => Math.max(max, 1) * 1.15]} allowDecimals={false} />
                            <Tooltip
                                {...TOOLTIP}
                                content={(
                                    <ChartTooltip
                                        formatter={(value, name) => name === t('Win rate') ? `${value} %` : value}
                                        // the level of the average only, not of the win rate or the games
                                        levelOf={(value, entry) => entry.dataKey === 'average' ? averageLevelOf(value) : null}
                                    />
                                )}
                            />
                            <Bar yAxisId="rate" dataKey="winRate" name={t('Win rate')} fill={PLAYER_COLORS[0]} fillOpacity={BAR_OPACITY} radius={[4, 4, 0, 0]} hide={series.isHidden('winRate')} />
                            <Line yAxisId="avg" type="monotone" dataKey="average" name={t('Average')} legendType="plainline" stroke={PLAYER_COLORS[1]} strokeWidth={2.5} dot={dot(PLAYER_COLORS[1])} connectNulls hide={series.isHidden('average')} />
                            <Line yAxisId="games" type="monotone" dataKey="games" name={t('Games played')} legendType="plainline" stroke={PLAYER_COLORS[2]} strokeWidth={2} strokeDasharray="5 4" dot={dot(PLAYER_COLORS[2])} hide={series.isHidden('games')} />
                            <Legend {...LEGEND} onClick={series.toggle} formatter={series.legendLabel} />
                        </ComposedChart>
                    </ResponsiveContainer>
                )
            }
        </ChartCard>
    );
};

/**
 * Legs won by each player in every game of a comparison.
 * games: X01 game documents; players: the compared players
 */
export const LegsPerGameChart = ({ games = [], players = [] }) => {
    const series = useHiddenSeries();
    const keys = players.map((_, index) => `p${index}`);
    const perGame = [...games]
        .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt))
        .map(game => ({
            date: game.updatedAt,
            ...Object.fromEntries(players.map((player, index) => [`p${index}`, game.playerModels?.[player.id]?.legsWon?.game ?? 0])),
        }));
    // many games: the legs added up per month or quarter instead of a bar per game
    const { rows, step } = groupByPeriod(perGame, keys, { combine: 'sum' });
    const perPeriod = step !== 'game';
    const tooltipLabel = (label, payload) => {
        const count = payload?.[0]?.payload?.games;
        return perPeriod && count ? `${label} · ${t(count === 1 ? '{{count}} game' : '{{count}} games', { count })}` : label;
    };
    return (
        <ChartCard
            title={perPeriod ? (step === 'quarter' ? t('Legs per quarter') : t('Legs per month')) : t('Legs per game')}
            description={perPeriod
                ? (step === 'quarter' ? t('Legs each player won per quarter in the games they played together.') : t('Legs each player won per month in the games they played together.'))
                : t('Legs each player won in every game they played together, oldest first.')}
        >
            <ResponsiveContainer width="100%" height={260}>
                <BarChart data={rows} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid {...GRID} />
                    <XAxis dataKey="label" {...AXIS} minTickGap={16} />
                    <YAxis {...AXIS} allowDecimals={false} />
                    <Tooltip {...TOOLTIP} labelFormatter={tooltipLabel} />
                    {players.map((player, index) => (
                        <Bar key={player.id} dataKey={`p${index}`} name={player.nickname} stackId="legs" fill={PLAYER_COLORS[index]} fillOpacity={BAR_OPACITY} hide={series.isHidden(`p${index}`)} />
                    ))}
                    <Legend {...LEGEND} onClick={series.toggle} formatter={series.legendLabel} />
                </BarChart>
            </ResponsiveContainer>
        </ChartCard>
    );
};
