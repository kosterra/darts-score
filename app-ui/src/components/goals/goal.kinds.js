import { addDays, weekdayOf } from '../../rules/calendar';
import { locale, t } from '../../utils/i18n';
import { boardOf, goalRange, trainingOf } from '../../rules/trainings';

/**
 * What a weekly goal can count, as the API knows it (utils/practice.goals.js
 * GOAL_KINDS): the label, the number it starts with, its largest and whether
 * it is about a training (needed, or only if chosen).
 */
export const GOAL_KINDS = [
    { value: 'trainings', label: t('Trainings'), target: 3, max: 50, training: 'optional' },
    { value: 'trainingScore', label: t('Best score in a training'), target: 100, max: 10000, training: 'required' },
    { value: 'x01Average', label: t('X01 average in a game'), target: 50, max: 180 },
    { value: 'games', label: t('Games'), target: 5, max: 100 },
    { value: 'num180s', label: t('180s'), target: 1, max: 100 },
    { value: 'playDays', label: t('Days played'), target: 3, max: 7 },
];
export const kindOf = (value) => GOAL_KINDS.find(kind => kind.value === value) ?? GOAL_KINDS[0];

// the trainings with a score (the number to start from and the range of each: goalRange)
export const SCORE_TRAININGS = [
    { value: 'bobs27', label: t('Bob\'s 27') },
    { value: 'checkout121', label: t('121 Checkout') },
    { value: 'randomcheckouts', label: t('Random checkouts') },
    { value: 'scoring', label: t('Scoring') },
    { value: 'doublesaround', label: t('Doubles around the board') },
    { value: 'catch40', label: t('Catch 40') },
    { value: 'singles', label: t('Singles practice') },
    { value: 'trebles', label: t('Treble practice') },
    { value: 'bulls', label: t('Bull practice') },
    { value: 'ladder', label: t('Checkout ladder') },
    { value: 'shortleg', label: t('Shortest leg') },
];
// the trainings to count: all of them ('all' here, none kept), or one
export const ALL_TRAININGS = 'all';
export const COUNT_TRAININGS = [
    { value: ALL_TRAININGS, label: t('All trainings') },
    { value: 'atc', label: t('Around the Clock') },
    { value: 'bot', label: t('X01 against the bot') },
    ...SCORE_TRAININGS.map(({ value, label }) => ({ value, label })),
];

// the settings a goal on a score counts with (those that split the training's scoreboard), the defaults
// where it has none yet; null for other goals
export const goalSettings = (kind, training, settings = {}) => (kind === 'trainingScore' && trainingOf(training) ? boardOf(trainingOf(training), settings ?? {}) : null);

// the numbers a goal can ask for: { min, max, start } (a score: what the training on its board allows)
export const targetRange = (goal) => (goal.kind === 'trainingScore' && trainingOf(goal.training)
    ? goalRange(trainingOf(goal.training), goal.settings ?? {})
    : { min: 1, max: kindOf(goal.kind).max, start: kindOf(goal.kind).target });

// a number brought into a goal's range (121 Checkout: 100 is 121, as no result lies between)
export const fitTarget = (goal) => {
    const { min, max } = targetRange(goal);
    return Number.isInteger(goal.target) ? Math.min(max, Math.max(min, goal.target)) : goal.target;
};

// a goal as the editor holds it (a score kept from before within what the training allows)
export const draftOf = (goal) => {
    const draft = { id: goal.id ?? null, kind: goal.kind, target: goal.target, training: goal.training ?? null, withBot: Boolean(goal.withBot), settings: goalSettings(goal.kind, goal.training, goal.settings) };
    return { ...draft, target: draft.kind === 'trainingScore' ? fitTarget(draft) : draft.target };
};

// a new goal of a kind, with the number it starts with
export const newGoal = (kind = 'trainings', training = null) => {
    const definition = kindOf(kind);
    const chosen = definition.training === 'required' ? training ?? SCORE_TRAININGS[0].value : definition.training ? training : null;
    const goal = { id: null, kind, target: definition.target, training: chosen, withBot: false, settings: goalSettings(kind, chosen) };
    return { ...goal, target: targetRange(goal).start };
};

// whether a goal's number is within its range
export const targetValid = (goal) => {
    const { min, max } = targetRange(goal);
    return Number.isInteger(goal.target) && goal.target >= min && goal.target <= max;
};

// whether the editor's goals can be saved: each a number within its range, with its training
export const goalsValid = (goals) => goals.every(goal => targetValid(goal) && (kindOf(goal.kind).training !== 'required' || Boolean(goal.training)));

const formatNumber = (value) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 }).format(value);
// how far a goal is, as a figure: "2 / 3", "87 / 100", "– / 100" before the first training
export const figureOf = (goal) => `${goal.progress == null ? '–' : formatNumber(goal.progress)} / ${formatNumber(goal.target)}`;

/**
 * How long the week still runs, in words: a few days in, when it ends; then
 * the days left (today included); on Sunday, that it is the last day.
 */
export const weekLeftText = (week, now = new Date()) => {
    if (!week?.key) return '';
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const sunday = addDays(week.key, 6);
    if (today >= sunday || weekdayOf(today) === 0) return t('Last day');
    let left = 1;
    while (addDays(today, left) <= sunday) left += 1;
    return left >= 5 ? t('Ends Sunday') : t('{{count}} days left', { count: left });
};
