import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MdSportsCricket } from "react-icons/md";
import { FaBullseye, FaRobot, FaSitemap, FaListOl } from "react-icons/fa6";
import { BiTargetLock } from "react-icons/bi";
import { PiClockCountdownBold, PiClockClockwiseBold } from "react-icons/pi";
import { GiDiceTarget, GiStairsGoal } from "react-icons/gi";

import { isEnabled, RULES_KINDS } from '../../rules/club.rules';
import NotificationService, { NOTIFICATIONS_CHANGED } from '../../services/notification.service';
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
        .concat(RULES_KINDS.some(kind => isEnabled(kind, activeClub?.gameRules)) ? [{ label: t('More games'), icon: GiDiceTarget, to: '/play' }] : []),
    training: [
        { label: t('X01 against the bot'), icon: FaRobot, to: '/training/x01' },
        { label: t('Around the Clock'), icon: PiClockCountdownBold, to: '/training/atc' },
        { label: t('More trainings'), icon: GiStairsGoal, to: '/training/more' },
    ],
    competitions: [
        { label: t('Tournaments'), icon: FaSitemap, to: '/tournaments' },
        { label: t('Leagues'), icon: FaListOl, to: '/leagues' },
    ],
});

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
