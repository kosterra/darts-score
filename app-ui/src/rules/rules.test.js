import { describe, expect, it } from 'vitest';
import { afterDart, isCheckout, isValidDart, parseDart } from './darts';
import { judgeLevel } from './levels.play';
import { progressOf, replayGame, replayTraining, trainingHitNames, trainingVisitDetails, trainingVisits, withGameState } from './engine';
import { BASEBALL, GAMES, GOLF, HALVE_IT, KILLER, SCRAM, SHANGHAI, TACTICS } from './games';
import { BOBS_27, bobsDanger, bobsProgress, BULLS, CATCH_40, CHECKOUT_121, checkoutAttempts, DOUBLES_AROUND, LADDER, RANDOM_CHECKOUTS, SCORING, SHORTEST_LEG, SINGLES, shortLegSheet, TRAININGS, TREBLES, boardKeyOf, boardLabels, boardOf, defaultBoardKey, placesOf, settingsProblem } from './trainings';

const visit = (player, ...darts) => ({ player, darts });
const game = (definition, visits, settings = {}, players = ['a', 'b']) => ({ players, settings, visits });

describe('darts', () => {
    it('reads the darts of the board and the keypad', () => {
        expect(parseDart('T20')).toMatchObject({ ring: 'T', number: 20, points: 60 });
        expect(parseDart('D25')).toMatchObject({ ring: 'D', number: 25, points: 50 });
        expect(parseDart('20')).toMatchObject({ field: 'S20', points: 20 });
        expect(parseDart('0').points).toBe(0);
        expect(parseDart('T25').points).toBe(0);
        expect(isValidDart('S25')).toBe(true);
        expect(isValidDart('T21')).toBe(false);
    });

    it('checks out with a double only', () => {
        expect(afterDart(40, parseDart('D20'))).toEqual({ left: 0, bust: false, out: true });
        expect(afterDart(40, parseDart('S20'))).toEqual({ left: 20, bust: false, out: false });
        expect(afterDart(20, parseDart('S20')).bust).toBe(true);
        expect(afterDart(21, parseDart('S20')).bust).toBe(true);
        expect(isCheckout(170)).toBe(true);
        expect(isCheckout(169)).toBe(false);
    });
});

describe('the engine', () => {
    it('takes turns, counts rounds and goes back by replaying', () => {
        const visits = [visit('a', 'S1', '0', '0'), visit('b', 'D1', '0', '0'), visit('a', 'T2', '0', '0')];
        const result = replayGame(SHANGHAI, game(SHANGHAI, visits));
        expect(result.round).toBe(2);
        expect(result.current).toBe('b');
        expect(result.state.players.a.points).toBe(1 + 6);
        // undo is the same game without its last visit
        expect(replayGame(SHANGHAI, game(SHANGHAI, visits.slice(0, -1))).current).toBe('a');
    });

    it('keeps for the API whose turn it is, whether it is over and the places', () => {
        const visits = [visit('a', 'S1', 'D1', 'T1'), visit('b', '0', '0', '0')];
        const saved = withGameState(SHANGHAI, game(SHANGHAI, visits));
        expect(saved.hasWinner).toBe(true);
        expect(saved.playerModels.a).toMatchObject({ rank: 1, hasWonGame: true, darts: 3 });
        expect(saved.playerModels.b.hasWonGame).toBe(false);
    });

    it('follows every player visit by visit for the chart', () => {
        const visits = [visit('a', 'S1', '0', '0'), visit('b', 'D1', '0', '0'), visit('a', 'T2', '0', '0')];
        expect(progressOf(SHANGHAI, game(SHANGHAI, visits))).toEqual([
            { round: 0, a: 0, b: 0 },
            { round: 1, a: 1, b: 2 },
            { round: 2, a: 7, b: 2 },
        ]);
    });

    it('has every game and training complete', () => {
        for (const definition of [...GAMES, ...TRAININGS]) {
            expect(definition.title, definition.id).toBeTruthy();
            expect(definition.rules.length, definition.id).toBeGreaterThan(1);
        }
    });
});

describe('Baseball', () => {
    // nine innings for two players: each inning the darts of a and of b
    const innings = (a, b) => Array.from({ length: 9 }, (_, index) => [visit('a', ...a(index + 1)), visit('b', ...b(index + 1))]).flat();

    it('a run per ring of the inning\'s number, the bullseye a home run', () => {
        const visits = innings(n => [`T${n}`, `S${n}`, '0'], n => (n === 1 ? ['D25', '0', '0'] : ['0', '0', '0']));
        const result = replayGame(BASEBALL, game(BASEBALL, visits));
        expect(result.over).toBe(true);
        expect(result.state.players.a).toMatchObject({ runs: 36, homeRuns: 0 });
        expect(result.state.players.b).toMatchObject({ runs: 4, homeRuns: 1 });
        expect(result.standings[0].id).toBe('a');
    });

    it('a shared lead goes to extra innings on the bull, played by the leaders alone', () => {
        // c threw nothing: out of the extra innings, a and b play the bull
        const three = [];
        for (let n = 1; n <= 9; n += 1) three.push(visit('a', `S${n}`, '0', '0'), visit('b', `S${n}`, '0', '0'), visit('c', '0', '0', '0'));
        const extra = replayGame(BASEBALL, game(BASEBALL, three, {}, ['a', 'b', 'c']));
        expect(extra.over).toBe(false);
        expect(extra.current).toBe('a');
        expect(BASEBALL.target(extra.state, 'a', { round: extra.round })).toContain('bull');
        const decided = replayGame(BASEBALL, game(BASEBALL, [...three, visit('a', 'S25', '0', '0'), visit('b', '0', '0', '0')], {}, ['a', 'b', 'c']));
        expect(decided.over).toBe(true);
        expect(decided.standings.map(row => row.id)).toEqual(['a', 'b', 'c']);
    });

    it('three extra innings at most, then the lead is shared', () => {
        const visits = innings(n => [`S${n}`, '0', '0'], n => [`S${n}`, '0', '0']);
        for (let extra = 0; extra < 3; extra += 1) visits.push(visit('a', '0', '0', '0'), visit('b', '0', '0', '0'));
        const result = replayGame(BASEBALL, game(BASEBALL, visits));
        expect(result.over).toBe(true);
        expect(result.standings.map(row => row.place)).toEqual([1, 1]);
    });
});

