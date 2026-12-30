import ChartCard from './chart.card';
import DartboardHeatmap from './dartboard.heatmap';
import { PLAYER_COLORS } from './chart.theme';
import { hasDoubles } from './board.data';
import { MIN_DARTS_PER_DOUBLE, rankDoubles } from '../../../rules/doubles';
import { t } from '../../../utils/i18n';

// the favourite doubles listed: the most tried ones
const MOST_TRIED = 6;
// a double counts as the best one only with enough attempts, as in the ways out
const MIN_ATTEMPTS = MIN_DARTS_PER_DOUBLE;

const doubleName = (section) => String(section) === '25' ? 'Bull' : `D${section}`;

/**
 * The doubles a player goes for: a wide ring shaded by how often each double
 * was tried, the most tried doubles with their checkout rate, and the best
 * double among those tried often enough.
 *
 * ratesByPlayer: one entry per player, each [{ section, hit, total, rate }]
 */
const DoublesChart = ({ ratesByPlayer = [], players = [], bare = false }) => (
    <ChartCard
        bare={bare}
        title={t('Favourite doubles')}
        description={t('The doubles shaded by how often they were tried, with the checkout rate of the most tried ones below. The best double needs at least {{MIN_ATTEMPTS}} attempts.', { MIN_ATTEMPTS: MIN_ATTEMPTS })}
    >
        {/* an empty board says nothing: a line instead */}
        {!hasDoubles(ratesByPlayer)
            ? <p className="text-faint fs-7">{t('No darts at a double yet.')}</p>
            : <div className="row g-3 justify-content-center">
            {players.map((player, index) => {
                const rates = (ratesByPlayer[index] ?? []).map(entry => ({ ...entry, rate: Number(entry.rate) || 0, total: Number(entry.total) || 0, hit: Number(entry.hit) || 0 }));
                const bySection = new Map(rates.map(entry => [String(entry.section), entry]));
                const mostTried = rates.filter(entry => entry.total > 0).sort((a, b) => b.total - a.total || b.rate - a.rate).slice(0, MOST_TRIED);
                // the best double as the ways out rank them: enough darts, the rate pulled towards the player's own
                const best = rankDoubles(rates.map(entry => ({ ...entry, double: String(entry.section) }))).find(entry => !entry.few && entry.hit > 0);
                return (
                    <div key={player.id} className={players.length > 1 ? 'col-12 col-md-6' : 'col-12'}>
                        {players.length > 1 && <div className="text-center fw-semibold mb-1" style={{ color: PLAYER_COLORS[index] }}>{player.nickname}</div>}
                        <div className="mx-auto" style={{ maxWidth: '24rem' }}>
                            <DartboardHeatmap
                                onlyDoubles
                                color={PLAYER_COLORS[index]}
                                label={t('Checkout attempts of {{nickname}} per double', { nickname: player.nickname })}
                                name={player.nickname}
                                tooltip={(section) => {
                                    const entry = bySection.get(String(section));
                                    return entry?.total
                                        ? { label: doubleName(section), value: `${Math.round(entry.rate)} %`, detail: t('{{hit}} of {{total}} attempts went in', { hit: entry.hit, total: entry.total }) }
                                        : { label: doubleName(section), value: '–', detail: t('Not tried') };
                                }}
                                valueOf={(section, ring) => ring === 'D' ? bySection.get(String(section))?.total ?? 0 : 0}
                                describe={(section) => {
                                    const entry = bySection.get(String(section));
                                    return entry?.total ? t('{{doubleName}}: {{hit}} of {{total}} went in ({{round}} %)', { doubleName: doubleName(section), hit: entry.hit, total: entry.total, round: Math.round(entry.rate) }) : t('{{doubleName}}: not tried', { doubleName: doubleName(section) });
                                }}
                            />
                        </div>
                        {best &&
                            <p className="doubles-best">
                                {t('Best double')}{' '}<strong>{doubleName(best.section)}</strong> · {Math.round(best.rate)} % ({best.hit}{' '}{t('of')}{' '}{best.total})
                            </p>
                        }
                        {mostTried.length > 0 &&
                            <ol className="hit-fields" aria-label={t('Most tried doubles of {{nickname}}', { nickname: player.nickname })}>
                                {mostTried.map(entry => (
                                    <li key={entry.section} className="hit-field" title={t('{{doubleName}}: {{hit}} of {{total}} went in', { doubleName: doubleName(entry.section), hit: entry.hit, total: entry.total })}>
                                        <span className="hit-field-bar" style={{ background: PLAYER_COLORS[index], width: `${Math.min(100, entry.rate)}%` }} aria-hidden="true" />
                                        <span className="hit-field-name">{doubleName(entry.section)}</span>
                                        <span className="hit-field-share">{Math.round(entry.rate)} % <span className="text-faint fw-normal">· {entry.hit}/{entry.total}{entry.total < MIN_ATTEMPTS && <> · {t('few darts')}</>}</span></span>
                                    </li>
                                ))}
                            </ol>
                        }
                    </div>
                );
            })}
        </div>}
    </ChartCard>
);

export default DoublesChart;
