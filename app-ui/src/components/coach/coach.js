/**
 * The coach: what stands out in a player's trainings, with a tip and an
 * exercise. Plain functions over the stored darts, no requests:
 *
 * - Singles and Treble practice (the aim): where the darts that missed went,
 *   as the player sees the board (left, right, too high, too low), the darts
 *   of a visit (the third against the first) and the halves of a training
 *   (tiring). Where a miss went is known for a training played in the Coach
 *   mode: its darts were entered on the board, each with where it landed
 *   (positions, in the board's coordinates; see utils/dartboard.geometry.js).
 * - Bob's 27 and Doubles around the board: the hit rate on each double.
 * - X01 against the bot: the checkout rate, and scoring against finishing.
 *
 * Every finding: { id, severity (1 = just at its threshold, higher = more),
 * params (for the texts), drill (a training to practise it), metric (how it is
 * measured per training, to see whether it gets better) }.
 */
import { parseDart } from '../../rules/darts';
import { BOARD, CENTRE, RINGS } from '../../utils/dartboard.geometry';
import { settingsOf } from '../../rules/engine';
import { DOUBLE_TARGETS, trainingOf } from '../../rules/trainings';

export const AIM_KINDS = ['singles', 'trebles'];
export const DOUBLE_KINDS = ['bobs27', 'doublesaround'];

// fewer darts say too little
const MIN_DARTS = 30;
// the darts of a visit in turn, compared from so many darts each on
const MIN_PER_DART = 10;

const share = (part, whole) => (whole ? part / whole : 0);

// the side a direction mostly points to, as the player sees the board (x to the right, y up)
const sideOf = ({ x, y }) => (Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y > 0 ? 'high' : 'low'));

/**
 * Which way a dart went from the number aimed at, by where it landed: a
 * direction { x, y } (x to the right, y up), or null when it is on the line
 * (in the number's wedge, in the part aimed at or the treble inside a single).
 * Beside the wedge: along the ring (at the 20 left or right, at the 16 up or
 * down); in the wedge: beyond the part aimed at (outwards) or short of it.
 */
export const missDirection = (point, number, aim = 'single') => {
    const index = BOARD.indexOf(number);
    if (!point || index < 0) return null;
    const dx = point.x - CENTRE;
    const dy = CENTRE - point.y;
    const radius = Math.hypot(dx, dy);
    // the number's middle, counter-clockwise from the right
    const middle = (90 - 18 * index) * Math.PI / 180;
    const outward = { x: Math.cos(middle), y: Math.sin(middle) };
    if (radius < RINGS.outerBull[1]) return { x: -outward.x, y: -outward.y };
    const delta = ((Math.atan2(dy, dx) - middle) * 180 / Math.PI + 540) % 360 - 180;
    if (Math.abs(delta) > 9) {
        // counter-clockwise (at the 20: to the left), or clockwise
        const along = { x: -Math.sin(middle), y: Math.cos(middle) };
        return delta > 0 ? along : { x: -along.x, y: -along.y };
    }
    const [from, to] = aim === 'treble' ? RINGS.treble : [RINGS.innerSingle[0], RINGS.outerSingle[1]];
    if (radius >= to) return outward;
    if (radius < from) return { x: -outward.x, y: -outward.y };
    return null;
};

/**
 * The figures of one training of Singles or Treble practice: the darts, the
 * hits, where the others went (sides), those that do not say (unknown), the
 * darts of a visit in turn (byDart) and the two halves.
 */