describe('Scram', () => {
    it('the stopper closes with any hit, the scorer scores on the open numbers, then they swap', () => {
        const visits = [
            visit('a', 'S20', 'T19', 'D18'),
            // 20 and 19 closed: only the 17 scores
            visit('b', 'T20', 'T19', 'T17'),
            visit('a', 'S17', 'S16', 'S15'),
            visit('b', 'D25', '0', '0'),
            visit('a', 'S25', '0', '0'),
        ];
        const first = replayGame(SCRAM, game(SCRAM, visits));
        expect(first.state.players.b.points).toBe(51 + 50);
        // every number closed: b is the stopper now and throws next
        expect(first.state.innings).toBe(2);
        expect(first.current).toBe('b');
        expect(SCRAM.target(first.state, 'b', { settings: first.settings })).toContain('Close');
        const second = [...visits, visit('b', 'S20', 'S19', 'S18'), visit('a', 'T17', '0', '0'), visit('b', 'S17', 'S16', 'S15'), visit('a', '0', '0', '0'), visit('b', 'D25', '0', '0')];
        const result = replayGame(SCRAM, game(SCRAM, second));
        expect(result.over).toBe(true);
        expect(result.state.players.a.points).toBe(51);
        expect(result.standings[0].id).toBe('b');
    });

    it('all the numbers 1 to 20 and the bull when chosen', () => {
        const result = replayGame(SCRAM, game(SCRAM, [visit('a', 'S20', 'S19', 'S18'), visit('b', 'S1', '0', '0')], { numbers: 'all' }));
        expect(result.state.players.b.points).toBe(1);
    });
});

describe('Shanghai', () => {
    it('wins with single, double and treble of the round at once', () => {
        const result = replayGame(SHANGHAI, game(SHANGHAI, [visit('a', 'S1', 'D1', 'T1')]));
        expect(result.over).toBe(true);
        expect(result.standings[0].id).toBe('a');
    });

    it('otherwise the most points after the last round', () => {
        const visits = [];
        for (let round = 1; round <= 7; round += 1) visits.push(visit('a', `S${round}`, '0', '0'), visit('b', `D${round}`, '0', '0'));
        const result = replayGame(SHANGHAI, game(SHANGHAI, visits));
        expect(result.over).toBe(true);
        expect(result.standings.map(row => row.id)).toEqual(['b', 'a']);
        expect(result.state.players.b.points).toBe(2 * 28);
    });
});

describe('Killer', () => {
    const settings = { lives: 3, numbers: { a: 5, b: 9, c: 12 } };
    it('becomes a killer on its own double, then takes lives', () => {
        const result = replayGame(KILLER, game(KILLER, [visit('a', 'D5', 'D9', 'D9')], settings, ['a', 'b', 'c']));
        expect(result.state.players.a.killer).toBe(true);
        expect(result.state.players.b.lives).toBe(1);
    });

    it('skips players who are out and ends with the last one standing', () => {
        const visits = [visit('a', 'D5', 'D9', 'D9'), visit('b', '0', '0', '0'), visit('c', '0', '0', '0'), visit('a', 'D9', 'D12', 'D12'), visit('c', '0', '0', '0'), visit('a', 'D12', '0', '0')];
        const result = replayGame(KILLER, game(KILLER, visits, settings, ['a', 'b', 'c']));
        expect(result.over).toBe(true);
        expect(result.standings.map(row => row.id)).toEqual(['a', 'c', 'b']);
    });

    it('draws different numbers for everyone', () => {
        const prepared = KILLER.prepare({ lives: 3 }, ['a', 'b', 'c', 'd']);
        expect(new Set(Object.values(prepared.numbers)).size).toBe(4);
    });
});

describe('Halve-It', () => {
    it('adds the hits on the target and halves without one', () => {
        const result = replayGame(HALVE_IT, game(HALVE_IT, [visit('a', 'T20', 'S20', '0'), visit('b', '0', '0', '0')]));
        expect(result.state.players.a.points).toBe(40 + 80);
        expect(result.state.players.b.points).toBe(20);
    });

    it('scores 41 only as the whole visit', () => {
        const visits = [];
        const rounds = ['S20', 'S16', 'D1', 'S17', 'T1', 'S18'];
        rounds.forEach(dart => visits.push(visit('a', dart, '0', '0')));
        visits.push(visit('a', 'S20', 'S20', 'S1'));
        const result = replayGame(HALVE_IT, game(HALVE_IT, visits, {}, ['a']));
        expect(result.state.players.a.rounds[6]).toBe(41);
    });
});

describe('Golf', () => {
    it('counts the last dart as strokes, the fewest win', () => {
        const visits = [];
        for (let hole = 1; hole <= 9; hole += 1) visits.push(visit('a', `D${hole}`), visit('b', `S${hole}`, '0'));
        const result = replayGame(GOLF, game(GOLF, visits));
        expect(result.over).toBe(true);
        expect(result.state.players.a.strokes).toBe(9);
        expect(result.state.players.b.strokes).toBe(45);
        expect(result.standings[0].id).toBe('a');
    });
});

describe('Tactics', () => {
    it('closes with three marks and scores on numbers still open for others', () => {
        const result = replayGame(TACTICS, game(TACTICS, [visit('a', 'T20', 'T20', '0')]));
        expect(result.state.players.a.marks[20]).toBe(6);
        expect(result.state.players.a.points).toBe(60);
    });

    it('ends when a player closed everything with the most points', () => {
        const all = ['T20', 'T19', 'T18', 'T17', 'T16', 'T15', 'T14', 'T13', 'T12', 'T11', 'T10', 'D25', 'S25'];
        const visits = [];
        for (let index = 0; index < all.length; index += 3) {
            visits.push(visit('a', ...all.slice(index, index + 3)));
            if (index + 3 < all.length) visits.push(visit('b', '0', '0', '0'));
        }
        const result = replayGame(TACTICS, game(TACTICS, visits));
        expect(result.over).toBe(true);
        expect(result.standings[0].id).toBe('a');
    });
});

