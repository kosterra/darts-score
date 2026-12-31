import db from '../models/db.model.js';

/**
 * Connections between clubs (see models/club.link.model.js). A connection lets
 * either club invite the other into a shared tournament or league; it grants no other
 * access to the club's players, games or statistics.
 */

// the two club ids sorted, so a pair is stored once whichever side asks
export const sortedPair = (a, b) => [String(a), String(b)].sort();
export const pairKey = (a, b) => sortedPair(a, b).join('_');

// the other club of a connection, from the point of view of one of its clubs
export const otherClub = (link, clubId) => link.clubs.map(String).find(id => id !== String(clubId)) ?? null;

/**
 * The ids of the clubs a club is connected to (accepted connections only),
 * as an array of strings.
 */
export const connectedClubIds = async (clubId) => {
    const links = await db.clubLink.find({ clubs: clubId, status: 'accepted' }, 'clubs').lean();
    return links.map(link => otherClub(link, clubId)).filter(Boolean);
};

/**
 * Which connected clubs are invited to a shared tournament or league, from a
 * body: undefined leaves them unchanged; only clubs the host is connected
 * with are kept. Throws (422) when an unconnected club is named.
 */
export const checkInvitedClubs = async (hostId, body) => {
    if (body.invitedClubs === undefined) return undefined;
    const ids = Array.isArray(body.invitedClubs) ? [...new Set(body.invitedClubs.map(String))].filter(id => db.mongoose.isValidObjectId(id)) : [];
    if (!ids.length) return [];
    const connected = new Set(await connectedClubIds(hostId));
    if (ids.some(id => !connected.has(id))) {
        throw Object.assign(new Error('You can only invite clubs you are connected with.'), { status: 422 });
    }
    return ids;
};

/**
 * The ids of the connected clubs that let a club add their players to its
 * games (see sharesPlayers of a connection), as strings.
 */
export const clubsSharingPlayersWith = async (clubId) => {
    const links = await db.clubLink.find({ clubs: clubId, status: 'accepted', sharesPlayers: { $exists: true, $ne: [] } }, 'clubs sharesPlayers').lean();
    return links.map(link => ({ other: otherClub(link, clubId), sharing: link.sharesPlayers.map(String) }))
        .filter(({ other, sharing }) => other && sharing.includes(other))
        .map(({ other }) => other);
};

/**
 * The players of a game a club may store: its members, and players of
 * connected clubs that share their players with it. → { ok, guestClubs }:
 * guestClubs the clubs of the players who are not members.
 */
export const checkGamePlayers = async (playerIds, clubId) => {
    const ids = [...new Set((playerIds ?? []).map(String))];
    if (!ids.every(id => db.mongoose.isValidObjectId(id))) return { ok: false, guestClubs: [] };
    const players = await db.player.find({ _id: { $in: ids } }, 'clubs guest anonymizedAt').lean();
    if (players.length !== ids.length) return { ok: false, guestClubs: [] };
    const others = players.filter(player => !(player.clubs ?? []).map(String).includes(String(clubId)));
    if (!others.length) return { ok: true, guestClubs: [] };
    const sharing = new Set(await clubsSharingPlayersWith(clubId));
    const guestClubs = new Set();
    for (const player of others) {
        const club = player.guest || player.anonymizedAt ? null : (player.clubs ?? []).map(String).find(id => sharing.has(id));
        if (!club) return { ok: false, guestClubs: [] };
        guestClubs.add(club);
    }
    return { ok: true, guestClubs: [...guestClubs] };
};

/**
 * True when the two clubs have an accepted connection.
 */
export const areConnected = async (a, b) => {
    if (String(a) === String(b)) return false;
    return Boolean(await db.clubLink.exists({ pair: pairKey(a, b), status: 'accepted' }));
};
