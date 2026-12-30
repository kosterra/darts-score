import { getBadge, getShameBadge } from './badges.js';
import { deliverQuietly, deliverToContacts } from './notify.js';
import { SHIRT_DESIGNS } from './shirts.js';

/**
 * The notifications about a player's own progress: badges, the Hall of
 * Shame, levels, records and the club rating. A player with a login gets them
 * as they chose; one without, at the address their club keeps, if the club's
 * admins chose these mails.
 */

// to the account of the player, or to the address their club keeps
export const tellPlayer = async (player, notices) => {
    if (!notices.length) return;
    if (player.user) {
        // eslint-disable-next-line no-unused-vars
        await deliverQuietly(notices.map(({ contactTitle, ...notice }) => ({ ...notice, user: player.user })));
    } else if (!player.guest) {
        await deliverToContacts(notices.map(({ contactTitle, ...notice }) => ({ ...notice, title: contactTitle ?? notice.title, player: player._id })))
            .catch(() => {});
    }
};

const key = (entry) => `${entry.badge}|${entry.sourceId ?? ''}`;

/**
 * What a badge sync changed for a player, as notifications: the badges just
 * earned, the Hall of Shame badges they got and washed off, and a new level.
 * before / after: { shame, washes } of the player.
 */
export const progressNotices = (player, { fresh = [], shameBefore = [], shameAfter = [], washesBefore = [], washesAfter = [], level = null }) => {
    const nickname = player.nickname;
    const notices = [];
    const club = player.clubs?.[0] ?? null;
    for (const entry of fresh) {
        const badge = getBadge(entry.badge);
        if (!badge) continue;
        notices.push({
            kind: 'badgeEarned',
            title: `You earned the badge ${badge.title}`,
            contactTitle: `${nickname} earned the badge ${badge.title}`,
            body: badge.description,
            link: `/badges/${player._id}`,
            club,
        });
    }
    const had = new Set(shameBefore.map(key));
    // still in the Hall of Shame for this badge (an earlier one not washed off since): not told
    // again, so a beginner who busts Bob's 27 again and again hears it once, until it is washed off
    const stillIn = (entry) => {
        const at = new Date(entry.at).getTime();
        const earlier = shameAfter.filter(item => item.badge === entry.badge && item !== entry && new Date(item.at).getTime() < at);
        if (!earlier.length) return false;
        const last = Math.max(...earlier.map(item => new Date(item.at).getTime()));
        return !washesAfter.some(wash => wash.badge === entry.badge && new Date(wash.at).getTime() >= last && new Date(wash.at).getTime() <= at);
    };
    for (const entry of shameAfter.filter(item => !had.has(key(item)) && !stillIn(item))) {
        const badge = getShameBadge(entry.badge);
        if (!badge) continue;
        notices.push({
            kind: 'shameGot',
            title: `You landed in the Hall of Shame: ${badge.title}`,
            body: badge.description,
            link: `/badges/${player._id}`,
            club,
        });
    }
    const washed = new Set(washesBefore.map(key));
    for (const entry of washesAfter.filter(item => !washed.has(key(item)))) {
        const badge = getShameBadge(entry.badge);
        if (!badge) continue;
        notices.push({
            kind: 'shameWashed',
            title: `You washed off ${badge.title}`,
            body: badge.wash ?? badge.description,
            link: `/badges/${player._id}`,
            club,
        });
    }
    if (level) {
        // a level that opens shirts of one's own says so, and leads to choosing one
        const shirts = SHIRT_DESIGNS.some(design => design.level === level.index && design.level > 1);
        notices.push({
            kind: 'levelUp',
            title: `You are now a ${level.name}`,
            contactTitle: `${nickname} is now a ${level.name}`,
            body: shirts
                ? 'Your level opens new shirts with your nickname on the back: choose yours in your settings under Player.'
                : 'Your level grew with your games, wins, badges and skill.',
            link: shirts ? '/profile#player' : '/me',
            club,
        });
    }
    return notices;
};

/**
 * A training with the board its record is on (the settings that split its
 * scoreboard, see boardLabels): "121 Checkout with 30 attempts and 9 darts",
 * the title alone for a training with one board. Words of their own (not
 * "121 Checkout (30 attempts, 9 darts)") so they translate part by part.
 */
export const trainingOnBoard = (title, labels = []) => {
    if (labels.length === 1) return `${title} with ${labels[0]}`;
    if (labels.length === 2) return `${title} with ${labels[0]} and ${labels[1]}`;
    return title;
};

/**
 * After a training: a new personal best (told when someone else entered it,
 * e.g. the scorer of the club night) and a club record taken from someone
 * else (told to them). better(a, b): whether score a beats b; format: the
 * score as shown, e.g. "41.2 s"; previousBest / clubBest: the trainings that
 * held them, or null; board: the labels of the settings the record is on.
 */