const train = (definition, darts, settings = {}) => replayTraining(definition, { settings, darts });

describe('trainings', () => {
    it("Bob's 27: 1437 is perfect, a miss of D1 loses 2", () => {
        expect(train(BOBS_27, Array(63).fill('H')).result.score).toBe(1437);
        const missed = train(BOBS_27, ['M', 'M', 'M']);
        expect(missed.state.score).toBe(25);
    });

    it("Bob's 27 says how close every step is to the end, a hit in the visit making its double safe", () => {
        const missing = (doubles) => bobsProgress(train(BOBS_27, Array(3 * doubles).fill('M')).state);
        expect(missing(4).map(({ score, risk }) => [score, risk])).toEqual([
            [27, 'safe'], [25, 'safe'], [21, 'warn'], [15, 'warn'], [7, 'danger'],
        ]);
        // on 7 at D5 (10): one hit and the double is safe, the next three misses end it
        const hit = bobsProgress(train(BOBS_27, [...Array(12).fill('M'), 'H']).state);
        expect(hit.at(-1)).toEqual({ score: 17, risk: 'warn' });
        expect(BOBS_27.hero(train(BOBS_27, []).state)).toBe(27);
        expect(BOBS_27.heroNote(train(BOBS_27, []).state)).toBe('D1');
    });

    it("Bob's 27 ranks the same points by how far the attempt got, and says where a failed one ended", () => {
        const out = (reached) => ({ score: 0, result: { score: 0, reached, failed: true } });
        const sorted = [out(5), out(9), { score: 0, darts: Array(21).fill('M') }, out(6)].sort(BOBS_27.tiebreak);
        // the one without a result counts from its darts: 21 darts, 7 doubles
        expect(sorted.map(entry => entry.result?.reached ?? 'darts')).toEqual([9, 'darts', 6, 5]);
        expect(BOBS_27.entryNote(out(9))).toBe('out at D9');
        expect(BOBS_27.entryNote({ score: 441, result: { reached: 21 } })).toBe(null);
    });

    it("Bob's 27 out at the same double: more doubles hit first, then the most points on the way", () => {
        const out = (hits, peak) => ({ score: 0, result: { score: 0, reached: 11, hits, peak, failed: true } });
        const sorted = [out(2, 40), out(3, 31), out(2, 50)].sort(BOBS_27.tiebreak);
        expect(sorted.map(entry => `${entry.result.hits}/${entry.result.peak}`)).toEqual(['3/31', '2/50', '2/40']);
        expect(BOBS_27.tiebreak(out(2, 40), out(2, 40))).toBe(0);
        // an older attempt without them: from its darts (D1 hit, then misses until out at D6)
        const older = { score: 0, darts: ['H', 'M', 'M', ...Array(15).fill('M')] };
        expect(BOBS_27.tiebreak(older, { score: 0, result: { score: 0, reached: 6, hits: 0, peak: 27 } })).toBeLessThan(0);
    });

    it("Bob's 27 is in the danger zone when missing the darts left at a double ends it", () => {
        const at = (darts) => bobsDanger(train(BOBS_27, darts).state);
        // 27 → 25 → 21 → 15 → 7 after missing D1 to D4: D5 (10) has to be hit
        expect(at(Array(9).fill('M'))).toBe(null);
        expect(at(Array(12).fill('M'))).toMatchObject({ double: 'D5', dartsLeft: 3, text: 'Hit D5 with one of your next 3 darts, or the training is over.' });
        expect(at(Array(13).fill('M'))).toMatchObject({ double: 'D5', dartsLeft: 2 });
        expect(at(Array(14).fill('M'))).toMatchObject({ double: 'D5', dartsLeft: 1, text: 'Hit D5 with your last dart, or the training is over.' });
        // one hit and the double is safe
        expect(at([...Array(12).fill('M'), 'H'])).toBe(null);
    });

    it('only Bob\'s 27 has a danger zone: in the checkout trainings missing does not end the training', () => {
        expect([CHECKOUT_121, CATCH_40, RANDOM_CHECKOUTS].map(definition => definition.danger)).toEqual([undefined, undefined, undefined]);
    });

    it("Bob's 27 ends at 0 or below", () => {
        const darts = Array(3 * 6).fill('M');
        const result = train(BOBS_27, darts);
        expect(result.done).toBe(true);
        expect(result.result.failed).toBe(true);
    });

    it("Bob's 27 shows the hits of every double, the one to throw at and the darts of the visit", () => {
        const { state } = train(BOBS_27, ['H', 'M', 'H', 'M', 'M', 'M', 'H']);
        const cells = BOBS_27.doubles(state);
        expect(cells).toHaveLength(21);
        expect(cells.slice(0, 3)).toEqual([
            { name: 'D1', short: 'D1', value: 2, tone: 2, current: false },
            { name: 'D2', short: 'D2', value: 0, tone: 0, current: false },
            { name: 'D3', short: 'D3', value: null, tone: null, current: true },
        ]);
        expect(cells[20]).toMatchObject({ name: 'Bullseye', short: 'Bull', value: null, current: false });
        expect(BOBS_27.inVisit(state)).toBe(1);
        expect(BOBS_27.heroNote(state)).toBe('D3');
        // 27 + 4 for two hits of D1, − 4 for none at D2, + 6 for a hit of D3
        expect(BOBS_27.hero(state)).toBe(33);
        expect(BOBS_27.heroUnit(state)).toBe('points');
    });

    it("Bob's 27 over at 0: no double to throw at any more", () => {
        const { state } = train(BOBS_27, Array(18).fill('M'));
        const cells = BOBS_27.doubles(state);
        expect(cells.some(cell => cell.current)).toBe(false);
        expect(cells.filter(cell => cell.value === 0)).toHaveLength(state.index);
    });

    it('Doubles around the board rates the darts every double took', () => {
        const { state } = train(DOUBLES_AROUND, ['H', 'M', 'H', 'M', 'M', 'M', 'M', 'H']);
        expect(DOUBLES_AROUND.doubles(state).slice(0, 4).map(cell => [cell.value, cell.tone, cell.current])).toEqual([[1, 3, false], [2, 2, false], [5, 0, false], [null, null, true]]);
    });

    it('the checkout trainings count the darts of the visit from the start of the attempt', () => {
        // 121 − 120 leaves 1, a bust after two darts: the next attempt starts with a new visit
        expect(CHECKOUT_121.inVisit(train(CHECKOUT_121, ['T20', 'T20'], { attempts: 2, darts: 9 }).state)).toBe(0);
        expect(CHECKOUT_121.inVisit(train(CHECKOUT_121, Array(4).fill('S1'), { attempts: 2, darts: 9 }).state)).toBe(1);
        expect(CATCH_40.inVisit(train(CATCH_40, ['T11', 'D14', 'S1']).state)).toBe(1);
        expect(RANDOM_CHECKOUTS.inVisit(train(RANDOM_CHECKOUTS, ['S1', 'S1'], { attempts: 2, targets: [40, 32] }).state)).toBe(2);
    });

    it('121 Checkout goes up when done and down when not', () => {
        const done = train(CHECKOUT_121, ['T20', 'S11', 'D25'], { attempts: 1, darts: 9 });
        expect(done.result).toMatchObject({ score: 121, done: 1, last: 122 });
        const bust = train(CHECKOUT_121, ['T20', 'T20', 'S1'], { attempts: 1, darts: 9 });
        expect(bust.result).toMatchObject({ score: 0, last: 120 });
    });

    it('Random checkouts counts the share checked out', () => {
        const result = train(RANDOM_CHECKOUTS, ['D20', 'S1', 'S1', 'S1'], { attempts: 2, targets: [40, 32] });
        expect(result.result).toMatchObject({ score: 50, done: 1 });
    });

    it('Scoring keeps the average per visit', () => {
        expect(train(SCORING, Array(30).fill('T20'), { darts: 30 }).result.score).toBe(180);
    });

    it('Doubles around the board counts the darts, 21 is perfect', () => {
        expect(train(DOUBLES_AROUND, Array(21).fill('H')).result.score).toBe(21);
        expect(train(DOUBLES_AROUND, ['M', 'H', ...Array(20).fill('H')]).result.score).toBe(22);
    });

    it('Catch 40 gives 3 points for two darts, and ends after 100', () => {
        const first = train(CATCH_40, ['T11', 'D14']);
        expect(first.state.points).toBe(3);
        expect(first.state.target).toBe(62);
    });

    it('Catch 40 keeps the darts every finish took, 0 for one missed, as a strip of the 40 finishes', () => {
        // 61 in two darts, 62 missed (six singles), 63 in four darts
        const { state } = train(CATCH_40, ['T11', 'D14', ...Array(6).fill('S1'), 'S3', 'S20', 'S20', 'D10']);
        expect(state.perFinish).toEqual([2, 0, 4]);
        const cells = CATCH_40.doubles(state);
        expect(cells).toHaveLength(40);
        // the finish alone, in the colour of its points; the points in its title
        expect(cells.slice(0, 4).map(({ short, value, tone, current, plain }) => ({ short, value, tone, current, plain })))
            .toEqual([
                { short: '61', value: '3 points', tone: 3, current: false, plain: true },
                { short: '62', value: 'Missed', tone: 0, current: false, plain: true },
                { short: '63', value: '1 point', tone: 1, current: false, plain: true },
                { short: '64', value: null, tone: null, current: true, plain: true },
            ]);
    });

    it('Treble practice counts the share of trebles, and the darts on the number', () => {
        const { result, done } = train(TREBLES, ['T20', 'S20', 'D20', 'T5', 'T20', '0'], { number: 20, darts: 30 });
        expect(done).toBe(false);
        const all = train(TREBLES, [...Array(10).fill('T20'), ...Array(20).fill('S20')], { number: 20, darts: 30 });
        expect(all.done).toBe(true);
        expect(all.result).toMatchObject({ score: 33, trebles: 10, onNumber: 30, points: 1000, bestVisit: 3 });
        expect(result).toBeNull();
        // a treble of another number is a miss
        expect(train(TREBLES, ['T19', 'T19', 'T19'], { number: 20, darts: 30 }).state).toMatchObject({ trebles: 0, onNumber: 0 });
        expect(TREBLES.buttons({ number: 19 }).map(button => button.value)).toEqual(['T19', 'S19', 'D19', '0']);
    });

    it('Singles practice counts the share of singles, and the darts on the number', () => {
        const { result, done } = train(SINGLES, ['S20', 'T20', 'D20', 'S5', 'S20', '0'], { number: 20, darts: 30 });
        expect(done).toBe(false);
        expect(result).toBeNull();
        const all = train(SINGLES, [...Array(20).fill('S20'), ...Array(5).fill('T20'), ...Array(5).fill('0')], { number: 20, darts: 30 });
        expect(all.done).toBe(true);
        expect(all.result).toMatchObject({ score: 67, singles: 20, onNumber: 25, bestVisit: 3, number: 20 });
        // a single of another number is a miss
        expect(train(SINGLES, ['S1', 'S5', 'S19'], { number: 20, darts: 30 }).state).toMatchObject({ singles: 0, onNumber: 0 });
        expect(SINGLES.buttons({ number: 16 }).map(button => button.value)).toEqual(['S16', 'T16', 'D16', '0']);
        expect(SINGLES.dartTone('S16')).toBe('is-hit');
        expect(SINGLES.dartTone('T16')).toBe('is-near');
        // the Coach mode: a dart beside the number is no hit, whatever its ring
        expect(SINGLES.dartTone('S5', { number: 20 })).toBeNull();
        expect(SINGLES.dartTone('S20', { number: 20 })).toBe('is-hit');
        expect(settingsProblem(SINGLES, { number: 17 })).toMatch(/^number must be one of/);
        expect(boardLabels(SINGLES, { number: 16, darts: 60 })).toEqual(['16', '60 darts']);
    });

    it('Singles practice at Random: a new single every visit, drawn at the start', () => {
        const settings = SINGLES.prepare({ number: 'random', darts: 30, mode: 'simple' });
        expect(settings.targets).toHaveLength(10);
        expect(settings.targets.every(number => Number.isInteger(number) && number >= 1 && number <= 20)).toBe(true);
        // never the same single twice in a row
        expect(settings.targets.every((number, index) => number !== settings.targets[index - 1])).toBe(true);
        expect(settingsProblem(SINGLES, settings)).toBeNull();
        expect(SINGLES.prepare({ number: 20, darts: 30 })).toEqual({ number: 20, darts: 30 });
        // what the API takes: the singles drawn for Random only, one for every visit, 1 to 20
        expect(settingsProblem(SINGLES, { number: 'random', darts: 30 })).toMatch(/^targets/);
        expect(settingsProblem(SINGLES, { number: 'random', darts: 30, targets: [1, 2] })).toMatch(/^targets/);
        expect(settingsProblem(SINGLES, { number: 'random', darts: 30, targets: [...Array(9).fill(5), 21] })).toMatch(/^targets/);
        expect(settingsProblem(SINGLES, { number: 20, darts: 30, targets: Array(10).fill(5) })).toMatch(/^targets/);

        const fixed = { number: 'random', darts: 30, targets: [5, 17, 3, 5, 17, 3, 5, 17, 3, 5] };
        // the S5 at the 5, then the S5 at the 17 a miss, the T17 near
        const { state } = train(SINGLES, ['S5', 'S5', 'D5', 'S5', 'T17', 'S17'], fixed);
        expect(state).toMatchObject({ singles: 3, onNumber: 5 });
        expect(SINGLES.target(state, { settings: fixed })).toBe('3');
        // until Enter score the number of the visit thrown at (entered: the darts entered)
        expect(SINGLES.hero(state, { settings: fixed, entered: 3 })).toBe('17');
        expect(SINGLES.buttons(fixed, 3).map(button => button.value)).toEqual(['S17', 'T17', 'D17', '0']);
        expect(SINGLES.hit(parseDart('S17'), { settings: fixed, index: 4 })).toBe(true);
        expect(SINGLES.hit(parseDart('S17'), { settings: fixed, index: 6 })).toBe(false);
        expect(SINGLES.dartTone('S17', fixed, 5)).toBe('is-hit');
        expect(SINGLES.dartTone('S17', fixed, 0)).toBeNull();
        expect(boardLabels(SINGLES, fixed)).toEqual(['Random', '30 darts']);
        expect(boardKeyOf(SINGLES, fixed)).not.toBe(boardKeyOf(SINGLES, { number: 20, darts: 30 }));
    });

    it('Bull practice counts the bullseye and the outer bull as hits', () => {
        const { result } = train(BULLS, [...Array(10).fill('D25'), ...Array(5).fill('S25'), ...Array(15).fill('0')], { darts: 30 });
        expect(result).toMatchObject({ score: 50, bullseyes: 10, outers: 5, points: 625 });
    });

    it('Checkout ladder climbs from 61 to 100 and goes down after a miss', () => {
        const up = train(LADDER, ['S11', 'D25'], { attempts: 20 });
        expect(up.state).toMatchObject({ target: 62, best: 61, done: 1 });
        const down = train(LADDER, ['S11', 'D25', 'S1', 'S1', 'S1'], { attempts: 20 });
        expect(down.state).toMatchObject({ target: 61, best: 61, attempt: 2 });
        // never below 61, and one visit an attempt
        expect(train(LADDER, ['0', '0', '0'], { attempts: 20 }).state).toMatchObject({ target: 61, attempt: 1, inAttempt: 0 });
        expect(LADDER.checkout(train(LADDER, ['S1'], { attempts: 20 }).state)).toEqual({ left: 60, dartsLeft: 2 });
    });

    it('Checkout ladder stays at the top on 100', () => {
        const state = { ...LADDER.init(), target: 100, left: 100 };
        LADDER.dart(state, { points: 60, ring: 'T', number: 20 });
        LADDER.dart(state, { points: 40, ring: 'D', number: 20 });
        expect(state).toMatchObject({ target: 100, best: 100 });
    });

    it('Shortest leg counts the darts of every leg; a bust ends the visit, its points lost', () => {
        const nine = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T19', 'D12'];
        const { result, done } = train(SHORTEST_LEG, [...nine, ...nine, ...nine], { legs: 3 });
        expect(done).toBe(true);
        expect(result).toMatchObject({ score: 9, legs: [9, 9, 9], darts: 27, average: 167 });
        // 501 − 180 × 2 = 141; T20 T20 busts (141 − 120 = 21, then −60): back to 141 for the next visit
        const bust = train(SHORTEST_LEG, ['T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20'], { legs: 3 });
        expect(bust.state).toMatchObject({ left: 141, inVisit: 0, legDarts: 9, legVisits: 3 });
        expect(SHORTEST_LEG.checkout(bust.state)).toEqual({ left: 141, dartsLeft: 3 });
        // the busting dart says so, so the visit shows Bust as in X01; the next dart no more
        expect(SHORTEST_LEG.bust(bust.state)).toBe(true);
        // the average after every visit: the bust scores nothing (180, 180, 0 over 9 darts)
        expect(SHORTEST_LEG.averages(['T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20'])).toEqual([180, 180, 120]);
        expect(SHORTEST_LEG.status(bust.state, { settings: { legs: 3 } }).find(([label]) => label === 'Average')[1]).toBe('120.0');
        expect(SHORTEST_LEG.bust(train(SHORTEST_LEG, ['T20'], { legs: 3 }).state)).toBe(false);
        // from 501 too: what to score on the way down, as in X01
        expect(SHORTEST_LEG.checkout(SHORTEST_LEG.init())).toEqual({ left: 501, dartsLeft: 3 });
        // a result saved before the figures of X01 were kept: its legs
        expect(SHORTEST_LEG.figures({ score: 9, legs: [9, 9, 9], darts: 27, average: 167 }).at(-1)).toEqual(['Legs', '9 · 9 · 9']);
    });

    it('Shortest leg shows a leg checked out at 0 until its visit is entered, then the next from 501', () => {
        const nine = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T19', 'D12'];
        const { state } = train(SHORTEST_LEG, nine, { legs: 3 });
        const settings = { legs: 3 };
        // the darts of the visit still in its fields: the leg just won
        expect(SHORTEST_LEG.hero(state, { settings, visitDarts: 3 })).toBe(0);
        expect(SHORTEST_LEG.target(state, { settings, visitDarts: 3 })).toBe('Checked out!');
        expect(SHORTEST_LEG.heroFigures(state, { settings, visitDarts: 3 }).slice(0, 3)).toEqual([['Leg', '1 / 3'], ['Darts', 9], ['Visits', 3]]);
        // entered: the next leg
        expect(SHORTEST_LEG.hero(state, { settings, visitDarts: 0 })).toBe(501);
        expect(SHORTEST_LEG.heroFigures(state, { settings, visitDarts: 0 }).slice(0, 3)).toEqual([['Leg', '2 / 3'], ['Darts', 0], ['Visits', 0]]);
        // the first dart of the next leg: no more
        const next = train(SHORTEST_LEG, [...nine, 'T20'], { legs: 3 }).state;
        expect(SHORTEST_LEG.hero(next, { settings, visitDarts: 1 })).toBe(441);
    });

    it('Shortest leg keeps the figures of X01, and shows every leg with its visits', () => {
        const six = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20'];
        const out = ['T20', 'T19', 'D12'];
        // two nine-darters, then a leg with a bust at 141 (T20 T20 leave 21, the third T20 busts)
        const darts = [...six, ...out, ...six, ...out, ...six, 'T20', 'T20', 'T20', ...out];
        const { result } = train(SHORTEST_LEG, darts, { legs: 3 });
        expect(result).toMatchObject({ score: 9, legs: [9, 9, 12], first9: 151.3, atDouble: 3, doubles: 3, bestVisit: 180, tons: [0, 3, 6], busts: 1, bestCheckout: 141 });
        expect(Object.fromEntries(SHORTEST_LEG.figures(result))).toMatchObject({
            'First 9 average': '151.3', 'Checkout rate': '100 % (3 / 3)', 'Highest checkout': 141, 'Highest visit': 180, '100+ · 140+ · 180': '0 · 3 · 6', Busts: 1,
        });

        const sheet = shortLegSheet(darts);
        expect(sheet).toHaveLength(3);
        expect(sheet[2]).toMatchObject({ darts: 12, average: 125.3, checkout: 141, done: true });
        expect(sheet[2].visits.map(visit => [visit.scored, visit.left, visit.bust, visit.out])).toEqual([
            [180, 321, false, false], [180, 141, false, false], [0, 141, true, false], [141, 0, false, true],
        ]);
        // a leg under way: its visit so far
        expect(shortLegSheet(['T20'])).toEqual([{ darts: 1, average: 180, checkout: null, done: false, visits: [{ darts: ['T20'], scored: 60, left: 441, bust: false, out: false }] }]);
    });

    it('121 Checkout on the scoreboard: every attempt with its target, its visits and how it ended', () => {
        const darts = [
            'T20', 'T11', 'D14', // 121 checked out
            'S20', 'T20', 'S5', '0', 'S5', 'S20', 'S1', 'S1', 'S1', // 122 not in nine darts
            'T20', 'T19', 'D2', // 121 again
            'T20', 'S20', 'S10', 'S16', 'D8', // 122 in five
            'T20', 'T20', 'T1', // 123 bust
            'T20', // 122 under way
        ];
        const attempts = checkoutAttempts(darts, { darts: 9 });
        expect(attempts.map(attempt => [attempt.target, attempt.done, attempt.bust, attempt.ended, attempt.darts])).toEqual([
            [121, true, false, true, 3], [122, false, false, true, 9], [121, true, false, true, 3], [122, true, false, true, 5], [123, false, true, true, 3], [122, false, false, false, 1],
        ]);
        expect(attempts[1].visits.map(visit => visit.left)).toEqual([37, 12, 9]);
        expect(attempts[3].visits.map(visit => [visit.darts, visit.left, visit.out])).toEqual([[['T20', 'S20', 'S10'], 32, false], [['S16', 'D8'], 0, true]]);
        expect(attempts[4].visits[0]).toMatchObject({ bust: true, out: false });
        // the same as the training counts it
        expect(train(CHECKOUT_121, darts.slice(0, -1), { attempts: 10, darts: 9 }).state).toMatchObject({ best: 122, done: 3, attempt: 5, target: 122 });
        // six darts an attempt: not checked out after six
        expect(checkoutAttempts(['0', '0', '0', '0', '0', '0', 'T20'], { darts: 6 }).map(attempt => [attempt.target, attempt.ended])).toEqual([[121, true], [120, false]]);
    });

    it('the checkout trainings know what is left and the darts for it in the visit', () => {
        const checkoutOf = (definition, darts, settings = {}) => {
            const { state, settings: replayed } = train(definition, darts, settings);
            return definition.checkout(state, { settings: replayed });
        };
        expect(checkoutOf(CATCH_40, [])).toEqual({ left: 61, dartsLeft: 3 });
        expect(checkoutOf(CATCH_40, ['S20'])).toEqual({ left: 41, dartsLeft: 2 });
        // the second visit of the six darts
        expect(checkoutOf(CATCH_40, ['S1', 'S1', 'S1'])).toEqual({ left: 58, dartsLeft: 3 });
        expect(checkoutOf(RANDOM_CHECKOUTS, ['S1'], { attempts: 10, targets: Array(10).fill(40) })).toEqual({ left: 39, dartsLeft: 2 });
        // seven of nine darts thrown: two left, not the three of a new visit
        expect(checkoutOf(CHECKOUT_121, Array(7).fill('S1'), { attempts: 10, darts: 9 })).toEqual({ left: 114, dartsLeft: 2 });
        expect(SCORING.checkout).toBeUndefined();
    });

    it('refuses settings a training does not offer', () => {
        expect(settingsProblem(SCORING, { darts: 30 })).toBeNull();
        expect(settingsProblem(SCORING, undefined)).toBeNull();
        expect(settingsProblem(BOBS_27, {})).toBeNull();
        // three darts: a ton-plus average after one visit
        expect(settingsProblem(SCORING, { darts: 3 })).toBe('darts must be one of: 30, 60, 99.');
        expect(settingsProblem(BULLS, { darts: 1 })).toMatch(/^darts must be one of/);
        expect(settingsProblem(SHORTEST_LEG, { legs: 0 })).toMatch(/^legs must be one of/);
        expect(settingsProblem(SCORING, { darts: '30' })).toMatch(/^darts must be one of/);
        expect(settingsProblem(TREBLES, { number: 1 })).toMatch(/^number must be one of/);
        expect(settingsProblem(SCORING, { darts: 30, extra: 1 })).toBe('extra is not a setting of this training.');
        expect(settingsProblem(SCORING, [])).toBe('settings must be an object.');
        expect(settingsProblem(CHECKOUT_121, { attempts: 50, darts: 6 })).toBeNull();
        expect(settingsProblem(LADDER, { attempts: 60 })).toBeNull();
    });

    it('takes only the finishes Random checkouts draws: one for every attempt, each a checkout', () => {
        const drawn = RANDOM_CHECKOUTS.prepare({ attempts: 20 });
        expect(settingsProblem(RANDOM_CHECKOUTS, drawn)).toBeNull();
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: Array(10).fill(170) })).toBeNull();
        const wrong = 'targets is not what this training draws at its start.';
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10 })).toBe(wrong);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 3, targets: [2, 2, 2] })).toMatch(/^attempts must be one of/);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: Array(9).fill(40) })).toBe(wrong);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: [...Array(9).fill(40), 169] })).toBe(wrong);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: [...Array(9).fill(40), 1] })).toBe(wrong);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: [...Array(9).fill(40), 40.5] })).toBe(wrong);
        expect(settingsProblem(RANDOM_CHECKOUTS, { attempts: 10, targets: [...Array(9).fill(40), '40'] })).toBe(wrong);
    });

    it('splits the scoreboards by the settings that change what a score means', () => {
        expect(boardOf(CHECKOUT_121, { attempts: 20, darts: 6 })).toEqual({ attempts: 20, darts: 6 });
        // an older training without the setting is on the default board
        expect(boardKeyOf(CHECKOUT_121, {})).toBe('attempts:10|darts:9');
        expect(defaultBoardKey(CHECKOUT_121)).toBe('attempts:10|darts:9');
        expect(boardKeyOf(CHECKOUT_121, { attempts: '20', darts: 9 })).toBe('attempts:20|darts:9');
        expect(boardKeyOf(TREBLES, { number: 19 })).toBe('number:19|darts:30');
        // the finishes drawn do not split Random checkouts, the attempts do
        expect(boardKeyOf(RANDOM_CHECKOUTS, { attempts: 50, targets: [40] })).toBe('attempts:50');
        expect(boardKeyOf(BOBS_27, {})).toBe('');
        expect(boardKeyOf(CATCH_40, {})).toBe('');
        expect(boardKeyOf(DOUBLES_AROUND, {})).toBe('');
        expect(boardLabels(CHECKOUT_121, { attempts: 50 })).toEqual(['50 attempts', '9 darts']);
        expect(boardLabels(TREBLES, { number: 18, darts: 99 })).toEqual(['T18', '99 darts']);
        expect(boardLabels(BOBS_27, {})).toEqual([]);
        // every board setting is an option of the training
        TRAININGS.forEach(definition => (definition.boards ?? []).forEach(key => expect(definition.options.some(option => option.key === key)).toBe(true)));
    });

    it('121 Checkout climbs to 170 in 50 attempts at most, the ladder to 100 with ten misses in 60', () => {
        // a way out of any finish up to 170 (in three darts from 61 to 100)
        const finishOf = (left) => {
            if (left === 50) return ['D25'];
            if (left % 2 === 0 && left <= 40) return [`D${left / 2}`];
            if (left > 62) return ['T20', ...finishOf(left - 60)];
            if (left > 40) return [`S${Math.min(20, left - 40)}`, ...finishOf(left - Math.min(20, left - 40))];
            return ['S1', ...finishOf(left - 1)];
        };
        const darts = Array.from({ length: 50 }, (_, index) => finishOf(121 + index)).flat();
        expect(train(CHECKOUT_121, darts, { attempts: 50, darts: 9 }).result.score).toBe(170);
        const ladder = [];
        let target = 61;
        // ten misses at 61, then fifty checkouts in a row
        for (let index = 0; index < 10; index += 1) ladder.push('0', '0', '0');
        for (let index = 0; index < 50; index += 1) { ladder.push(...finishOf(target)); target = Math.min(100, target + 1); }
        expect(train(LADDER, ladder, { attempts: 60 }).result.score).toBe(100);
    });

    it('the same score shares a place on the scoreboard, unless the tiebreak tells them apart', () => {
        const better = (a, b) => b.score - a.score || (b.reached ?? 0) - (a.reached ?? 0);
        expect(placesOf([{ score: 130 }, { score: 130 }, { score: 128 }, { score: 128 }, { score: 127 }], better)).toEqual([1, 1, 3, 3, 5]);
        // Bob's 27: 0 points each, the one further on the board first
        expect(placesOf([{ score: 0, reached: 6 }, { score: 0, reached: 4 }, { score: 0, reached: 4 }], better)).toEqual([1, 2, 2]);
        expect(placesOf([], better)).toEqual([]);
    });
});