export const aimFiguresOf = (training) => {
    const definition = trainingOf(training.kind);
    const settings = { number: 20, ...training.settings };
    const aim = training.kind === 'trebles' ? 'treble' : 'single';
    const positions = training.positions ?? [];
    const figures = {
        kind: training.kind, number: settings.number, darts: 0, hits: 0, placed: 0,
        sides: { left: 0, right: 0, high: 0, low: 0 }, unknown: 0,
        byDart: [0, 1, 2].map(() => ({ darts: 0, hits: 0 })),
        halves: [{ darts: 0, hits: 0 }, { darts: 0, hits: 0 }],
        at: training.createdAt ?? null,
    };
    const darts = training.darts ?? [];
    darts.forEach((value, index) => {
        const dart = parseDart(value);
        const hit = Boolean(definition?.hit?.(dart, { settings }));
        // stored as [x, y]
        const point = Array.isArray(positions[index]) ? { x: positions[index][0], y: positions[index][1] } : positions[index] ?? null;
        figures.darts += 1;
        if (point) figures.placed += 1;
        figures.byDart[index % 3].darts += 1;
        const half = figures.halves[index < darts.length / 2 ? 0 : 1];
        half.darts += 1;
        if (hit) {
            figures.hits += 1;
            figures.byDart[index % 3].hits += 1;
            half.hits += 1;
            return;
        }
        // without where it landed (the Simple mode), a miss does not say where it went
        if (!point) {
            figures.unknown += 1;
            return;
        }
        // on the line (the treble inside a single) is no miss to anywhere
        const direction = missDirection(point, settings.number, aim);
        if (direction) figures.sides[sideOf(direction)] += 1;
    });
    return figures;
};

// whether trainings say where their darts landed: played in the Coach mode (nearly every dart placed)
export const isDirected = (figures) => figures.darts > 0 && figures.placed >= figures.darts * 0.9;

// several trainings' figures as one
export const sumFigures = (list) => list.reduce((sum, figures) => ({
    ...sum,
    darts: sum.darts + figures.darts,
    hits: sum.hits + figures.hits,
    placed: sum.placed + figures.placed,
    sides: Object.fromEntries(Object.entries(sum.sides).map(([side, count]) => [side, count + figures.sides[side]])),
    unknown: sum.unknown + figures.unknown,
    byDart: sum.byDart.map((entry, index) => ({ darts: entry.darts + figures.byDart[index].darts, hits: entry.hits + figures.byDart[index].hits })),
    halves: sum.halves.map((entry, index) => ({ darts: entry.darts + figures.halves[index].darts, hits: entry.hits + figures.halves[index].hits })),
}), { ...list[0], darts: 0, hits: 0, placed: 0, sides: { left: 0, right: 0, high: 0, low: 0 }, unknown: 0, byDart: [0, 1, 2].map(() => ({ darts: 0, hits: 0 })), halves: [{ darts: 0, hits: 0 }, { darts: 0, hits: 0 }] });

// how each finding of the aim is measured on one training's figures (lower is better for all of them)
export const AIM_METRICS = {
    lateral: (figures) => share(figures.sides.left + figures.sides.right, figures.darts),
    left: (figures) => share(figures.sides.left, figures.darts),
    right: (figures) => share(figures.sides.right, figures.darts),
    high: (figures) => share(figures.sides.high, figures.darts),
    low: (figures) => share(figures.sides.low, figures.darts),
    height: (figures) => share(figures.sides.high + figures.sides.low, figures.darts),
    thirdDart: (figures) => share(figures.byDart[0].hits, figures.byDart[0].darts) - share(figures.byDart[2].hits, figures.byDart[2].darts),
    fatigue: (figures) => share(figures.halves[0].hits, figures.halves[0].darts) - share(figures.halves[1].hits, figures.halves[1].darts),
};

// the thresholds: a share of the darts beside the number (lateral), too high or low (height), and a
// drop of the hit rate (the third dart, the second half); the treble is thin, so height counts only one-sided there
const THRESHOLDS = {
    singles: { lateral: 0.1, height: 0.08, bias: 0.75, drop: 0.15 },
    trebles: { lateral: 0.12, height: 0.15, bias: 0.7, drop: 0.15 },
};

/**
 * What stands out in figures of Singles or Treble practice (one training or
 * several summed), the most first. An empty list: nothing to say (too few
 * darts); { id: 'steady' } when nothing stands out.
 */
