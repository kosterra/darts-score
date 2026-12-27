/**
 * The trainings started on this device and not finished, kept in its storage so a reload does not lose
 * them: a training with its own rules (oche.rulesTraining.<kind>, see rules.training.jsx) and the round
 * of Around the Clock with the fewest darts (oche.atcRound.<club>, see use.atc.round.js).
 * They go on their own KEEP_DAYS days after their last dart, as games left running do on the server
 * (app-api utils/abandoned.games.js); one already older when the rule came in on this device still gets
 * WARN_DAYS days. Up next and the training itself say in how many days.
 */
import { tn } from './i18n';

export const KEEP_DAYS = 30;
export const WARN_DAYS = 10;
const DAY = 24 * 60 * 60 * 1000;
const RULES_PREFIX = 'oche.rulesTraining.';
const ATC_PREFIX = 'oche.atcRound.';
const SINCE_KEY = 'darts-score.autoDeleteSince';

const storage = () => {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
};

// when the rule came in on this device: noted the first time it is asked for
const sinceOf = (now) => {
    const store = storage();
    const noted = Number(store?.getItem(SINCE_KEY));
    if (noted) return noted;
    try {
        store?.setItem(SINCE_KEY, String(now));
    } catch {
        // storage unavailable: nothing is kept to delete either
    }
    return now;
};

// the last dart of a training kept (touchedAt), else when it started
const lastChangeOf = (entry) => new Date(entry?.touchedAt ?? entry?.startedAt ?? 0).getTime();

/** When a training kept on this device goes on its own (a Date). */
export const deletesAt = (entry, now = Date.now()) => new Date(Math.max(lastChangeOf(entry) + KEEP_DAYS * DAY, sinceOf(now) + WARN_DAYS * DAY));

/** In how many days something goes on its own, at least 1 (it goes within that day). */
export const daysLeft = (at, now = Date.now()) => Math.max(1, Math.ceil((new Date(at).getTime() - now) / DAY));

/** "Deleted automatically in 12 days", for a training kept on this device or a game left running. */
export const deletedIn = (at, now = Date.now()) => tn(daysLeft(at, now), 'Deleted automatically in {{count}} day', 'Deleted automatically in {{count}} days');

/** Whether a training kept on this device is past its day: it is dropped when read. */
export const expired = (entry, now = Date.now()) => deletesAt(entry, now).getTime() <= now;

const readJson = (key) => {
    try {
        return JSON.parse(storage()?.getItem(key));
    } catch {
        return null;
    }
};

/**
 * The trainings kept on this device, those past their day removed: [{ key, kind ('atc' or a
 * training's kind), playerIds, startedAt, deletesAt, entry }], the newest first.
 */
export const unfinishedTrainings = (now = Date.now()) => {
    const store = storage();
    if (!store) return [];
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index)).filter(Boolean);
    const found = [];
    for (const key of keys) {
        const rules = key.startsWith(RULES_PREFIX);
        if (!rules && !key.startsWith(ATC_PREFIX)) continue;
        const entry = readJson(key);
        const valid = rules ? entry && Array.isArray(entry.darts) && entry.player : entry?.round && Array.isArray(entry.players);
        if (!valid) continue;
        if (expired(entry, now)) {
            store.removeItem(key);
            continue;
        }
        found.push({
            key,
            kind: rules ? key.slice(RULES_PREFIX.length) : 'atc',
            playerIds: rules ? [entry.player.id] : entry.players.map(player => player.id),
            startedAt: entry.startedAt ?? null,
            deletesAt: deletesAt(entry, now),
            entry,
        });
    }
    return found.sort((a, b) => lastChangeOf(b.entry) - lastChangeOf(a.entry));
};

/** Deletes a training kept on this device (its key from unfinishedTrainings). */
export const forgetTraining = (key) => {
    if (!key.startsWith(RULES_PREFIX) && !key.startsWith(ATC_PREFIX)) return;
    try {
        storage()?.removeItem(key);
    } catch {
        // storage unavailable: nothing was kept
    }
};
