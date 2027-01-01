// as the API counts them (app-api/src/utils/badges.js): a last place and a
// first one out need so many players
const MIN_PLAYERS_FOR_LAST = 3;

/**
 * Which shame badges a game or training is about: those a player can get in
 * it, or wash off in it. "kind" is the game's or training's id (x01, cricket,
 * killer, bobs27 …), "players" how many play (a bot counts, as for the
 * badges), "doubleOut" whether an X01 game is played out on a double.
 *
 * X01: the visits, the finishes and the legs. X01, Cricket, Elimination and
 * Around the Clock each have their own of the match (Whitewashed, Bottled It)
 * and, against someone, the losing streak (Cold Spell) and with three or more
 * the last place (Wooden Spoon): "cricketColdSpell" … Killer, Shanghai,
 * Halve-It, Golf, Tactics: their own; Bob's 27 its bust. The other trainings: none.
 */
// the games with the match badges of their own, and the prefix of their ids (X01 has the plain ones)
const OWN_GAMES = { x01: '', cricket: 'cricket', elimination: 'elimination', clock: 'clock' };
const ownId = (kind, id) => (OWN_GAMES[kind] ? `${OWN_GAMES[kind]}${id[0].toUpperCase()}${id.slice(1)}` : id);

export const shameBadgesIn = (kind, { players = 1, doubleOut = true } = {}) => {
    const against = players >= 2;
    const many = players >= MIN_PLAYERS_FOR_LAST;
    const own = {
        x01: [
            'bedAndBreakfast', 'madhouse', 'nothingDoing', 'bustMaster',
            ...(doubleOut ? ['stuckOnTheDouble'] : []),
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
    const match = kind in OWN_GAMES;
    return new Set([
        ...own,
        ...(match && against ? ['whitewashed', 'bottledIt', 'coldSpell'].map(id => ownId(kind, id)) : []),
        ...(match && many ? [ownId(kind, 'woodenSpoon')] : []),
    ]);
};

/**
 * Of the shame badges a player holds, those this game or training is about.
 */
export const shameHeldIn = (held, kind, options) => {
    const about = shameBadgesIn(kind, options);
    return held.filter(badge => about.has(badge.id));
};
