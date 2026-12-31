import { describe, expect, it } from 'vitest';
import { boardsOf, settingsOfKey } from './training.records.controller.js';

describe('training records', () => {
    it('reads a board key as settings, nothing for one that is not', () => {
        expect(settingsOfKey('attempts:20|darts:9')).toEqual({ attempts: '20', darts: '9' });
        expect(settingsOfKey('')).toEqual({});
        expect(settingsOfKey('a:1|b')).toBeNull();
        expect(settingsOfKey('$where:1')).toBeNull();
        expect(settingsOfKey({ $ne: 1 })).toBeNull();
    });

    it('asks every training for its board, the default one unless the cards say which', () => {
        const boards = boardsOf('checkout121/attempts:20|darts:6,nonsense/x:1,bobs27/');
        expect(boards.checkout121).toEqual({ attempts: '20', darts: '6' });
        expect(boards.bobs27).toEqual({});
        expect(boards.catch40).toEqual({});
        expect(boards.nonsense).toBeUndefined();
        expect(Object.keys(boardsOf(undefined))).toContain('shortleg');
    });
});
