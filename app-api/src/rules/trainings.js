/**
 * The newer trainings, each as one definition of the rules engine (see
 * engine.js): Bob's 27, 121 Checkout, Random checkouts, Scoring, Doubles
 * around the board, Catch 40, Treble practice, Bull practice, Checkout ladder
 * and Shortest leg.
 */
import { afterDart, isCheckout, parseDart } from './darts.js';
import { replayTraining, settingsOf } from './engine.js';
import { DOUBLES_BANDS, SINGLES_BANDS, TREBLES_BANDS } from './levels.play.js';
import { t, tn } from '../utils/i18n.js';

export const DOUBLE_TARGETS = [...Array.from({ length: 20 }, (_, index) => index + 1), 25];
// the last double is the bullseye (50): the outer bull is a miss (short "Bull" on the narrow cells)
const doubleName = (number) => (number === 25 ? t('Bullseye') : `D${number}`);
const doubleValue = (number) => number * 2;
// Singles practice at Random: a single from 1 to 20 for every visit, never the same twice in a row
const randomSingles = (darts) => {
    const numbers = [];
    for (let visit = 0; visit < Math.ceil(darts / 3); visit += 1) {
        let number;
        do number = 1 + Math.floor(Math.random() * 20); while (number === numbers.at(-1));
        numbers.push(number);
    }
    return numbers;
};

/**
 * The number to throw at with the dart at index (from 0) in Singles or Treble
 * practice: the one chosen, or at Random the one drawn for its visit.
 */
export const numberAt = (settings, index = 0) => {
    if (settings?.number !== 'random') return settings?.number ?? 20;
    const targets = settings.targets ?? [];
    return targets[Math.min(Math.floor(index / 3), targets.length - 1)] ?? 20;
};

// the tone of a dart of Singles or Treble practice: by its ring on the number aimed at, none beside it
// (in the coach mode a dart can land anywhere on the board; at Random the number of the dart's visit,
// index the dart's place in the training)
const toneOn = (tones) => (dart, settings, index) => {
    const value = String(dart);
    const number = settings?.number === 'random' ? (index === undefined ? null : numberAt(settings, index)) : settings?.number;
    if (number && Number(value.replace(/^[SDT]/, '')) !== number) return null;
    return tones[value[0]] ?? null;
};

// Singles and Treble practice: the buttons, or the board with where every dart landed for the coach;
// Scoring: the board or the keypad, or only the board with where every dart landed
const MODE_OPTION = () => ({
    key: 'mode',
    label: t('Mode'),
    values: [
        // the usual one is not named in the titles (quiet)
        { value: 'simple', label: t('Simple'), quiet: true },
        { value: 'coach', label: t('Coach') },
    ],
    default: 'simple',
    // across the setup, with what it does under it
    wide: true,
    hint: t('Coach: you tap on the board where each dart landed, and after the training the coach says what stands out, with a tip.'),
});

/**
 * The labels of the options chosen, for titles and lists ("20 · 60 darts ·
 * Coach"); an option's usual value marked quiet is left out.
 */
export const chosenLabels = (definition, settings = {}) => (definition?.options ?? [])
    .map(option => option.values.find(value => value.value === settings?.[option.key]))
    .filter(value => value && !value.quiet)
    .map(value => value.label);

const percent = (part, whole) => (whole ? `${Math.round(part / whole * 100)} %` : '–');
// a figure of the level a training was played at, as shown beside it (see levels.play.js)
const levelPercent = (value) => `${Math.round(value)} %`;
// The bands of the levels are what a player of a 25, 40, 50, 60, 75 and 90 average scores in the
// training, from the simulated thrower of levels.play.js (where hobby, amateur, semi-pro, pro,
// world class and elite start).
// 121 Checkout by darts per attempt and attempts
// (simulated again on 2026-11-14 with the bot's model of each average: the steps were too hard)
const CHECKOUT_121_BANDS = {
    9: { 10: [1, 119, 121, 122, 126, 128], 20: [1, 119, 121, 124, 130, 134], 30: [1, 119, 121, 126, 134, 142], 50: [1, 119, 121, 128, 143, 154] },
    6: { 10: [1, 113, 118, 120, 122, 124], 20: [1, 113, 118, 120, 123, 127], 30: [1, 113, 118, 120, 123, 130], 50: [1, 113, 118, 120, 124, 135] },
};
// Shortest leg by the legs played: the best of ten comes easier than the best of three
const SHORTEST_LEG_BANDS = { 1: [50, 34, 27, 23, 19, 15], 3: [46, 31, 25, 21, 17, 14], 5: [43, 29, 23, 19, 16, 13], 10: [40, 27, 22, 18, 15, 12] };

/**
 * The doubles of a training around the board as cells, D1 to the bull: the
 * ones played with what they took (value) and how good that was (tone, 0 the
 * worst to 3 the best), the one to throw at now (current), the rest to come.
 */
const doubleCells = (state, valueOf, toneOf, over = false) => DOUBLE_TARGETS.map((number, index) => {
    const played = index < state.index;
    const value = played ? valueOf(index) : null;
    return {
        name: doubleName(number),
        short: number === 25 ? t('Bull') : `D${number}`,
        value,
        tone: played ? toneOf(value) : null,
        current: !over && index === state.index,
    };
});

/**
 * Bob's 27: start on 27 and throw three darts at every double, D1 to the
 * bull. Each hit adds the double's value; no hit takes it off. Below 1 the
 * training is over.
 */
// how many visits without a hit in a row, from the double at "from" on, end the
// training at this score (Infinity when even missing every double left does not)
const missesToFail = (score, from) => {
    let left = score;
    for (let index = from; index < DOUBLE_TARGETS.length; index += 1) {
        left -= doubleValue(DOUBLE_TARGETS[index]);
        if (left <= 0) return index - from + 1;
    }
    return Infinity;
};
// how close a score is to the end: 'danger' the next double has to be a hit, 'warn' up to
// three misses in a row end it, 'safe' otherwise
const riskOf = (score, from) => {
    const misses = missesToFail(score, from);
    return misses <= 1 ? 'danger' : misses <= 3 ? 'warn' : 'safe';
};

/**
 * Bob's 27 so far: the points at the start, after every double and now (in a
 * visit), each with how close it is to the end (see riskOf). A double with a
 * hit in this visit is safe already, so it counts from the next one.
 */
export const bobsProgress = (state) => {
    let score = 27;
    const points = [{ score, risk: riskOf(score, 0) }];
    state.perDouble.forEach((hits, index) => {
        const value = doubleValue(DOUBLE_TARGETS[index]);
        score += hits ? hits * value : -value;
        points.push({ score, risk: riskOf(score, index + 1) });
    });
    if (state.inVisit) points.push({ score: state.score, risk: riskOf(state.score, state.hitsInVisit ? state.index + 1 : state.index) });
    return points;
};

// what a checkout training has left and the darts for it in this visit (at most
// the darts left of the attempt), for the ways out
const wayOut = (state, darts) => ({ left: state.left, dartsLeft: Math.min(3 - state.inAttempt % 3, darts - state.inAttempt) });

/**
 * Bob's 27 in the danger zone: without a hit in the darts left at this double
 * the training is over. { double, dartsLeft } (3, 2 or 1) with the words of
 * the strip (text), or null when a miss of the whole visit still leaves
 * points (or this visit has a hit).
 */
export const bobsDanger = (state) => {
    if (state.index >= DOUBLE_TARGETS.length || state.hitsInVisit > 0) return null;
    const number = DOUBLE_TARGETS[state.index];
    if (state.score - doubleValue(number) > 0) return null;
    const dartsLeft = 3 - state.inVisit;
    const double = doubleName(number);
    return { double, dartsLeft, text: tn(dartsLeft, 'Hit {{double}} with your last dart, or the training is over.', 'Hit {{double}} with one of your next {{count}} darts, or the training is over.', { double }) };
};

/**
 * A training's own order for the same score: the figures of its result, each
 * more (1) or fewer (-1) being better, in turn. A saved attempt carries its
 * result; an older one without it is worked out from its darts.
 */
const resultOf = (definition, entry) => entry.result ?? (entry.darts?.length ? replayTraining(definition, entry).result : null) ?? {};
const tiebreakBy = (definition, figures) => (a, b) => {
    const [ra, rb] = [resultOf(definition(), a), resultOf(definition(), b)];
    for (const [key, more] of figures) {
        const diff = ((rb[key] ?? 0) - (ra[key] ?? 0)) * more;
        if (diff) return diff;
    }
    return 0;
};

// the bullseyes and points of a saved Bull practice (older ones from their darts: D25 a bullseye)
const bullsOf = (entry) => {
    if (entry.result?.bullseyes != null) return { bullseyes: entry.result.bullseyes, points: entry.result.points ?? 0 };
    const darts = (entry.darts ?? []).map(String);
    const bullseyes = darts.filter(dart => dart === 'D25').length;
    const outers = darts.filter(dart => dart === 'S25' || dart === '25').length;
    return { bullseyes, points: bullseyes * 50 + outers * 25 };
};

