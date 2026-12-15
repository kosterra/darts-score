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
 * - Scoring: the same for the treble aimed at in each visit (the 20, 19 or
 *   18, from where its darts landed), and in the Coach mode what the same
 *   darts would have scored at the other number (the 19 for the 20) and a run
 *   of poor visits (when to switch).
 * - Bob's 27 and Doubles around the board: the hit rate on each double.
 * - X01 against the bot: the checkout rate, and scoring against finishing.
 *
 * Every finding: { id, severity (1 = just at its threshold, higher = more),
 * params (for the texts), drill (a training to practise it), metric (how it is
 * measured per training, to see whether it gets better) }.
 */
import { parseDart } from '../../rules/darts';
import { BOARD, CENTRE, RINGS, dartAt } from '../../utils/dartboard.geometry';
import { settingsOf } from '../../rules/engine';
import { DOUBLE_TARGETS, numberAt, trainingOf } from '../../rules/trainings';

export const AIM_KINDS = ['singles', 'trebles', 'scoring'];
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

// stored as [x, y]
const pointOf = (position) => (Array.isArray(position) ? { x: position[0], y: position[1] } : position ?? null);

// the trebles Scoring aims at, the usual one first (it wins a tie)
const SCORING_AIMS = [20, 19, 18];
// the wedge a dart landed in (an index of BOARD): by where it landed, else by its number; null in the bull
const wedgeOf = (dart, point) => {
    if (point) {
        const dx = point.x - CENTRE;
        const dy = CENTRE - point.y;
        if (Math.hypot(dx, dy) < RINGS.outerBull[1]) return null;
        const degrees = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        return Math.round(((90 - degrees) % 360 + 360) % 360 / 18) % 20;
    }
    const index = BOARD.indexOf(dart.number);
    return index < 0 ? null : index;
};
// the aim nearest a wedge, around the board
const aimNear = (wedge) => {
    if (wedge == null) return null;
    const distance = (number) => {
        const apart = Math.abs(BOARD.indexOf(number) - wedge);
        return Math.min(apart, 20 - apart);
    };
    return SCORING_AIMS.reduce((best, number) => (distance(number) < distance(best) ? number : best));
};

/**
 * The treble aimed at with each dart of a training of Scoring: per visit the
 * aim most of its darts landed nearest (the first dart's on a tie), else the
 * one before (at first the 20).
 */
export const scoringAimsOf = (darts, positions = []) => {
    const aims = [];
    let last = SCORING_AIMS[0];
    for (let start = 0; start < darts.length; start += 3) {
        const near = darts.slice(start, start + 3).map((value, offset) => aimNear(wedgeOf(parseDart(value), pointOf(positions[start + offset]))));
        const counts = new Map();
        near.filter(Boolean).forEach(number => counts.set(number, (counts.get(number) ?? 0) + 1));
        const most = Math.max(0, ...counts.values());
        const aim = most > 1 ? [...counts].find(([, count]) => count === most)[0] : near.find(Boolean) ?? last;
        near.forEach(() => aims.push(aim));
        last = aim;
    }
    return aims;
};

// the points of a dart at one number, had it been thrown at another the same way (turned around the bull)
const turnedPoints = (point, from, to) => {
    const turn = 18 * (BOARD.indexOf(from) - BOARD.indexOf(to)) * Math.PI / 180;
    const dx = point.x - CENTRE;
    const dy = CENTRE - point.y;
    const x = dx * Math.cos(turn) - dy * Math.sin(turn);
    const y = dx * Math.sin(turn) + dy * Math.cos(turn);
    return parseDart(dartAt({ x: CENTRE + x, y: CENTRE - y })).points;
};

// a visit far below the training's average (a share of it), and how many of them in a row say "switch"
const POOR_VISIT = 0.6;
const POOR_RUN = 3;

