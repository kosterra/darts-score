import { locale, t } from '../../utils/i18n';

/**
 * The widgets a dashboard can show. A club (its page My club) and each user
 * (their own Dashboard) store the ones they want, in display order, each with
 * a width; ids that no longer exist here are ignored. "personal" widgets are
 * only for one's own Dashboard.
 */

// the widths of a widget: S a third, M half, L two thirds, F the full width; all full width on a phone
export const WIDGET_SIZES = [
    { value: 'S', label: t('S'), title: t('A third'), cols: 'col-12 col-md-6 col-xl-4' },
    { value: 'M', label: t('M'), title: t('Half'), cols: 'col-12 col-lg-6' },
    { value: 'L', label: t('L'), title: t('Two thirds'), cols: 'col-12 col-xl-8' },
    { value: 'F', label: t('Full'), title: t('The full width'), cols: 'col-12' },
];
const colsOf = (size) => (WIDGET_SIZES.find(entry => entry.value === size) ?? WIDGET_SIZES[1]).cols;

// the columns (of 12) a width takes from each breakpoint on, as in WIDGET_SIZES; below md all 12
const SPANS = {
    S: { md: 6, lg: 6, xl: 4 },
    M: { md: 12, lg: 6, xl: 6 },
    L: { md: 12, lg: 12, xl: 8 },
    F: { md: 12, lg: 12, xl: 12 },
};
const BREAKPOINTS = ['md', 'lg', 'xl'];

/**
 * The columns of each widget with no hole at the end of a row: at each
 * breakpoint the widgets go into rows of 12 in their order, and the last one
 * of a row that is not full takes what is left (a third beside nothing grows
 * to the full width). The chosen widths stay as they are stored.
 */
export const fillSpans = (sizes) => {
    const spans = sizes.map(() => ({}));
    for (const breakpoint of BREAKPOINTS) {
        let used = 0;
        let last = -1;
        sizes.forEach((size, index) => {
            const span = (SPANS[size] ?? SPANS.M)[breakpoint];
            if (used + span > 12) {
                spans[last][breakpoint] += 12 - used;
                used = 0;
            }
            spans[index][breakpoint] = span;
            used += span;
            last = index;
        });
        if (last >= 0) spans[last][breakpoint] += 12 - used;
    }
    return spans;
};

// the same as Bootstrap's column classes: 'col-12' and a class only where the width changes from the breakpoint below
export const fillRows = (sizes) => {
    const spans = fillSpans(sizes);
    return spans.map(span => {
        let before = 12;
        const classes = ['col-12'];
        for (const breakpoint of BREAKPOINTS) {
            if (span[breakpoint] !== before) classes.push(`col-${breakpoint}-${span[breakpoint]}`);
            before = span[breakpoint];
        }
        return classes.join(' ');
    });
};

const integer = (value) => new Intl.NumberFormat(locale()).format(value);

