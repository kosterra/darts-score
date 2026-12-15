import { locale, t } from '../../utils/i18n';
import { chosenLabels, trainingOf } from '../../rules/trainings';

/**
 * The words of the coach for each finding (see coach.js): a title, what it
 * saw (finding), why it may be so, what to do (steps), another way to try
 * when the first does not help (alternative), and the exercise (drill).
 */

const percent = (value) => `${Math.round((value ?? 0) * 100)} %`;
const oneDecimal = (value) => new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value ?? 0);
const doubleName = (number) => (number === 25 ? t('Bullseye') : `D${number}`);
const doubleList = (numbers) => numbers.map(doubleName).join(', ');

// another way when the first does not help
const RHYTHM = () => ({
    title: t('Try it with your rhythm'),
    steps: [
        t('Throw every dart with the same routine: aim, take back, throw, at the same speed.'),
        t('Count the rhythm in your head, the same for every dart.'),
    ],
});
const STANCE = () => ({
    title: t('Try it with your stance'),
    steps: [
        t('Put your front foot on the same spot of the oche every time; mark it if you can.'),
        t('Bring your aiming eye behind the dart: eye, dart and target in one line.'),
        t('Keep your head and shoulders still until the dart lands.'),
    ],
});
const RELEASE = () => ({
    title: t('Try it with your grip and release'),
    steps: [
        t('Hold the dart loosely, and let it go without turning the wrist.'),
        t('Throw a few visits slowly, only watching that your hand finishes pointing at the target.'),
    ],
});

