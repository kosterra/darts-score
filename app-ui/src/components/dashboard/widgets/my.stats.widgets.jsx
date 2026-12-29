import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';

import StatsService from '../../../services/stats.service';
import { Lines } from '../../elements/skeletons';
import HeadToHeadPanel from '../../stats/compare/head.to.head.panel';
import RatingTrendChart from '../../stats/charts/rating.trend.chart';
import FormBadge from '../../stats/players/form.badge';
import FormFigures from '../../stats/players/form.figures';
import { GAME_COLORS } from '../../../utils/palette';
import { useMe } from './use.me';
import { t } from '../../../utils/i18n';

// the way to the whole of it, in My statistics
const ToStatistics = ({ me }) => (
    <Link to={`/players/${me.id}`} className="d-inline-block fs-7 mt-3">
        {t('My statistics')} <i className="pi pi-arrow-right fs-8 ms-1" aria-hidden="true" />
    </Link>
);

/**
 * The user's head to head in the club, as in My statistics: the opponent
 * played most and least, the best record and the toughest.
 */
export const MyHeadToHeadWidget = ({ widget }) => {
    const me = useMe();
    if (!me) return null;
    return <HeadToHeadPanel player={me} title={widget.title} />;
};

/**
 * The user's club rating over time with the latest changes, as in My
 * statistics.
 */
export const MyRatingWidget = ({ widget }) => {
    const me = useMe();
    if (!me) return null;
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            <RatingTrendChart playerId={me.id} bare />
        </Panel>
    );
};

/**
 * The user's current X01 form, as in My statistics: the last games against
 * the ones before, with the figures that changed.
 */
export const MyFormWidget = ({ widget }) => {
    const me = useMe();
    const [form, setForm] = useState(undefined);
    useEffect(() => {
        if (!me?.id) return;
        StatsService.loadPlayersForm([me.id]).then(forms => setForm(forms?.[me.id] ?? null)).catch(() => setForm(null));
    }, [me?.id]);
    if (!me) return null;
    const recent = form?.figures?.recent;
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {form === undefined
                ? <Lines count={3} />
                : !recent?.games
                    ? <p className="text-subtle fs-7 m-0">{t('No X01 games in this club yet: your form shows here after your first ones.')}</p>
                    : (
                        <>
                            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                                <span className="text-subtle fs-7">
                                    {t('The last')}{' '}{recent.games}{' '}{t('X01 games in this club')}{form.figures.previous ? t(', against the {{games}} before', { games: form.figures.previous.games }) : ''}.
                                </span>
                                <FormBadge form={form} color={GAME_COLORS.x01} />
                            </div>
                            <FormFigures form={form} compact />
                            <ToStatistics me={me} />
                        </>
                    )}
        </Panel>
    );
};
