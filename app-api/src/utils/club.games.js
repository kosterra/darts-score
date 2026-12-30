/**
 * The games a club counts in its analytics: those it played itself, and the
 * matches its players played in a shared tournament of a connected club
 * (stored with the host club, the guest clubs in guestClubs). Writing, deleting
 * and running a game stay with the club that stored it.
 */
export const clubGamesFilter = (clubId) => ({ $or: [{ club: clubId }, { guestClubs: clubId }] });

/**
 * A query of games narrowed to those a club counts, kept apart from any $or
 * the query has already.
 */
export const inClubGames = (query, clubId) => ({ ...query, $and: [...(query?.$and ?? []), clubGamesFilter(clubId)] });

/**
 * The guest clubs of a match of a shared tournament: the clubs its players
 * entered for, other than the host. [] in a tournament of one club.
 */
export const guestClubsOf = (tournament, players) => {
    const host = String(tournament.club);
    const ids = players.map(String);
    const clubs = (tournament.entries ?? [])
        .filter(entry => ids.includes(String(entry.player)) && entry.club && String(entry.club) !== host)
        .map(entry => String(entry.club));
    return [...new Set(clubs)];
};

/**
 * The players of a game whose figures a club counts: everyone in its own
 * games; in a match of a shared tournament only those known in the club
 * (known: a Set of player ids), not the other club's.
 */
export const countedPlayers = (game, known) => {
    const ids = (game.players ?? []).map(String);
    return game.guestClubs?.length ? ids.filter(id => known.has(id)) : ids;
};

// a game as a club counts it: a shared match with only the club's own players (see countedPlayers)
export const ownView = (game, known) => (game.guestClubs?.length ? { ...game, players: countedPlayers(game, known) } : game);