export const noteTrainingRecords = async ({ req, player, title: name, board = [], score, better, format = String, previousBest, clubBest, link }) => {
    const db = (await import('../models/db.model.js')).default;
    const club = req.club._id;
    const title = trainingOnBoard(name, board);
    if (previousBest && better(score, previousBest.score) && String(player.user ?? '') !== String(req.user?._id ?? '')) {
        await tellPlayer(player, [{
            kind: 'personalBest',
            title: `New personal best in ${title}: ${format(score)}`,
            contactTitle: `${player.nickname} set a new personal best in ${title}: ${format(score)}`,
            body: `Your best before: ${format(previousBest.score)}.`,
            link,
            club,
        }]);
    }
    // a record from trainings the others do not see stays quiet
    const holderId = clubBest?.player?.id;
    if (!clubBest || !holderId || holderId === String(player._id) || player.privateTrainings || !better(score, clubBest.score)) return;
    const holder = await db.player.findById(holderId);
    if (!holder) return;
    await tellPlayer(holder, [{
        kind: 'recordBeaten',
        title: `${player.nickname} beat your club record in ${title}`,
        contactTitle: `${player.nickname} beat the club record of ${holder.nickname} in ${title}`,
        body: `${format(score)} against your ${format(clubBest.score)}.`,
        link,
        club,
    }]);
};

/**
 * Who moved up past whom in the club rating with a game: [{ id, place,
 * passed: [ids] }] for the players of the game who climbed, and per player
 * passed the ones who passed them. The places are those of the club's board
 * (board(ratings) → [{ player }], see ratingBoard): its members with a
 * settled rating who played lately, ties broken as there.
 * tallies: the club's game tallies; sourceId: the game.
 */
export const ratingMoves = (tallies, sourceId, { clubRatings, board }) => {
    const game = tallies.find(tally => tally.sourceId === sourceId);
    if (!game || game.friendly || !(game.winners ?? []).length) return { climbed: [], passedBy: new Map(), after: [] };
    const placesOf = (ratings) => board(ratings).map(row => row.player);
    const before = placesOf(clubRatings(tallies.filter(tally => tally.sourceId !== sourceId)));
    const after = placesOf(clubRatings(tallies));
    const passedBy = new Map();
    const climbed = [];
    for (const id of new Set((game.players ?? []).map(String))) {
        const from = before.indexOf(id);
        const to = after.indexOf(id);
        // ranked before and after, and higher now
        if (from < 0 || to < 0 || to >= from) continue;
        // ahead before, behind now
        const passed = before.slice(0, from).filter(other => after.indexOf(other) > to);
        if (!passed.length) continue;
        climbed.push({ id, place: to + 1, passed });
        for (const other of passed) passedBy.set(other, [...(passedBy.get(other) ?? []), id]);
    }
    return { climbed, passedBy, after };
};

/**
 * After a game that counts for the club rating: the players of the game who
 * climbed hear whom they passed, and those they passed hear it too.
 */
export const noteRatingChanges = async (clubId, sourceId) => {
    const db = (await import('../models/db.model.js')).default;
    const { clubRatings, ratingTallies, ratingBoard } = await import('./compare.js');
    const [tallies, members] = await Promise.all([
        ratingTallies(clubId),
        db.player.find({ clubs: clubId, guest: { $ne: true } }, '_id').lean(),
    ]);
    const memberIds = members.map(member => String(member._id));
    // the places as the club's board shows them, now
    const now = new Date();
    const { climbed, passedBy, after } = ratingMoves(tallies, sourceId, { clubRatings, board: (ratings) => ratingBoard(ratings, memberIds, { now }) });
    if (!climbed.length) return;
    const ids = [...new Set([...climbed.map(entry => entry.id), ...passedBy.keys()])];
    const players = new Map((await db.player.find({ _id: { $in: ids } })).map(player => [String(player._id), player]));
    const name = (id) => players.get(id)?.nickname ?? '?';
    for (const { id, place, passed } of climbed) {
        const player = players.get(id);
        if (!player) continue;
        await tellPlayer(player, [{
            kind: 'ratingPassed',
            title: `You moved up to place ${place} in the club rating`,
            body: `You passed ${passed.map(name).join(', ')}.`,
            link: '/me',
            club: clubId,
        }]);
    }
    for (const [id, by] of passedBy) {
        const player = players.get(id);
        if (!player) continue;
        await tellPlayer(player, [{
            kind: 'ratingPassedBy',
            title: `${by.map(name).join(', ')} passed you in the club rating`,
            body: `You are now place ${after.indexOf(id) + 1}.`,
            link: '/me',
            club: clubId,
        }]);
    }
};