export const aimFindings = (figures) => {
    if (!figures || figures.darts < MIN_DARTS) return [];
    // where the darts went only from the Coach mode; the third dart and the halves from either
    const directed = isDirected(figures);
    const limits = THRESHOLDS[figures.kind] ?? THRESHOLDS.singles;
    const { left, right, high, low } = figures.sides;
    const lateral = left + right;
    const height = high + low;
    const base = { number: figures.number, kind: figures.kind };
    const drill = (darts = 60) => ({ kind: figures.kind, settings: { number: figures.number, darts, mode: 'coach' } });
    const found = [];

    const lateralShare = share(lateral, figures.darts);
    if (!directed) {
        // nothing to say about the sides
    } else if (lateralShare >= limits.lateral * 0.8 && lateral >= 4 && Math.max(left, right) / lateral >= limits.bias) {
        const side = left > right ? 'left' : 'right';
        found.push({ id: side === 'left' ? 'pullLeft' : 'pullRight', severity: lateralShare / limits.lateral + 0.25, metric: side, params: { ...base, share: lateralShare, most: Math.max(left, right), count: lateral }, drill: drill() });
    } else if (lateralShare >= limits.lateral) {
        found.push({ id: 'lateralScatter', severity: lateralShare / limits.lateral, metric: 'lateral', params: { ...base, share: lateralShare, left, right }, drill: drill() });
    }

    const heightShare = share(height, figures.darts);
    if (!directed) {
        // nor about the height
    } else if (heightShare >= limits.height * 0.8 && height >= 4 && Math.max(high, low) / height >= limits.bias) {
        const side = high > low ? 'high' : 'low';
        found.push({ id: side === 'high' ? 'tooHigh' : 'tooLow', severity: heightShare / limits.height, metric: side, params: { ...base, share: heightShare, high, low }, drill: drill() });
    } else if (figures.kind === 'singles' && heightShare >= limits.height) {
        found.push({ id: 'heightScatter', severity: heightShare / limits.height, metric: 'height', params: { ...base, share: heightShare, high, low }, drill: drill() });
    }

    const [first, , third] = figures.byDart;
    if (first.darts >= MIN_PER_DART && third.darts >= MIN_PER_DART) {
        const drop = AIM_METRICS.thirdDart(figures);
        if (drop >= limits.drop) found.push({ id: 'thirdDart', severity: drop / limits.drop, metric: 'thirdDart', params: { ...base, first: share(first.hits, first.darts), third: share(third.hits, third.darts) }, drill: drill() });
    }
    const [early, late] = figures.halves;
    if (early.darts >= MIN_DARTS / 2 && late.darts >= MIN_DARTS / 2) {
        const drop = AIM_METRICS.fatigue(figures);
        if (drop >= limits.drop) found.push({ id: 'fatigue', severity: drop / limits.drop, metric: 'fatigue', params: { ...base, first: share(early.hits, early.darts), second: share(late.hits, late.darts) }, drill: drill(30) });
    }

    if (!found.length && !directed) {
        // played with the buttons: where the misses went is not known
        return [{ id: 'needDirections', severity: 0.5, params: base, drill: drill(30) }];
    }
    if (!found.length) {
        // nothing stands out: the next step
        const next = figures.kind === 'singles' ? { kind: 'trebles', settings: { number: [20, 19, 18].includes(figures.number) ? figures.number : 20, darts: 30, mode: 'coach' } } : drill(99);
        return [{ id: 'steady', severity: 0, params: { ...base, rate: share(figures.hits, figures.darts) }, drill: next }];
    }
    return found.sort((a, b) => b.severity - a.severity);
};

/**
 * Whether the finding got better: its measure on each training (oldest
 * first), the first few against the last few. null below four trainings.
 * { from, to, count, better }
 */
export const progressOf = (metric, history) => {
    const measure = AIM_METRICS[metric];
    if (!measure || history.length < 4) return null;
    const values = history.map(measure);
    const part = Math.min(3, Math.floor(values.length / 2));
    const average = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
    const from = average(values.slice(0, part));
    const to = average(values.slice(-part));
    return { from, to, count: values.length, better: to <= from - 0.03 };
};

/**
 * The hit rate on each double over trainings of Bob's 27 and Doubles around
 * the board: [{ number, darts, hits, rate }], 1–20 and 25 (the bullseye).
 */