const TIPS = {
    lateralScatter: (p) => ({
        title: t('Your darts go off to both sides'),
        finding: t('{{share}} of your darts landed beside the {{number}}: {{left}} on the left, {{right}} on the right.', { share: percent(p.share), number: p.number, left: p.left, right: p.right }),
        why: t('Darts to both sides mostly mean the throw does not stay in one line: the elbow moves out, the wrist turns, or the grip changes from dart to dart.'),
        steps: [
            t('Hold every dart the same way, and loosely: a firm grip pulls it to the side.'),
            t('Keep your elbow still until the dart has gone; only the forearm swings.'),
            t('Follow through towards the target: after the throw your hand points at the {{number}}.', { number: p.number }),
            t('Film yourself from behind in slow motion: you see at once whether the elbow or the hand goes to the side.'),
        ],
        alternative: STANCE(),
        goal: t('Fewer than {{goal}} of your darts beside the number', { goal: percent(Math.max(0.05, p.share - 0.05)) }),
    }),
    pullLeft: (p) => ({
        title: t('Your darts drift to the left'),
        finding: t('{{share}} of your darts landed beside the {{number}}, {{most}} of the {{count}} on the left.', { share: percent(p.share), number: p.number, most: p.most, count: p.count }),
        why: t('Missing to one side again and again is usually the line, not the throw: you stand or aim a little off, or your hand finishes across your body.'),
        steps: [
            t('Check your line: aiming eye, dart and target in one line, the throwing shoulder behind it.'),
            t('Move your feet a little along the oche instead of aiming somewhere else, and watch where the darts go.'),
            t('Follow through straight at the target; your hand does not finish across your body.'),
        ],
        alternative: RELEASE(),
        goal: t('Fewer darts on the left than on the right'),
    }),
    pullRight: (p) => ({
        title: t('Your darts drift to the right'),
        finding: t('{{share}} of your darts landed beside the {{number}}, {{most}} of the {{count}} on the right.', { share: percent(p.share), number: p.number, most: p.most, count: p.count }),
        why: t('Missing to one side again and again is usually the line, not the throw: you stand or aim a little off, or your hand finishes across your body.'),
        steps: [
            t('Check your line: aiming eye, dart and target in one line, the throwing shoulder behind it.'),
            t('Move your feet a little along the oche instead of aiming somewhere else, and watch where the darts go.'),
            t('Follow through straight at the target; your hand does not finish across your body.'),
        ],
        alternative: RELEASE(),
        goal: t('Fewer darts on the right than on the left'),
    }),
    tooHigh: (p) => ({
        title: t('Your darts go too high'),
        finding: t('{{high}} of your darts went too high, {{low}} too low.', { high: p.high, low: p.low }),
        why: t('Too high usually means the dart leaves the hand too late, or is thrown too hard.'),
        steps: [
            t('Let the dart go a little earlier, at the same point every time.'),
            t('Throw with less force: the arm speeds up evenly, it does not push.'),
            t('Keep the follow-through: the arm stretches towards the target after the dart has gone.'),
        ],
        alternative: RHYTHM(),
        goal: t('As many darts too high as too low'),
    }),
    tooLow: (p) => ({
        title: t('Your darts go too low'),
        finding: t('{{low}} of your darts went too low, {{high}} too high.', { high: p.high, low: p.low }),
        why: t('Too low usually means the dart leaves the hand too early, or the arm drops while throwing.'),
        steps: [
            t('Take the arm back fully before you throw, and do not let go too early.'),
            t('Follow through fully, the arm stretched towards the target; do not drop the elbow.'),
            t('Keep the point of the dart up a little as you take the arm back.'),
        ],
        alternative: RHYTHM(),
        goal: t('As many darts too high as too low'),
    }),
    heightScatter: (p) => ({
        title: t('Your height varies'),
        finding: t('{{share}} of your darts went too high or too low: {{high}} high, {{low}} low.', { share: percent(p.share), high: p.high, low: p.low }),
        why: t('The side is right, so your line is. Darts too high and too low mostly mean the dart does not leave the hand at the same point every time.'),
        steps: RHYTHM().steps,
        alternative: RELEASE(),
        goal: t('Fewer than {{goal}} of your darts too high or too low', { goal: percent(Math.max(0.04, p.share - 0.04)) }),
    }),
    thirdDart: (p) => ({
        title: t('Your third dart is weaker'),
        finding: t('{{first}} on target with the first dart of a visit, {{third}} with the third.', { first: percent(p.first), third: percent(p.third) }),
        why: t('After two darts in the target the third often has to go past them, or you start correcting; or the rhythm goes.'),
        steps: [
            t('Throw every dart as if it was the first: the same routine, no correcting after the first two.'),
            t('If your first two darts are in the way, aim at a free part of the same bed.'),
            t('Take a breath before the third dart.'),
        ],
        alternative: RHYTHM(),
        goal: t('The third dart as good as the first'),
    }),
    fatigue: (p) => ({
        title: t('Your rate drops towards the end'),
        finding: t('{{first}} on target in the first half of the darts, {{second}} in the second.', { first: percent(p.first), second: percent(p.second) }),
        why: t('After many darts the arm tires, or the concentration goes.'),
        steps: [
            t('Train in short blocks: 30 darts, a minute\'s rest, then the next.'),
            t('Shake your arm loose between visits.'),
            t('Stand up straight again before each visit, and drink something now and then.'),
        ],
        alternative: RHYTHM(),
        goal: t('The second half as good as the first'),
    }),
    steady: (p) => ({
        title: t('A tight group'),
        finding: t('Nothing stands out: {{rate}} on target, the misses spread evenly.', { rate: percent(p.rate) }),
        why: t('Your line and your height are right. Time for the next step.'),
        steps: [p.kind === 'singles'
            ? (p.random ? t('Next step: Treble practice at the 20.') : t('Next step: Treble practice on the same number.'))
            : t('Next step: more darts in a row, or another treble.')],
        alternative: null,
        goal: null,
    }),
    switchNumber: (p) => ({
        title: t('The {{other}} may suit you better', { other: p.other }),
        finding: t('The same darts at the {{other}} would have scored {{turned}} per visit instead of {{average}} at the {{number}}.', { other: p.other, number: p.number, turned: oneDecimal(p.turned), average: oneDecimal(p.average) }),
        why: t('Beside the 20 lie the 5 and the 1, beside the 19 the 7 and the 3. With your grouping the darts that go off the number cost less at the {{other}}.', { other: p.other }),
        steps: [
            t('Play a training at the {{other}} and compare the average.', { other: p.other }),
            t('Switch to the {{other}} also when a dart blocks the treble {{number}}.', { other: p.other, number: p.number }),
            t('Keep working on your grouping: the tighter it is, the more the 20 is worth.'),
        ],
        alternative: null,
        goal: null,
    }),
    poorRun: (p) => ({
        title: t('When to switch'),
        finding: t('Visits {{from}} to {{to}} scored {{average}} on average, against {{overall}} over the training.', { from: p.from, to: p.to, average: oneDecimal(p.average), overall: oneDecimal(p.overall) }),
        why: t('A run of poor visits feeds itself: you start correcting, and the rhythm goes.'),
        steps: [
            t('After two poor visits in a row at the {{number}}, throw one visit at the {{other}}: a new target breaks the pattern.', { number: p.number, other: p.other }),
            t('Then go back to the {{number}} with your usual routine.', { number: p.number }),
            t('If a dart in the treble blocks the way, aim at its free part or switch, instead of forcing it.'),
        ],
        alternative: RHYTHM(),
        goal: t('No three poor visits in a row'),
    }),
    needDirections: () => ({
        title: t('Enter where your misses go'),
        finding: t('Your misses were entered as Miss, without where they went.'),
        why: t('The coach can only tell you what to work on when it knows where the darts landed.'),
        steps: [
            t('Play Singles practice, Treble practice or Scoring in the Coach mode: you tap on the board where each dart landed.'),
        ],
        alternative: null,
        goal: null,
    }),
    doubles: (p) => ({
        title: t('Your doubles'),
        finding: t('Your best: {{best}}. Your weakest: {{worst}}.', { best: doubleList(p.best), worst: doubleList(p.worst) }),
        why: t('From your last trainings of Bob\'s 27 and Doubles around the board: the share of darts that hit each double.'),
        steps: [
            t('In X01, leave yourself one of your best doubles when you can.'),
            t('Practise the weakest ones: three visits at each before you play.'),
            t('Aim at the middle of the double, not at its wire.'),
        ],
        alternative: null,
        goal: t('Your weakest doubles closer to your best'),
    }),
    checkouts: (p) => ({
        title: t('Your checkouts'),
        finding: t('Your checkout rate against the bot is {{rate}}: {{hit}} of {{total}} chances.', { rate: percent(p.rate), hit: p.hit, total: p.total }),
        why: t('A low checkout rate costs you legs you have scored well in.'),
        steps: [
            t('Practise the doubles: Bob\'s 27 or Doubles around the board.'),
            t('Know your ways out: Catch 40 trains the finishes from 61 to 100.'),
        ],
        alternative: null,
        goal: t('A checkout rate of 25 % or more'),
    }),
    finishing: (p) => ({
        title: t('Your finishing'),
        finding: t('Scoring average {{scoring}}, finishing average {{finishing}}.', { scoring: oneDecimal(p.scoring), finishing: oneDecimal(p.finishing) }),
        why: t('You score well, but the darts towards the finish cost more than they should.'),
        steps: [
            t('Practise setting up a finish: 121 Checkout and Checkout ladder.'),
            t('Plan your way out before the visit, not between the darts.'),
        ],
        alternative: null,
        goal: null,
    }),
};

// the words for a finding
// Singles practice at Random: no one number, so "beside the number" (the words of a number aimed at)
const paramsOf = (params = {}) => (params.number === 'random' ? { ...params, number: t('number'), random: true } : params);
export const tipOf = (finding) => (finding && TIPS[finding.id] ? TIPS[finding.id](paramsOf(finding.params)) : null);

// the exercise: the training with its settings, as a line ("Singles practice · 20 · 60 darts")
export const drillLine = (drill) => {
    const definition = drill ? trainingOf(drill.kind) : null;
    if (!definition) return null;
    return [definition.title, ...chosenLabels(definition, drill.settings)].join(' · ');
};

// how a measure is shown: a share, or the drop of a hit rate in points
export const formatMeasure = (value) => percent(Math.max(0, value));