// how many doubles a saved attempt played (older ones from their darts: three a double)
const reachedOf = (entry) => entry.result?.reached ?? Math.floor((entry.darts?.length ?? 0) / 3);

// the doubles hit and the most points on the way of a saved Bob's 27 (older ones without them
// from their darts), worked out once per attempt
const bobsFigures = new WeakMap();
const bobsOf = (entry) => {
    if (entry.result?.hits != null && entry.result?.peak != null) return { hits: entry.result.hits, peak: entry.result.peak };
    if (!bobsFigures.has(entry)) {
        const state = entry.darts?.length ? replayTraining(BOBS_27, entry).state : null;
        bobsFigures.set(entry, { hits: entry.result?.hits ?? state?.hits ?? 0, peak: state?.peak ?? entry.result?.score ?? 0 });
    }
    return bobsFigures.get(entry);
};

export const BOBS_27 = {
    id: 'bobs27',
    title: t('Bob\'s 27'),
    description: t('Three darts at every double from D1 to the bullseye. You start on 27: a hit adds the double, a visit without one takes it off.'),
    rules: [
        t('You start with 27 points and throw three darts at each double in turn: D1, D2, … D20 and the bullseye.'),
        t('Every hit adds the value of the double (D1 is 2, the bullseye 50). At the end only the bullseye counts: the outer bull (25) is a miss.'),
        t('A visit without a hit takes the value of the double off. At 0 or below the training is over.'),
        t('The most points at the end are the best: 1,437 is perfect.'),
    ],
    input: 'hitmiss',
    options: [],
    init: () => ({ score: 27, peak: 27, index: 0, inVisit: 0, hitsInVisit: 0, hits: 0, darts: 0, perDouble: [], failed: false }),
    // a hit by the double it was (D5, Bull) in an opened attempt, from where it stood before the dart
    hitName: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    dart: (state, dart) => {
        const number = DOUBLE_TARGETS[state.index];
        state.darts += 1;
        state.inVisit += 1;
        if (dart === 'H') {
            state.hitsInVisit += 1;
            state.hits += 1;
            state.score += doubleValue(number);
            state.peak = Math.max(state.peak ?? 27, state.score);
        }
        if (state.inVisit === 3) {
            if (state.hitsInVisit === 0) state.score -= doubleValue(number);
            state.perDouble.push(state.hitsInVisit);
            state.index += 1;
            state.inVisit = 0;
            state.hitsInVisit = 0;
            if (state.score <= 0) state.failed = true;
        }
        return state;
    },
    done: (state) => state.failed || state.index >= DOUBLE_TARGETS.length,
    target: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    // the points are the big figure of the header, the double to throw at under them (in the
    // accent), and a curve of the points so far in the colour of how close the end is
    hero: (state) => state.score,
    heroUnit: (state) => (state.score === 1 ? t('point') : t('points')),
    heroNote: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    noteTarget: true,
    progress: bobsProgress,
    danger: bobsDanger,
    // the whole way, D1 to the bull
    progressLength: DOUBLE_TARGETS.length,
    // the darts thrown in this visit
    inVisit: (state) => state.inVisit,
    // the hits of every double, 0 to 3 (a visit without one is the worst)
    doubles: (state) => doubleCells(state, index => state.perDouble[index], hits => hits, state.failed),
    doublesLabel: t('Hits out of 3 per double'),
    // on tiles under the curve (instead of the status): how far it got and the dart of the visit
    heroFigures: (state, { visitDarts = 0 } = {}) => [[t('Double'), `${Math.min(state.index + 1, 21)} / 21`], [t('Darts'), `${visitDarts} / 3`]],
    status: (state, { visitDarts = 0 } = {}) => [[t('Points'), state.score], [t('Darts'), `${visitDarts} / 3`]],
    result: (state) => ({ score: state.failed ? 0 : state.score, reached: state.index, hits: state.hits, peak: state.peak, darts: state.darts, failed: state.failed }),
    higherIsBetter: true,
    // the same points (above all 0, out before the bull): the one that got further first, then more
    // doubles hit, then the most points on the way; only attempts equal in all of them share a place
    tiebreak: (a, b) => reachedOf(b) - reachedOf(a) || bobsOf(b).hits - bobsOf(a).hits || bobsOf(b).peak - bobsOf(a).peak,
    // where an attempt that failed ended, beside its date on the scoreboard
    entryNote: (entry) => (entry.score === 0 && reachedOf(entry) > 0 ? t('out at {{double}}', { double: doubleName(DOUBLE_TARGETS[reachedOf(entry) - 1]) }) : null),
    format: (score) => tn(score, '{{count}} point', '{{count}} points'),
    figures: (result) => [
        [t('Points'), result.score],
        [t('Hit rate'), percent(result.hits, result.darts)],
        [t('Doubles played'), `${result.reached} / 21`],
    ],
    // how far a run got, and once through to the bull its points: one figure, the double it went out
    // at (1 to 20) or 21 and the points. The bot's thrower of each average typically goes out at
    // D7, D7, D8 and D12 (25 to 60), and gets through with about 220 and 400 points at 75 and 90
    level: {
        by: t('how far you got, then the points'),
        of: (result) => (result.failed || !result.score ? Math.min(Number(result.reached) || 0, 20) : 21 + result.score),
        bands: [6, 7, 8, 12, 21 + 220, 21 + 400],
        format: (value) => (value <= 20 ? doubleName(DOUBLE_TARGETS[Math.max(value, 1) - 1]) : tn(value - 21, '{{count}} point', '{{count}} points')),
    },
};

/**
 * The attempts of 121 Checkout one by one, replayed from the darts: each with
 * its target, whether it was checked out (or ended in a bust) and its visits,
 * each visit with its darts and what it left. An attempt not ended is last.
 * darts as stored, settings: { darts } (the darts an attempt has).
 * → [{ target, darts, done, bust, ended, visits: [{ darts, left, out, bust }] }]
 */
export const checkoutAttempts = (darts = [], settings = {}) => {
    const limit = settings.darts ?? 9;
    const attempts = [];
    let target = 121;
    let left = target;
    let current = null;
    let visit = null;
    for (const value of darts) {
        if (!current) {
            current = { target, darts: 0, visits: [], done: false, bust: false, ended: false };
            attempts.push(current);
        }
        if (!visit) {
            visit = { darts: [], left, out: false, bust: false };
            current.visits.push(visit);
        }
        visit.darts.push(value);
        current.darts += 1;
        const after = afterDart(left, parseDart(value));
        let finished = null;
        if (after.out) {
            finished = true;
            Object.assign(visit, { left: 0, out: true });
        } else if (after.bust) {
            finished = false;
            current.bust = true;
            Object.assign(visit, { left, bust: true });
        } else {
            left = after.left;
            visit.left = left;
            if (current.darts >= limit) finished = false;
        }
        if (visit.darts.length === 3) visit = null;
        if (finished !== null) {
            Object.assign(current, { done: finished, ended: true });
            target = finished ? target + 1 : Math.max(61, target - 1);
            left = target;
            current = null;
            visit = null;
        }
    }
    return attempts;
};

/**
 * 121 Checkout: check out the target in nine darts (double out). Done: the
 * target goes up by one; not done: down by one (not below 61). 10 to 50
 * attempts: the most attempts are the only way up to 150 and beyond
 * (121 + attempts - 1 at most).
 */