// the longest run of poor visits of a training: { from, to (visit numbers from 1), average, overall, number }, or null
const poorRunOf = (visits) => {
    if (visits.length < POOR_RUN * 2) return null;
    const overall = visits.reduce((sum, visit) => sum + visit.points, 0) / visits.length;
    let best = null;
    let start = null;
    visits.forEach((visit, index) => {
        const poor = visit.points < overall * POOR_VISIT;
        if (poor && start == null) start = index;
        const ends = start != null && (!poor || index === visits.length - 1);
        if (!ends) return;
        const end = poor ? index : index - 1;
        if (end - start + 1 >= POOR_RUN && (!best || end - start > best.to - best.from)) {
            const run = visits.slice(start, end + 1);
            best = { from: start + 1, to: end + 1, average: run.reduce((sum, entry) => sum + entry.points, 0) / run.length, overall, number: run[0].aim };
        }
        start = null;
    });
    return best;
};

/**
 * The figures of one training of Singles practice, Treble practice or
 * Scoring: the darts, the hits, where the others went (sides), those that do
 * not say (unknown), the darts of a visit in turn (byDart) and the two halves.
 * Scoring also: the points, what the darts at its main number would have
 * scored at the other one (other), and its longest run of poor visits (poorRun).
 */
export const aimFiguresOf = (training) => {
    const definition = trainingOf(training.kind);
    const scoring = training.kind === 'scoring';
    const settings = { number: 20, ...training.settings };
    const aim = training.kind === 'singles' ? 'single' : 'treble';
    const positions = training.positions ?? [];
    const darts = training.darts ?? [];
    const aims = scoring ? scoringAimsOf(darts, positions) : null;
    // Scoring: the number aimed at most
    const counts = new Map();
    (aims ?? []).forEach(number => counts.set(number, (counts.get(number) ?? 0) + 1));
    const main = scoring ? ([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 20) : settings.number;
    const figures = {
        kind: training.kind, number: main, darts: 0, hits: 0, placed: 0,
        sides: { left: 0, right: 0, high: 0, low: 0 }, unknown: 0,
        byDart: [0, 1, 2].map(() => ({ darts: 0, hits: 0 })),
        halves: [{ darts: 0, hits: 0 }, { darts: 0, hits: 0 }],
        at: training.createdAt ?? null,
        ...(scoring && { points: 0, other: { number: main === 20 ? 19 : 20, darts: 0, points: 0, turned: 0 }, poorRun: null }),
    };
    const visits = [];
    darts.forEach((value, index) => {
        const dart = parseDart(value);
        // at Random (Singles practice) the number drawn for the dart's visit
        const number = scoring ? aims[index] : numberAt(settings, index);
        const hit = scoring ? dart.number === number && dart.ring === 'T' : Boolean(definition?.hit?.(dart, { settings, index }));
        const point = pointOf(positions[index]);
        if (scoring) {
            figures.points += dart.points;
            if (index % 3 === 0) visits.push({ aim: number, points: 0, darts: 0 });
            visits.at(-1).points += dart.points;
            visits.at(-1).darts += 1;
            // the same dart at the other number, for the darts at the main one with where they landed
            if (point && number === main) {
                figures.other.darts += 1;
                figures.other.points += dart.points;
                figures.other.turned += turnedPoints(point, main, figures.other.number);
            }
        }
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
        const direction = missDirection(point, number, aim);
        if (direction) figures.sides[sideOf(direction)] += 1;
    });
    if (scoring) figures.poorRun = poorRunOf(visits.filter(visit => visit.darts === 3));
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
    // Scoring: the points and the other number add up; a run of poor visits belongs to one training
    ...(sum.other && {
        points: sum.points + (figures.points ?? 0),
        other: figures.other?.number === sum.other.number
            ? { ...sum.other, darts: sum.other.darts + figures.other.darts, points: sum.other.points + figures.other.points, turned: sum.other.turned + figures.other.turned }
            : sum.other,
    }),
}), {
    ...list[0], darts: 0, hits: 0, placed: 0, sides: { left: 0, right: 0, high: 0, low: 0 }, unknown: 0, byDart: [0, 1, 2].map(() => ({ darts: 0, hits: 0 })), halves: [{ darts: 0, hits: 0 }, { darts: 0, hits: 0 }],
    ...(list[0]?.other && { points: 0, other: { ...list[0].other, darts: 0, points: 0, turned: 0 }, poorRun: null }),
});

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
    // Scoring aims at the treble too
    scoring: { lateral: 0.12, height: 0.15, bias: 0.7, drop: 0.15 },
};
// Scoring: the other number is worth it from so many points per visit more, over so many darts
const OTHER_GAIN = 3;
const OTHER_DARTS = 30;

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
    const scoring = figures.kind === 'scoring';
    // Scoring: the training itself (no number to set), its line and height at Treble practice
    const drill = (darts = 60) => (scoring
        ? { kind: 'scoring', settings: { darts, mode: 'coach' } }
        : { kind: figures.kind, settings: { number: figures.number, darts, mode: 'coach' } });
    const lineDrill = () => (scoring ? { kind: 'trebles', settings: { number: figures.number, darts: 60, mode: 'coach' } } : drill());
    const found = [];

    const lateralShare = share(lateral, figures.darts);
    if (!directed) {
        // nothing to say about the sides
    } else if (lateralShare >= limits.lateral * 0.8 && lateral >= 4 && Math.max(left, right) / lateral >= limits.bias) {
        const side = left > right ? 'left' : 'right';
        found.push({ id: side === 'left' ? 'pullLeft' : 'pullRight', severity: lateralShare / limits.lateral + 0.25, metric: side, params: { ...base, share: lateralShare, most: Math.max(left, right), count: lateral }, drill: lineDrill() });
    } else if (lateralShare >= limits.lateral) {
        found.push({ id: 'lateralScatter', severity: lateralShare / limits.lateral, metric: 'lateral', params: { ...base, share: lateralShare, left, right }, drill: lineDrill() });
    }

    const heightShare = share(height, figures.darts);
    if (!directed || scoring) {
        // nor about the height; at Scoring a single above or below the treble still scores (Treble practice works on it)
    } else if (heightShare >= limits.height * 0.8 && height >= 4 && Math.max(high, low) / height >= limits.bias) {
        const side = high > low ? 'high' : 'low';
        found.push({ id: side === 'high' ? 'tooHigh' : 'tooLow', severity: heightShare / limits.height, metric: side, params: { ...base, share: heightShare, high, low }, drill: lineDrill() });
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

    // Scoring in the Coach mode: the same darts at the other number, turned around the bull
    const other = figures.other;
    if (scoring && directed && other?.darts >= OTHER_DARTS) {
        const average = other.points / other.darts * 3;
        const turned = other.turned / other.darts * 3;
        if (turned - average >= OTHER_GAIN) found.push({ id: 'switchNumber', severity: (turned - average) / OTHER_GAIN, params: { ...base, other: other.number, average, turned }, drill: drill() });
    }
    // and a run of poor visits in one training: when to switch for a visit
    if (scoring && figures.poorRun) {
        const run = figures.poorRun;
        found.push({ id: 'poorRun', severity: 0.8 + (run.to - run.from + 1 - POOR_RUN) * 0.2, params: { ...base, ...run, other: run.number === 20 ? 19 : 20 }, drill: drill() });
    }

    if (!found.length && !directed) {
        // played with the buttons: where the misses went is not known
        return [{ id: 'needDirections', severity: 0.5, params: base, drill: drill(30) }];
    }
    if (!found.length) {
        // nothing stands out: the next step
        const next = figures.kind === 'singles' ? { kind: 'trebles', settings: { number: SCORING_AIMS.includes(figures.number) ? figures.number : 20, darts: 30, mode: 'coach' } } : drill(99);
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
