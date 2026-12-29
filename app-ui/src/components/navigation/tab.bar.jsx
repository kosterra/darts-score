import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Sidebar } from 'primereact/sidebar';
import { FaBars, FaHouse, FaPeopleGroup, FaRobot } from 'react-icons/fa6';
import { GiDart } from 'react-icons/gi';

import { useAuth } from '../../utils/auth.context';
import StatsService from '../../services/stats.service';
import { RULES_ICONS } from '../rules/rules.icons';
import { trainingTitle } from '../admin/kind.titles';
import { playMenu, useUnreadNotifications } from './navigation.items';
import { t } from '../../utils/i18n';

// the pages each tab stands for, to light it up
const PLAY = /^\/(x01|cricket|elimination|clock|play|tournaments|leagues)(\/|$)/;
const TRAIN = /^\/training(\/|$)/;
const CLUB = /^\/(club|calendar)(\/|$)/;

const countText = (count) => (count > 99 ? '99+' : count);

// the two trainings one trains most lately (the favourites of the dashboard), besides the bot and
// Around the Clock that are listed anyway: each kind once, to its page
const POPULAR = 2;
const popularTrainings = (favourites) => [...new Set((favourites ?? [])
    .filter(favourite => favourite.type === 'training' && RULES_ICONS[favourite.kind])
    .map(favourite => favourite.kind))]
    .slice(0, POPULAR)
    .map(kind => ({ label: trainingTitle(kind), icon: RULES_ICONS[kind], to: `/training/${kind}` }));

// the choices behind Play and Train, in groups, as rows to tap
const Sheet = ({ title, groups, onClose }) => (
    <div className="tab-sheet">
        <p className="tab-sheet-title">{title}</p>
        {groups.filter(group => group.items.length).map(group => (
            <div key={group.title ?? 'main'} className="tab-sheet-group">
                {group.title && <p className="game-setup-section-title tab-sheet-group-title">{group.title}</p>}
                <ul className="list-unstyled m-0 tab-sheet-list">
                    {group.items.map(item => (
                        <li key={item.to}>
                            <NavLink to={item.to} end={item.end} className="tab-sheet-item" onClick={onClose}>
                                <item.icon aria-hidden="true" />
                                <span>{item.label}</span>
                            </NavLink>
                        </li>
                    ))}
                </ul>
            </div>
        ))}
    </div>
);

/**
 * The tab bar of a phone: Home, Play, Train, the club and More (the whole
 * menu in the drawer). Play and Train open a sheet from below with their
 * choices. It steps aside while a game or a training is played
 * (html.is-playing, see utils/use.playing.js).
 */
const TabBar = ({ onMore }) => {
    const { activeClub } = useAuth();
    const { pathname } = useLocation();
    const unread = useUnreadNotifications();
    const [sheet, setSheet] = useState(null);
    // loaded the first time Train opens
    const [popular, setPopular] = useState(null);
    const openSheet = (next) => {
        setSheet(next);
        if (next === 'train' && popular === null) StatsService.loadFavourites().then(list => setPopular(popularTrainings(list))).catch(() => setPopular([]));
    };
    const play = playMenu(activeClub);
    const close = () => setSheet(null);

    const tab = (key, label, Icon, active, extra = {}) => ({ key, label, Icon, active, ...extra });
    const tabs = [
        tab('home', t('Home'), FaHouse, pathname === '/', { to: '/', tour: 'dashboard' }),
        ...(activeClub ? [
            tab('play', t('Play'), GiDart, PLAY.test(pathname), { sheet: 'play', tour: 'play' }),
            tab('train', t('Train'), FaRobot, TRAIN.test(pathname), { sheet: 'train' }),
            tab('club', t('Club'), FaPeopleGroup, CLUB.test(pathname), { to: '/club', tour: 'my-club' }),
        ] : []),
        tab('more', t('More'), FaBars, false, { more: true, badge: unread, tour: 'menu' }),
    ];

    const content = (item) => (
        <>
            <span className="tab-bar-icon">
                <item.Icon aria-hidden="true" />
                {item.badge > 0 && <span className="nav-badge tab-bar-badge" aria-label={t('{{unread}} unread notifications', { unread: item.badge })}>{countText(item.badge)}</span>}
            </span>
            <span className="tab-bar-label">{item.label}</span>
        </>
    );

    return (
        <>
            <nav className="app-navigation-bar tab-bar d-md-none" aria-label={t('Main')}>
                {tabs.map(item => item.to
                    ? <NavLink key={item.key} to={item.to} end data-tour={item.tour} className={`tab-bar-item ${item.active ? 'is-active' : ''}`} aria-current={item.active ? 'page' : undefined}>{content(item)}</NavLink>
                    : (
                        <button
                            key={item.key}
                            type="button"
                            className={`tab-bar-item ${item.active || sheet === item.sheet ? 'is-active' : ''}`}
                            data-tour={item.tour}
                            aria-haspopup={item.more ? 'dialog' : 'menu'}
                            aria-expanded={item.sheet ? sheet === item.sheet : undefined}
                            onClick={() => (item.more ? onMore() : openSheet(sheet === item.sheet ? null : item.sheet))}
                        >
                            {content(item)}
                        </button>
                    ))}
            </nav>
            <Sidebar
                visible={Boolean(sheet)}
                position="bottom"
                onHide={close}
                className="tab-sheet-drawer"
                content={() => (sheet === 'train'
                    // the bot and Around the Clock, one's own most trained, then all the others
                    ? <Sheet title={t('Train')} groups={[{ items: [...play.training.slice(0, -1), ...(popular ?? []), ...play.training.slice(-1)] }]} onClose={close} />
                    : <Sheet title={t('Play')} groups={[{ items: play.games }, { title: t('Competitions'), items: play.competitions }]} onClose={close} />)}
            />
        </>
    );
};

export default TabBar;
