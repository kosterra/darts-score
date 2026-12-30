import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import { Avatar } from 'primereact/avatar';
import { FaMedal } from 'react-icons/fa6';
import dayjs from 'dayjs';

import GameTypeIcon from '../../elements/game.type.icon';
import RulesAttemptDetails from '../../rules/rules.attempt.details';
import { TargetBars } from '../../training/atc.darts.result';
import { trainingIcon, trainingTitle } from '../../admin/kind.titles';
import { chosenLabels, trainingOf } from '../../../rules/trainings';
import { hardestTargets, targetLabel } from '../../../utils/atc.darts';
import { formatTrainingTime } from '../../../utils/training.time';
import { dayLabel } from './day.label';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { t, tn } from '../../../utils/i18n';

const MEDALS = ['gold', 'silver', 'bronze'];
const INITIAL_TRAININGS = 8;
const PLACES = [t('Best in the club'), t('2nd best in the club'), t('3rd best in the club')];

// the result of a training as words: the time or darts of Around the Clock, the average against the bot, the score of the others
const trainingResultText = (entry) => {
    if (entry.kind === 'atc') return entry.timeMs != null ? formatTrainingTime(entry.timeMs) : entry.darts != null ? tn(entry.darts, '{{count}} dart', '{{count}} darts') : null;
    if (entry.kind === 'x01') return [entry.won ? t('won') : t('lost'), entry.average != null && `${entry.average.toFixed(1)} ${t('avg')}`].filter(Boolean).join(' · ');
    const definition = trainingOf(entry.kind);
    return definition && entry.score != null ? definition.format(entry.score) : null;
};

// what was played beside the training's name: the mode of Around the Clock, the options of the others
const playedText = (entry) => {
    if (entry.kind === 'atc') return entry.mode ? t(entry.mode) : null;
    if (entry.kind === 'x01') return null;
    return chosenLabels(trainingOf(entry.kind), entry.settings).join(' · ') || null;
};

// a note beside the result: where a run of Bob's 27 went out
const noteOf = (entry) => (entry.kind === 'atc' || entry.kind === 'x01' ? null : trainingOf(entry.kind)?.entryNote?.(entry) ?? null);

// what opens under a training: the darts of the rules trainings, Around the Clock's darts per number
const opens = (entry) => (entry.kind === 'atc' ? entry.dartsPerTarget?.length > 0 : entry.kind !== 'x01' && trainingOf(entry.kind) && entry.darts?.length > 0);

const TrainingDetails = ({ entry }) => {
    if (entry.kind !== 'atc') return <RulesAttemptDetails definition={trainingOf(entry.kind)} entry={entry} />;
    const hardest = hardestTargets(entry.dartsPerTarget);
    return (
        <>
            <span className="text-faint fs-8">{hardest.length ? t('hardest {{join}}', { join: hardest.map(target => `${targetLabel(target.index, entry.mode)} (${target.darts})`).join(', ') }) : t('every number at the first try')}</span>
            <TargetBars perTarget={entry.dartsPerTarget} hardest={hardest} />
            <span className="d-block text-faint fs-8 mt-2">{t('One bar per number from 1 to 20 and the bull: the darts it took.')}</span>
        </>
    );
};

/**
 * The club's latest trainings as a timeline grouped by day, as Recent games:
 * the training over its player with the result and, among the club's best
 * three of the same board, its medal; its darts open under it (against the
 * bot: its statistics). The trainings of players who keep them to themselves
 * are left out by the API. withPlayer false: one player's own (no name).
 */
