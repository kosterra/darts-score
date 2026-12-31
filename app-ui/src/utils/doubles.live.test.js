import { describe, expect, it } from 'vitest';
import { liveSides, shuffleTeams, teamOf } from './doubles';
import { cricketRematch } from './cricket.rematch';
import { eliminationRematch } from './elimination.rematch';
import { cricketTip, liveMarks } from '../components/games/cricket/cricket.live';
import { knockBacks, liveScores, visitsOf } from '../components/games/elimination/elimination.live';
import { newCricketPlayer } from '../rules/cricket';

// doubles in Cricket and Elimination on the live screens: a1 and a2 against b1 and b2
const PLAYERS = ['a1', 'b1', 'a2', 'b2'];
const people = PLAYERS.map(id => ({ id, nickname: id.toUpperCase() }));

describe('the sides of a running game', () => {
    it('shows each team by the partner who throws next, the other beside', () => {
        const game = { doubles: true, players: PLAYERS, currentPlayerTurn: 'a2' };
        expect(liveSides(game, people).map(side => [side.player.id, side.partner.id])).toEqual([['a2', 'a1'], ['b2', 'b1']]);
        expect(teamOf(game, 'b1')).toEqual(['b1', 'b2']);
        // without doubles every player alone
        expect(liveSides({ players: PLAYERS, currentPlayerTurn: 'a1' }, people).map(side => side.partner)).toEqual([null, null, null, null]);
        expect(teamOf({ players: PLAYERS }, 'a1')).toEqual(['a1']);
    });

    it('shuffles a rematch while the teams stay together', () => {
        const game = { doubles: true, players: PLAYERS };
        for (let i = 0; i < 10; i++) {
            const shuffled = shuffleTeams(game);
            expect(shuffled[0][0]).toBe(shuffled[2][0]);
            expect(shuffled[1][0]).toBe(shuffled[3][0]);
            expect(shuffled).not.toEqual(PLAYERS);
        }
    });

    it('keeps doubles in a rematch of Cricket and Elimination', () => {
        const cricket = cricketRematch({ doubles: true, players: PLAYERS, variant: 'Standard' }, { switchPlayers: true });
        expect(cricket).toMatchObject({ doubles: true, players: ['b2', 'a2', 'b1', 'a1'] });
        expect(eliminationRematch({ doubles: true, players: PLAYERS, targetScore: 301 }).doubles).toBe(true);
        expect(eliminationRematch({ players: PLAYERS, targetScore: 301 }).doubles).toBeUndefined();
    });
});

describe('Cricket doubles live', () => {
    const models = (hits = {}) => Object.fromEntries(PLAYERS.map(id => [id, { ...newCricketPlayer(), sectionHit: { ...newCricketPlayer().sectionHit, ...(hits[id] ?? {}) } }]));

    it('puts the marks being entered on the partner too', () => {
        const game = { doubles: true, players: PLAYERS, currentPlayerTurn: 'a1', playerModels: models() };
        const marks = liveMarks(game, { ...newCricketPlayer().sectionHit, 20: 3 });
        expect(marks.a2[20]).toBe(3);
        expect(marks.b1[20]).toBe(0);
    });

    it('tips scoring on a number only the other team has open', () => {
        const closed = { 20: 3 };
        const game = { doubles: true, variant: 'Standard', players: PLAYERS, currentPlayerTurn: 'a1', playerModels: models({ a1: closed, a2: closed }) };
        const marks = liveMarks(game, null);
        expect(cricketTip(game, marks, { a1: 0, a2: 0, b1: 0, b2: 0 }, 'a1').text).toBe('Score on 20');
    });
});

describe('Elimination doubles live', () => {
    const game = {
        doubles: true, players: PLAYERS, currentPlayerTurn: 'a1', targetScore: 301,
        playerModels: { a1: { score: 40 }, a2: { score: 40 }, b1: { score: 60 }, b2: { score: 60 } },
        allThrows: [{ playerId: 'a1', darts: ['S20', 'S20', '0'], roundScore: 40, scoreLeft: 261 }, { playerId: 'b1', darts: ['T20', '0', '0'], roundScore: 60, scoreLeft: 241 }, { playerId: 'a2', darts: ['0', '0', '0'], roundScore: 0, scoreLeft: 261 }],
    };

    it('counts the darts being entered for both partners', () => {
        expect(liveScores(game, 10)).toEqual({ a1: 50, a2: 50, b1: 60, b2: 60 });
    });

    it('knocks back only the other team', () => {
        const scores = liveScores(game, 0);
        expect(knockBacks(game, scores, 'a1').map(entry => entry.playerId)).toEqual(['b1', 'b2']);
        expect(knockBacks(game, { ...scores, a2: 50 }, 'a1').map(entry => entry.playerId)).toEqual(['b1', 'b2']);
    });

    it('lists the visits of a team', () => {
        expect(visitsOf(game, ['a1', 'a2']).map(visit => visit.roundScore)).toEqual([40, 0]);
        expect(visitsOf(game, 'b1')).toHaveLength(1);
    });
});
