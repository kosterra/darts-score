// How a player finishes and scores, learned from their X01 games, with what
// they set themselves taking precedence: the doubles they hit best and the
// treble they throw at most.

import { learnedDoubles, rankDoubles } from '../rules/doubles.js';

export const DOUBLES = [...Array.from({ length: 20 }, (_, index) => `D${index + 1}`), 'D25'];
export const MAIN_TREBLES = ['T20', 'T19', 'T18'];

// hits in the 20 and the 19 bed before the main treble is learned, and how clearly the 19 must lead
const MIN_BED_HITS = 60;
const T19_LEAD = 1.3;

const model = (game, playerId) => game.playerModels?.[playerId] ?? {};

/**
 * The player's checkout profile from their X01 games and preferences:
 * { doubles: [{ double, hit, total, rate, few }] best first (see rules/doubles.js), doubleDarts,
 *   doubleOrder (the doubles to finish on, best first: the set ones, or else up to
 *   three learned among the popular doubles; the usual order follows in the ways out), favouriteDouble,
 *   favouriteDoubles (the up to three the player set, in their order),
 *   doubleSource ('set' | 'history' | null), mainTreble, trebleSource,
 *   learnedDouble, learnedTreble (what the games say, whatever was set) }
 */
export const checkoutProfile = (games, playerId, preferences = {}) => {
    const totals = new Map();
    let doubleDarts = 0;
    const beds = { 20: 0, 19: 0 };

    for (const game of games) {
        const playerModel = model(game, playerId);
        for (const [section, figures] of Object.entries(playerModel.checkout?.sections ?? {})) {
            const total = Number(figures?.total) || 0;
            if (!total) continue;
            const name = `D${section}`;
            const entry = totals.get(name) ?? { double: name, hit: 0, total: 0 };
            entry.hit += Number(figures.hit) || 0;
            entry.total += total;
            totals.set(name, entry);
            doubleDarts += total;
        }
        for (const [field, count] of Object.entries(playerModel.hit ?? {})) {
            const bed = Number(field.slice(1));
            if (bed === 20 || bed === 19) beds[bed] += Number(count) || 0;
        }
    }

    const doubles = rankDoubles([...totals.values()]);
    const learned = learnedDoubles(doubles);

    // the favourite, second and third favourite double the player set, in order: a choice left
    // on automatic ends the list (a third without a second does not count), each double once
    const setDoubles = [];
    for (const double of [preferences.favouriteDouble, preferences.secondDouble, preferences.thirdDouble]) {
        if (!DOUBLES.includes(double)) break;
        if (!setDoubles.includes(double)) setDoubles.push(double);
    }
    // what the player set decides alone; the games only when nothing is set
    const doubleOrder = setDoubles.length ? setDoubles : learned;

    const setTreble = MAIN_TREBLES.includes(preferences.mainTreble) ? preferences.mainTreble : null;
    const learnedTreble = beds[20] + beds[19] >= MIN_BED_HITS
        ? (beds[19] >= beds[20] * T19_LEAD ? 'T19' : 'T20')
        : null;

    return {
        doubles,
        doubleDarts,
        doubleOrder,
        favouriteDouble: doubleOrder[0] ?? null,
        favouriteDoubles: setDoubles,
        doubleSource: setDoubles.length ? 'set' : learned.length ? 'history' : null,
        mainTreble: setTreble ?? learnedTreble,
        trebleSource: setTreble ? 'set' : learnedTreble ? 'history' : null,
        learnedDouble: learned[0] ?? null,
        learnedTreble,
    };
};