describe('the visits of a training', () => {
    it('groups the darts by three, or as the training ends a visit', () => {
        expect(trainingVisits(SCORING, { settings: { darts: 30 }, darts: ['T20', 'T20', 'S20', 'S1', '0'] })).toEqual([['T20', 'T20', 'S20'], ['S1', '0']]);
        expect(trainingVisits(BOBS_27, { darts: ['M', 'H', 'M', 'H', 'H', 'H'] })).toEqual([['M', 'H', 'M'], ['H', 'H', 'H']]);
        // a checkout attempt over at its first dart is a visit of its own
        const targets = Array.from({ length: 10 }, () => 40);
        expect(trainingVisits(RANDOM_CHECKOUTS, { settings: { attempts: 10, targets }, darts: ['D20', 'S20', 'S10', 'D5'] })).toEqual([['D20'], ['S20', 'S10', 'D5']]);
    });
});

describe('the Bull practice scoreboard', () => {
    it('puts more bullseyes first at the same hit rate, then more points', () => {
        const entry = (score, bullseyes, outers) => ({ score, result: { score, bullseyes, outers, points: bullseyes * 50 + outers * 25 } });
        const better = (a, b) => b.score - a.score || BULLS.tiebreak(a, b);
        const list = [entry(20, 1, 5), entry(20, 2, 4), entry(23, 0, 7), entry(20, 2, 4)];
        expect([...list].sort(better).map(e => [e.score, e.result.bullseyes])).toEqual([[23, 0], [20, 2], [20, 2], [20, 1]]);
        expect(placesOf([...list].sort(better), better)).toEqual([1, 2, 2, 4]);
        // an older attempt without its result: from its darts
        expect(BULLS.tiebreak({ darts: ['D25', 'S25', '0'] }, { darts: ['S25', 'S25', '0'] })).toBeLessThan(0);
    });
});

