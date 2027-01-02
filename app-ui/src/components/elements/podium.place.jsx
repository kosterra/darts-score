import { FaMedal } from 'react-icons/fa6';

import { ordinal } from '../../utils/atc.scoreboard';
import { t } from '../../utils/i18n';

const MEDALS = ['gold', 'silver', 'bronze'];

/**
 * The place in a ranking, the same everywhere (leaderboards, scoreboards,
 * the rankings of badges, evenings and clubs, the trainings' podiums): the
 * first three as medals in gold, silver and bronze, the others as their
 * number in a grey circle. medal: false for a place 1–3 that does not count
 * as a podium (nothing won yet): its number. label: what the circle shows
 * instead of the number ('–' for someone without a game). size: 'sm' in
 * lists, 'xs' in a line of text. className: e.g. 'badge-pop' when the medal
 * has just been won.
 */
const PodiumPlace = ({ place, medal = true, label = place, size = 'sm', className = '' }) => {
    const name = t('{{ordinal}} place', { ordinal: ordinal(place) });
    if (medal && place >= 1 && place <= 3) {
        return (
            <span className={`badge-medal badge-medal-${size} badge-${MEDALS[place - 1]} podium-place ${className}`} role="img" aria-label={name} title={name}>
                <FaMedal aria-hidden="true" />
            </span>
        );
    }
    return <span className={`podium-place-number is-${size} ${className}`} aria-label={label === place ? name : undefined}>{label}</span>;
};

export default PodiumPlace;