export const DASHBOARD_WIDGETS = [
    { id: 'upNext', title: t('Up next'), description: t('What waits for you: tournaments to enter and your matches, games left running and trainings not finished, requests to answer'), kind: 'upNext', size: 'F', personal: true },
    { id: 'favourites', title: t('Your favourites'), description: t('The games and trainings you play most lately, to start again with one tap'), kind: 'favourites', size: 'L', personal: true },
    { id: 'training', title: t('Your training'), description: t('Average and checkout rate against the bot, compared with your games, and how regularly you train'), kind: 'training', size: 'M', personal: true },
    // the coach: what to work on, from one's own trainings (see components/coach)
    { id: 'coach', title: t('Your coach'), description: t('The one thing to work on now, from your trainings: a tip, an exercise and whether it gets better'), kind: 'coach', size: 'M', personal: true },
    // the user's own weekly goals, in all their clubs (see components/goals)
    { id: 'myGames', title: t('My recent games'), description: t('Your latest finished games in the club, with the way to their statistics'), kind: 'myGames', size: 'L', personal: true },
    { id: 'myTrainings', title: t('My recent trainings'), description: t('Your latest trainings in the club with the result, your places on the club\'s podium and the darts'), kind: 'myTrainings', size: 'L', personal: true },
    { id: 'myHeadToHead', title: t('Your head to head'), description: t('Whom you played most and least in the club, your best record and your toughest opponent'), kind: 'myHeadToHead', size: 'M', personal: true },
    { id: 'myRating', title: t('Your club rating'), description: t('Your club rating over time, with whom you won and lost points lately'), kind: 'myRating', size: 'M', personal: true },
    { id: 'myForm', title: t('Your form'), description: t('Your last X01 games against the ones before: average, checkouts and more, what got better'), kind: 'myForm', size: 'M', personal: true },
    { id: 'myX01', title: t('Your X01 figures'), description: t('Your win rate, average and checkout rate, with your 180s, highest checkout and best leg'), kind: 'myX01', size: 'M', personal: true },
    { id: 'myBadges', title: t('Your badges'), description: t('How many you have collected, the latest ones and the ones you are closest to'), kind: 'myBadges', size: 'M', personal: true },
    { id: 'myAverage', title: t('Your average over time'), description: t('Your X01 average game by game or by period, against the levels'), kind: 'myAverage', size: 'L', personal: true },
    { id: 'myDoubles', title: t('Your favourite doubles'), description: t('The doubles you go for most and how often you hit them'), kind: 'myDoubles', size: 'M', personal: true },
    { id: 'practiceGoals', title: t('Your goals this week'), description: t('Your goals for the week: trainings, scores and games, in all your clubs'), kind: 'practiceGoals', size: 'S', personal: true },
    { id: 'me', title: t('You'), description: t('Each player\'s own level, X01 average and form, with the way to their statistics'), kind: 'me', size: 'S' },
    { id: 'totals', title: t('Club in numbers'), description: t('Key figures: games, averages, checkouts and club bests'), kind: 'totals', size: 'F' },
    { id: 'activityCalendar', title: t('Activity'), description: t('A calendar of the last six months, greener the more games'), kind: 'activityCalendar', size: 'L' },
    { id: 'whenWePlay', title: t('When we play'), description: t('Games by day of the week and time of day'), kind: 'whenWePlay', size: 'S' },
    { id: 'records', title: t('Club records'), description: t('Best leg, highest checkout, most 180s and best average, with who set them'), kind: 'records', size: 'M' },
    { id: 'clubGoals', title: t('Club badges and goals'), description: t('The goals of the club admins with how far the club is, or the club badges it is closest to'), kind: 'clubGoals', size: 'S' },
    { id: 'hallOfShame', title: t('Hall of Shame'), description: t('Who holds Bed and Breakfast, Madhouse and the other badges nobody wants'), kind: 'hallOfShame', size: 'M' },
    { id: 'headToHead', title: t('Head to head'), description: t('Who beats whom among the players who play most'), kind: 'headToHead', size: 'M' },
    { id: 'gamesPerMonth', title: t('Games per month'), description: t('Finished games of the last year by game type'), kind: 'gamesPerMonth', size: 'M' },
    { id: 'clubForm', title: t('Club form'), description: t('The club\'s X01 average per month'), kind: 'clubForm', size: 'M' },
    { id: 'runningGames', title: t('Running games'), description: t('Games in progress, ready to continue'), kind: 'runningGames', size: 'S' },
    { id: 'recentTrainings', title: t('Recent trainings'), description: t('The latest trainings in the club: who trained what, with the result'), kind: 'recentTrainings', size: 'M' },
    { id: 'trainingRecords', title: t('Training records'), description: t('The club\'s record of every training, with who holds it'), kind: 'trainingRecords', size: 'M' },
    { id: 'timeline', title: t('Recent games'), description: t('Timeline of the latest finished games'), kind: 'timeline', size: 'L' },
    { id: 'leaderMostWins', title: t('Most wins'), description: t('Wins over all game types'), kind: 'leaderboard', board: 'mostWins', unit: 'wins', format: integer, size: 'S' },
    { id: 'leaderWinRate', title: t('Best win rate'), description: t('Share of games won, from 5 games on'), kind: 'leaderboard', board: 'winRate', unit: '%', format: (value) => value.toFixed(1), size: 'S' },
    { id: 'leaderX01Average', title: t('Highest X01 average'), description: t('Three-dart average over all X01 games'), kind: 'leaderboard', board: 'x01Average', unit: 'avg', format: (value) => value.toFixed(2), size: 'S' },
    { id: 'leader180s', title: t('Most 180s'), description: t('Maximum scores thrown in X01'), kind: 'leaderboard', board: 'most180s', unit: '× 180', format: integer, size: 'S' },
    { id: 'leaderHighestCheckout', title: t('Highest checkout'), description: t('Best finishing score in X01'), kind: 'leaderboard', board: 'highestCheckout', unit: 'points', format: integer, size: 'S' },
    { id: 'leaderMostGames', title: t('Most games played'), description: t('Finished games over all game types'), kind: 'leaderboard', board: 'mostGames', unit: 'games', format: integer, size: 'S' },
    { id: 'leaderWinsX01', title: t('Most X01 wins'), description: t('Wins in X01 games'), kind: 'leaderboard', board: 'winsX01', unit: 'wins', format: integer, size: 'S' },
    { id: 'leaderWinsCricket', title: t('Most Cricket wins'), description: t('Wins in Cricket games'), kind: 'leaderboard', board: 'winsCricket', unit: 'wins', format: integer, size: 'S' },
    { id: 'leaderWinsElimination', title: t('Most Elimination wins'), description: t('Wins in Elimination games'), kind: 'leaderboard', board: 'winsElimination', unit: 'wins', format: integer, size: 'S' },
    { id: 'leaderWinsClock', title: t('Most Around the Clock wins'), description: t('Wins in Around the Clock games'), kind: 'leaderboard', board: 'winsClock', unit: 'wins', format: integer, size: 'S' },
    { id: 'leaderMostDarts', title: t('Most darts thrown'), description: t('Darts thrown over all game types'), kind: 'leaderboard', board: 'mostDarts', unit: 'darts', format: integer, size: 'S' },
    // the club rating (see app-api utils/compare.js): members whose rating settled, playing within a year
    { id: 'leaderRating', title: t('Strongest'), description: t('The club rating: wins weighed by whom they beat, from 5 games on'), kind: 'leaderboard', board: 'rating', unit: 'points', format: integer, size: 'S' },
];