describe('the same score on a training scoreboard', () => {
    const entry = (definition, darts, settings = {}) => {
        const { result } = replayTraining(definition, { settings, darts });
        return { score: result.score, result, settings, darts };
    };
    const order = (definition, list) => {
        const higher = definition.higherIsBetter !== false;
        const better = (a, b) => (higher ? b.score - a.score : a.score - b.score) || definition.tiebreak(a, b);
        return [...list].sort(better);
    };

    it('Treble practice: more points on the number, then the best visit', () => {
        const darts = (rest) => [...Array(3).fill('T20'), ...rest, ...Array(27 - rest.length).fill('0')];
        const singles = entry(TREBLES, darts(['S20', 'S20']), { number: 20, darts: 30 });
        const doubles = entry(TREBLES, darts(['D20', 'D20']), { number: 20, darts: 30 });
        expect(singles.score).toBe(doubles.score);
        expect(order(TREBLES, [singles, doubles])).toEqual([doubles, singles]);
    });

    it('Singles practice: more darts on the number, then the best visit', () => {
        const darts = (rest) => [...Array(3).fill('S20'), ...rest, ...Array(27 - rest.length).fill('0')];
        const near = entry(SINGLES, darts(['T20', 'D20']), { number: 20, darts: 30 });
        const off = entry(SINGLES, darts(['S1', 'S5']), { number: 20, darts: 30 });
        expect(near.score).toBe(off.score);
        expect(order(SINGLES, [off, near])).toEqual([near, off]);
    });

    it('Scoring: more ton-plus visits at the same average', () => {
        const tons = entry(SCORING, ['T20', 'T20', 'S20', 'S1', 'S1', 'S1', ...Array(24).fill('0')], { darts: 30 });
        const even = entry(SCORING, ['T20', 'S20', 'S1', 'T20', 'S1', 'S1', ...Array(24).fill('0')], { darts: 30 });
        expect(tons.score).toBe(even.score);
        expect(order(SCORING, [even, tons])).toEqual([tons, even]);
    });

    it('older attempts without their result are worked out from their darts', () => {
        // eslint-disable-next-line no-unused-vars
        const strip = ({ result, ...rest }) => rest;
        const darts = (rest) => [...Array(3).fill('T20'), ...rest, ...Array(27 - rest.length).fill('0')];
        const singles = strip(entry(TREBLES, darts(['S20']), { number: 20, darts: 30 }));
        const doubles = strip(entry(TREBLES, darts(['D20']), { number: 20, darts: 30 }));
        expect(TREBLES.tiebreak(doubles, singles)).toBeLessThan(0);
    });

    it('every training has an order for the same score', () => {
        expect(TRAININGS.filter(definition => !definition.tiebreak).map(definition => definition.id)).toEqual(['doublesaround']);
    });
});

