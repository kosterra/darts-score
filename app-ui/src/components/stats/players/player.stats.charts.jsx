import AverageTrendChart from '../charts/average.trend.chart';
import HitsHeatmapChart from '../charts/hits.heatmap.chart';
import DoublesChart from '../charts/doubles.chart';
import { hasDoubles, hasHits } from '../charts/board.data';
import TrainingProgressChart from '../charts/training.progress.chart';
import AtcTargetsChart from '../charts/atc.targets.chart';
import RatingTrendChart from '../charts/rating.trend.chart';
import { ScoreRangesChart, ScoringFinishingChart, DartsPerLegChart, FormChart } from '../charts/simple.bar.charts';
import { t } from '../../../utils/i18n';

/**
 * All charts of one player's profile. A chart without anything to show yet
 * (no averages, no form, no darts on the board, no legs won) is not drawn: the
 * end says in one line which ones come with more games.
 */
const PlayerStatsCharts = ({ playerStats = {}, players = [] }) => {
    const { avg = {}, sectionHits = [], checkouts = {}, scoreRanges = [], trend = [], form = [], scoring, dartsPerLeg = [], training = {}, trainingDarts, rating } = playerStats;
    const hasTraining = Object.values(training).some(list => list.length > 0);

    // in the order of the page; wide ones take the whole row
    const charts = [
        { key: 'trend', title: t('Average over time'), wide: true, empty: trend.length === 0, chart: <AverageTrendChart data={trend} players={players} overall={avg.overallX01} /> },
        { key: 'form', title: t('Form'), empty: form.length === 0, chart: <FormChart data={form} /> },
        // the club rating, from the club's games whatever the filters (loaded by the chart itself)
        { key: 'rating', title: t('Rating over time'), empty: !(rating?.games > 0), chart: <div id="rating" className="h-100"><RatingTrendChart playerId={players[0]?.id} /></div> },
        { key: 'scoring', title: t('Scoring vs. finishing'), empty: !scoring?.opening && !scoring?.finishing, chart: <ScoringFinishingChart scoring={scoring ? [scoring] : []} players={players} /> },
        { key: 'hits', title: t('Where the darts land'), empty: !hasHits([sectionHits]), chart: <HitsHeatmapChart hitsByPlayer={[sectionHits]} players={players} /> },
        { key: 'doubles', title: t('Favourite doubles'), empty: !hasDoubles([checkouts.rates ?? []]), chart: <DoublesChart ratesByPlayer={[checkouts.rates ?? []]} players={players} /> },
        { key: 'ranges', title: t('Score per visit'), empty: !scoreRanges.some(entry => Number(entry.count) > 0), chart: <ScoreRangesChart data={scoreRanges} players={players} /> },
        { key: 'legs', title: t('Darts per leg'), empty: !dartsPerLeg.some(entry => entry.count), chart: <DartsPerLegChart data={dartsPerLeg} players={players} /> },
    ];
    const shown = charts.filter(entry => !entry.empty);
    const empty = charts.filter(entry => entry.empty);
    // an odd one out of the halves takes the whole row rather than leave half of it empty
    const halves = shown.filter(entry => !entry.wide);
    const lastHalf = halves.length % 2 === 1 ? halves.at(-1) : null;

    return (
        <div className="row g-4">
            {shown.map(entry => <div key={entry.key} className={entry.wide || entry === lastHalf ? 'col-12' : 'col-12 col-xl-6'}>{entry.chart}</div>)}
            {hasTraining && <div className="col-12"><TrainingProgressChart progress={training} /></div>}
            {trainingDarts?.trainings > 0 && <>
                <div className="col-12 col-xl-6">
                    <TrainingProgressChart
                        progress={trainingDarts.progress}
                        title={t('Around the Clock · fewest darts')}
                        description={t('Fewest darts per mode, and how it improved with every round. Lower is better; 21 is perfect.')}
                        format={(value) => `${value}`}
                    />
                </div>
                <div className="col-12 col-xl-6"><AtcTargetsChart perTarget={trainingDarts.perTarget} trainings={trainingDarts.trainings} /></div>
            </>}
            {/* the charts with nothing to show yet: named in one line, not a card each */}
            {empty.length > 0 &&
                <p className="col-12 text-faint fs-8 m-0">
                    {t('With more games: {{charts}}.', { charts: empty.map(entry => entry.title).join(', ') })}
                </p>}
        </div>
    );
};

export default PlayerStatsCharts;
