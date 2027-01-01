import { useContext, useEffect, useRef, useState } from 'react';

import EliminationContext from '../../../utils/elimination.context';
import LiveHero from '../common/live.hero';
import WonCount from '../common/won.count';
import { checkoutRoutes } from '../../../utils/checkout.routes';
import RouteLine from '../common/route.line';
import GameScreenButton from '../../screen/game.screen.button';
import { knockBacks, liveScores, visitsOf } from './elimination.live';
import { t } from '../../../utils/i18n';
import { liveSides, teamOf } from '../../../utils/doubles';

/**
 * The top of a running Elimination game: every player with their score (live
 * while the darts are entered), the way to the target or whom one dart sends
 * back, and what it takes to pass the next player. In doubles a row per team,
 * by the partner who throws next.
 */
const EliminationLiveHeader = () => {
    const { game, players, getCurrentThrowScore, checkIfScoreIsBusted, getPointsToNextPlayer, quick } = useContext(EliminationContext);
    const sides = liveSides(game, players);
    const scores = liveScores(game, getCurrentThrowScore());
    const dartsEntered = game.currentThrow.filter(dart => dart.trim() !== '').length;
    // a player, in doubles the team (both go back to 0)
    const nickname = (id) => teamOf(game, id).map(entry => players.find(player => player.id === entry)?.nickname ?? '').join(' & ');
    const round = visitsOf(game, game.currentPlayerTurn).length + 1;
    const legs = Number(game.numberOfLegs) > 1 ? Number(game.numberOfLegs) : 1;
    // whom the player at the oche can send back with one dart: their score glows red
    const inDanger = new Set(knockBacks(game, scores, game.currentPlayerTurn).map(entry => entry.playerId));

    // who leads (alone) right now; a player who takes the lead sees their score flash gold
    const best = Math.max(...sides.map(side => scores[side.player.id]));
    const leaders = sides.map(side => side.team[0]).filter(id => scores[id] === best);
    const leader = best > 0 && leaders.length === 1 ? leaders[0] : null;
    const previousLeader = useRef(undefined);
    const [flash, setFlash] = useState(null);
    useEffect(() => {
        if (previousLeader.current !== undefined && leader && leader !== previousLeader.current) setFlash({ id: leader, key: Date.now() });
        previousLeader.current = leader;
    }, [leader]);

    const rows = sides.map(({ player, partner, team }) => {
        const isTurn = team.includes(game.currentPlayerTurn);
        const score = scores[player.id];
        const busted = isTurn && checkIfScoreIsBusted(score);
        // the last visit and darts of the player, in doubles of the team
        const visits = visitsOf(game, team);
        const last = visits.at(-1);
        const darts = team.reduce((sum, id) => sum + (game.playerModels[id]?.totalThrow?.darts ?? 0), 0);
        const inReach = team.some(id => inDanger.has(id));
        const flashing = flash?.id === team[0];
        const dartsLeft = isTurn ? (3 - dartsEntered) || 3 : 3;
        const routes = busted ? [] : checkoutRoutes(game.targetScore - score, { dartsLeft, outMode: game.gameOutMode });
        const route = routes[0];
        const knock = busted || route ? null : knockBacks(game, scores, player.id)[0];
        const toPass = getPointsToNextPlayer(player.id);
        return {
            player,
            partner,
            isTurn,
            line: <>{t('Last visit')}{' '}<strong>{last ? (last.bust ? t('Bust') : last.roundScore) : '–'}</strong> · <strong>{darts}</strong>{' '}{t('darts')}</>,
            score: busted ? 'BUST' : score,
            scoreClass: [busted ? 'is-bust' : '', inReach ? 'is-in-danger' : '', flashing ? 'is-taking-lead' : ''].filter(Boolean).join(' '),
            scoreKey: flashing ? flash.key : 'score',
            tags: inReach ? <span className="elimination-danger-tag">{t('In reach')}</span> : null,
            below: (
                <>
                    <span
                        className={`x01-live-route ${route ? '' : 'is-setup'}`}
                        title={knock ? t('Lands on {{nickname}}\'s score: back to 0', { nickname: nickname(knock.playerId) }) : undefined}
                    >
                        {route ? <RouteLine routes={routes} others={isTurn ? 2 : 0} />
                            : knock ? <>{knock.dart}<span className="x01-route-leaves"><i className="pi pi-arrow-right" aria-hidden="true" />{nickname(knock.playerId)}{' '}{t('back to 0')}</span></>
                            : t('{{value}} to go', { value: game.targetScore - score })}
                    </span>
                    <span className="x01-live-won">
                        {legs > 1 && <WonCount label={t('Legs')} won={game.playerModels[player.id]?.legsWon ?? 0} count={legs} />}
                        <span className="x01-won">
                            <span className="x01-won-label">{t('To pass')}</span>
                            <span className="x01-won-number">{toPass === '-' || !toPass ? t('Leads') : toPass}</span>
                        </span>
                    </span>
                </>
            ),
        };
    });

    const modes = [game.gameInMode && game.gameInMode !== 'Straight In' ? game.gameInMode : null, game.gameOutMode].filter(Boolean).join(' / ');

    return (
        <LiveHero
            playing={!game.hasWinner}
            rulesId="elimination"
            actions={<GameScreenButton kind="elimination" game={game} quick={quick} />}
            title={`${t('Elimination · {{targetScore}}', { targetScore: game.targetScore })}${game.doubles && game.players.length === 4 ? ` · ${t('Doubles')}` : ''}`}
            subtitle={legs > 1
                ? t('{{modes}} · land on an opponent\'s score to send them back to 0 · Best of {{count}} legs · Leg {{leg}}, round {{round}}', { modes, count: legs, leg: game.currentLeg ?? 1, round })
                : t('{{modes}} · land on an opponent\'s score to send them back to 0 · Round {{round}}', { modes: modes, round: round })}
            rows={rows}
        />
    );
};

export default EliminationLiveHeader;