/**
 * The sections of a dashboard: a heading stored in the layout as an item of
 * its own ({ id: 'section…', size: 'F', title }), over the widgets that
 * follow it up to the next one. The title is what whoever arranged it typed,
 * shown as typed; these named ones (My club's default, and the sections made
 * before titles could be typed) show their name in each language until it is
 * changed, and are offered as names for a new one.
 */
export const DASHBOARD_SECTIONS = [
    { id: 'sectionNow', title: t('Now') },
    { id: 'sectionClub', title: t('Club') },
    { id: 'sectionGames', title: t('Games') },
    { id: 'sectionTraining', title: t('Training') },
    { id: 'sectionStatistics', title: t('Statistics') },
    { id: 'sectionLeaderboards', title: t('Leaderboards') },
    { id: 'sectionCompetitions', title: t('Competitions') },
].map(section => ({ ...section, kind: 'section', section: true, size: 'F' }));
const SECTION_ID = /^section[A-Za-z0-9]{1,33}$/;
export const isSection = (item) => typeof item?.id === 'string' && SECTION_ID.test(item.id);
export const SECTION_TITLE_MAX = 40;
// a section's title as stored: one line, at most SECTION_TITLE_MAX characters ('' for none)
// eslint-disable-next-line no-control-regex
export const cleanSectionTitle = (value) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SECTION_TITLE_MAX) : '');
// a new section: an id of its own (several on a dashboard), its title typed after
export const newSection = (title = '') => ({ id: `section${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, size: 'F', title: cleanSectionTitle(title) });
// a section as a widget: its typed title, else its name, else "Section"
const sectionOf = (item) => {
    const named = DASHBOARD_SECTIONS.find(section => section.id === item.id);
    const typed = cleanSectionTitle(item.title);
    return { id: item.id, kind: 'section', section: true, size: 'F', typed, title: typed || named?.title || t('Section') };
};

/**
 * What a widget shows, always of the club chosen at the top: 'you' only the
 * user's own games, trainings and requests there, 'club' the whole club.
 * No widget looks at several clubs at once.
 */
const OWN = new Set(['upNext', 'favourites', 'training', 'coach', 'myGames', 'myTrainings', 'myHeadToHead', 'myRating', 'myForm', 'myX01', 'myBadges', 'myAverage', 'myDoubles', 'practiceGoals', 'me']);
export const scopeOf = (widget) => (OWN.has(widget.id) ? 'you' : 'club');
export const SCOPES = {
    you: { label: t('Yours'), hint: t('Only your own games, trainings and requests in this club') },
    club: { label: t('Club'), hint: t('The whole club: all its members and games') },
};

// the widgets a club can show on My club (the personal ones only on one's own Dashboard)
export const CLUB_WIDGETS = DASHBOARD_WIDGETS.filter(widget => !widget.personal);

const widgetOf = (id) => DASHBOARD_WIDGETS.find(widget => widget.id === id) ?? (isSection({ id }) ? sectionOf({ id }) : undefined);
// My club until its admins arrange it: in sections, each in rows that fill on a desktop
export const DEFAULT_LAYOUT = [
    { id: 'sectionClub', size: 'F' },
    { id: 'totals', size: 'F' },
    { id: 'me', size: 'S' },
    { id: 'clubGoals', size: 'S' },
    { id: 'whenWePlay', size: 'S' },
    { id: 'sectionGames', size: 'F' },
    { id: 'timeline', size: 'L' },
    { id: 'runningGames', size: 'S' },
    { id: 'hallOfShame', size: 'F' },
    { id: 'sectionTraining', size: 'F' },
    { id: 'recentTrainings', size: 'F' },
    { id: 'sectionStatistics', size: 'F' },
    { id: 'activityCalendar', size: 'F' },
    { id: 'records', size: 'M' },
    { id: 'headToHead', size: 'M' },
    { id: 'sectionLeaderboards', size: 'F' },
    { id: 'leaderMostWins', size: 'S' },
    { id: 'leaderX01Average', size: 'S' },
    { id: 'leader180s', size: 'S' },
];
// the widgets of the default, without its sections
export const DEFAULT_WIDGET_IDS = DEFAULT_LAYOUT.map(item => item.id).filter(id => !isSection({ id }));
// one's own Dashboard until arranged: on a desktop a wide column of what to do (what waits, the favourites,
// the recent games), each beside a third of what to read (oneself, the goals of the week, the coach);
// the club's goals at the end. On a phone in this order, one under the other.
export const PERSONAL_DEFAULT_LAYOUT = [
    { id: 'upNext', size: 'L' },
    { id: 'me', size: 'S' },
    { id: 'favourites', size: 'L' },
    { id: 'practiceGoals', size: 'S' },
    { id: 'myGames', size: 'L' },
    { id: 'coach', size: 'S' },
    { id: 'myTrainings', size: 'L' },
    { id: 'clubGoals', size: 'S' },
];

/**
 * A layout as stored: [{ id, size }], or the plain widget ids clubs stored
 * before (each with its own width). Empty: the default set (fallback).
 */
export const toLayout = (stored, fallback = DEFAULT_LAYOUT) => {
    const items = (stored ?? []).map(item => typeof item === 'string' ? { id: item, size: widgetOf(item)?.size } : item);
    return items.length ? items : fallback;
};

/**
 * The widgets of a layout, in its order, each with its width and its columns:
 * [{ ...widget, size, cols }]. Widgets that no longer exist are left out, and
 * the Hall of Shame for clubs that switched it off, and those in `without`
 * (the user's own ones for someone who does not play in the club: they show
 * nothing). The columns fill each row (fillRows); while arranging (fill
 * false) each widget keeps exactly the width chosen.
 */
export const resolveLayout = (stored, { shameBadges = true, fallback = DEFAULT_LAYOUT, without = [], fill = true } = {}) => {
    const widgets = toLayout(stored, fallback)
        .map(item => {
            const widget = isSection(item) ? sectionOf(item) : widgetOf(item.id);
            if (!widget) return null;
            const size = widget.section ? 'F' : WIDGET_SIZES.some(entry => entry.value === item.size) ? item.size : widget.size;
            return { ...widget, size, cols: colsOf(size) };
        })
        .filter(Boolean)
        .filter(widget => shameBadges || widget.kind !== 'hallOfShame')
        .filter(widget => !without.includes(widget.id));
    if (!fill) return widgets;
    const sizes = widgets.map(widget => widget.size);
    const cols = fillRows(sizes);
    return widgets.map((widget, index) => ({ ...widget, cols: cols[index] }));
};

/**
 * The widgets of a resolved layout in their sections, for the page:
 * [{ section (null before the first heading), widgets }]; a section without
 * widgets (all left out or empty) is not shown.
 */
export const inSections = (widgets) => {
    const groups = [];
    for (const widget of widgets) {
        if (widget.section) groups.push({ section: widget, widgets: [] });
        else {
            if (!groups.length) groups.push({ section: null, widgets: [] });
            groups.at(-1).widgets.push(widget);
        }
    }
    return groups.filter(group => group.widgets.length);
};

// the arrangement of the club's page as its admins made it (undefined: the default set)
export const clubLayout = (club) => (club?.dashboardLayout?.length ? club.dashboardLayout : club?.dashboardWidgets);
