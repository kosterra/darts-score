import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Avatar } from 'primereact/avatar';
import { FaTrophy } from 'react-icons/fa6';

import GameTypeIcon from '../../elements/game.type.icon';
import { trainingIcon, trainingTitle } from '../../admin/kind.titles';
import { trainingRecordRows } from '../../rules/training.groups';
import StatsService from '../../../services/stats.service';
import { useMe } from './use.me';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { formatDate } from '../../../utils/dates';
import { t } from '../../../utils/i18n';

/**
 * The club's record of every training, as on the cards of All trainings:
 * the training (what it was played on under it), the record and who holds
 * it since when; the user's own in gold. On the settings a training starts
 * with (Around the Clock against the clock over all numbers), trainings
 * without a record left out. Every row opens its training.
 */
const TrainingRecordsWidget = ({ widget }) => {
    const me = useMe();
    const [records, setRecords] = useState(null);
    useEffect(() => {
        let alive = true;
        StatsService.loadTrainingRecords({ atc: 'All/Time' })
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
                <ul className="training-records list-unstyled m-0">
                    {rows.map(row => (
                        <li key={row.kind} className={`training-record ${row.mine ? 'is-mine' : ''}`}>
                            <Link to={`/training/${row.kind}`} className="training-record-training">
                                <GameTypeIcon type={trainingIcon(row.kind)} />
                                <span className="d-flex flex-column min-w-0">
                                    <span className="training-record-title text-truncate">{trainingTitle(row.kind)}</span>
                                    {row.board && <span className="text-faint fs-8 text-truncate">{row.board}</span>}
                                </span>
                            </Link>
                            <span className="training-record-value tabular-nums">
                                {row.mine && <FaTrophy aria-hidden="true" />}
                                {row.value}
                            </span>
                            {/* who holds it, the date it was set under the name */}
                            <span className="training-record-holder">
                                <Avatar
                                    label={row.player?.profileImg ? undefined : resolvePlayerInitials(row.player?.firstname || row.player?.nickname || '?', row.player?.lastname ?? '')}
                                    image={resolvePlayerImg(row.player?.profileImg)}
                                    shape="circle"
                                    className="avatar-xs bg-surface-high flex-shrink-0"
                                />
                                <span className="d-flex flex-column min-w-0">
                                    <Link to={`/players/${row.player?.id}`} className="text-default fs-8 fw-semibold text-truncate">{row.mine ? t('You') : row.nickname || t('Unknown')}</Link>
                                    {row.at && <span className="text-faint fs-9 text-nowrap">{formatDate(row.at)}</span>}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>}
        </Panel>
    );
};

export default TrainingRecordsWidget;
