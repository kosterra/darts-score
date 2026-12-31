import { replayTraining, trainingVisitDetails } from '../rules/engine';
import { parseDart } from '../rules/darts';

const thrown = (darts) => (darts ?? []).map(dart => String(dart ?? '').trim().toUpperCase()).filter(Boolean);

/**
 * The big moment of the visit a training's darts end with, as in an X01 game
 * (see x01VisitMoment), or null: 'nineDarter' (a leg of Shortest leg in nine
 * darts), 'bigFish' (170 out), 'bull' (a finish on the bull), 'checkout' (a
 * finish of 100 or more), 'oneEighty', 'bedAndBreakfast'. Only once the visit
 * is complete (three darts, or ended early by a checkout or a bust).
 * training: { settings, darts } as stored.
 */
export const trainingVisitMoment = (definition, training) => {
    // Hit and Miss score no points
    if (!definition || definition.input === 'hitmiss' || !training?.darts?.length) return null;
    const visits = trainingVisitDetails(definition, training);
    const visit = visits.at(-1);
    if (!visit) return null;
    const darts = thrown(visit.darts);
    const after = replayTraining(definition, training);
    const ctx = { settings: after.settings };
    const complete = darts.length === 3 || after.done || (definition.inVisit ? definition.inVisit(after.state, ctx) === 0 : false);
    if (!complete) return null;
    const before = replayTraining(definition, { ...training, darts: training.darts.slice(0, training.darts.length - visit.darts.length) });
    // a bust scores nothing (Shortest leg)
    if (definition.bust?.(after.state, ctx)) return null;
    const points = darts.reduce((sum, dart) => sum + parseDart(dart).points, 0);
    // what was left for a finish at the visit's first dart, and whether the visit checked it out
    const left = visit.left ?? definition.checkout?.(before.state, { settings: before.settings })?.left ?? null;
    const last = darts.at(-1) ?? '';
    const out = visit.out ?? (left != null && points === left && /^D/.test(last));
    if (out && left != null) {
        if (definition.id === 'shortleg' && (before.state.legDarts ?? 0) + darts.length <= 9) return { kind: 'nineDarter' };
        if (left === 170) return { kind: 'bigFish' };
        if (last === 'D25') return { kind: 'bull', checkout: left };
        if (left >= 100) return { kind: 'checkout', checkout: left };
    }
    if (points === 180) return { kind: 'oneEighty' };
    if (darts.length === 3 && [...darts].sort().join() === ['S1', 'S20', 'S5'].join()) return { kind: 'bedAndBreakfast' };
    return null;
};
