import { useLayoutEffect, useRef } from 'react';

import { TARGETS } from '../../utils/atc.darts';
import { BoardShapes } from '../games/common/dartboard';

// the fields of the target the mode asks for: the double, the treble, the singles or the whole
// number; at the end the bull (the outer bull and the bullseye, or the one the mode asks for)
const litFields = (target, mode) => {
    if (target >= TARGETS - 1) {
        return [...(mode !== 'Double' && mode !== 'Triple' ? ['S25'] : []), ...(mode !== 'Single' ? ['D25'] : [])];
    }
    const number = target + 1;
    if (mode === 'Double') return [`D${number}`];
    if (mode === 'Triple') return [`T${number}`];
    if (mode === 'Single') return [`S${number}`];
    return [`S${number}`, `D${number}`, `T${number}`];
};

/**
 * The dartboard of the games, not to tap, with the target of the player at the oche lit up in
 * gold, in the ring the mode asks for, and its number gold too.
 */
const ATCTargetBoard = ({ target, mode, className = '' }) => {
    const board = useRef(null);
    const number = target >= TARGETS - 1 ? null : String(target + 1);
    useLayoutEffect(() => {
        const svg = board.current;
        if (!svg) return;
        const lit = new Set(litFields(target, mode));
        svg.querySelectorAll('.item').forEach(element => element.classList.toggle('is-lit', lit.has(element.id)));
        svg.querySelectorAll('text.number').forEach(element => element.classList.toggle('is-lit-number', element.textContent === number));
    }, [target, mode, number]);

    return (
        <svg ref={board} viewBox="0 0 420 420" className={`dartboard-img atc-target-board ${className}`} aria-hidden="true" pointerEvents="none">
            <BoardShapes />
        </svg>
    );
};

export default ATCTargetBoard;
