import { boardKeyOf } from '../rules/trainings';
import { replayTraining } from '../rules/engine';
import { judgeLevel, LEVELS } from '../rules/levels.play';
import { playLevelOf } from './play.levels';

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
 * best: the best score (the training's own direction), usual: the average score of the latest
 * ten (a rate or an average to one decimal, a count whole), level:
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
    // the mean of the scores: one decimal for a rate or an average (Treble rate, Scoring), whole for
    // counts (darts, points); the hit rate of the curve only where it is the score itself
    const mean = recent.reduce((sum, entry) => sum + entry.score, 0) / recent.length;
    const share = String(definition.format(1)).trim().endsWith('%');
    // (Shortest leg draws the average as its curve too, but its score is darts: whole)
    const usual = share || (definition.curve === 'average' && !definition.averages) ? Math.round(mean * 10) / 10 : Math.round(mean);
    // the level reached most often, the newer first on a tie
    const counts = new Map();
    recent.forEach(entry => {
        const level = levelOfEntry(definition, entry, playerId);
        if (LEVELS.includes(level)) counts.set(level, (counts.get(level) ?? 0) + 1);
    });
    const level = [...counts.entries()].reduce((most, entry) => (!most || entry[1] > most[1] ? entry : most), null)?.[0] ?? null;
    return { attempts: own.length, best, usual, level };
};

// how the usual result moved with this attempt: { value, move, better } (move null when it stayed),
// null without an attempt before (the usual result of one attempt is that attempt)
export const usualMove = (definition, finished) => {
    const playerId = finished.saved?.player?.id ?? finished.player?.id;
    const before = trainingStanding(definition, finished.entries, playerId, finished.settings);
    if (!before?.attempts || before.usual == null) return null;
    const thisOne = { player: { id: playerId }, score: finished.result.score, darts: finished.darts, settings: finished.settings, createdAt: new Date().toISOString() };
    const after = trainingStanding(definition, [thisOne, ...finished.entries], playerId, finished.settings);
    if (after?.usual == null) return null;
    const change = Math.round((after.usual - before.usual) * 10) / 10;
    const higher = definition.higherIsBetter !== false;
    return { value: after.usual, move: change ? String(Math.abs(change)) : null, better: higher ? change > 0 : change < 0 };
};

/**
 * The usual value of one figure of the result (the average, the checkout rate …): the mean over
 * the player's latest ten attempts with the same settings that have it. of(result) → a number or
 * null. → the mean, or null without an attempt that has it (or while they are not loaded)
 */
export const usualFigure = (definition, entries, playerId, settings, of) => {
    if (!entries || !definition || !playerId) return null;
    const key = boardKeyOf(definition, settings);
    const values = entries
        .filter(entry => entry.player?.id === playerId && entry.result && boardKeyOf(definition, entry.settings) === key)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, RECENT)
        .map(entry => of(entry.result))
        .filter(value => value != null && Number.isFinite(Number(value)))
        .map(Number);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
};
