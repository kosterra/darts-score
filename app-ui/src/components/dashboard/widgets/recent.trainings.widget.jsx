import { Panel } from 'primereact/panel';

import GameTypeIcon from '../../elements/game.type.icon';
import { trainingIcon, trainingTitle } from '../../admin/kind.titles';
import { trainingOf } from '../../../rules/trainings';
import { formatTrainingTime } from '../../../utils/training.time';
import { relativeTime } from '../../../utils/relative.time';
import { t, tn } from '../../../utils/i18n';

// the result of a training as words: the time or darts of Around the Clock, the average against the bot, the score of the others
const trainingResultText = (entry) => {
    if (entry.kind === 'atc') return entry.timeMs != null ? formatTrainingTime(entry.timeMs) : entry.darts != null ? tn(entry.darts, '{{count}} dart', '{{count}} darts') : null;
    if (entry.kind === 'x01') return [entry.won ? t('won') : t('lost'), entry.average != null && `${entry.average.toFixed(1)} ${t('avg')}`].filter(Boolean).join(' · ');
    const definition = trainingOf(entry.kind);
    return definition && entry.score != null ? definition.format(entry.score) : null;
};

/**
 * The club's latest trainings: who trained what, the result and when (those
 * of players who keep their trainings to themselves left out by the API).
 */
const RecentTrainingsWidget = ({ widget, trainings = [], players }) => {
    const nameOf = (id) => players?.get(id)?.nickname ?? t('Unknown');
    return (
        <Panel header={widget.title} className="h-100">
            {trainings.length === 0
                ? <p className="text-subtle fs-7 m-0">{t('No trainings yet.')}</p>
                : (
                    <ul className="list-unstyled m-0 favourite-list">
                        {trainings.map(entry => (
                            <li key={`${entry.kind}-${entry.id}`} className="favourite">
                                <GameTypeIcon type={trainingIcon(entry.kind)} />
                                <span className="d-flex flex-column min-w-0 flex-grow-1">
                                    <span className="text-default fw-semibold text-truncate">{nameOf(entry.player)}{' '}<span className="text-subtle fw-normal">{trainingTitle(entry.kind)}</span></span>
                                    <span className="text-faint fs-8">{[trainingResultText(entry), relativeTime(entry.playedAt)].filter(Boolean).join(' · ')}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
        </Panel>
    );
};

export default RecentTrainingsWidget;
