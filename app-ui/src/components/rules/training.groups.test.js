import { describe, expect, it } from 'vitest';
import { clubBest, clubLeader, favouriteOf, gameFigures, gameResult, groupTrainings, recordsQuery, trainingFigures, trainingRecordRows, trainingResult } from './training.groups';

const now = new Date('2026-12-29T12:00:00Z').getTime();
const daysAgo = (days) => new Date(now - days * 864e5).toISOString();

describe('All trainings', () => {
    it('groups the trainings by what they train, a new one in the last group', () => {
        const groups = groupTrainings(['atc', 'x01', 'bobs27', 'scoring', 'newone', 'checkout121'].map(id => ({ id })));
        expect(groups.map(group => [group.id, group.cards.map(card => card.id)])).toEqual([
            ['doubles', ['bobs27']], ['checkout', ['checkout121']], ['scoring', ['scoring']], ['accuracy', ['atc']], ['match', ['x01', 'newone']],
        ]);
    });

    it('says your last and best, how often and when, or that you never trained it', () => {
        const summary = {
            atc: { count: 3, fastest: { timeMs: 9000 }, fewestDarts: { darts: 30 }, last: { darts: 34, mode: 'All' }, lastAt: daysAgo(0) },
            bot: { finished: 2, recent: [40, 52.34], bestAverage: 52.3, lastAt: daysAgo(1) },
            rules: { checkout121: { count: 9, best: 7, latest: [5, 4], lastAt: daysAgo(3) } },
        };
        const figures = (id, data = summary, club = null) => {
            const shown = trainingFigures(trainingResult(id, data), club, now);
            return shown && [shown.tiles.map(tile => [tile.label, tile.value, tile.holder].filter(Boolean).join(' ')), shown.meta];
        };
        expect(figures('checkout121')).toEqual([['Last 4', 'Best 7'], 'trained 9 times · 3 days ago']);
        // Around the Clock: the best of the same scoring as the latest attempt (darts here)
        expect(figures('atc')).toEqual([['Last 34 darts', 'Best 30 darts'], 'trained 3 times · today']);
        expect(figures('x01')[0]).toEqual(['Best 52.3 avg']);
        expect(figures('bobs27')).toEqual([[], 'Not trained yet']);
        // a result without a figure is left out; once is a word
        const ladder = { rules: { ladder: { count: 1, best: 61, latest: [0], lastAt: daysAgo(3) } } };
        expect(figures('ladder', ladder)).toEqual([['Best 61'], 'trained once · 3 days ago']);
        // the games: how many won of how many and when last, never played the players alone
        const stats = { playedGames: { x01: 12 }, wonGames: { x01: 5 }, kpis: { rules: { killer: { games: 1, wins: 1 } } }, lastPlayed: { x01: daysAgo(1), rules: { killer: daysAgo(3) } } };
        const game = (id, data = stats, leader = null) => {
            const shown = gameFigures(gameResult(id, data), leader, now);
            return shown && [shown.tiles.map(tile => `${tile.label} ${tile.value}`), shown.meta];
        };
        expect(game('x01')).toEqual([['Won 5 of 12', 'Win rate 42 %'], 'played yesterday']);
        expect(game('killer')).toEqual([['Won 1 of 1', 'Win rate 100 %'], 'played 3 days ago']);
        expect(game('cricket')).toEqual([[], 'Not played yet']);
        expect(game('x01', null)).toBeNull();
        // the club's leader as the last tile, also on a game not played yet or without statistics
        const leaders = { x01: { wins: 18, games: 30, player: { id: 'p2', nickname: 'Ben' } }, killer: { wins: 1, games: 1, player: { id: 'p1', nickname: 'Anna' } } };
        expect(clubLeader('x01', leaders, 'p1')).toMatchObject({ value: '18 wins', mine: false, hint: 'Ben · won 18 of 30' });
        expect(clubLeader('killer', leaders, 'p1')).toMatchObject({ value: '1 win', mine: true, hint: 'You · won 1 of 1' });
        expect(clubLeader('golf', leaders, 'p1')).toBeNull();
        expect(clubLeader('x01', null, 'p1')).toBeNull();
        expect(game('x01', stats, clubLeader('x01', leaders, 'p1'))[0]).toEqual(['Won 5 of 12', 'Win rate 42 %', 'Club leader 18 wins']);
        expect(game('cricket', stats, clubLeader('x01', leaders, 'p1'))).toEqual([['Club leader 18 wins'], 'Not played yet']);
        expect(game('x01', null, clubLeader('x01', leaders, 'p1'))).toEqual([['Club leader 18 wins'], null]);
        // Play again: the favourite of the card's game
        const favourites = [{ id: 'f1', type: 'x01' }, { id: 'f2', type: 'rules', kind: 'killer' }];
        expect(favouriteOf(favourites, 'killer').id).toBe('f2');
        expect(favouriteOf(favourites, 'x01').id).toBe('f1');
        expect(favouriteOf(favourites, 'golf')).toBeNull();
        // the club's records: asked for on the boards the player trains most
        expect(recordsQuery({ rules: { checkout121: { board: { attempts: 20, darts: 9 } }, bobs27: { board: {} } }, atc: { last: { darts: 34, mode: 'All' } } }))
            .toEqual({ boards: 'checkout121/attempts:20|darts:9,bobs27/', atc: 'All/Darts' });
        const records = { rules: { checkout121: { score: 9, player: { id: 'p2', nickname: 'Ben' } } }, atc: { scoring: 'Time', value: 9000, player: { id: 'p1' } }, bot: null };
        expect(clubBest('checkout121', records, 'p1')).toEqual({ value: '9', nickname: 'Ben', player: { id: 'p2', nickname: 'Ben' }, at: null, mine: false });
        expect(clubBest('x01', records, 'p1')).toBeNull();
        expect(clubBest('catch40', records, 'p1')).toBeNull();
        // the club's best as the last tile, the user's own as their club record
        expect(figures('checkout121', summary, clubBest('checkout121', records, 'p1'))[0]).toEqual(['Last 4', 'Best 7', 'Club best 9']);
        expect(figures('bobs27', summary, clubBest('atc', records, 'p1'))[0]).toEqual(['Club record 1:30.00']);
        expect(figures('checkout121', summary, { value: '7', nickname: 'Anna', mine: true })[0]).toEqual(['Last 4', 'Best 7', 'Club record 7']);
        // nothing while the statistics load, or for someone without a player
        expect(trainingFigures(trainingResult('bobs27', null))).toBeNull();
    });
});

