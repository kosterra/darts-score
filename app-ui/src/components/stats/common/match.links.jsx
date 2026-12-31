import { Link } from 'react-router-dom';

import UpLink from '../../elements/up.link';
import { t } from '../../../utils/i18n';

/**
 * A game that is a match of a tournament or a league: up to its competition
 * (else the given way up), and after a tournament match on to its bracket
 * instead of a rematch. X01, Cricket, Elimination and Around the Clock.
 */
export const MatchUpLink = ({ game, to, label }) => {
    if (game?.tournament?.id) return <UpLink to={`/tournaments/${game.tournament.id}`} label={t('Tournament')} />;
    if (game?.league?.id) return <UpLink to={`/leagues/${game.league.id}`} label={t('League')} />;
    return <UpLink to={to} label={label} />;
};

export const ToTheBracket = ({ tournamentId }) => (
    <div className="d-flex justify-content-center">
        <Link to={`/tournaments/${tournamentId}`} className="p-button p-button-sm text-decoration-none"><i className="pi pi-sitemap me-2" />{t('To the bracket')}</Link>
    </div>
);
