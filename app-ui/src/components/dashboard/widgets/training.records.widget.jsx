import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Avatar } from 'primereact/avatar';
import { FaMedal } from 'react-icons/fa6';

import GameTypeIcon from '../../elements/game.type.icon';
import { trainingIcon, trainingTitle } from '../../admin/kind.titles';
import { trainingRecordRows } from '../../rules/training.groups';
import StatsService from '../../../services/stats.service';
import { useMe } from './use.me';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { formatDate } from '../../../utils/dates';
import { t } from '../../../utils/i18n';

const MEDALS = ['gold', 'silver', 'bronze'];
const PLACES = [t('Best in the club'), t('2nd best in the club'), t('3rd best in the club')];

/**
 * The club's podium of every training, a card each: the training over the
 * card (what it is played on under it), then the best three players, each
 * with their best, in gold, silver and bronze; the record first, with the
 * date it was set. On the settings a training starts with (Around the Clock
 * against the clock over all numbers), trainings without a record left out.
 * The card's head opens its training.
 */
const TrainingRecordsWidget = ({ widget }) => {
    const me = useMe();
    const [records, setRecords] = useState(null);
    useEffect(() => {
        let alive = true;
        StatsService.loadTrainingRecords({ atc: 'All/Time', podium: true })
            .then(loaded => alive && setRecords(loaded))
            .catch(error => {
                console.error('Failed to load the training records', error);
                if (alive) setRecords({});
            });
        return () => { alive = false; };
    }, []);
    const rows = records ? trainingRecordRows(records, me?.id) : [];

    return (
        <Panel header={widget.title} className="h-100">
            {records && !rows.length && <p className="text-faint fs-8 m-0">{t('No training records yet: the first saved training sets one.')}</p>}
            {rows.length > 0 &&
                <div className="training-records">
                    {rows.map(row => (
                        <div key={row.kind} className="training-record">
                            {/* the training over the card's width: its icon beside its name, what it is played on under it */}
                            <Link to={`/training/${row.kind}`} className="training-record-head">
                                <GameTypeIcon type={trainingIcon(row.kind)} />
                                <span className="d-flex flex-column min-w-0">
                                    <span className="training-record-title text-truncate">{trainingTitle(row.kind)}</span>
                                    {row.board && <span className="text-faint fs-8 text-truncate">{row.board}</span>}
                                </span>
                            </Link>
                            {/* the best three players, each with their best: the record first, the date under its name */}
                            <ol className="training-record-podium list-unstyled m-0">
                                {row.podium.map((place, index) => (
                                    <li key={place.player?.id ?? index} className={`training-record-place ${index === 0 ? 'is-record' : ''}`}>
                                        <span className={`badge-medal badge-medal-xs badge-${MEDALS[index]}`} aria-label={PLACES[index]}><FaMedal /></span>
                                        <Avatar
                                            label={place.player?.profileImg ? undefined : resolvePlayerInitials(place.player?.firstname || place.player?.nickname || '?', place.player?.lastname ?? '')}
                                            image={resolvePlayerImg(place.player?.profileImg)}
                                            shape="circle"
                                            className="avatar-xs bg-surface-high flex-shrink-0"
                                        />
                                        <span className="d-flex flex-column min-w-0 flex-grow-1">
                                            <Link to={`/players/${place.player?.id}`} className="training-record-name text-truncate">{place.mine ? t('You') : place.nickname || t('Unknown')}</Link>
                                            {index === 0 && place.at && <span className="text-faint fs-9 text-truncate">{formatDate(place.at)}</span>}
                                        </span>
                                        <span className="training-record-value tabular-nums">{place.value}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    ))}
                </div>}
        </Panel>
    );
};

export default TrainingRecordsWidget;
