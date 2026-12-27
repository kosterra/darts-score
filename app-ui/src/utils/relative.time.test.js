import { describe, expect, it } from 'vitest';
import { relativeDay, relativeTime } from './relative.time';

describe('relative time', () => {
    const now = new Date(2026, 9, 24, 20, 0).getTime();
    it('says how long ago or ahead, in the language', () => {
        expect(relativeTime(now - 20 * 1000, now, 'en')).toBe('this minute');
        expect(relativeTime(now - 3 * 60 * 1000, now, 'en')).toBe('3 minutes ago');
        expect(relativeTime(now + 2 * 60 * 60 * 1000, now, 'en')).toBe('in 2 hours');
        expect(relativeTime(now - 3 * 60 * 1000, now, 'de')).toBe('vor 3 Minuten');
    });
});

describe('relative day', () => {
    const now = new Date(2026, 11, 26, 9, 0).getTime();
    it('counts calendar days, then weeks, months and years, with a capital', () => {
        expect(relativeDay(new Date(2026, 11, 26, 8, 55), now, 'en')).toBe('Today');
        // late yesterday evening is yesterday, not today
        expect(relativeDay(new Date(2026, 11, 25, 23, 30), now, 'en')).toBe('Yesterday');
        expect(relativeDay(new Date(2026, 11, 20, 12, 0), now, 'en')).toBe('6 days ago');
        expect(relativeDay(new Date(2026, 11, 5, 12, 0), now, 'en')).toBe('3 weeks ago');
        expect(relativeDay(new Date(2026, 8, 1, 12, 0), now, 'en')).toBe('3 months ago');
        expect(relativeDay(new Date(2025, 0, 1, 12, 0), now, 'en')).toBe('Last year');
        expect(relativeDay(new Date(2026, 11, 24, 12, 0), now, 'de')).toBe('Vorgestern');
    });
});
