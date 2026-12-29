import { useEffect, useState } from 'react';

import StatsService from '../../../services/stats.service';

// a player's statistics are loaded once for all widgets that show them, and again after a while
const KEEP_MS = 60 * 1000;
const cache = new Map();

const load = (playerId) => {
    const known = cache.get(playerId);
    if (known && Date.now() - known.at < KEEP_MS) return known.promise;
    const promise = StatsService.loadPlayerStats(playerId).catch(() => ({}));
    cache.set(playerId, { at: Date.now(), promise });
    return promise;
};

/**
 * A player's statistics (StatsService.loadPlayerStats, all their games in
 * the club) for the widgets of their own dashboard; undefined while loading.
 */
export const usePlayerStats = (playerId) => {
    const [stats, setStats] = useState(undefined);
    useEffect(() => {
        if (!playerId) return undefined;
        let cancelled = false;
        load(playerId).then(loaded => { if (!cancelled) setStats(loaded ?? {}); });
        return () => { cancelled = true; };
    }, [playerId]);
    return stats;
};
