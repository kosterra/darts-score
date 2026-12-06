import { useState } from 'react';
import { Link } from 'react-router-dom';

import { defaultYear, yearInDartsSeason } from '../../utils/year.in.darts';
import { t } from '../../utils/i18n';

// closed for a year on this device: the banner of the next year shows again
const closedKey = (kind) => `darts-score.yearBanner.${kind}.closed`;
const closedFor = (kind) => {
    try {
        return Number(localStorage.getItem(closedKey(kind))) || null;
    } catch {
        return null;
    }
};

/**
 * In December and early January, the look back at the year on top of a
 * dashboard: "player" (your year, and the club's) on yours, "club" on the
 * club's. Closed with the cross, it stays away until next year's.
 */
const YearBanner = ({ kind = 'player' }) => {
    const year = defaultYear();
    const [closed, setClosed] = useState(() => closedFor(kind) === year);
    if (closed || !yearInDartsSeason()) return null;

    const close = () => {
        try {
            localStorage.setItem(closedKey(kind), String(year));
        } catch {
            // without storage it is closed until the page is opened again
        }
        setClosed(true);
    };
    const club = kind === 'club';

    return (
        <section className="tournament-banner is-finished is-closable mb-4" aria-label={club ? t('The club\'s year') : t('Your year in darts')}>
            <i className="pi pi-star-fill tournament-banner-icon" aria-hidden="true" />
            <div className="d-flex flex-column min-w-0 flex-grow-1">
                <span className="tournament-banner-title">
                    {club ? t('The club\'s year {{year}} is here', { year }) : t('Your year in darts {{year}} is here', { year })}
                </span>
                <span className="text-subtle fs-7">
                    {club
                        ? t('The club\'s games, players and awards of the year, to look back at and share.')
                        : t('Your games, records, rival and badges of the year, to look back at and share.')}
                </span>
            </div>
            <span className="d-flex flex-wrap gap-2">
                <Link to={club ? '/club/year' : '/year'} className="p-button p-button-sm text-decoration-none">{t('Look back')}</Link>
                {!club && <Link to="/club/year" className="p-button p-button-sm p-button-secondary text-decoration-none">{t('The club\'s year')}</Link>}
            </span>
            <button type="button" className="tournament-banner-close" onClick={close} aria-label={t('Close')}>
                <i className="pi pi-times" aria-hidden="true" />
            </button>
        </section>
    );
};

export default YearBanner;