export const CHECKOUT_121 = {
    id: 'checkout121',
    title: t('121 Checkout'),
    description: t('Nine darts to check out 121. Check it out and the next target is one higher; miss and it is one lower.'),
    rules: [
        t('Check out the target with a double in nine darts at most, as in X01 (a bust ends the attempt).'),
        t('Done: the next target is one higher. Not done: one lower, never below 61.'),
        t('After the attempts set the highest target checked out counts.'),
    ],
    input: 'board',
    options: [
        { key: 'attempts', label: t('Attempts'), values: [{ value: 10, label: t('10 attempts') }, { value: 20, label: t('20 attempts') }, { value: 30, label: t('30 attempts') }, { value: 50, label: t('50 attempts') }], default: 10 },
        { key: 'darts', label: t('Darts per attempt'), values: [{ value: 9, label: t('9 darts') }, { value: 6, label: t('6 darts') }], default: 9 },
    ],
    // the attempts set how high one can get, the darts how hard each is
    boards: ['attempts', 'darts'],
    init: () => ({ target: 121, left: 121, inAttempt: 0, attempt: 0, done: 0, best: 0, darts: 0, results: [] }),
    dart: (state, dart, { settings }) => {
        state.darts += 1;
        state.inAttempt += 1;
        const after = afterDart(state.left, dart);
        let finished = null;
        if (after.out) finished = true;
        else if (after.bust || state.inAttempt >= settings.darts) finished = false;
        else state.left = after.left;
        if (finished !== null) {
            state.results.push({ target: state.target, done: finished, darts: state.inAttempt });
            if (finished) {
                state.done += 1;
                state.best = Math.max(state.best, state.target);
                state.target += 1;
            } else {
                state.target = Math.max(61, state.target - 1);
            }
            state.attempt += 1;
            state.left = state.target;
            state.inAttempt = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.attempt >= settings.attempts,
    target: (state) => t('Check out {{left}}', { left: state.left }),
    hero: (state) => state.left,
    checkout: (state, { settings }) => wayOut(state, settings.darts),
    // which attempt it is and the darts it has left: the page keeps an attempt ended in the darts
    // of a visit (not entered yet) in view, and ends one that can no longer be checked out
    attemptOf: (state) => state.attempt,
    attemptDartsLeft: (state, { settings }) => settings.darts - state.inAttempt,
    // the last visit of an attempt: not checked out, the next target is one lower
    // an attempt ends early when it is checked out or bust: its visits count from its start
    inVisit: (state) => state.inAttempt % 3,
    // on tiles under what is left and the way out (instead of the status)
    // ended: the attempt as it stood before the dart that ended it (until Enter score), that dart counted
    heroFigures: (state, { settings, ended }) => [[t('Target'), state.target], [t('Attempt'), `${state.attempt + 1} / ${settings.attempts}`], [t('Darts'), `${state.inAttempt + (ended ? 1 : 0)} / ${settings.darts}`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    status: (state, { settings, ended }) => [[t('Target'), state.target], [t('Left'), state.left], [t('Attempt'), `${state.attempt + 1} / ${settings.attempts}`], [t('Darts'), `${state.inAttempt + (ended ? 1 : 0)} / ${settings.darts}`]],
    result: (state) => ({ score: state.best, done: state.done, attempts: state.attempt, darts: state.darts, last: state.target }),
    higherIsBetter: true,
    // the same highest checkout: more checkouts, then fewer darts
    tiebreak: tiebreakBy(() => CHECKOUT_121, [['done', 1], ['darts', -1]]),
    format: (score) => (score ? String(score) : '–'),
    figures: (result) => [
        [t('Highest checkout'), result.score || '–'],
        [t('Checked out'), `${result.done} / ${result.attempts}`],
        [t('Next target'), result.last],
    ],
    // on the scoreboard the course of the targets and every attempt on a line (see attemptSheet)
    attemptSheet: (darts, settings) => checkoutAttempts(darts, settings),
    // the target goes one up or down an attempt, so it settles where about half of the attempts are
    // checked out: the typical highest checkout of the simulated thrower, by the darts and the
    // attempts (more attempts let the better ones climb further); any checkout at all is hobby
    level: {
        by: t('the highest checkout'),
        of: (result) => result.score,
        bands: (result, settings) => {
            const byAttempts = CHECKOUT_121_BANDS[settings?.darts === 6 ? 6 : 9];
            return byAttempts[settings?.attempts] ?? byAttempts[10];
        },
    },
};

// a random finish of 2 to 170 that can be checked out in one visit
const randomCheckout = () => {
    let score = 0;
    while (!isCheckout(score)) score = 2 + Math.floor(Math.random() * 169);
    return score;
};

/**
 * Random checkouts: a random finish (2 to 170) for every attempt, three darts
 * with a double out. The share checked out counts.
 */
export const RANDOM_CHECKOUTS = {
    id: 'randomcheckouts',
    title: t('Random checkouts'),
    description: t('A random finish from 2 to 170, three darts to check it out. How many do you take?'),
    rules: [
        t('Every attempt gives a random finish between 2 and 170 that can be checked out in one visit.'),
        t('You have three darts to check it out with a double, as in X01; a bust ends the attempt.'),
        t('The share of finishes checked out counts.'),
    ],
    input: 'board',
    options: [{ key: 'attempts', label: t('Attempts'), values: [{ value: 10, label: t('10 attempts') }, { value: 20, label: t('20 attempts') }, { value: 50, label: t('50 attempts') }], default: 10 }],
    // a share of 10 is easier to get high than one of 50
    boards: ['attempts'],
    // the finishes are drawn when the training starts
    prepare: (settings) => ({ ...settings, targets: Array.from({ length: settings.attempts }, randomCheckout) }),
    // the finishes as prepare draws them: one for every attempt, each one a visit can check out
    prepared: {
        targets: (targets, settings) => Array.isArray(targets) && targets.length === settings.attempts && targets.every(target => Number.isInteger(target) && isCheckout(target)),
    },
    init: (settings) => ({ index: 0, left: settings.targets?.[0] ?? 40, inAttempt: 0, done: 0, darts: 0, best: 0, results: [] }),
    dart: (state, dart, { settings }) => {
        const target = settings.targets?.[state.index] ?? 40;
        state.darts += 1;
        state.inAttempt += 1;
        const after = afterDart(state.left, dart);
        let finished = null;
        if (after.out) finished = true;
        else if (after.bust || state.inAttempt >= 3) finished = false;
        else state.left = after.left;
        if (finished !== null) {
            state.results.push({ target, done: finished });
            if (finished) {
                state.done += 1;
                state.best = Math.max(state.best, target);
            }
            state.index += 1;
            state.left = settings.targets?.[state.index] ?? 40;
            state.inAttempt = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.index >= settings.attempts,
    target: (state) => t('Check out {{left}}', { left: state.left }),
    hero: (state) => state.left,
    checkout: (state) => wayOut(state, 3),
    // three darts an attempt: only its last dart
    attemptOf: (state) => state.index,
    attemptDartsLeft: (state) => 3 - state.inAttempt,
    inVisit: (state) => state.inAttempt,
    // on tiles under what is left and the way out (instead of the status)
    heroFigures: (state, { settings, after, visitDarts = 0 }) => [[t('Checked out'), (after ?? state).done], [t('Attempt'), `${state.index + 1} / ${settings.attempts}`], [t('Darts'), `${visitDarts} / 3`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    status: (state, { settings, visitDarts = 0 }) => [[t('Checked out'), state.done], [t('Attempt'), `${state.index + 1} / ${settings.attempts}`], [t('Darts'), `${visitDarts} / 3`]],
    result: (state, { settings }) => ({ score: Math.round(state.done / settings.attempts * 100), done: state.done, attempts: settings.attempts, best: state.best, darts: state.darts }),
    higherIsBetter: true,
    // the same share: fewer darts for the checkouts
    tiebreak: tiebreakBy(() => RANDOM_CHECKOUTS, [['darts', -1]]),
    format: (score) => `${score} %`,
    figures: (result) => [
        [t('Checked out'), `${result.done} / ${result.attempts}`],
        [t('Checkout rate'), `${result.score} %`],
        [t('Highest checkout'), result.best || '–'],
    ],
    // over all the finishes from 2 to 170, aimed at the usual way out: about 13 % for a 50 average,
    // 28 % for 75 and 38 % for 90
    level: { by: t('the checkout rate'), of: (result) => result.score, bands: [3, 8, 13, 20, 28, 38], format: levelPercent },
};

/**
 * Scoring: a fixed number of darts, every point counts. The average per
 * visit of three darts counts.
 */
export const SCORING = {
    id: 'scoring',
    // the points of a visit, at the end of its line in an opened attempt
    visitTotal: (visit) => visit.reduce((sum, dart) => sum + parseDart(dart).points, 0),
    title: t('Scoring'),
    description: t('Score as much as you can with a set number of darts. Your pure scoring average, without the checkouts.'),
    rules: [
        t('Throw the darts set, aiming where you score most (usually the treble 20).'),
        t('Every point counts; there is no bust and no checkout.'),
        t('The average per visit of three darts counts.'),
        t('In the Coach mode the darts are entered on the board where they landed, and the coach says what stands out.'),
    ],
    input: 'board',
    // the Coach mode: only the board, each dart with where it landed
    coachMode: true,
    // the average after every visit as a curve under the figures, against the player's usual one
    curve: 'average',
    options: [
        { key: 'darts', label: t('Darts'), values: [{ value: 30, label: t('30 darts') }, { value: 60, label: t('60 darts') }, { value: 99, label: t('99 darts') }], default: 30 },
        MODE_OPTION(),
    ],
    // an average of a few darts swings more than one of many
    boards: ['darts'],
    init: () => ({ points: 0, darts: 0, tons: 0, visit: 0, best: 0 }),
    dart: (state, dart) => {
        state.points += dart.points;
        state.darts += 1;
        state.visit += dart.points;
        if (state.darts % 3 === 0) {
            if (state.visit >= 100) state.tons += 1;
            state.best = Math.max(state.best, state.visit);
            state.visit = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.darts >= settings.darts,
    target: () => t('Score as much as you can'),
    // the points, the average and the darts big in the header, side by side (instead of the status)
    heroFigures: (state, { settings }) => [[t('Points'), state.points], [t('Average'), state.darts ? (state.points / state.darts * 3).toFixed(1) : '–'], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 1,
    status: (state, { settings }) => [[t('Points'), state.points], [t('Average'), state.darts ? (state.points / state.darts * 3).toFixed(1) : '–'], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    result: (state) => ({ score: Math.round(state.points / state.darts * 3 * 10) / 10, points: state.points, darts: state.darts, tons: state.tons, best: state.best }),
    higherIsBetter: true,
    // the same average: more ton-plus visits, then the best visit
    tiebreak: tiebreakBy(() => SCORING, [['tons', 1], ['best', 1]]),
    format: (score) => Number(score).toFixed(1),
    figures: (result) => [
        [t('Average'), Number(result.score).toFixed(1)],
        [t('Points'), result.points],
        [t('Ton+ visits'), result.tons],
        [t('Best visit'), result.best],
    ],
    // every dart at T20 and none at a double: higher than the average of X01 legs, which the darts
    // at the finish pull down (a 50 average throws about 60 here, 75 about 88, 90 about 104; the
    // X01 bot works the same way)
    level: { by: t('the 3-dart average'), of: (result) => result.score, bands: [38, 50, 60, 71, 88, 104], format: (value) => Number(value).toFixed(1) },
};

/**
 * Doubles around the board: every double from D1 to the bull in turn, as
 * many darts as it takes. The fewest darts count.
 */
export const DOUBLES_AROUND = {
    id: 'doublesaround',
    title: t('Doubles around the board'),
    description: t('Every double from D1 to the bullseye in turn, in as few darts as you can. You see which doubles cost you most.'),
    rules: [
        t('Hit D1, then D2, and so on up to D20 and the bullseye, in this order. The outer bull (25) is a miss.'),
        t('Every dart counts, hit or miss; a hit moves on to the next double.'),
        t('The fewest darts are the best: 21 is perfect.'),
    ],
    input: 'hitmiss',
    options: [],
    init: () => ({ index: 0, darts: 0, perDouble: Array(DOUBLE_TARGETS.length).fill(0) }),
    hitName: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    dart: (state, dart) => {
        state.darts += 1;
        state.perDouble[state.index] += 1;
        if (dart === 'H') state.index += 1;
        return state;
    },
    done: (state) => state.index >= DOUBLE_TARGETS.length,
    target: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    hero: (state) => doubleName(DOUBLE_TARGETS[state.index]),
    heroTarget: true,
    // a dart on the double: the hit rate after every dart as a curve under the figures
    hit: (dart) => dart === 'H',
    // the darts and the doubles hit big under the double (instead of the status)
    heroFigures: (state) => [[t('Darts'), state.darts], [t('Doubles hit'), `${state.index} / 21`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    // the darts every double took: one is the best, five or more the worst
    doubles: (state) => doubleCells(state, index => state.perDouble[index], darts => (darts <= 1 ? 3 : darts === 2 ? 2 : darts <= 4 ? 1 : 0)),
    doublesLabel: t('Darts per double'),
    status: (state) => [[t('Darts'), state.darts], [t('Doubles hit'), `${state.index} / 21`]],
    result: (state) => {
        const hardest = state.perDouble.map((darts, index) => ({ darts, name: doubleName(DOUBLE_TARGETS[index]) })).sort((a, b) => b.darts - a.darts).slice(0, 3);
        return { score: state.darts, perDouble: state.perDouble, hardest: hardest.map(entry => `${entry.name} (${entry.darts})`).join(', ') };
    },
    higherIsBetter: false,
    format: (score) => tn(score, '{{count}} dart', '{{count}} darts'),
    figures: (result) => [
        [t('Darts'), result.score],
        [t('Hit rate'), percent(21, result.score)],
    ],
    // the hit rate on doubles (DOUBLES_BANDS of levels.play.js): a 90 average hits about 39 % of its
    // darts at a double, near the checkout rate of the pros
    level: { by: t('the hit rate on the doubles'), of: (result) => (result.score ? 21 / result.score * 100 : null), bands: DOUBLES_BANDS, format: levelPercent },
};

const CATCH_40_FINISHES = Array.from({ length: 40 }, (_, index) => 61 + index);

/**
 * Catch 40: the finishes 61 to 100, six darts each with a double out.
 * Checked out in two darts: 3 points; in three: 2; in four to six: 1.
 */
export const CATCH_40 = {
    id: 'catch40',
    title: t('Catch 40'),
    description: t('Every finish from 61 to 100, six darts each. The quicker you check out, the more points you get.'),
    rules: [
        t('Check out every score from 61 to 100 in turn, with a double as in X01, in six darts at most.'),
        t('Checked out with two darts: 3 points, with three: 2 points, with four to six: 1 point. A bust ends the finish.'),
        t('The most points count: 120 is perfect.'),
    ],
    input: 'board',
    options: [],
    // perFinish: the darts every finish took to check it out, 0 for one missed (older attempts replayed have it too)
    init: () => ({ target: 61, left: 61, inAttempt: 0, points: 0, done: 0, darts: 0, perFinish: [] }),
    dart: (state, dart) => {
        state.darts += 1;
        state.inAttempt += 1;
        state.perFinish ??= [];
        const after = afterDart(state.left, dart);
        let finished = null;
        if (after.out) finished = true;
        else if (after.bust || state.inAttempt >= 6) finished = false;
        else state.left = after.left;
        if (finished !== null) {
            if (finished) {
                state.done += 1;
                state.points += state.inAttempt <= 2 ? 3 : state.inAttempt === 3 ? 2 : 1;
            }
            state.perFinish.push(finished ? state.inAttempt : 0);
            state.target += 1;
            state.left = state.target;
            state.inAttempt = 0;
        }
        return state;
    },
    done: (state) => state.target > 100,
    target: (state) => t('Check out {{left}}', { left: state.left }),
    hero: (state) => state.left,
    checkout: (state) => wayOut(state, 6),
    attemptOf: (state) => state.target,
    attemptDartsLeft: (state) => 6 - state.inAttempt,
    // every finish, 61 to 100, as a strip: the finish alone, in the colour of its points (no figure:
    // plain), what it took in its title
    doubles: (state) => CATCH_40_FINISHES.map((finish, index) => {
        const darts = state.perFinish?.[index];
        const played = darts !== undefined;
        const points = played && darts ? (darts <= 2 ? 3 : darts === 3 ? 2 : 1) : 0;
        return {
            name: String(finish),
            short: String(finish),
            value: played ? (darts ? tn(points, '{{count}} point', '{{count}} points') : t('Missed')) : null,
            plain: true,
            tone: played ? points : null,
            current: !played && finish === state.target,
        };
    }),
    doublesLabel: t('Finishes: the brighter, the more points'),
    // the second visit of a finish: not checked out, it scores nothing
    inVisit: (state) => state.inAttempt % 3,
    // on tiles under what is left and the way out (instead of the status): which of the 40 finishes
    // ended: the points with those of the finish just checked out (after: the state after its last dart)
    heroFigures: (state, { ended, after } = {}) => [[t('Points'), (after ?? state).points], [t('Finish'), `${state.target - 60} / 40`], [t('Darts'), `${state.inAttempt + (ended ? 1 : 0)} / 6`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    status: (state, { ended, after } = {}) => [[t('Points'), (after ?? state).points], [t('Finish'), `${state.target} (${state.target - 60} / 40)`], [t('Darts'), `${state.inAttempt + (ended ? 1 : 0)} / 6`]],
    result: (state) => ({ score: state.points, done: state.done, darts: state.darts }),
    higherIsBetter: true,
    // the same points: more checkouts, then fewer darts
    tiebreak: tiebreakBy(() => CATCH_40, [['done', 1], ['darts', -1]]),
    format: (score) => tn(score, '{{count}} point', '{{count}} points'),
    figures: (result) => [
        [t('Points'), result.score],
        [t('Checked out'), `${result.done} / 40`],
    ],
    // six darts at each of 61 to 100, aimed at the usual way out: about 21 points for a 50 average,
    // 43 for 75 and 56 for 90
    level: { by: t('the points'), of: (result) => result.score, bands: [3, 9, 18, 26, 40, 52] },
};

/**
 * Singles practice: a set number of darts at one single, the big part of a
 * number, as for a set-up shot, or at Random a new single every visit. Every
 * dart is a single, a treble or a double of the number, or a miss; the share
 * of singles counts.
 */
export const SINGLES = {
    id: 'singles',
    title: t('Singles practice'),
    description: t('A set number of darts at the single 20, 19, 18 or 16, as for a set-up shot. How many stay in the single?'),
    rules: [
        t('Throw the darts set at the single chosen, three a visit.'),
        t('Every dart is a single, a treble or a double of the number, or a miss (anything else).'),
        t('The share of singles counts; a treble or a double of the number is near, and the share on the number at all shows beside it.'),
        t('At Random every visit gives a new single from 1 to 20.'),
        t('In the Coach mode the darts are entered on the board where they landed, and the coach says what stands out.'),
    ],
    input: 'buttons',
    // the four ways a dart at the single can land, quicker than the board
    // in an opened attempt: the single in green, a treble or a double of the number in amber, a miss grey
    dartTone: toneOn({ S: 'is-hit', T: 'is-near', D: 'is-near' }),
    // entered: the darts entered so far (at Random the buttons of the number of this visit)
    buttons: (settings, entered = 0) => {
        const number = numberAt(settings, entered);
        return [
            // the dart big (20, T20, D20), its word under it, as in Treble practice
            { value: `S${number}`, label: t('Single'), dart: String(number) },
            { value: `T${number}`, label: t('Treble'), dart: `T${number}`, severity: 'secondary' },
            { value: `D${number}`, label: t('Double'), dart: `D${number}`, severity: 'secondary' },
            { value: '0', label: t('Miss'), dart: '✕', severity: 'secondary' },
        ];
    },
    // the Coach mode: the board instead of the buttons, each dart with where it landed
    coachMode: true,
    options: [
        // the numbers of the usual set-up shots: 20, 19 and 18 for scoring, 16 for the double 16 (32)
        // Random: a new single every visit, drawn at the start (prepare)
        { key: 'number', label: t('Single'), values: [{ value: 20, label: '20' }, { value: 19, label: '19' }, { value: 18, label: '18' }, { value: 16, label: '16' }, { value: 'random', label: t('Random') }], default: 20 },
        { key: 'darts', label: t('Darts'), values: [{ value: 30, label: t('30 darts') }, { value: 60, label: t('60 darts') }, { value: 99, label: t('99 darts') }], default: 30 },
        MODE_OPTION(),
    ],
    // each single on its own, and a share of a few darts swings more than one of many
    boards: ['number', 'darts'],
    // at Random the singles are drawn when the training starts, one for every visit
    prepare: (settings) => (settings.number === 'random' ? { ...settings, targets: randomSingles(settings.darts) } : settings),
    // the singles as prepare draws them: only at Random, 1 to 20, one for every visit
    prepared: {
        targets: (targets, settings) => (settings.number !== 'random'
            ? targets === undefined
            : Array.isArray(targets) && targets.length === Math.ceil(settings.darts / 3) && targets.every(target => Number.isInteger(target) && target >= 1 && target <= 20)),
    },
    init: () => ({ darts: 0, singles: 0, onNumber: 0, inVisit: 0, visitSingles: 0, bestVisit: 0 }),
    dart: (state, dart, { settings }) => {
        const number = numberAt(settings, state.darts);
        state.darts += 1;
        state.inVisit += 1;
        if (dart.number === number) {
            state.onNumber += 1;
            if (dart.ring === 'S') {
                state.singles += 1;
                state.visitSingles += 1;
            }
        }
        if (state.inVisit === 3) {
            state.bestVisit = Math.max(state.bestVisit, state.visitSingles);
            state.inVisit = 0;
            state.visitSingles = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.darts >= settings.darts,
    // at Random the single of this visit (entered: the darts entered, without those tapped for it)
    target: (state, { settings, entered }) => String(numberAt(settings, entered ?? state.darts)),
    hero: (state, { settings, entered }) => String(numberAt(settings, entered ?? state.darts)),
    heroTarget: true,
    // a single of the number (at Random of the dart's visit): the single rate after every dart as a
    // curve under the figures
    hit: (dart, { settings, index = 0 }) => dart.number === numberAt(settings, index) && dart.ring === 'S',
    // the singles, their share and the darts big under the number (instead of the status)
    heroFigures: (state, { settings }) => [[t('Single hits'), state.singles], [t('Single rate'), percent(state.singles, state.darts)], [t('On the number'), `${state.darts ? percent(state.onNumber, state.darts) : '0 %'} (${state.onNumber} / ${state.darts})`], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 1,
    status: (state, { settings }) => [[t('Single hits'), state.singles], [t('Single rate'), percent(state.singles, state.darts)], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    result: (state, { settings } = {}) => ({ score: Math.round(state.singles / state.darts * 100), singles: state.singles, onNumber: state.onNumber, darts: state.darts, bestVisit: state.bestVisit, number: settings?.number ?? 20 }),
    higherIsBetter: true,
    // the same single rate: more darts on the number (trebles and doubles), then the best visit
    tiebreak: tiebreakBy(() => SINGLES, [['onNumber', 1], ['bestVisit', 1]]),
    format: (score) => `${score} %`,
    figures: (result) => [
        [t('Single rate'), `${result.score} %`],
        [t('Single hits'), `${result.singles} / ${result.darts}`],
        // the share with how many it is: 87 % (26 / 30)
        [t('On the number'), result.darts ? `${percent(result.onNumber, result.darts)} (${result.onNumber} / ${result.darts})` : '–'],
    ],
    // the hit rate on one single (SINGLES_BANDS of levels.play.js, as Around the Clock on singles):
    // about 66 % of the darts for a 50 average, 87 % for 75, 91 % for 90
    level: { by: t('the single rate'), of: (result) => result.score, bands: SINGLES_BANDS, format: levelPercent },
};

/**
 * Treble practice: a set number of darts at one treble. Every dart is a
 * treble, a double or a single of the number, or a miss; the share of
 * trebles counts.
 */
export const TREBLES = {
    id: 'trebles',
    title: t('Treble practice'),
    description: t('A set number of darts at the treble 20, 19 or 18. How many land in the treble?'),
    rules: [
        t('Throw the darts set at the treble chosen, three a visit.'),
        t('Every dart is a treble, a double or a single of the number, or a miss (anything else).'),
        t('The share of trebles counts; the share on the number at all shows beside it.'),
        t('In the Coach mode the darts are entered on the board where they landed, and the coach says what stands out.'),
    ],
    input: 'buttons',
    // the four ways a dart at the treble can land, quicker than the board
    // in an opened attempt: the treble in green, a double in amber, a single in blue, a miss grey
    dartTone: toneOn({ T: 'is-hit', D: 'is-near', S: 'is-single' }),
    buttons: (settings) => [
        // the dart big (T20, 20, D20), its word under it
        { value: `T${settings.number}`, label: t('Treble'), dart: `T${settings.number}` },
        { value: `S${settings.number}`, label: t('Single'), dart: String(settings.number), severity: 'secondary' },
        { value: `D${settings.number}`, label: t('Double'), dart: `D${settings.number}`, severity: 'secondary' },
        { value: '0', label: t('Miss'), dart: '✕', severity: 'secondary' },
    ],
    // the Coach mode: the board instead of the buttons, each dart with where it landed
    coachMode: true,
    options: [
        { key: 'number', label: t('Treble'), values: [{ value: 20, label: 'T20' }, { value: 19, label: 'T19' }, { value: 18, label: 'T18' }], default: 20 },
        { key: 'darts', label: t('Darts'), values: [{ value: 30, label: t('30 darts') }, { value: 60, label: t('60 darts') }, { value: 99, label: t('99 darts') }], default: 30 },
        MODE_OPTION(),
    ],
    // each treble on its own, and a share of a few darts swings more than one of many
    boards: ['number', 'darts'],
    init: () => ({ darts: 0, trebles: 0, onNumber: 0, points: 0, inVisit: 0, visitTrebles: 0, bestVisit: 0 }),
    dart: (state, dart, { settings }) => {
        state.darts += 1;
        state.inVisit += 1;
        if (dart.number === settings.number) {
            state.onNumber += 1;
            state.points += dart.points;
            if (dart.ring === 'T') {
                state.trebles += 1;
                state.visitTrebles += 1;
            }
        }
        if (state.inVisit === 3) {
            state.bestVisit = Math.max(state.bestVisit, state.visitTrebles);
            state.inVisit = 0;
            state.visitTrebles = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.darts >= settings.darts,
    target: (state, { settings }) => `T${settings.number}`,
    hero: (state, { settings }) => `T${settings.number}`,
    heroTarget: true,
    // a treble of the number: the treble rate after every dart as a curve under the figures
    hit: (dart, { settings }) => dart.number === settings.number && dart.ring === 'T',
    // the trebles, their share and the darts big under the treble (instead of the status)
    heroFigures: (state, { settings }) => [[t('Trebles'), state.trebles], [t('Treble rate'), percent(state.trebles, state.darts)], [t('On the number'), `${state.darts ? percent(state.onNumber, state.darts) : '0 %'} (${state.onNumber} / ${state.darts})`], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 1,
    status: (state, { settings }) => [[t('Trebles'), state.trebles], [t('Treble rate'), percent(state.trebles, state.darts)], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    result: (state, { settings } = {}) => ({ score: Math.round(state.trebles / state.darts * 100), trebles: state.trebles, onNumber: state.onNumber, points: state.points, darts: state.darts, bestVisit: state.bestVisit, number: settings?.number ?? 20 }),
    higherIsBetter: true,
    // the same treble rate: more points on the number (doubles and singles), then the best visit
    tiebreak: tiebreakBy(() => TREBLES, [['points', 1], ['bestVisit', 1]]),
    format: (score) => `${score} %`,
    figures: (result) => [
        [t('Treble rate'), `${result.score} %`],
        [t('Trebles'), `${result.trebles} / ${result.darts}`],
        // the share with how many it is: 57 % (17 / 30)
        [t('On the number'), result.darts ? `${percent(result.onNumber, result.darts)} (${result.onNumber} / ${result.darts})` : '–'],
        // only the darts on the number count (a treble 3 ×, a double 2 ×): out of a treble with every dart
        [t('Points on the {{number}}', { number: result.number ?? 20 }), `${result.points} / ${result.darts * (result.number ?? 20) * 3}`],
    ],
    // the hit rate on trebles (TREBLES_BANDS of levels.play.js): about 13 % of the darts for a 50
    // average, 27 % for 75, 38 % for 90; the 20, 19 and 18 alike
    level: { by: t('the treble rate'), of: (result) => result.score, bands: TREBLES_BANDS, format: levelPercent },
};

/**
 * Bull practice: a set number of darts at the bull. The bullseye (50) and
 * the outer bull (25) are hits; the share of hits counts.
 */
export const BULLS = {
    id: 'bulls',
    title: t('Bull practice'),
    description: t('A set number of darts at the bull. How many hit the bullseye or the outer bull?'),
    rules: [
        t('Throw the darts set at the bull, three a visit.'),
        t('The bullseye (50) and the outer bull (25) are hits, anything else a miss.'),
        t('The share of hits counts; the bullseyes and the points show beside it.'),
    ],
    input: 'buttons',
    // in an opened attempt: the bullseye in green, the outer bull in amber
    dartTone: (dart) => (dart === 'D25' ? 'is-hit' : dart === 'S25' ? 'is-near' : null),
    buttons: () => [
        // the target for the bullseye, a ring for the outer bull around it
        // what the dart scores big (50, 25), its word under it, as in Treble practice
        { value: 'D25', label: t('Bullseye'), dart: '50' },
        { value: 'S25', label: t('Single'), dart: '25', severity: 'secondary' },
        { value: '0', label: t('Miss'), dart: '✕', severity: 'secondary' },
    ],
    options: [{ key: 'darts', label: t('Darts'), values: [{ value: 30, label: t('30 darts') }, { value: 60, label: t('60 darts') }, { value: 99, label: t('99 darts') }], default: 30 }],
    // a share of a few darts swings more than one of many
    boards: ['darts'],
    init: () => ({ darts: 0, bullseyes: 0, outers: 0 }),
    dart: (state, dart) => {
        state.darts += 1;
        if (dart.number === 25) {
            if (dart.ring === 'D') state.bullseyes += 1;
            else state.outers += 1;
        }
        return state;
    },
    done: (state, { settings }) => state.darts >= settings.darts,
    target: () => t('Bull'),
    hero: () => t('Bull'),
    heroTarget: true,
    // the bullseye or the outer bull: the hit rate after every dart as a curve under the figures
    hit: (dart) => dart.number === 25,
    heroFigures: (state, { settings }) => [[t('Hit rate'), percent(state.bullseyes + state.outers, state.darts)], [t('Bullseyes'), state.bullseyes], [t('Outer bulls'), state.outers], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    status: (state, { settings }) => [[t('Bullseyes'), state.bullseyes], [t('Outer bulls'), state.outers], [t('Darts'), `${state.darts} / ${settings.darts}`]],
    result: (state) => ({ score: Math.round((state.bullseyes + state.outers) / state.darts * 100), bullseyes: state.bullseyes, outers: state.outers, points: state.bullseyes * 50 + state.outers * 25, darts: state.darts }),
    // the same hit rate: more bullseyes first (and so more points)
    tiebreak: (a, b) => bullsOf(b).bullseyes - bullsOf(a).bullseyes || bullsOf(b).points - bullsOf(a).points,
    higherIsBetter: true,
    format: (score) => `${score} %`,
    figures: (result) => [
        [t('Hit rate'), `${result.score} %`],
        [t('Bullseyes'), result.bullseyes],
        [t('Outer bulls'), result.outers],
        [t('Points'), result.points],
    ],
    // the outer bull or the bullseye: a round target as wide as a treble is long, so it takes more
    // darts than one would think: about 37 % for a 50 average, 70 % for 75, 85 % for 90 (the
    // bullseye alone about a third of that at the top, as the pros' checkouts on it)
    // the bot's thrower hits the bull area with 27 to 57 % of its darts (25 to 90); its model is rough at
    // both ends, so the steps lie between it and what players manage (even pros miss a third of them)
    level: { by: t('the hit rate on the bull'), of: (result) => result.score, bands: [15, 25, 35, 45, 55, 65], format: levelPercent },
};

// the rungs of the checkout ladder
const LADDER_BOTTOM = 61;
const LADDER_TOP = 100;

/**
 * Checkout ladder: the finishes from 61 to 100, one visit of three darts
 * each. Checked out: one rung up (100 stays 100); not: one down (not below
 * 61). The highest finish checked out counts. 20 attempts reach 80 at most,
 * 40 reach 100 only without a miss, 60 with up to ten.
 */
export const LADDER = {
    id: 'ladder',
    title: t('Checkout ladder'),
    description: t('Climb the finishes from 61 to 100, one visit each. Check out to go a rung up; miss and you drop one.'),
    rules: [
        t('Start on 61 and check it out with a double in one visit of three darts, as in X01 (a bust ends the visit).'),
        t('Checked out: the next finish is one higher, up to 100. Not checked out: one lower, never below 61.'),
        t('After the attempts set the highest finish checked out counts.'),
    ],
    input: 'board',
    options: [{ key: 'attempts', label: t('Attempts'), values: [{ value: 20, label: t('20 attempts') }, { value: 40, label: t('40 attempts') }, { value: 60, label: t('60 attempts') }], default: 20 }],
    // the attempts set how high one can climb
    boards: ['attempts'],
    init: () => ({ target: LADDER_BOTTOM, left: LADDER_BOTTOM, inAttempt: 0, attempt: 0, done: 0, best: 0, darts: 0 }),
    dart: (state, dart) => {
        state.darts += 1;
        state.inAttempt += 1;
        const after = afterDart(state.left, dart);
        let finished = null;
        if (after.out) finished = true;
        else if (after.bust || state.inAttempt >= 3) finished = false;
        else state.left = after.left;
        if (finished !== null) {
            if (finished) {
                state.done += 1;
                state.best = Math.max(state.best, state.target);
                state.target = Math.min(LADDER_TOP, state.target + 1);
            } else {
                state.target = Math.max(LADDER_BOTTOM, state.target - 1);
            }
            state.attempt += 1;
            state.left = state.target;
            state.inAttempt = 0;
        }
        return state;
    },
    done: (state, { settings }) => state.attempt >= settings.attempts,
    target: (state) => t('Check out {{left}}', { left: state.left }),
    hero: (state) => state.left,
    checkout: (state) => wayOut(state, 3),
    inVisit: (state) => state.inAttempt,
    attemptOf: (state) => state.attempt,
    attemptDartsLeft: (state) => 3 - state.inAttempt,
    // on tiles under what is left and the way out: the highest so far, the attempt and the dart
    heroFigures: (state, { settings, after, visitDarts = 0 }) => [[t('Highest'), (after ?? state).best || '–'], [t('Attempt'), `${state.attempt + 1} / ${settings.attempts}`], [t('Darts'), `${visitDarts} / 3`]],
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 0,
    status: (state, { settings, visitDarts = 0 }) => [[t('Highest'), state.best || '–'], [t('Attempt'), `${state.attempt + 1} / ${settings.attempts}`], [t('Darts'), `${visitDarts} / 3`]],
    result: (state) => ({ score: state.best, done: state.done, attempts: state.attempt, darts: state.darts, last: state.target }),
    higherIsBetter: true,
    // the same highest rung: more checkouts, then fewer darts
    tiebreak: tiebreakBy(() => LADDER, [['done', 1], ['darts', -1]]),
    format: (score) => (score ? String(score) : '–'),
    figures: (result) => [
        [t('Highest checkout'), result.score || '–'],
        [t('Checked out'), `${result.done} / ${result.attempts}`],
        [t('Next finish'), result.last],
    ],
    // the share of the attempts checked out, one visit a finish of 61 and up: about 18 % for a 50
    // average, 37 % for 75 and 48 % for 90, however many attempts. Not the highest checkout: the
    // ladder falls back after every miss, so even a 90 average rarely gets far above 61 and the
    // highest says little about the level
    level: {
        by: t('the checkout rate'),
        of: (result) => (result.attempts ? result.done / result.attempts * 100 : null),
        bands: [3, 10, 15, 25, 35, 45],
        format: levelPercent,
    },
};

// the score a leg of Shortest leg starts from
const LEG_START = 501;

// a finish with one dart at a double: an even 2 to 40, or the bullseye's 50
const onDouble = (left) => (left > 0 && left <= 40 && left % 2 === 0) || left === 50;

/**
 * Shortest leg as a scoresheet: every leg with its visits, as in X01. Each
 * visit with its darts, what it scored (a bust nothing), what it left and
 * whether it checked out; each leg with its darts, its average and the
 * checkout. A leg not finished is last, without a checkout. darts as stored.
 * → [{ darts, average, checkout, done, visits: [{ darts, scored, left, bust, out }] }]
 */
export const shortLegSheet = (darts = []) => {
    const legs = [];
    let leg = null;
    let visit = null;
    let left = LEG_START;
    let visitStart = LEG_START;
    const closeVisit = (extra) => {
        Object.assign(visit, extra);
        leg.visits.push(visit);
        visit = null;
    };
    for (const value of darts) {
        if (!leg) {
            leg = { darts: 0, visits: [], checkout: null, done: false };
            legs.push(leg);
        }
        if (!visit) visit = { darts: [] };
        visit.darts.push(value);
        leg.darts += 1;
        const after = afterDart(left, parseDart(value));
        if (after.out) {
            leg.checkout = visitStart;
            leg.done = true;
            closeVisit({ scored: visitStart, left: 0, bust: false, out: true });
            left = LEG_START;
            visitStart = LEG_START;
            leg = null;
        } else if (after.bust) {
            closeVisit({ scored: 0, left: visitStart, bust: true, out: false });
            left = visitStart;
        } else {
            left = after.left;
            if (visit.darts.length === 3) {
                closeVisit({ scored: visitStart - left, left, bust: false, out: false });
                visitStart = left;
            }
        }
    }
    if (visit) leg.visits.push({ ...visit, scored: visitStart - left, left, bust: false, out: false });
    return legs.map(entry => ({
        ...entry,
        average: Math.round(entry.visits.reduce((sum, row) => sum + row.scored, 0) / entry.darts * 3 * 10) / 10,
    }));
};

/**
 * The 3-dart average of Shortest leg after every visit, over all its legs so
 * far (a bust scores nothing, a checkout may end a visit early); the visit
 * being thrown not yet. To one decimal.
 */
export const shortLegAverages = (darts = []) => {
    const legs = shortLegSheet(darts);
    let points = 0;
    let thrown = 0;
    const averages = [];
    legs.forEach((leg, legIndex) => leg.visits.forEach((visit, visitIndex) => {
        const open = legIndex === legs.length - 1 && !leg.done && visitIndex === leg.visits.length - 1 && visit.darts.length < 3 && !visit.bust;
        if (open) return;
        points += visit.scored;
        thrown += visit.darts.length;
        averages.push(Math.round(points / thrown * 30) / 10);
    }));
    return averages;
};

/**
 * The leg Shortest leg shows: while the darts of the visit that checked it
 * out are not entered yet (ctx.visitDarts), that leg counted down to 0 with its
 * darts and visits; from Enter score on the next one from 501, as in X01.
 */
export const shortLegShown = (state, ctx = {}) => (state.out && ctx.visitDarts > 0
    ? { left: 0, darts: state.legs.at(-1), visits: state.outVisits ?? 0, number: state.legs.length }
    : { left: state.left, darts: state.legDarts, visits: state.legVisits ?? 0, number: state.legs.length + 1 });

/**
 * Shortest leg: legs of 501 with a double out, alone, as in X01 (a bust
 * ends the visit and its points do not count). The fewest darts of a leg
 * count; the darts of every leg show beside them.
 */
export const SHORTEST_LEG = {
    id: 'shortleg',
    title: t('Shortest leg'),
    description: t('Legs of 501 on your own, double out. How few darts do you need?'),
    rules: [
        t('Play the legs set from 501 with a double out, as in X01: a bust ends the visit and its points do not count.'),
        t('Every dart thrown counts for the leg; a nine-darter is perfect.'),
        t('The fewest darts of a leg count; the darts per leg and the average show beside them.'),
    ],
    input: 'board',
    // the average after every visit as a curve under the figures, against the player's usual one
    curve: 'average',
    averages: shortLegAverages,
    options: [{ key: 'legs', label: t('Legs'), values: [{ value: 1, label: t('1 leg') }, { value: 3, label: t('3 legs') }, { value: 5, label: t('5 legs') }, { value: 10, label: t('10 legs') }], default: 3 }],
    // the best of ten legs comes easier than the best of three
    boards: ['legs'],
    // besides the legs, the figures of X01: the first nine darts of every leg, the darts at a double
    // and those that checked out, the visits by their points (best, 100+, 140+, 180), the busts and
    // the highest checkout
    init: () => ({ left: LEG_START, visitStart: LEG_START, inVisit: 0, legDarts: 0, legVisits: 0, scored: 0, out: false, outVisits: 0, darts: 0, legs: [], first9: [], atDouble: 0, doubles: 0, bestVisit: 0, tons: [0, 0, 0], busts: 0, bestCheckout: 0 }),
    dart: (state, dart) => {
        // a visit over: its points among the best and the tons
        const visitOver = (points) => {
            state.scored = (state.scored ?? 0) + points;
            state.bestVisit = Math.max(state.bestVisit ?? 0, points);
            const band = points >= 180 ? 2 : points >= 140 ? 1 : points >= 100 ? 0 : -1;
            if (band >= 0 && state.tons) state.tons[band] += 1;
        };
        state.darts += 1;
        state.legDarts += 1;
        // a new visit of the leg starts with its first dart
        if (state.inVisit === 0) state.legVisits = (state.legVisits ?? 0) + 1;
        state.inVisit += 1;
        // whether this dart bust, so the visit says so as in X01; whether it checked the leg out
        state.bust = false;
        state.out = false;
        if (onDouble(state.left)) state.atDouble = (state.atDouble ?? 0) + 1;
        const after = afterDart(state.left, dart);
        if (after.out) {
            state.doubles = (state.doubles ?? 0) + 1;
            state.bestCheckout = Math.max(state.bestCheckout ?? 0, state.visitStart);
            visitOver(state.visitStart);
            // a leg of nine darts or fewer: all 501 in its first nine
            if (state.legDarts <= 9) state.first9?.push(LEG_START);
            state.legs.push(state.legDarts);
            // the leg just checked out stays in view until its visit is entered (see shortLegShown)
            state.out = true;
            state.outVisits = state.legVisits;
            state.left = LEG_START;
            state.visitStart = LEG_START;
            state.legDarts = 0;
            state.legVisits = 0;
            state.inVisit = 0;
            return state;
        }
        if (after.bust) {
            state.bust = true;
            state.busts = (state.busts ?? 0) + 1;
            visitOver(0);
            state.left = state.visitStart;
            state.inVisit = 0;
        } else {
            state.left = after.left;
            if (state.inVisit === 3) {
                visitOver(state.visitStart - state.left);
                state.inVisit = 0;
                state.visitStart = state.left;
            }
        }
        if (state.legDarts === 9) state.first9?.push(LEG_START - state.left);
        return state;
    },
    done: (state, { settings }) => state.legs.length >= settings.legs,
    // out of a finish's reach: what is left to score
    target: (state, ctx) => {
        const { left } = shortLegShown(state, ctx);
        return left === 0 ? t('Checked out!') : left > 170 ? t('{{left}} left', { left }) : t('Check out {{left}}', { left });
    },
    hero: (state, ctx) => shortLegShown(state, ctx).left,
    // the ways out, as in X01: a finish once in reach, before it what to score on the way down
    checkout: (state) => (state.left >= 2 ? { left: state.left, dartsLeft: 3 - state.inVisit } : null),
    inVisit: (state) => state.inVisit,
    // the last dart bust: the visit is over, its points do not count
    bust: (state) => Boolean(state.bust),
    // the visits of the leg, the one being thrown included
    heroFigures: (state, ctx) => {
        const leg = shortLegShown(state, ctx);
        return [[t('Leg'), `${Math.min(leg.number, ctx.settings.legs)} / ${ctx.settings.legs}`], [t('Darts'), leg.darts], [t('Visits'), leg.visits], [t('Best leg'), state.legs.length ? Math.min(...state.legs) : '–']];
    },
    // the figure the training is judged by, the one that stands out in the header
    heroMain: 3,
    // the average over the darts so far, the visit being thrown included (its curve is under the figures)
    status: (state, ctx) => {
        const leg = shortLegShown(state, ctx);
        return [[t('Leg'), `${Math.min(leg.number, ctx.settings.legs)} / ${ctx.settings.legs}`], [t('Darts'), leg.darts], [t('Visits'), leg.visits], [t('Average'), state.darts ? (((state.scored ?? 0) + state.visitStart - state.left) / state.darts * 3).toFixed(1) : '–'], [t('Best leg'), state.legs.length ? Math.min(...state.legs) : '–']];
    },
    result: (state) => ({
        score: Math.min(...state.legs),
        legs: state.legs,
        darts: state.darts,
        // the points of every leg over all the darts, as the average of X01
        average: Math.round(LEG_START * state.legs.length / state.darts * 3 * 10) / 10,
        // the average of the first nine darts of the legs
        first9: state.first9.length ? Math.round(state.first9.reduce((sum, points) => sum + points, 0) / state.first9.length / 3 * 10) / 10 : null,
        atDouble: state.atDouble,
        doubles: state.doubles,
        bestVisit: state.bestVisit,
        tons: state.tons,
        busts: state.busts,
        bestCheckout: state.bestCheckout,
    }),
    higherIsBetter: false,
    // the same best leg: the better average over all legs
    tiebreak: tiebreakBy(() => SHORTEST_LEG, [['average', 1]]),
    format: (score) => tn(score, '{{count}} dart', '{{count}} darts'),
    // the scoring (average, first nine, the best visits) and the finishing (darts at a double, the
    // highest checkout, the busts); a result saved before these were kept shows the first four
    figures: (result) => [
        [t('Best leg'), result.score],
        [t('Darts per leg'), (result.darts / result.legs.length).toFixed(1)],
        [t('Average'), Number(result.average).toFixed(1)],
        ...(result.atDouble === undefined ? [[t('Legs'), result.legs.join(' · ')]] : [
            [t('First 9 average'), result.first9 == null ? '–' : Number(result.first9).toFixed(1)],
            // the darts at a double that checked out: 30 % (3 / 10)
            [t('Checkout rate'), result.atDouble ? `${percent(result.doubles, result.atDouble)} (${result.doubles} / ${result.atDouble})` : '–'],
            [t('Highest checkout'), result.bestCheckout || '–'],
            [t('Highest visit'), result.bestVisit || '–'],
            [t('100+ · 140+ · 180'), result.tons.join(' · ')],
            [t('Busts'), result.busts],
        ]),
    ],
    // the end of the training, where the darts were entered: what the big number is, the legs, three
    // figures big against the player's usual, and the rest on one line (those at 0 left out)
    over: {
        // a result saved before the figures of X01 keeps the tiles
        available: (result) => result.atDouble !== undefined,
        label: (result) => (result.legs.length === 1 ? t('One leg') : t('Shortest of {{count}} legs', { count: result.legs.length })),
        legs: (result) => result.legs,
        kpis: [
            { label: t('Average'), of: (result) => result.average ?? null, format: (value) => Number(value).toFixed(1) },
            { label: t('First 9 average'), of: (result) => result.first9 ?? null, format: (value) => Number(value).toFixed(1) },
            {
                label: t('Checkout rate'),
                of: (result) => (result.atDouble ? result.doubles / result.atDouble * 100 : null),
                format: (value) => `${Math.round(value)} %`,
                detail: (result) => (result.atDouble ? t('{{hit}} of {{darts}} darts at a double', { hit: result.doubles, darts: result.atDouble }) : null),
            },
        ],
        facts: (result) => [
            [t('Highest checkout'), result.bestCheckout],
            [t('Highest visit'), result.bestVisit],
            [t('100+'), result.tons?.[0]],
            [t('140+'), result.tons?.[1]],
            [t('180'), result.tons?.[2]],
            [t('Busts'), result.busts],
        ].filter(([, value]) => value),
    },
    // the visits of every leg on the scoreboard (see legSheet)
    legSheet: (darts) => shortLegSheet(darts),
    // the best leg of the simulated thrower, by the legs played: in three legs about 24 darts for a 50
    // average, 17 for 75, 14 for 90 (as the developer had set it: 24, 17 and 13 for 50, 75 and 95)
    level: { by: t('the darts in the best leg'), of: (result) => result.score, bands: (result, settings) => SHORTEST_LEG_BANDS[settings?.legs] ?? SHORTEST_LEG_BANDS[3], lowerIsBetter: true },
};

export const TRAININGS = [BOBS_27, CHECKOUT_121, RANDOM_CHECKOUTS, SCORING, DOUBLES_AROUND, CATCH_40, SINGLES, TREBLES, BULLS, LADDER, SHORTEST_LEG];
export const trainingOf = (id) => TRAININGS.find(training => training.id === id) ?? null;

/**
 * Why the settings of a training cannot be played, or null: every option one
 * of its values (a missing one is the default), nothing the training does not
 * know, and what it fixes at the start as it would (Random checkouts: a finish
 * for every attempt). The API refuses a training with such settings.
 */
export const settingsProblem = (definition, settings) => {
    if (settings === undefined || settings === null) return settingsProblem(definition, {});
    if (typeof settings !== 'object' || Array.isArray(settings)) return 'settings must be an object.';
    const options = definition.options ?? [];
    const prepared = definition.prepared ?? {};
    for (const [key, value] of Object.entries(settings)) {
        const option = options.find(entry => entry.key === key);
        if (option && !option.values.some(entry => entry.value === value)) return `${key} must be one of: ${option.values.map(entry => entry.value).join(', ')}.`;
        if (!option && !Object.hasOwn(prepared, key)) return `${key} is not a setting of this training.`;
    }
    const full = settingsOf(definition, settings);
    const wrong = Object.entries(prepared).find(([key, valid]) => !valid(full[key], full));
    return wrong ? `${wrong[0]} is not what this training draws at its start.` : null;
};

/**
 * The settings that split a training's scoreboard, with their values: a score
 * is only compared (the scoreboard, records and "new best", the trend, a
 * weekly goal) with those of the same, as 140 in 121 Checkout cannot be
 * reached in 10 attempts. Each definition lists them in "boards"; a setting
 * an older training does not have is the default. { attempts: 20, darts: 9 },
 * {} for a training with one board.
 */
export const boardOf = (definition, settings = {}) => Object.fromEntries((definition?.boards ?? []).map(key => {
    const option = definition.options.find(entry => entry.key === key);
    const value = settings?.[key];
    if (value === undefined || value === null) return [key, option.default];
    // a value of the options as the option has it (an older one kept as text too); one it does not know stays apart
    return [key, option.values.find(entry => String(entry.value) === String(value))?.value ?? value];
}));

// a board as one key: "attempts:20|darts:9", '' for a training with one board
export const boardKeyOf = (definition, settings) => Object.entries(boardOf(definition, settings)).map(([key, value]) => `${key}:${value}`).join('|');

// a board in words, one per setting: ['20 attempts', '9 darts'] ([] for one board)
export const boardLabels = (definition, settings) => Object.entries(boardOf(definition, settings))
    .map(([key, value]) => definition.options.find(entry => entry.key === key).values.find(entry => entry.value === value)?.label ?? String(value));

// the board of the default settings: the one to show when nothing else says which
export const defaultBoardKey = (definition) => boardKeyOf(definition, {});

/**
 * The scores a weekly goal "{{target}} or better" can ask for in a training on
 * a board: the lowest and highest a result can be (121 Checkout from 121 up
 * to one higher for every attempt after the first; the ladder from 61 up to
 * 100 or what the attempts reach; shares in percent; in Doubles around the
 * board and Shortest leg fewer darts are better, from 21 and 9), and the
 * number a new goal starts with. { min, max, start }
 */
const GOAL_RANGES = {
    bobs27: () => ({ min: 1, max: 27 + 3 * DOUBLE_TARGETS.reduce((sum, number) => sum + doubleValue(number), 0), start: 100 }),
    checkout121: ({ attempts }) => ({ min: 121, max: 121 + attempts - 1, start: 125 }),
    randomcheckouts: () => ({ min: 1, max: 100, start: 30 }),
    scoring: () => ({ min: 1, max: 180, start: 50 }),
    doublesaround: () => ({ min: DOUBLE_TARGETS.length, max: 1000, start: 60 }),
    catch40: () => ({ min: 1, max: 120, start: 40 }),
    singles: () => ({ min: 1, max: 100, start: 60 }),
    trebles: () => ({ min: 1, max: 100, start: 15 }),
    bulls: () => ({ min: 1, max: 100, start: 20 }),
    ladder: ({ attempts }) => ({ min: LADDER_BOTTOM, max: Math.min(LADDER_TOP, LADDER_BOTTOM + attempts - 1), start: 70 }),
    shortleg: () => ({ min: 9, max: 1000, start: 24 }),
};
export const goalRange = (definition, settings = {}) => {
    const range = GOAL_RANGES[definition?.id]?.(boardOf(definition, settings)) ?? { min: 1, max: 10000, start: 100 };
    return { ...range, start: Math.min(range.max, Math.max(range.min, range.start)) };
};

/**
 * The places of attempts best first: the same score shares a place (two at 130
 * are both 1st, the next is 3rd), unless the training's own tiebreak tells
 * them apart (Bob's 27: further on the board). better(a, b): the order of the
 * list, 0 for the same.
 */
export const placesOf = (list, better) => {
    const places = [];
    list.forEach((entry, index) => {
        places.push(index > 0 && better(entry, list[index - 1]) === 0 ? places[index - 1] : index + 1);
    });
    return places;
};