describe('the training records on the dashboard', () => {
    it('has a row per training with a record, in the order of All trainings, on the starting settings', () => {
        const records = {
            rules: { shortleg: { score: 12, player: { id: 'p2', nickname: 'Ben' }, createdAt: '2027-01-01T18:00:00Z' }, bobs27: { score: 310, player: { id: 'p1', nickname: 'Anna' } } },
            atc: { mode: 'All', scoring: 'Time', value: 9000, player: { id: 'p2', nickname: 'Ben' } },
            bot: null,
        };
        const rows = trainingRecordRows(records, 'p1');
        expect(rows.map(row => row.kind)).toEqual(['bobs27', 'atc', 'shortleg']);
        expect(rows[0]).toMatchObject({ value: '310 points', mine: true });
        expect(rows[1]).toMatchObject({ value: '1:30.00', board: 'fastest · All', mine: false });
        expect(rows[2]).toMatchObject({ value: '12 darts', board: '3 legs', nickname: 'Ben', at: '2027-01-01T18:00:00Z' });
        // without a podium the record alone; with one the best three, each formatted as the record
        expect(rows[2].podium.map(place => place.value)).toEqual(['12 darts']);
        const podium = trainingRecordRows({ rules: {}, atc: { ...records.atc, podium: [records.atc, { value: 10000, player: { id: 'p1', nickname: 'Anna' } }] }, bot: null }, 'p1');
        expect(podium[0].podium.map(place => [place.value, place.mine])).toEqual([['1:30.00', false], ['1:40.00', true]]);
        expect(trainingRecordRows({ rules: {}, atc: null, bot: null }, 'p1')).toEqual([]);
    });
});