describe('trainingHitNames', () => {
    it('names a hit by the double it was, a miss not at all', () => {
        expect(trainingHitNames(DOUBLES_AROUND, { darts: ['M', 'H', 'M', 'M', 'H', 'H'] })).toEqual([null, 'D1', null, null, 'D2', 'D3']);
        // Bob's 27: three darts at each double
        expect(trainingHitNames(BOBS_27, { darts: ['H', 'M', 'M', 'M', 'H', 'H'] })).toEqual(['D1', null, null, null, 'D2', 'D2']);
        expect(trainingHitNames(SCORING, { darts: ['T20'] })).toBeNull();
    });
});

describe('trainingVisitDetails', () => {
    it('gives a checkout training\'s visits what was left and whether they checked it out', () => {
        const details = trainingVisitDetails(LADDER, { settings: { attempts: 20 }, darts: ['T15', 'D8', 'S1', 'S1', 'S1', 'S20'] });
        expect(details).toEqual([
            { darts: ['T15', 'D8'], left: 61, out: true },
            { darts: ['S1', 'S1', 'S1'], left: 62, out: false },
            { darts: ['S20'], left: 61, out: false },
        ]);
        // 121 Checkout: what was left at each visit of an attempt
        expect(trainingVisitDetails(CHECKOUT_121, { darts: ['T20', 'S1', '0', 'T20'] }).map(visit => visit.left)).toEqual([121, 60]);
        expect(trainingVisitDetails(SCORING, { darts: ['T20'] })[0]).toEqual({ darts: ['T20'], left: null, out: null });
    });
});

describe("Bob's 27 level", () => {
    it('judges a run by how far it got, then by its points once through', () => {
        const level = (result) => judgeLevel(BOBS_27.level, result)?.level;
        expect(level({ score: 0, failed: true, reached: 3 })).toBe('beginner');
        expect(level({ score: 0, failed: true, reached: 6 })).toBe('hobby');
        expect(level({ score: 0, failed: true, reached: 10 })).toBe('semiPro');
        expect(level({ score: 0, failed: true, reached: 19 })).toBe('pro');
        expect(level({ score: 120, failed: false, reached: 21 })).toBe('pro');
        expect(level({ score: 300, failed: false, reached: 21 })).toBe('worldClass');
        expect(level({ score: 480, failed: false, reached: 21 })).toBe('elite');
        expect(judgeLevel(BOBS_27.level, { score: 0, failed: true, reached: 19 }).value).toBe('D19');
    });
});
