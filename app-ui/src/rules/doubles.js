// How good a player is on each double, from their darts at doubles: shared by
// the API (the checkout profile, whose doubles the ways out finish on) and
// the app (the doubles chart).

// the doubles of the usual ways out: only these are learned as a player's own
export const POPULAR_DOUBLES = ['D20', 'D16', 'D18', 'D8', 'D12', 'D10', 'D14', 'D4', 'D6'];
// darts at one double before it is ranked, and at all doubles before any is learned
export const MIN_DARTS_PER_DOUBLE = 15;
export const MIN_DOUBLE_DARTS = 40;
// how many doubles are learned, as many as a player can set
export const LEARNED_DOUBLES = 3;
// each rate is pulled towards the player's own rate at all doubles, as if this
// many more darts had gone at the double at that rate: a few lucky darts do not lead
const PULL_DARTS = 20;

/**
 * The doubles best first: [{ double, hit, total, rate (percent, one decimal),
 * few (fewer darts than MIN_DARTS_PER_DOUBLE) }]. Those with enough darts
 * come first, by their rate pulled towards the player's own; then the others
 * by their darts. entries: [{ double, hit, total }].
 */
export const rankDoubles = (entries) => {
    const counted = entries.filter(entry => Number(entry.total) > 0);
    const hits = counted.reduce((sum, entry) => sum + Number(entry.hit || 0), 0);
    const darts = counted.reduce((sum, entry) => sum + Number(entry.total), 0);
    const own = darts ? hits / darts : 0;
    // each with the estimate it is ranked by, kept beside it
    return counted
        .map(entry => {
            const hit = Number(entry.hit) || 0;
            const total = Number(entry.total);
            return { entry: { ...entry, hit, total, rate: Math.round(hit / total * 1000) / 10, few: total < MIN_DARTS_PER_DOUBLE }, estimate: (hit + PULL_DARTS * own) / (total + PULL_DARTS) };
        })
        .sort((a, b) => Number(a.entry.few) - Number(b.entry.few)
            || (a.entry.few ? b.entry.total - a.entry.total : b.estimate - a.estimate || b.entry.total - a.entry.total)
            || String(a.entry.double).localeCompare(String(b.entry.double)))
        .map(({ entry }) => entry);
};

/**
 * The doubles learned as the player's own, best first (at most three): among
 * the popular doubles with enough darts and a hit, once there are enough darts
 * at doubles at all. ranked: from rankDoubles.
 */
export const learnedDoubles = (ranked) => {
    const darts = ranked.reduce((sum, entry) => sum + entry.total, 0);
    if (darts < MIN_DOUBLE_DARTS) return [];
    return ranked.filter(entry => !entry.few && entry.hit > 0 && POPULAR_DOUBLES.includes(entry.double)).slice(0, LEARNED_DOUBLES).map(entry => entry.double);
};
