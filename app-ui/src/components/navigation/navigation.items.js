import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MdSportsCricket } from "react-icons/md";
import { FaBullseye, FaRobot, FaSitemap, FaListOl, FaTableCellsLarge } from "react-icons/fa6";
import { BiTargetLock } from "react-icons/bi";
import { PiClockClockwiseBold } from "react-icons/pi";

import { isEnabled } from '../../rules/club.rules';
import NotificationService, { NOTIFICATIONS_CHANGED } from '../../services/notification.service';
import StatsService from '../../services/stats.service';
import { RULES_ICONS } from '../rules/rules.icons';
import { trainingTitle } from '../admin/kind.titles';
import { t } from '../../utils/i18n';

/**
 * What can be played in the club, for the menu and the tab bar of a phone: its games (only those
 * the club plays), the trainings and the competitions.
 */
export const playMenu = (activeClub) => ({
    games: [
        { game: 'x01', label: t('X01'), icon: FaBullseye, to: '/x01', end: true },
        { game: 'cricket', label: t('Cricket'), icon: MdSportsCricket, to: '/cricket', end: true },
        { game: 'elimination', label: t('Elimination'), icon: BiTargetLock, to: '/elimination', end: true },
        { game: 'clock', label: t('Around the Clock'), icon: PiClockClockwiseBold, to: '/clock', end: true },
    ].filter(item => isEnabled(item.game, activeClub?.gameRules))
        .concat([{ label: t('All games'), icon: FaTableCellsLarge, to: '/play' }]),
    training: [
        { label: t('X01 against the bot'), icon: FaRobot, to: '/training/x01' },
        { label: t('All trainings'), icon: FaTableCellsLarge, to: '/training/more' },
    ],
    competitions: [
        { label: t('Tournaments'), icon: FaSitemap, to: '/tournaments' },
        { label: t('Leagues'), icon: FaListOl, to: '/leagues' },
    ],
});

// the two trainings one trains most lately (the favourites of the dashboard), besides the bot
// that is listed anyway (Around the Clock is under All trainings): each kind once, to its page
const POPULAR = 2;
export const popularTrainings = (favourites) => [...new Set((favourites ?? [])
    .filter(favourite => favourite.type === 'training' && RULES_ICONS[favourite.kind])
    .map(favourite => favourite.kind))]
    .slice(0, POPULAR)
    .map(kind => ({ label: trainingTitle(kind), icon: RULES_ICONS[kind], to: `/training/${kind}` }));

// loaded once a few minutes for the menu and the tab bar, per club
const KEEP_MS = 5 * 60 * 1000;
const popularCache = new Map();

/**
 * The user's favourites in the club (StatsService.loadFavourites: what they
 * play and train most lately, with the settings), [] while loading; loaded
 * once for the menu, the tab bar and All trainings.
 */
export const useFavourites = (clubId) => {
    const [list, setList] = useState([]);
    useEffect(() => {
        if (!clubId) return undefined;
        let known = popularCache.get(clubId);
        if (!known || Date.now() - known.at > KEEP_MS) {
            known = { at: Date.now(), promise: StatsService.loadFavourites().catch(() => []) };
            popularCache.set(clubId, known);
        }
        let cancelled = false;
        known.promise.then(loaded => { if (!cancelled) setList(loaded ?? []); });
        return () => { cancelled = true; };
    }, [clubId]);
    return list;
};

/**
 * The user's two most trained trainings in the club as menu items ([] while
 * loading or without any), for the menu and the Train sheet of the tab bar.
 */
export const usePopularTrainings = (clubId) => {
    const favourites = useFavourites(clubId);
    return useMemo(() => popularTrainings(favourites), [favourites]);
};

/**
 * How many notifications the user has not read, for the bell. Follows page
 * changes, the notifications page and a minute's timer.
 */
export const useUnreadNotifications = () => {
    const { pathname } = useLocation();
    const [unread, setUnread] = useState(0);

    useEffect(() => {
        const load = () => NotificationService.loadUnread().then(result => setUnread(result.unread ?? 0)).catch(() => {});
        load();
        const timer = setInterval(load, 60 * 1000);
        window.addEventListener(NOTIFICATIONS_CHANGED, load);
        return () => {
            clearInterval(timer);
            window.removeEventListener(NOTIFICATIONS_CHANGED, load);
        };
    }, [pathname]);

    return unread;
};
