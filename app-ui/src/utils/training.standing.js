import { boardKeyOf } from '../rules/trainings';
import { replayTraining } from '../rules/engine';
import { judgeLevel, LEVELS } from '../rules/levels.play';
import { playLevelOf } from './play.levels';
import { usualHitRate } from './hit.rate';

// the usual result and the level: of the player's latest attempts with the same settings
const RECENT = 10;

// the level an attempt was played at, as the API keeps it; one saved before it did is judged
// from its darts, as the scoreboard does
const levelOfEntry = (definition, entry, playerId) => {
    const kept = playLevelOf(entry, playerId)?.level;
    if (kept || entry.playLevels || !entry.darts?.length || !definition.level) return kept ?? null;
    const done = replayTraining(definition, entry);
    return done.done ? judgeLevel(definition.level, done.result, done.settings)?.level ?? null : null;
};

/**
 * Where a player stands in a training with these settings, for the header while training:
 * { attempts, best, usual, level } from their saved attempts (as the scoreboard loads them).
 * best: the best score (the training's own direction), usual: the average result of the latest
 * ten (the hit rate or the average as the curve measures it, one decimal; a count whole), level:
 * the level played at most often in the latest ten (the newer one on a tie), each null without.
 * null while the attempts are not loaded.
 */
export const trainingStanding = (definition, entries, playerId, settings) => {
    if (!entries || !definition || !playerId) return null;
    const key = boardKeyOf(definition, settings);
    const own = entries
        .filter(entry => entry.player?.id === playerId && entry.score != null && boardKeyOf(definition, entry.settings) === key)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (!own.length) return { attempts: 0, best: null, usual: null, level: null };
    const higher = definition.higherIsBetter !== false;
    const scores = own.map(entry => entry.score);
    const best = higher ? Math.max(...scores) : Math.min(...scores);
    const recent = own.slice(0, RECENT);
    const measured = Boolean(definition.hit) || definition.curve === 'average';
    const mean = recent.reduce((sum, entry) => sum + entry.score, 0) / recent.length;
    const usual = measured ? usualHitRate(definition, recent, playerId, settings) ?? Math.round(mean * 10) / 10 : Math.round(mean);
    // the level reached most often, the newer first on a tie
    const counts = new Map();
    recent.forEach(entry => {
        const level = levelOfEntry(definition, entry, playerId);
        if (LEVELS.includes(level)) counts.set(level, (counts.get(level) ?? 0) + 1);
    });
    const level = [...counts.entries()].reduce((most, entry) => (!most || entry[1] > most[1] ? entry : most), null)?.[0] ?? null;
    return { attempts: own.length, best, usual, level };
};
