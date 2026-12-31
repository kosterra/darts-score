import { useContext, useEffect, useRef, useState } from 'react';

import { houseRuleLines } from '../../../utils/club.rules.labels';
import CricketContext from '../../../utils/cricket.context';
import LiveHero from '../common/live.hero';
import WonCount from '../common/won.count';
import { CRICKET_NUMBERS, replayCricket } from '../../../utils/cricket.game.summary';
import { variantOf } from '../../../utils/cricket.variants';
import { cricketTip, liveMarks, visitMarks } from './cricket.live';
import GameScreenButton from '../../screen/game.screen.button';
import { liveSides, teamOf } from '../../../utils/doubles';
import { t } from '../../../utils/i18n';

const RULES = {
    Standard: t('Close 15 to 20 and the bull · marks beyond the third score · most points wins'),
    'Cut-throat': t('Extra marks score for the others · lowest score wins'),
    'No-score': t('Only closing counts'),
};

/**
 * The top of a running Cricket game: every player with their points (live
 * while the darts are entered), what to aim at next and how much of the board
 * they closed. In doubles a row per team, by the partner who throws next.
 */
const CricketLiveHeader = () => {
    const { game, players, getCurrentThrowScore, getCurrentSectionHit, quick } = useContext(CricketContext);
    const variant = variantOf(game);
    const sides = liveSides(game, players);
    const marks = liveMarks(game, getCurrentSectionHit());
    // the score of the visit being entered is the team's in doubles
    const throwing = teamOf(game, game.currentPlayerTurn);
    const scores = Object.fromEntries(game.players.map(id => [id, throwing.includes(id) ? getCurrentThrowScore() : game.playerModels[id]?.score ?? 0]));
    const { visits: all, legs: legNumber } = replayCricket(game);
    // in a game of legs only the leg being played counts here
    const legs = Number(game.numberOfLegs) > 1 ? Number(game.numberOfLegs) : 1;
    const visits = legs > 1 ? all.filter(visit => visit.leg === legNumber) : all;
    const round = visits.filter(visit => visit.playerId === game.currentPlayerTurn).length + 1;

    // who leads on points right now (the lowest score in cut-throat), nobody when level;
    // a player who takes the lead sees their score flash gold
    const values = sides.map(side => scores[side.player.id]);
    const best = variant === 'Cut-throat' ? Math.min(...values) : Math.max(...values);
    const leaders = sides.map(side => side.team[0]).filter(id => scores[id] === best);
    const leader = variant !== 'No-score' && leaders.length === 1 && values.some(value => value !== best) ? leaders[0] : null;
    const previousLeader = useRef(undefined);
    const [flash, setFlash] = useState(null);
    useEffect(() => {
        if (previousLeader.current !== undefined && leader && leader !== previousLeader.current) setFlash({ id: leader, key: Date.now() });
        previousLeader.current = leader;
    }, [leader]);

    const rows = sides.map(({ player, partner, team }) => {
        // the last visit and marks per round of the player, in doubles of the team
        const mine = visits.filter(visit => team.includes(visit.playerId));
        const flashing = flash?.id === team[0];
        const last = mine.at(-1);
        const allMarks = mine.reduce((sum, visit) => sum + visit.marks, 0);
        const tip = cricketTip(game, marks, scores, player.id);
        const closed = CRICKET_NUMBERS.filter(n => marks[player.id][n] >= 3).length;
        return {
            player,
            partner,
            isTurn: team.includes(game.currentPlayerTurn),
            line: <>{t('Last visit')}{' '}<strong>{last ? t('{{visitMarks}} marks', { visitMarks: visitMarks(last.darts) }) : '–'}</strong> · <strong>{mine.length ? (allMarks / mine.length).toFixed(1) : '–'}</strong>{' '}{t('per round')}</>,
            score: variant === 'No-score' ? `${closed}/7` : scores[player.id],
            scoreClass: flashing ? 'is-taking-lead' : '',
            scoreKey: flashing ? flash.key : 'score',
            below: (
                <>
                    <span className="x01-live-route" title={tip?.title}>{tip?.text ?? t('All closed')}</span>
                    <span className="x01-live-won">
                        {/* with legs the legs won in place of how much is closed (the marks show that) */}
                        {legs > 1
                            ? <WonCount label={t('Legs')} won={game.playerModels[player.id]?.legsWon ?? 0} count={legs} />
                            : <span className="x01-won">
                                <span className="x01-won-label">{t('Closed')}</span>
                                <span className="x01-won-number">{closed} / 7</span>
                            </span>}
                    </span>
                </>
            ),
        };
    });

    return (
        <LiveHero
            playing={!game.hasWinner}
            rulesId="cricket"
            houseRules={houseRuleLines('cricket', game)}
            actions={<GameScreenButton kind="cricket" game={game} quick={quick} />}
            title={`${t('Cricket{{value}}', { value: variant === 'Standard' ? '' : ` · ${variant}` })}${game.doubles && game.players.length === 4 ? ` · ${t('Doubles')}` : ''}`}
            subtitle={legs > 1
                ? t('{{value}} · Best of {{count}} legs · Leg {{leg}}, round {{round}}', { value: RULES[variant] ?? RULES.Standard, count: legs, leg: game.currentLeg ?? 1, round })
                : t('{{value}} · Round {{round}}', { value: RULES[variant] ?? RULES.Standard, round: round })}
            rows={rows}
        />
    );
};

export default CricketLiveHeader;
