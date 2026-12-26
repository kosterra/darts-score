import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Column } from 'primereact/column';
import { DataTable } from 'primereact/datatable';
import { Dropdown } from 'primereact/dropdown';
import { Panel } from 'primereact/panel';
import { Toast } from 'primereact/toast';
import { FaTrophy } from 'react-icons/fa6';

import AdminService from '../../services/admin.service';
import ATCService from '../../services/atc.service';
import X01TrainingService from '../../services/x01.training.service';
import RulesService from '../../services/rules.service';
import { chosenLabels, trainingOf } from '../../rules/trainings';
import TypeFilter from '../elements/type.filter';
import GameTypeIcon from '../elements/game.type.icon';
import TrainingsOverview from './trainings.overview';
import { TRAINING_TYPE_GROUPS, typesFrom, typesText } from '../elements/type.groups';
import PlayerService from '../../services/player.service';
import DeletePopup from '../elements/delete.popup';
import JSONViewer from '../elements/json.viewer';
import { useAuth } from '../../utils/auth.context';
import { AdminToolbar, PlayerCell } from './admin.common';
import { ClubFilter, ClubCell, ChooseClubsHint } from './club.filter';
import useClubSelection from './use.club.selection';
import { useVisit } from './use.visit';
import ActivityInsights from './activity.insights';
import RulesAttemptDetails from '../rules/rules.attempt.details';
import { TargetBars } from '../training/atc.darts.result';
import { hardestTargets, targetLabel } from '../../utils/atc.darts';
import { formatDateTime } from './admin.format';
import { formatScore, scoreOf } from '../../utils/atc.scoreboard';
import { TABLE_DEFAULTS, tableState, useUrlState } from '../../utils/use.url.state';
import { BOT_ID } from '../../utils/x01.bot';
import { t } from '../../utils/i18n';
import { TableLoading } from '../elements/skeletons';
import FilterPills from '../elements/filter.pills';
import PlayerOption from '../elements/player.option';
import usePlayerLevels from '../../utils/use.player.levels';
import PlayLevelTag from '../elements/play.level.tag';
import { LEVEL_OPTIONS } from '../elements/level.options';
import { levelQuery, playLevelOf } from '../../utils/play.levels';

const WHOSE_OPTIONS = [
    { label: t('Everyone'), value: 'all', icon: 'pi pi-users' },
    { label: t('Mine'), value: 'mine', icon: 'pi pi-user' },
];
// "All" is itself a training mode (every segment), so the filter for every mode is called "Any"
const MODE_OPTIONS = [
    { label: t('Any'), value: 'any' },
    ...['Single', 'Double', 'Triple', 'All'].map(mode => ({ label: t(mode), value: mode })),
];

// a training against the bot as a row: { kind, id, createdAt, club, player, what, won, legs, averages, level }
const x01Row = (training) => {
    const human = training.players.find(id => id !== BOT_ID);
    const own = training.playerModels?.[human] ?? {};
    const bot = training.playerModels?.[BOT_ID] ?? {};
    return {
        kind: 'x01',
        id: training.id,
        createdAt: training.createdAt,
        club: training.club,
        player: training.player,
        what: `${training.startingScore} ${training.legOutMode}`,
        finished: Boolean(training.hasWinner),
        won: Boolean(own.hasWonGame),
        legs: `${own.legsWon?.game ?? 0}–${bot.legsWon?.game ?? 0}`,
        averages: [own.averages?.game?.overall, bot.averages?.game?.overall],
        // the level the player played at (an estimate the API keeps)
        level: playLevelOf(training, human),
        raw: training,
    };
};
const atcRow = (entry) => ({ ...entry, kind: 'atc', what: entry.mode, level: playLevelOf(entry, entry.player?.id), raw: entry });
// Bob's 27, 121 Checkout, … : the kind is the training, "what" its options
const rulesRow = (entry) => {
    const definition = trainingOf(entry.kind);
    return {
        ...entry,
        rules: definition,
        what: chosenLabels(definition, entry.settings).join(' · ') || '–',
        level: playLevelOf(entry, entry.player?.id),
        raw: entry,
    };
};

/**
 * The trainings in one table: Around the Clock and X01 against the bot,
 * filtered by type, mode and player, each player's best time per mode marked.
 * scope "club": the selected club's trainings (those its players keep to
 * themselves only for them and the admins); players delete their own, admins
 * inspect and delete all. scope "all": the trainings of the clubs a global
 * admin picks, with their club.
 */