export const doubleFiguresOf = (trainings) => {
    const counts = new Map();
    for (const training of trainings) {
        const definition = DOUBLE_KINDS.includes(training.kind) ? trainingOf(training.kind) : null;
        if (!definition) continue;
        const settings = settingsOf(definition, training.settings);
        // the double aimed at before each dart, from where the training stood (both go through the doubles in turn)
        let state = definition.init(settings);
        for (const value of training.darts ?? []) {
            if (definition.done(state, { settings })) break;
            const number = DOUBLE_TARGETS[state.index];
            if (number == null) break;
            const hit = value === 'H';
            const entry = counts.get(number) ?? { number, darts: 0, hits: 0 };
            entry.darts += 1;
            if (hit) entry.hits += 1;
            counts.set(number, entry);
            state = definition.dart(state, hit ? 'H' : 'M', { settings });
        }
    }
    return [...counts.values()].map(entry => ({ ...entry, rate: share(entry.hits, entry.darts) }));
};

// the doubles: from six darts at a double on, and at least eight such doubles
const MIN_PER_DOUBLE = 6;
export const doubleFindings = (perDouble) => {
    const known = perDouble.filter(entry => entry.darts >= MIN_PER_DOUBLE);
    if (known.length < 8) return [];
    const sorted = [...known].sort((a, b) => b.rate - a.rate || b.darts - a.darts);
    const best = sorted.slice(0, 3);
    const worst = sorted.slice(-3).reverse();
    const average = (list) => list.reduce((sum, entry) => sum + entry.rate, 0) / list.length;
    const gap = average(best) - average(worst);
    // a gap of 15 points between the best and the weakest doubles is worth working on
    return [{ id: 'doubles', severity: gap / 0.15, params: { best: best.map(entry => entry.number), worst: worst.map(entry => entry.number), gap }, drill: { kind: 'bobs27', settings: {} } }];
};

/**
 * X01 against the bot (the "Your training" summary of the statistics):
 * the checkout rate, and the finishing against the scoring.
 */
export const x01Findings = (bot) => {
    if (!bot?.finished) return [];
    const found = [];
    const checkout = bot.checkout;
    if (checkout?.total >= 20 && checkout.rate < 25) {
        found.push({ id: 'checkouts', severity: 25 / Math.max(5, checkout.rate), params: { rate: checkout.rate / 100, hit: checkout.hit, total: checkout.total }, drill: { kind: 'bobs27', settings: {} } });
    }
    if (bot.scoring > 0 && bot.finishing != null && bot.finishing < bot.scoring * 0.7) {
        found.push({ id: 'finishing', severity: (bot.scoring * 0.7) / Math.max(1, bot.finishing), params: { scoring: bot.scoring, finishing: bot.finishing }, drill: { kind: 'checkout121', settings: {} } });
    }
    return found;
};

/**
 * The coach for the dashboard: the main focus and what else stands out, from
 * the player's trainings (newest first, as the API lists them) and the X01
 * summary. aim: trainings of Singles and Treble practice; doubles: of Bob's 27
 * and Doubles around the board.
 * → { focus, progress, others, empty }
 */
export const coachOf = ({ aim = [], doubles = [], bot = null } = {}) => {
    // the aim per kind and number, the latest ten trainings of each
    const groups = new Map();
    for (const training of aim) {
        const figures = aimFiguresOf(training);
        const key = `${figures.kind}:${figures.number}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(figures);
    }
    const found = [];
    let undirected = null;
    for (const list of groups.values()) {
        // the Coach mode where there is some (it says the most), else the trainings with the buttons
        const directed = list.filter(isDirected).slice(0, 10);
        const used = directed.length ? directed : list.slice(0, 10);
        const history = [...used].reverse();
        for (const finding of aimFindings(sumFigures(used))) {
            if (finding.id === 'needDirections') undirected ??= finding;
            else found.push({ ...finding, history });
        }
    }
    found.push(...doubleFindings(doubleFiguresOf(doubles.slice(0, 10))));
    found.push(...x01Findings(bot));
    const ranked = found.filter(finding => finding.id !== 'steady').sort((a, b) => b.severity - a.severity);
    const steady = found.find(finding => finding.id === 'steady');
    const focus = ranked[0] ?? steady ?? undirected ?? null;
    return {
        focus,
        progress: focus?.metric && focus.history ? progressOf(focus.metric, focus.history) : null,
        others: ranked.slice(1, 3),
        empty: !focus,
    };
};
