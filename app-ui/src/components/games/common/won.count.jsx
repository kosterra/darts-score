import { FaCircle, FaRegCircle } from 'react-icons/fa';

import { t } from '../../../utils/i18n';

/**
 * Legs or sets won as circles out of those needed, or as a number when there
 * are too many: under a player's score in the header of a running game.
 */
const WonCount = ({ label, won, mode = 'Best of', count }) => {
    const needed = mode === 'Best of' ? Math.round(count / 2) : count;
    const circles = mode === 'Best of' ? count <= 5 : count <= 4;
    return (
        <span className="x01-won">
            <span className="x01-won-label">{label}</span>
            {circles
                ? <span className="x01-won-circles" aria-label={t('{{won}} of {{needed}}', { won: won, needed: needed })}>
                    {Array.from({ length: needed }, (_, index) => index < won ? <FaCircle key={index} className="text-gold" /> : <FaRegCircle key={index} className="text-gold" />)}
                </span>
                : <span className="x01-won-number">{won}</span>}
        </span>
    );
};

export default WonCount;
