import { describe, it, expect } from 'vitest';
import { layoutFromWidgets, normalizeLayout, personalFromOwn, MAX_WIDGETS, sectionTitle } from './dashboard.layout.js';

describe('dashboard layout', () => {
    it('keeps valid widgets in their order, each once, with a known width', () => {
        expect(normalizeLayout([
            { id: 'timeline', size: 'L' }, { id: 'me', size: 'S' }, { id: 'timeline', size: 'F' },
            { id: 'bad id!', size: 'S' }, { id: 'records', size: 'XXL' }, { size: 'M' }, 'totals',
        ])).toEqual([{ id: 'timeline', size: 'L' }, { id: 'me', size: 'S' }, { id: 'records', size: 'M' }]);
        expect(normalizeLayout(null)).toEqual([]);
        expect(normalizeLayout(Array.from({ length: 50 }, (_, index) => ({ id: `w${index}`, size: 'S' })))).toHaveLength(MAX_WIDGETS);
    });

    it('turns the widget lists clubs stored before into layouts with the widths they had', () => {
        expect(layoutFromWidgets(['me', 'totals', 'leaderMostWins', 'timeline'])).toEqual([
            { id: 'me', size: 'S' }, { id: 'totals', size: 'F' }, { id: 'leaderMostWins', size: 'S' }, { id: 'timeline', size: 'L' },
        ]);
        expect(layoutFromWidgets(undefined)).toEqual([]);
    });
});

describe('personalFromOwn', () => {
    const red = { club: 'c1', layout: [{ id: 'me', size: 'S' }, { id: 'records', size: 'M' }] };
    const blue = { club: 'c2', layout: [{ id: 'timeline', size: 'L' }, { id: 'favourites', size: 'S' }] };

    it('puts Up next and the favourites on top of the arrangement made last', () => {
        expect(personalFromOwn([red, blue])).toEqual([{ id: 'upNext', size: 'F' }, { id: 'favourites', size: 'L' }, { id: 'timeline', size: 'L' }]);
    });

    it('takes the one of the default club first', () => {
        expect(personalFromOwn([red, blue], 'c1').map(item => item.id)).toEqual(['upNext', 'favourites', 'me', 'records']);
    });

    it('is null without an arrangement', () => {
        expect(personalFromOwn([])).toBeNull();
        expect(personalFromOwn(undefined)).toBeNull();
        expect(personalFromOwn([{ club: 'c1', layout: [] }])).toBeNull();
    });
});

describe('the titles of sections', () => {
    it('keeps a section\'s typed title, one line of at most 40 characters, and no title on a widget', () => {
        expect(normalizeLayout([
            { id: 'sectionk2x9', size: 'F', title: '  Liga-\nAbend  ' },
            { id: 'sectionLong', size: 'F', title: 'x'.repeat(60) },
            { id: 'sectionNow', size: 'F', title: '' },
            { id: 'records', size: 'M', title: 'Not a section' },
        ])).toEqual([
            { id: 'sectionk2x9', size: 'F', title: 'Liga- Abend' },
            { id: 'sectionLong', size: 'F', title: 'x'.repeat(40) },
            { id: 'sectionNow', size: 'F' },
            { id: 'records', size: 'M' },
        ]);
        expect(sectionTitle(42)).toBe('');
    });
});
