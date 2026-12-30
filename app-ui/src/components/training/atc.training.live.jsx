import { useEffect } from 'react';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';

import { DARTS_PER_VISIT, TARGETS, targetLabel } from '../../utils/atc.darts';
import LiveHero from '../games/common/live.hero';
import PlayLevelTag from '../elements/play.level.tag';
import UpLink from '../elements/up.link';
import ATCTargetBoard from './atc.target.board';
import ResumedNote from '../rules/resumed.note';
import { deletesAt } from '../../utils/unfinished.trainings';
import { t, tn } from '../../utils/i18n';

const percent = (part, whole) => (whole ? `${Math.round(part / whole * 100)} %` : '–');

/**
 * A round of Around the Clock with the fewest darts, laid out as the other trainings: the header
 * of the games with the player (their best, usual result and level), the target big in the accent
 * with the board beside it, the figures on tiles (the hit rate standing out) and a bar of the 21
 * targets; Hit and Miss big below, the panel of the training beside them with the darts of the
 * visit, the last darts, Undo dart and Stop training (asked first once darts were thrown).
 * On a keyboard H and M work as well, and Backspace takes the last dart back.
 *
 * active: the round as useAtcRound keeps it ({ players, mode, round, past })
 * standing: { best, usual, level, attempts } of the player with this mode, or null
 */
