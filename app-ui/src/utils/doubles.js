import { partnersOf, teamsOf } from '../rules/x01';
import { nextOfTeam } from './x01.live';

/**
 * Doubles in the setup: the teams follow the throwing order, the teams and
 * partners taking turns (see teamsOf in rules/x01.js): the first and third
 * player against the second and fourth.
 */

// the two teams of four players in their throwing order: [[a1, a2], [b1, b2]]
export const teamsOfOrder = (players) => (players.length === 4 ? [[players[0], players[2]], [players[1], players[3]]] : null);

// the next way to pair them, the first player staying first: the last three
// move round, so three presses go through every pairing and back
export const changePartners = (players) => (players.length === 4 ? [players[0], players[2], players[3], players[1]] : players);

/**
 * Who play against each other in a running game, as the live screens show
 * them: each player alone, or in doubles (X01, Cricket, Elimination) the two
 * teams, each by the partner who throws next with the other beside.
 * players: the game's players as loaded. → [{ player, partner, team }]
 */
export const liveSides = (game, players) => {
    const playerOf = (id) => players.find(player => player.id === id);
    const teams = teamsOf(game);
    if (!teams) return (game.players ?? []).map(id => ({ player: playerOf(id), partner: null, team: [id] })).filter(side => side.player);
    return teams.map(team => {
        const next = nextOfTeam(game, team);
        return { player: playerOf(next), partner: playerOf(team.find(id => id !== next)) ?? null, team };
    }).filter(side => side.player);
};

// the player and their partner in doubles: [id] alone, [id, partner] in a team
export const teamOf = (game, id) => [id, ...partnersOf(game, id)];

/**
 * The players of a rematch in doubles, shuffled while the teams stay
 * together: which team and which partner starts, never the same order again.
 */
export const shuffleTeams = (game, random = Math.random) => {
    const teams = teamsOf(game);
    if (!teams) return [...game.players];
    const flip = (pair) => (random() < 0.5 ? pair : [pair[1], pair[0]]);
    let players;
    let tries = 0;
    do {
        const [first, second] = flip(teams.map(flip));
        players = [first[0], second[0], first[1], second[1]];
        tries += 1;
    } while (tries < 50 && players.every((id, index) => id === game.players[index]));
    return players;
};
