import { beforeEach, describe, expect, it, vi } from 'vitest';
import { daysLeft, deletedIn, deletesAt, expired, unfinishedTrainings } from './unfinished.trainings';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-27T10:00:00Z').getTime();
const iso = (time) => new Date(time).toISOString();

// a storage of its own, the same in every test environment
const memoryStorage = () => {
    const items = new Map();
    return {
        get length() { return items.size; },
        key: (index) => [...items.keys()][index] ?? null,
        getItem: (key) => (items.has(key) ? items.get(key) : null),
        setItem: (key, value) => items.set(key, String(value)),
        removeItem: (key) => items.delete(key),
        clear: () => items.clear(),
    };
};

beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    // the rule came on this device long ago, so only the 30 days count
    localStorage.setItem('darts-score.autoDeleteSince', String(now - 100 * DAY));
});

describe('trainings kept on this device', () => {
    it('go 30 days after their last dart, the page opened again does not count', () => {
        const entry = { startedAt: iso(now - 40 * DAY), touchedAt: iso(now - 25 * DAY) };
        expect(deletesAt(entry, now).toISOString()).toBe(iso(now + 5 * DAY));
        expect(daysLeft(deletesAt(entry, now), now)).toBe(5);
        expect(deletedIn(deletesAt(entry, now), now)).toBe('Deleted automatically in 5 days');
        expect(expired({ startedAt: iso(now - 31 * DAY) }, now)).toBe(true);
    });

    it('get 10 days when they were older already as the rule came in on this device', () => {
        localStorage.removeItem('darts-score.autoDeleteSince');
        const entry = { startedAt: iso(now - 53 * DAY) };
        expect(expired(entry, now)).toBe(false);
        expect(daysLeft(deletesAt(entry, now), now)).toBe(10);
        expect(expired(entry, now + 10 * DAY)).toBe(true);
    });

    it('are listed newest first with their players, those past their day removed', () => {
        localStorage.setItem('oche.rulesTraining.checkouts', JSON.stringify({ player: { id: 'p1' }, darts: ['T20'], startedAt: iso(now - 3 * DAY) }));
        localStorage.setItem('oche.atcRound.c1', JSON.stringify({ round: {}, players: [{ id: 'p1' }, { id: 'p2' }], startedAt: iso(now - DAY) }));
        localStorage.setItem('oche.rulesTraining.trebles', JSON.stringify({ player: { id: 'p1' }, darts: [], startedAt: iso(now - 45 * DAY) }));
        localStorage.setItem('oche.lastSetup.rules.trebles', JSON.stringify({ settings: {} }));
        const list = unfinishedTrainings(now);
        expect(list.map(entry => entry.kind)).toEqual(['atc', 'checkouts']);
        expect(list[0].playerIds).toEqual(['p1', 'p2']);
        expect(localStorage.getItem('oche.rulesTraining.trebles')).toBeNull();
        expect(localStorage.getItem('oche.lastSetup.rules.trebles')).not.toBeNull();
    });
});
