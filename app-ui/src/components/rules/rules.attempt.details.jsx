import { replayTraining } from '../../rules/engine';
import { judgeLevel } from '../../rules/levels.play';
import TrainingVisits from './training.visits';
import RulesDoubles from './rules.doubles';
import LevelLadder from '../elements/level.ladder';
import FigureValue from '../elements/figure.value';

/**
 * What an opened attempt of a training shows: Bob's 27's hits per double, its figures (points,
 * darts, checkouts …; from the darts where it has them, so an attempt saved before a figure was
 * added shows it too), the level it was played at with what the next one takes, and its darts
 * visit by visit. Used by the scoreboard of the training and the trainings of the administration.
 * entry: a saved training { kind, darts, settings, result }.
 */
const RulesAttemptDetails = ({ definition, entry }) => {
    const replayed = entry.darts?.length ? replayTraining(definition, entry) : null;
    const doubles = replayed && definition.doubles ? definition.doubles(replayed.state) : null;
    const facts = definition.figures?.(replayed?.result ?? (entry.result?.score != null ? entry.result : {})) ?? [];
    const estimate = replayed?.done && definition.level ? judgeLevel(definition.level, replayed.result, replayed.settings) : null;
    return (
        <>
            {doubles && <RulesDoubles cells={doubles} label={definition.doublesLabel} />}
            {facts.length > 0 &&
                <dl className="rules-board-facts">
                    {facts.map(([label, value]) => (
                        <div key={label}><dt>{label}</dt><dd className="tabular-nums"><FigureValue value={value} /></dd></div>
                    ))}
                </dl>}
            {estimate && <LevelLadder levelDefinition={definition.level} estimate={estimate} args={[replayed.result, replayed.settings]} />}
            {/* the darts of the attempt, a numbered line per visit, the darts in columns */}
            {entry.darts?.length > 0 && <TrainingVisits definition={definition} training={entry} />}
        </>
    );
};

export default RulesAttemptDetails;
