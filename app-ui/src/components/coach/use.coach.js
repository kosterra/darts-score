import { useEffect, useState } from 'react';

import RulesService from '../../services/rules.service';
import StatsService from '../../services/stats.service';
import { useAuth } from '../../utils/auth.context';
import { useMyPlayers, playerInClub } from '../../utils/use.my.players';
import { AIM_KINDS, DOUBLE_KINDS, coachOf } from './coach';

// the newest trainings of each kind the coach looks at
const PER_KIND = 20;

/**
 * The coach of the user in the club chosen at the top, from their own
 * trainings (Singles practice, Treble practice and Scoring, Bob's 27 and
 * Doubles around the board, X01 against the bot), with the player's statistics
 * it read them from: { player, coach, stats }. coach and stats are null while
 * loading; player is null for someone who does not play in the club.
 */
export const useCoach = () => {
    const { activeClub, isGlobalAdmin } = useAuth();
    const player = playerInClub(useMyPlayers(!isGlobalAdmin), activeClub?.id);
    const [loaded, setLoaded] = useState({ coach: null, stats: null });

    useEffect(() => {
        if (!player?.id) return undefined;
        let current = true;
        const trainings = (kind) => RulesService.loadTrainings(kind, null, { player: player.id, limit: PER_KIND }).catch(() => []);
        Promise.all([
            Promise.all(AIM_KINDS.map(trainings)),
            Promise.all(DOUBLE_KINDS.map(trainings)),
            StatsService.loadPlayerStats(player.id).catch(() => null),
        ]).then(([aim, doubles, stats]) => {
            if (!current) return;
            // newest first across the kinds
            const newest = (lists) => lists.flat().filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
            setLoaded({ coach: coachOf({ aim: newest(aim), doubles: newest(doubles), bot: stats?.trainingSummary?.bot ?? null }), stats });
        });
        return () => { current = false; };
    }, [player?.id]);

    return { player, ...loaded };
};
