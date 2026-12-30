import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Avatar } from 'primereact/avatar';
import { FaStopwatch, FaCrosshairs, FaFire, FaChartLine } from 'react-icons/fa6';

import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { t } from '../../../utils/i18n';
import { formatDate } from '../../../utils/dates';

const RECORDS = [
    { key: 'bestLeg', label: t('Best 501 leg'), icon: FaStopwatch, format: (value) => t('{{value}} darts', { value: value }) },
    { key: 'highestCheckout', label: t('Highest checkout'), icon: FaCrosshairs, format: (value) => value },
    { key: 'most180sInGame', label: t('Most 180s in a game'), icon: FaFire, format: (value) => value },
    { key: 'bestGameAverage', label: t('Best game average'), icon: FaChartLine, format: (value) => value.toFixed(1) },
];

/**
 * The club's X01 records, each with who holds it and when it was set: only
 * those set already, or a line while there are none.
 */
const RecordsWidget = ({ widget, records, players }) => {
    const set = RECORDS.filter(({ key }) => records[key]);
    return (
        <Panel header={widget.title} className="h-100">
            {!set.length && <p className="text-faint fs-8 m-0">{t('No records yet: the first finished X01 game sets them.')}</p>}
            {set.length > 0 &&
            <div className="records-grid">
                {set.map(({ key, label, icon: Icon, format }) => {
                    const record = records[key];
                    const player = players.get(record.player);
                    return (
                        <div key={key} className="record-card">
                            <span className="record-icon" aria-hidden="true"><Icon /></span>
                            <div className="d-flex flex-column min-w-0 flex-grow-1">
                                <span className="text-faint fs-8">{label}</span>
                                <span className="record-value">{format(record.value)}</span>
                                {/* who set it, with the date on a line of its own under the name */}
                                <span className="record-holder">
                                    <Avatar
                                        label={resolvePlayerInitials(player?.firstname, player?.lastname)}
                                        image={resolvePlayerImg(player?.profileImg)}
                                        shape="circle"
                                        className="avatar-xs bg-surface-high flex-shrink-0"
                                    />
                                    <span className="d-flex flex-column min-w-0">
                                        <Link to={`/players/${record.player}`} className="text-default fs-8 fw-semibold text-truncate">{player?.nickname ?? t('Unknown')}</Link>
                                        <Link to={`/stats/games/x01/${record.gameId}`} className="text-faint fs-9 text-nowrap">{formatDate(record.date)}</Link>
                                    </span>
                                </span>
                            </div>
                        </div>
                    );
                })}
            </div>}
        </Panel>
    );
};

export default RecordsWidget;
