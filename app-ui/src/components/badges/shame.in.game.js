// as the API counts them (app-api/src/utils/badges.js): a last place and a
// first one out need so many players
const MIN_PLAYERS_FOR_LAST = 3;

/**
 * Which shame badges a game or training is about: those a player can get in
 * it, or wash off in it. "kind" is the game's or training's id (x01, cricket,
 * killer, bobs27 …), "players" how many play (a bot counts, as for the
 * badges), "doubleOut" whether an X01 game is played out on a double.
 *
 * X01: the visits, the finishes and the legs, and with an opponent the match.
 * Killer, Shanghai, Halve-It, Golf, Tactics: their own; Bob's 27 its bust.
 * Every game against someone: the losing streak (Cold Spell), with three or
 * more the last place (Wooden Spoon). The other trainings: none.
 */
export const shameBadgesIn = (kind, { players = 1, doubleOut = true } = {}) => {
    const against = players >= 2;
    const many = players >= MIN_PLAYERS_FOR_LAST;
    const own = {
        x01: [
            'bedAndBreakfast', 'madhouse', 'nothingDoing', 'bustMaster',
            ...(doubleOut ? ['stuckOnTheDouble'] : []),
            ...(against ? ['whitewashed', 'bottledIt'] : []),
        ],
        // out first needs three, a Killer won washes it off
        killer: ['friendlyFire', ...(against ? ['firstBlood'] : [])],
        // lost to an instant Shanghai, washed off by one of your own (also alone)
        shanghai: ['shanghaied'],
        halveit: ['halfWit'],
        golf: ['inTheRough'],
        tactics: ['lockedOut'],
        bobs27: ['bobsBust'],
    }[kind] ?? [];
    const TRAININGS = ['bobs27', 'checkout121', 'randomcheckouts', 'scoring', 'doublesaround', 'catch40', 'singles', 'trebles', 'bulls', 'ladder', 'shortleg', 'atc'];
    const game = !TRAININGS.includes(kind);
    return new Set([
        ...own,
        ...(game && against ? ['coldSpell'] : []),
        ...(game && many ? ['woodenSpoon'] : []),
    ]);
};

/**
 * Of the shame badges a player holds, those this game or training is about.
 */
export const shameHeldIn = (held, kind, options) => {
    const about = shameBadgesIn(kind, options);
    return held.filter(badge => about.has(badge.id));
};