const RecentTrainingsWidget = ({ widget, trainings = [], players, withPlayer = true, empty = t('No trainings yet.') }) => {
    const navigate = useNavigate();
    const [openId, setOpenId] = useState(null);
    const [showAll, setShowAll] = useState(false);
    const nameOf = (id) => players?.get(id)?.nickname ?? t('Unknown');

    const visible = showAll ? trainings : trainings.slice(0, INITIAL_TRAININGS);
    // consecutive trainings of the same day share one heading
    const days = [];
    for (const entry of visible) {
        const label = dayLabel(entry.playedAt);
        if (days.at(-1)?.label !== label) days.push({ label, entries: [] });
        days.at(-1).entries.push(entry);
    }

    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {trainings.length === 0
                ? <p className="text-subtle fs-7 m-0">{empty}</p>
                : (
                    <div className="d-flex flex-column gap-3">
                        {days.map(day => (
                            <section key={day.label}>
                                <h3 className="fs-7 fw-semibold text-subtle text-uppercase mb-2" style={{ letterSpacing: '0.05em' }}>{day.label}</h3>
                                <ol className="timeline list-unstyled m-0">
                                    {day.entries.map(entry => {
                                        const key = `${entry.kind}-${entry.id}`;
                                        const open = openId === key;
                                        const played = playedText(entry);
                                        const name = nameOf(entry.player);
                                        const player = players?.get(entry.player);
                                        const note = noteOf(entry);
                                        return (
                                            <li key={key} className={`timeline-entry recent-training ${open ? 'is-open' : ''}`}>
                                                <span className="timeline-time text-faint fs-8">{dayjs(entry.playedAt).format('HH:mm')}</span>
                                                <GameTypeIcon type={trainingIcon(entry.kind)} />
                                                <div className="timeline-body">
                                                    <div className="d-flex flex-wrap align-items-baseline column-gap-2 mb-1">
                                                        <span className="fs-7 fw-semibold text-default">{trainingTitle(entry.kind)}</span>
                                                        {played && <span className="text-faint fs-8">{played}</span>}
                                                    </div>
                                                    <div className="recent-training-row fs-7">
                                                        {withPlayer &&
                                                            <span className="recent-training-name" title={name}>
                                                                <Avatar
                                                                    label={resolvePlayerInitials(player?.firstname, player?.lastname)}
                                                                    image={resolvePlayerImg(player?.profileImg)}
                                                                    shape="circle"
                                                                    className="avatar-xs bg-surface-high flex-shrink-0"
                                                                />
                                                                <span className="recent-training-nickname fw-semibold text-subtle">{name}</span>
                                                            </span>}
                                                        <span className="fw-semibold text-default tabular-nums text-nowrap">
                                                            {trainingResultText(entry) ?? '–'}
                                                            {note && <span className="fw-normal text-faint fs-8 ms-2">{note}</span>}
                                                        </span>
                                                        {entry.place &&
                                                            <span className="d-inline-flex align-items-center gap-1 text-faint fs-8 text-nowrap">
                                                                <span className={`badge-medal badge-medal-xs badge-${MEDALS[entry.place - 1]}`} aria-hidden="true"><FaMedal /></span>
                                                                {PLACES[entry.place - 1]}
                                                            </span>}
                                                    </div>
                                                </div>
                                                <div className="timeline-side">
                                                    <div className="row-actions">
                                                        {entry.kind === 'x01'
                                                            ? <Button type="button" icon="pi pi-chart-bar" severity="secondary" aria-label={t('The statistics of this training')} title={t('Statistics')} onClick={() => navigate(`/stats/training/x01/${entry.id}`)} />
                                                            : opens(entry) && <Button type="button" icon={`pi pi-chevron-${open ? 'up' : 'down'}`} severity="secondary" aria-expanded={open} aria-label={t('The darts of this training')} title={open ? t('Hide the darts') : t('Show the darts')} onClick={() => setOpenId(open ? null : key)} />}
                                                    </div>
                                                </div>
                                                {open && <div className="timeline-details trainings-details"><TrainingDetails entry={entry} /></div>}
                                            </li>
                                        );
                                    })}
                                </ol>
                            </section>
                        ))}
                        {trainings.length > INITIAL_TRAININGS &&
                            <div className="d-flex justify-content-center">
                                <Button
                                    label={showAll ? t('Show fewer') : t('Show all {{length}}', { length: trainings.length })}
                                    size="small"
                                    text
                                    onClick={() => setShowAll(!showAll)}
                                />
                            </div>}
                    </div>
                )}
        </Panel>
    );
};

export default RecentTrainingsWidget;