const ATCTrainingLive = ({ active, onDart, onUndo, onStop, standing, title, resumed = false }) => {
    const { players, mode, round } = active;
    const currentId = round.order[round.current];
    const current = round.players[currentId];
    const player = players.find(entry => entry.id === currentId) ?? { id: currentId, nickname: t('Unknown player') };
    const onTheBull = !current.finished && current.target === TARGETS - 1;
    const canUndo = active.past.length > 0;
    const thrown = round.order.some(id => round.players[id].darts > 0);

    // the record with the fewest darts: still in reach while the darts so far and one per target left do not go past it
    const recordInReach = standing?.best ? current.darts + (TARGETS - current.target) <= standing.best : null;

    useEffect(() => {
        const onKey = (event) => {
            if (event.target.closest?.('input, textarea, [contenteditable="true"], .p-dialog') || event.metaKey || event.ctrlKey || event.altKey) return;
            const key = event.key.toLowerCase();
            if (key === 'h') onDart(1);
            else if (key === 'm') onDart(0);
            else if (key === 'backspace' && canUndo) { event.preventDefault(); onUndo(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onDart, onUndo, canUndo]);

    // stopping drops the darts: asked first once there are some
    const askToStop = () => {
        if (!thrown) { onStop(); return; }
        confirmDialog({
            header: t('Stop the training?'),
            message: t('The darts so far are not saved.'),
            icon: 'pi pi-stop',
            acceptLabel: t('Stop'),
            rejectLabel: t('Go on'),
            acceptClassName: 'p-button-danger p-button-sm',
            rejectClassName: 'p-button-secondary p-button-sm',
            defaultFocus: 'reject',
            accept: onStop,
        });
    };

    const lastDarts = round.lastVisit?.darts ?? [];

    return (
        <div className="container-fluid bg-transparent border-0 x01-game-page x01-live rules-training-live">
            <div className="row justify-content-center">
                <div className="col-12"><UpLink to="/training/more" label={t('All trainings')} /></div>
            </div>
            {resumed && <ResumedNote startedAt={active.startedAt} deletesAt={deletesAt(active)} onNew={askToStop} />}
            <LiveHero
                rulesId="clock"
                title={title}
                rows={[{
                    player,
                    isTurn: true,
                    // where the player stands with this mode: the best, the usual result, the level of the latest rounds
                    note: standing && (standing.attempts
                        ? <>
                            {standing.best != null && <span className="x01-live-note-part">{t('Best')}{' '}<strong>{tn(standing.best, '{{count}} dart', '{{count}} darts')}</strong></span>}
                            {standing.usual != null && <span className="x01-live-note-part">{t('Usual')}{' '}<strong>{tn(standing.usual, '{{count}} dart', '{{count}} darts')}</strong></span>}
                            {standing.level && <PlayLevelTag estimate={{ level: standing.level }} compact title={t('The level you played at most often in your latest attempts with these settings: an estimate, not your level.')} />}
                        </>
                        : <span>{t('Your first attempt with these settings')}</span>),
                    // the target big in the accent, ticking in like the hand of a clock, the board beside it
                    score: <span className="atc-hero-aim">
                        <span key={`${currentId}-${current.target}`} className="atc-hero-target">{targetLabel(current.target, mode)}</span>
                        <ATCTargetBoard target={current.target} mode={mode} />
                    </span>,
                    scoreClass: 'rules-hero-target',
                    below: <>
                        {onTheBull && <span className="atc-bull-to-win">{t('Bull to finish')}</span>}
                        <span className="rules-hero-figures">
                            <span className="rules-hero-figure">
                                <span className="tabular-nums">{current.darts}</span>
                                <span className="rules-hero-figure-label">{t('Darts')}</span>
                            </span>
                            {/* the figure the round is judged by, as in the other trainings: the hit rate */}
                            <span className="rules-hero-figure is-main">
                                <span className="tabular-nums">{percent(current.target, current.darts)}</span>
                                <span className="rules-hero-figure-label">{t('Hit rate')}</span>
                            </span>
                            <span className="rules-hero-figure">
                                <span className="tabular-nums">{current.target}<span className="figure-of">{` / ${TARGETS}`}</span></span>
                                <span className="rules-hero-figure-label">{t('Targets')}</span>
                            </span>
                        </span>
                        {/* the 21 targets, those hit green, the one now framed; under it whether the record is in reach */}
                        <span className="rules-hero-rate atc-hero-progress">
                            <span className="atc-round-progress" aria-label={t('{{target}} of {{TARGETS}} targets hit', { target: current.target, TARGETS })}>
                                {Array.from({ length: TARGETS }, (_, index) => (
                                    <span key={index} className={index < current.target ? 'is-hit' : index === current.target ? 'is-current' : ''} />
                                ))}
                            </span>
                            {standing?.best != null && <span className={`atc-record-pace ${recordInReach ? 'is-ahead' : 'is-behind'}`}>{recordInReach ? t('record in reach') : t('record out of reach')}</span>}
                        </span>
                    </>,
                }]}
            />
            <div className="row g-4 justify-content-center x01-play">
                <div className="col-12 col-lg-7">
                    <div className="rules-hitmiss">
                        <Button label={t('Hit')} icon="pi pi-check" onClick={() => onDart(1)} />
                        <Button label={t('Miss')} icon="pi pi-times" severity="secondary" onClick={() => onDart(0)} />
                    </div>
                </div>
                <div className="col-12 col-lg-5 d-flex flex-column gap-4">
                    <Panel header={t('Training')} className="rules-quick-panel">
                        {/* the three darts of the visit: hit or miss, the next one framed */}
                        <ol className="rules-visit" aria-label={t('Darts of this visit')}>
                            {Array.from({ length: DARTS_PER_VISIT }, (_, index) => {
                                const dart = round.visit[index];
                                const kind = dart === undefined ? (index === round.visit.length ? 'is-next' : 'is-empty') : dart ? 'is-hit' : 'is-miss';
                                return (
                                    <li key={index} className={`rules-visit-dart ${kind}`} aria-current={kind === 'is-next' ? 'step' : undefined}>
                                        <span className="rules-visit-number">{t('Dart {{number}}', { number: index + 1 })}</span>
                                        <span className="rules-visit-mark">
                                            {dart === undefined ? '–' : dart ? <><i className="pi pi-check" aria-hidden="true" />{t('Hit')}</> : <><i className="pi pi-times" aria-hidden="true" />{t('Miss')}</>}
                                        </span>
                                    </li>
                                );
                            })}
                        </ol>
                        {/* the visit before, to check its last dart */}
                        {lastDarts.length > 0 &&
                            <p className="rules-last-darts" aria-label={t('Last darts')}>
                                <span className="text-faint">{t('Last darts')}</span>
                                {lastDarts.map((dart, index) => (
                                    <span key={index} className={`rules-last-dart ${dart ? 'is-hit' : 'is-miss'}`}>{dart ? t('Hit') : t('Miss')}</span>
                                ))}
                            </p>}
                        <div className="d-flex flex-wrap gap-2 justify-content-center mt-3">
                            <Button label={t('Undo dart')} icon="pi pi-undo" severity="secondary" outlined disabled={!canUndo} onClick={onUndo} />
                            {/* stopping drops the darts (after asking): the soft red of what cannot be undone */}
                            <Button label={t('Stop training')} icon="pi pi-stop" severity="danger" onClick={askToStop} />
                        </div>
                    </Panel>
                </div>
            </div>
            <ConfirmDialog />
        </div>
    );
};

export default ATCTrainingLive;