const TrainingsTable = ({ scope = 'club' }) => {
    const toast = useRef(null);
    const navigate = useNavigate();
    const visit = useVisit();
    const { isClubAdmin, user } = useAuth();
    const acrossClubs = scope === 'all';
    const { clubs, selectedIds, select } = useClubSelection(acrossClubs);
    const canManage = acrossClubs || isClubAdmin;
    const [rows, setRows] = useState(null);
    // the training opened under its row: its darts (and figures) as on its scoreboard
    const [openId, setOpenId] = useState(null);
    const [players, setPlayers] = useState([]);
    // the filters, page and order live in the address: back from a training, the list is as it was left
    const [view, setView] = useUrlState({ type: 'all', mode: 'any', player: '', whose: 'all', level: 'all', ...TABLE_DEFAULTS });
    const { mode, whose } = view;
    // a level the address names that is none: all levels
    const level = LEVEL_OPTIONS.some(option => option.value === view.level) ? view.level : 'all';
    // the kinds of training chosen, none for all
    const types = useMemo(() => typesFrom(view.type, TRAINING_TYPE_GROUPS), [view.type]);
    // the mode (single, double, …) belongs to Around the Clock: offered when only it is chosen
    const withAtc = types.length === 1 && types[0] === 'atc';
    const shownMode = withAtc ? mode : 'any';
    const playerId = view.player || null;
    const setTypes = (values) => setView({ type: typesText(values), page: 1 });
    const setMode = (value) => setView({ mode: value, page: 1 });
    const setPlayerId = (value) => setView({ player: value ?? '', page: 1 });
    const setWhose = (value) => setView({ whose: value, page: 1 });
    // the level is filtered by the server (a training has one player: the player filter stays here)
    const setLevel = (value) => setView({ level: value, page: 1 });

    const loadRows = async () => {
        if (acrossClubs && !selectedIds.length) {
            setRows([]);
            setPlayers([]);
            return;
        }
        try {
            const [atc, x01, rules, loadedPlayers] = await Promise.all(acrossClubs
                ? [AdminService.loadTrainings(selectedIds, levelQuery(level)), AdminService.loadX01Trainings(selectedIds, levelQuery(level)), AdminService.loadRulesTrainings(selectedIds, levelQuery(level)), AdminService.loadPlayers(selectedIds)]
                : [ATCService.loadATCEntries(null, null, level), X01TrainingService.loadTrainings(null, level), RulesService.loadTrainings(null, level), PlayerService.searchPlayers('')]);
            setRows([...(atc ?? []).map(atcRow), ...(x01 ?? []).map(x01Row), ...(rules ?? []).filter(entry => trainingOf(entry.kind)).map(rulesRow)]);
            setPlayers(loadedPlayers);
        } catch (error) {
            setRows([]);
            toast.current.show({ severity: 'error', summary: t('Load trainings'), detail: error.message, life: 4000 });
        }
    };

    useEffect(() => {
        loadRows();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [acrossClubs, selectedIds, level]);

    // the player as they are now; an Around the Clock entry keeps only the id and the nickname
    const playersById = useMemo(() => new Map(players.map(player => [player.id, player])), [players]);
    const playerOf = (row) => playersById.get(row.player?.id) ?? row.player;

    // each player's best time per mode is marked with a trophy
    const bestIds = useMemo(() => {
        const best = new Map();
        (rows ?? []).filter(row => row.kind === 'atc').forEach(entry => {
            // times and fewest darts each have their own best
            const key = `${entry.player?.id}-${entry.mode}-${entry.scoring === 'Darts' ? 'darts' : 'time'}`;
            if (scoreOf(entry) && (!best.has(key) || scoreOf(entry) < scoreOf(best.get(key)))) best.set(key, entry);
        });
        // the trainings of the rules engine: the best per player and kind
        (rows ?? []).filter(row => row.rules).forEach(entry => {
            const key = `${entry.player?.id}-${entry.kind}`;
            const known = best.get(key);
            const higher = entry.rules.higherIsBetter !== false;
            if (!known || (higher ? entry.score > known.score : entry.score < known.score)) best.set(key, entry);
        });
        return new Set([...best.values()].map(entry => entry.id));
    }, [rows]);

    // the user's own players, for "Mine"
    const isMine = (row) => Boolean(user) && playerOf(row)?.user === user.id;
    const hasOwn = !acrossClubs && players.some(player => user && player.user === user.id);

    const visibleRows = useMemo(() => (rows ?? [])
        .filter(row => whose === 'all' || isMine(row))
        .filter(row => !types.length || types.includes(row.kind))
        .filter(row => row.kind !== 'atc' || shownMode === 'any' || row.mode === shownMode)
        .filter(row => !playerId || row.player?.id === playerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, types, shownMode, playerId, whose, playersById, user]);

    // admins delete every training, the players their own
    const mayDelete = (row) => canManage || isMine(row);

    const onDelete = async (row) => {
        const clubId = acrossClubs ? row.club?.id : undefined;
        try {
            const deleted = row.rules
                ? await RulesService.deleteTraining(row.id, clubId)
                : row.kind === 'x01'
                    ? await X01TrainingService.deleteTraining(row.id, clubId)
                    : await ATCService.deleteATCEntry(row.id, clubId);
            if (!deleted) throw new Error(t('The training could not be deleted. Please try again.'));
            toast.current.show({ severity: 'success', summary: t('Training deleted'), life: 3000 });
            await loadRows();
        } catch (error) {
            toast.current.show({ severity: 'error', summary: t('Delete training'), detail: error.message, life: 4000 });
        }
    };

    const typeBody = (row) => (
        <span className="d-flex align-items-center gap-3">
            <GameTypeIcon type={row.rules ? row.kind : row.kind === 'x01' ? 'bot' : 'atc'} />
            <span className="text-default fs-7 text-nowrap training-name">{row.rules ? row.rules.title : row.kind === 'x01' ? t('X01 against the bot') : t('Around the Clock')}</span>
        </span>
    );
    const whatBody = (row) => <span className="text-subtle fs-7 text-nowrap">{row.what}</span>;
    const resultBody = (row) => row.rules
        ? (
            <span className="text-default fw-semibold tabular-nums">
                {row.rules.format(row.score)}
                {bestIds.has(row.id) && <FaTrophy className="ms-2 text-gold" title={t('Personal best')} aria-label={t('Personal best')} />}
            </span>
        )
        : row.kind === 'atc'
        ? (
            <span className="text-default fw-semibold tabular-nums">
                {formatScore(row)}
                {bestIds.has(row.id) && <FaTrophy className="ms-2 text-gold" title={t('Personal best in this mode')} aria-label={t('Personal best')} />}
            </span>
        )
        : (
            <span className="d-flex flex-column">
                <span className="text-default fw-semibold text-nowrap">{row.finished ? `${row.won ? t('Won') : t('Lost')} ${row.legs}` : t('Running {{legs}}', { legs: row.legs })}</span>
                {row.averages[0] != null && <span className="text-faint fs-8 text-nowrap">{row.averages[0].toFixed(1)}{' '}{t('against the bot\'s')}{' '}{row.averages[1]?.toFixed(1) ?? '–'}</span>}
            </span>
        );

    // the player filter offers the players who have trained
    const levels = usePlayerLevels();
    const playerOptions = useMemo(() => {
        const ids = new Set((rows ?? []).map(row => row.player?.id));
        return players.filter(player => ids.has(player.id));
    }, [rows, players]);

    const needsClubs = acrossClubs && !selectedIds.length;

    // the trainings with something to open: the rules trainings with their darts, Around the Clock
    // played for the fewest darts (its darts per number); X01 against the bot has a page of its own
    const opens = (row) => (row.rules ? row.raw.darts?.length > 0 : row.kind === 'atc' && row.raw.dartsPerTarget?.length > 0);
    const detailsTemplate = (row) => {
        if (row.rules) return <div className="trainings-details"><RulesAttemptDetails definition={row.rules} entry={row.raw} /></div>;
        const perTarget = row.raw.dartsPerTarget;
        const hardest = hardestTargets(perTarget);
        return (
            <div className="trainings-details">
                <span className="text-faint fs-8">{hardest.length ? t('hardest {{join}}', { join: hardest.map(target => `${targetLabel(target.index, row.raw.mode)} (${target.darts})`).join(', ') }) : t('every number at the first try')}</span>
                <TargetBars perTarget={perTarget} hardest={hardest} />
                <span className="d-block text-faint fs-8 mt-2">{t('One bar per number from 1 to 20 and the bull: the darts it took.')}</span>
            </div>
        );
    };

    const actionsBody = (row) => (
        <div className="row-actions">
            {row.kind === 'x01' && row.finished && (!acrossClubs || !row.club
                ? <Button type="button" icon="pi pi-chart-bar" severity="secondary" aria-label={t('The statistics of this training')} title={t('Statistics')} onClick={() => navigate(`/stats/training/x01/${row.id}`)} />
                : <Button type="button" icon="pi pi-chart-bar" severity="secondary" aria-label={t('The statistics of this training')} title={t('Statistics')} onClick={() => visit(row.club.id, `/stats/training/x01/${row.id}`)} />)}
            {opens(row) && <Button type="button" icon={`pi pi-chevron-${openId === row.id ? 'up' : 'down'}`} severity="secondary" aria-expanded={openId === row.id} aria-label={t('The darts of this training')} title={openId === row.id ? t('Hide the darts') : t('Show the darts')} onClick={() => setOpenId(openId === row.id ? null : row.id)} />}
            {canManage && <JSONViewer data={row.raw} header={t('Training _RAW Data')} />}
            {mayDelete(row) && <DeletePopup data={row} header={t('Delete training')} message={t('this training and the badges earned in it')} handleDelete={onDelete} />}
        </div>
    );

    return (
        <>
        {/* the club's trainings at a glance, above the list */}
        {!acrossClubs && <TrainingsOverview rows={rows} playerOf={playerOf} />}
        {/* across clubs: every club at a glance, a club picked there shows in the list */}
        {acrossClubs && <ActivityInsights what="trainings" onPickClub={(id) => select([id])} />}
        <Panel id="admin-list" header={acrossClubs ? t('Trainings of all clubs') : t('Trainings')}>
            <AdminToolbar actions={!needsClubs && <span className="text-faint fs-7">{visibleRows.length} {visibleRows.length === 1 ? t('training') : t('trainings')}</span>} changed={[acrossClubs && selectedIds.length, view.whose !== 'all', view.type !== 'all', shownMode !== 'any', view.player, level !== 'all'].filter(Boolean).length} startOpen={needsClubs}>
                {acrossClubs && <ClubFilter clubs={clubs} selectedIds={selectedIds} onChange={select} />}
                {hasOwn && <FilterPills label={t('Whose')} value={whose} options={WHOSE_OPTIONS} onChange={setWhose} ariaLabel={t('Whose trainings')} />}
                <TypeFilter groups={TRAINING_TYPE_GROUPS} value={types} onChange={setTypes} allLabel={t('All trainings')} ariaLabel={t('Training')} />
                {withAtc && <FilterPills label={t('Mode')} value={mode} options={MODE_OPTIONS} onChange={setMode} ariaLabel={t('Mode of Around the Clock')} dropdownOnPhone />}
                <FilterPills label={t('Level')} value={level} options={LEVEL_OPTIONS} onChange={setLevel} ariaLabel={t('Level played at')} dropdown />
                <Dropdown
                    value={playerId}
                    options={playerOptions}
                    optionLabel="nickname"
                    optionValue="id"
                    itemTemplate={(player) => <PlayerOption player={player} level={levels[player.id]} />}
                    valueTemplate={(player, props) => (player ? <PlayerOption player={player} level={levels[player.id]} /> : props.placeholder)}
                    onChange={(e) => setPlayerId(e.value)}
                    placeholder={t('All players')}
                    filter
                    showClear
                    aria-label={t('Player')}
                    style={{ minWidth: '11rem' }}
                />
            </AdminToolbar>

            {needsClubs
                ? <ChooseClubsHint what="trainings" />
                : (
                    <DataTable
                        value={visibleRows}
                        dataKey="id"
                        className="admin-table trainings-table"
                        {...tableState(view, setView, { sortField: 'createdAt' })}
                        emptyMessage={rows === null ? <TableLoading /> : t('No trainings match these filters.')}
                        responsiveLayout="stack" breakpoint="640px"
                        expandedRows={openId ? { [openId]: true } : null}
                        rowExpansionTemplate={detailsTemplate}
                    >
                        <Column bodyClassName="no-label date-cell" field="createdAt" header={t('Date')} sortable body={(row) => <span className="text-subtle fs-7 text-nowrap">{formatDateTime(row.createdAt)}</span>} />
                        {acrossClubs && <Column bodyClassName="no-label" field="club.name" header={t('Club')} sortable body={(row) => <ClubCell club={row.club} />} />}
                        <Column bodyClassName="no-label divider-after" header={t('Player')} body={(row) => <PlayerCell player={playerOf(row)} />} style={{ minWidth: '14rem' }} />
                        <Column bodyClassName="no-label training-cell" header={t('Training')} body={typeBody} />
                        <Column header={t('Played')} body={whatBody} />
                        <Column header={t('Result')} body={resultBody} />
                        {/* the level played at, in a column of its own so it lines up */}
                        <Column header={t('Level')} bodyClassName="no-label" body={(row) => <PlayLevelTag estimate={row.level} compact />} />
                        <Column body={actionsBody} />
                    </DataTable>
                )
            }

            <Toast ref={toast} position="bottom-right" />
        </Panel>
        </>
    );
};

export default TrainingsTable;
