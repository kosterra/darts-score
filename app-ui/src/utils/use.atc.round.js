import { useCallback, useEffect, useState } from 'react';
import { getActiveClubId } from './service.utils';
import { newRound, throwDart } from './atc.darts';
import { expired } from './unfinished.trainings';

// a round of Around the Clock with the fewest darts, kept in this browser so a
// reload does not lose it: { round, players, mode, session, past, saved }
// saved: playerId -> the training saved for them once the round is over
const keyOf = () => `oche.atcRound.${getActiveClubId() || 'none'}`;
// how many darts can be taken back
const UNDO_LIMIT = 300;

const load = () => {
    try {
        const saved = JSON.parse(localStorage.getItem(keyOf()));
        if (!(saved?.round && Array.isArray(saved.players))) return null;
        // 30 days after its last dart it goes (see unfinished.trainings.js)
        if (expired(saved)) {
            localStorage.removeItem(keyOf());
            return null;
        }
        return saved;
    } catch {
        return null;
    }
};

const store = (state) => {
    try {
        if (!state) {
            localStorage.removeItem(keyOf());
            return;
        }
        // touchedAt: the last dart thrown or taken back, not the page opened again
        const before = load();
        const touchedAt = before && before.past?.length === state.past?.length ? (before.touchedAt ?? state.touchedAt) : new Date().toISOString();
        localStorage.setItem(keyOf(), JSON.stringify({ ...state, touchedAt }));
    } catch {
        // storage unavailable (private mode): the round only lives on this page
    }
};

const sessionId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const useAtcRound = () => {
    const [state, setState] = useState(load);
    // a round not finished last time, back when the page opened: until a dart, a new round or its end
    const [resumed, setResumed] = useState(() => Boolean(load()));

    useEffect(() => store(state), [state]);

    const start = useCallback((players, mode) => {
        setResumed(false);
        setState({
            round: newRound(players.map(player => player.id)),
            players,
            mode,
            session: sessionId(),
            startedAt: new Date().toISOString(),
            past: [],
            saved: {},
        });
    }, []);

    const dart = useCallback((hit) => {
        setResumed(false);
        setState(current => current && !current.round.done
            ? { ...current, past: [...current.past, current.round].slice(-UNDO_LIMIT), round: throwDart(current.round, hit) }
            : current);
    }, []);

    const undo = useCallback(() => setState(current => current?.past.length
        ? { ...current, round: current.past.at(-1), past: current.past.slice(0, -1) }
        : current), []);

    // e.g. to note what was saved, so a reload does not save it twice
    const update = useCallback((change) => setState(current => current && { ...current, ...change(current) }), []);

    const end = useCallback(() => { setResumed(false); setState(null); }, []);

    return { active: state, resumed, start, dart, undo, update, end };
};

export default useAtcRound;
