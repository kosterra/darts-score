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
 * The club's record of every training, as cards beside each other like the
 * Club records: the training (what it was played on under it), the record
 * and who holds it since when, a gold trophy beside the user's own (as beside a winner); the
 * training's own icon, as in Recent trainings. On the settings a training starts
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
                // cards side by side, as the Club records
                <div className="records-grid training-records">
                    {rows.map(row => (
                        <div key={row.kind} className={`record-card training-record ${row.mine ? 'is-mine' : ''}`}>
                            <Link to={`/training/${row.kind}`} className="training-record-icon flex-shrink-0" aria-label={trainingTitle(row.kind)}>
                                <GameTypeIcon type={trainingIcon(row.kind)} />
                            </Link>
                            <div className="d-flex flex-column min-w-0 flex-grow-1">
                                <Link to={`/training/${row.kind}`} className="training-record-title text-truncate">{trainingTitle(row.kind)}</Link>
                                {/* what it was played on, a line of its own (the same height without) */}
                                <span className="text-faint fs-9 text-truncate">{row.board || '\u00a0'}</span>
                                <span className="record-value">{row.value}</span>
                                {/* who holds it, the date it was set under the name */}
                                <span className="record-holder">
                                    <Avatar
                                        label={row.player?.profileImg ? undefined : resolvePlayerInitials(row.player?.firstname || row.player?.nickname || '?', row.player?.lastname ?? '')}
                                        image={resolvePlayerImg(row.player?.profileImg)}
                                        shape="circle"
                                        className="avatar-xs bg-surface-high flex-shrink-0"
                                    />
                                    <span className="d-flex flex-column min-w-0">
                                        <Link to={`/players/${row.player?.id}`} className="text-default fs-8 fw-semibold text-truncate">{row.mine ? <>{t('You')}<FaTrophy className="training-record-mine text-gold" title={t('Your record')} /></> : row.nickname || t('Unknown')}</Link>
                                        {row.at && <span className="text-faint fs-9 text-nowrap">{formatDate(row.at)}</span>}
                                    </span>
                                </span>
                            </div>
                        </div>
                    ))}
                </div>}
        </Panel>
    );
};

export default TrainingRecordsWidget;
