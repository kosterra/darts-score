import { Avatar } from 'primereact/avatar';

import usePlaying from '../../../utils/use.playing';

import { PLAYER_COLORS } from '../../stats/charts/chart.theme';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { heldBy, useClubShame } from '../../badges/hall.of.shame.data';
import ShameMedal from '../../badges/shame.medal';
import { shameHeldIn } from '../../badges/shame.in.game';
import useGameRules from './game.rules';
import PlayerFlight from '../../flights/player.flight';
import PlayerShirt from '../../shirts/player.shirt';
import QuickHeroBrand from '../../quick/quick.hero.brand';
import { t } from '../../../utils/i18n';

/**
 * The top of a running game in the look of the X01 page: what is played, and
 * every player with their portrait (a halo for the one at the oche), a line
 * about their play, the tags, and the score with what goes under it. With two
 * players the second is mirrored, so the scores face each other.
 *
 * rows: [{ player, partner, isTurn, line, note, tags, score, scoreClass, scoreKey, pop, below }]; partner: in
 * doubles the other player of the team, small under the name; note: a quiet line
 * under the name (a training: the best, the usual result and the level with these settings);
 * a new scoreKey plays the score's animation again (e.g. taking the lead).
 * pop: { key, text } a short word popping up beside the score (a training's "TON!"), played again by a new key.
 * rulesId: the game's rules (see about/rules), opened from the header;
 * houseRules: the club's house rules the game is played with, in words;
 * actions: more next to the rules, e.g. Big screen; stage: where the game stands for everyone
 * (Golf's hole), shown clearly above the players; playing: false once it is over.
 */
const LiveHero = ({ title, subtitle, stage = null, rows, rulesId, houseRules = [], actions = null, playing = true }) => {
    // while it is played the tab bar of a phone steps aside; on the result (playing false) it is back
    usePlaying(playing);
    // the shame badges each player holds in the club, shown small next to the tags:
    // only those this game or training is about (got or washed off in it)
    const shame = useClubShame();
    const heldHere = (id) => shameHeldIn(heldBy(shame, id), rulesId, { players: rows.length });
    const [rulesButton, rules] = useGameRules(rulesId, houseRules);

    return (
        <header className="hero-header result-hero x01-live-hero">
            <div className="result-hero-top">
                <div className="d-flex align-items-center gap-3 min-w-0">
                    <QuickHeroBrand />
                    <div className="x01-live-title">
                        <span className="text-default fw-semibold">{title}</span>
                        {subtitle && <span className="text-faint fs-8">{subtitle}</span>}
                    </div>
                </div>
                <div className="d-flex align-items-center gap-2 flex-shrink-0">
                    {actions}
                    {rulesButton}
                </div>
            </div>
            {rules}
            {stage && <div className="x01-live-stage" aria-live="polite">{stage}</div>}

            <div className={`x01-hero-players count-${rows.length}`}>
                {rows.map(({ player, partner = null, isTurn, line, note, tags, score, scoreClass = '', scoreKey, pop = null, below }, index) => (
                    <div key={player.id} className={`x01-hero-player ${isTurn ? 'is-turn' : ''} ${rows.length === 2 && index === 1 ? 'is-mirrored' : ''}`} aria-current={isTurn ? 'true' : undefined}>
                        <span className="result-hero-portrait x01-hero-portrait">
                            {isTurn && <span className="x01-turn-halo" style={{ '--player-colour': PLAYER_COLORS[index] }} aria-hidden="true" />}
                            <Avatar
                                label={player.profileImg ? undefined : resolvePlayerInitials(player.firstname, player.lastname)}
                                image={resolvePlayerImg(player.profileImg)}
                                shape="circle"
                                className="bg-surface-high result-hero-avatar x01-hero-avatar"
                                style={{ '--player-colour': PLAYER_COLORS[index] }}
                            />
                        </span>
                        <div className="x01-hero-info">
                            <span className="x01-hero-name text-truncate" title={player.nickname}>
                                {!(rows.length === 2 && index === 1) && <><PlayerShirt player={player} /><PlayerFlight player={player} seat={index} /></>}
                                {player.nickname}
                                {rows.length === 2 && index === 1 && <><PlayerFlight player={player} seat={index} /><PlayerShirt player={player} /></>}
                            </span>
                            {partner && <span className="x01-hero-partner text-truncate" title={partner.nickname}>{t('with {{name}}', { name: partner.nickname })}</span>}
                            {line && <span className="x01-live-leg">{line}</span>}
                            {note && <span className="x01-live-note">{note}</span>}
                            <span className="x01-live-tags">
                                {/* who throws only says something with more than one (a training alone has none) */}
                                {isTurn && rows.length > 1 && <span className="x01-live-turn">{t('Throwing')}</span>}
                                {tags}
                                {heldHere(player.id).length > 0 &&
                                    // the shame badges keep together: they go to the next line as one
                                    <span className="x01-shames">
                                        {heldHere(player.id).map(badge => (
                                            <span key={badge.id} className="x01-shame">
                                                <ShameMedal badge={badge} size="xs" title={t('Holds the {{title}} in the club. Wash it off: {{value}}', { title: badge.title, value: badge.wash.charAt(0).toLowerCase() + badge.wash.slice(1) })} />
                                            </span>
                                        ))}
                                    </span>}
                            </span>
                        </div>
                        <div className="x01-hero-score">
                            {/* the pop by the number itself: the score may stand in the middle of a wide column (a training) */}
                            <span key={scoreKey} className={`result-hero-score ${scoreClass} ${pop ? 'has-pop' : ''}`}>
                                {score}
                                {pop && <span key={pop.key} className="x01-ton-pop" aria-hidden="true">{pop.text}</span>}
                            </span>
                            {below}
                        </div>
                    </div>
                ))}
            </div>
        </header>
    );
};

export default LiveHero;
