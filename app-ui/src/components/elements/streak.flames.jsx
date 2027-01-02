import { FaFire } from 'react-icons/fa6';

export const STREAK_FLAMES = 5;

/**
 * A weekly streak as five flames: one lit per week in a row, the rest grey
 * until they are reached. From five weeks on all five burn.
 */
const StreakFlames = ({ weeks: count }) => (
    <span className="streak-flames" aria-hidden="true">
        {Array.from({ length: STREAK_FLAMES }, (_, index) => (
            <FaFire key={index} className={index < count ? 'is-lit' : ''} />
        ))}
    </span>
);

export default StreakFlames;
