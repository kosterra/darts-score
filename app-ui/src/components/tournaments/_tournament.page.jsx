import { FaSitemap, FaTrophy } from 'react-icons/fa6';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { Panel } from 'primereact/panel';
import { SelectButton } from 'primereact/selectbutton';
import { Tag } from 'primereact/tag';
import { Toast } from 'primereact/toast';

import TournamentService from '../../services/tournament.service';
import PlayerService from '../../services/player.service';
import { useAuth } from '../../utils/auth.context';
import { formatDate, formatDateTime } from '../../utils/dates';
import { t, tn } from '../../utils/i18n';
import { GROUP_SIZES, MIN_PLAYERS, gameOfEvent, groupSetupError, groupSizesOf, isDecided, knockoutOfGroups, suggestGroups } from '../../rules/tournaments';
import TournamentBracket, { MatchResult } from './tournament.bracket';
import TournamentGroups from './tournament.groups';
import { INVITE_WORDS, STATUS_WORDS, groupName, matchGamePath, matchStatsPath, nameOf, roundName, rulesText } from './tournament.words';
import WalkOn from './tournament.walkon';
import { tournamentMatchActions } from './match.actions';
import { Lines } from '../elements/skeletons';
import { shareCard } from '../../utils/share.card';
import DateTimeField from '../elements/date.time.field';
import UpLink from '../elements/up.link';
import usePageTitle from '../../utils/use.page.title';
import { KpiChip } from '../stats/players/kpi';
import { Avatar } from 'primereact/avatar';
import { resolvePlayerImg, resolvePlayerInitials } from '../../utils/image.utils';
import { ACCENT } from '../../utils/palette';
import PlayerOption from '../elements/player.option';
import usePlayerLevels from '../../utils/use.player.levels';
import useAutoSave from '../../utils/use.auto.save';
import BoardService from '../../services/board.service';
import BoardsPanel from '../boards/boards.panel';
import MyMatch from '../boards/my.match';

/**
 * What can be done with a match: start it (its players or an admin, with who
 * throws first), go on with or watch a running one, see the statistics of a
 * played one, and (admins) decide it without a game. Once the tournament is
 * over (finished or cancelled) only what happened: the result, the score and
 * the levels played at, the statistics.
 */
const MatchDialog = ({ tournament, match, isAdmin, canManage, onHide, onStart, onResult, busy }) => {
    const { activeClub } = useAuth();
    const [first, setFirst] = useState(null);
    const [winner, setWinner] = useState(null);
    useEffect(() => { setFirst(match?.players?.[0] ?? null); setWinner(null); }, [match]);
    if (!match) return null;
    const round = tournament.rounds.find(entry => entry.size === match.size);
    const mine = match.players.includes(tournament.myPlayer);
    // nothing is started or decided any more once it is over (the server refuses it)
    const { walkOn, canStart, startHint, canDecide } = tournamentMatchActions({ tournament, match, isAdmin, canManage });
    const options = match.players.filter(Boolean).map(id => ({ label: nameOf(tournament, id), value: id }));

    return (
        <Dialog header={`${match.group != null ? groupName(match.group) : roundName(match.size)} · ${options.map(option => option.label).join(' – ')}`} visible onHide={onHide} className="tournament-dialog" dismissableMask>
            <div className="d-flex flex-column gap-3">
                {walkOn &&
                    <WalkOn tournament={tournament} match={match} club={activeClub} />}
                <span className="text-subtle fs-7">{rulesText(round?.rules, tournament.game)}{round?.date ? ` · ${formatDateTime(round.date)}` : ''}</span>
                {isDecided(match) &&
                    <Message severity="success" className="w-100 justify-content-start" text={match.status === 'walkover'
                        ? t('{{name}} goes on (decided by an admin).', { name: nameOf(tournament, match.winner) })
                        : t('{{name}} won.', { name: nameOf(tournament, match.winner) })} />}
                <MatchResult tournament={tournament} match={match} />
                {canStart &&
                    <div className="d-flex flex-column gap-2">
                        <span className="text-default fw-semibold fs-7">{t('Who throws first?')}</span>
                        <SelectButton value={first} options={options} onChange={(event) => event.value && setFirst(event.value)} className="p-selectbutton-pills flex-wrap" />
                        <span className="text-faint fs-8">{t('E.g. who is nearer the bull with one dart each.')}</span>
                        <Button label={t('Start the match')} icon="pi pi-play" size="small" loading={busy === 'start'} onClick={() => onStart(match, first)} />
                    </div>}
                {match.status === 'running' && match.game &&
                    <Link to={matchGamePath(tournament, match.game)} className="p-button p-button-sm text-decoration-none justify-content-center"><i className="pi pi-play me-2" />{mine || isAdmin ? t('Go on with the match') : t('Watch the match')}</Link>}
                {match.status === 'done' && match.game &&
                    <Link to={matchStatsPath(tournament, match.game)} className="p-button p-button-sm p-button-secondary text-decoration-none justify-content-center"><i className="pi pi-chart-bar me-2" />{t('Statistics of the match')}</Link>}
                {startHint && <span className="text-faint fs-8">{t('The players of the match or a club admin start it.')}</span>}
                {canDecide &&
                    <div className="d-flex flex-column gap-2 border-top pt-3 tournament-decide">
                        <span className="text-default fw-semibold fs-7">{t('Decide without a game')}</span>
                        <span className="text-faint fs-8">{t('A walkover, or a result played elsewhere: the winner goes on. A running game no longer counts for the tournament.')}</span>
                        <SelectButton value={winner} options={options} onChange={(event) => setWinner(event.value)} className="p-selectbutton-pills flex-wrap" />
                        <Button label={t('Goes on')} icon="pi pi-forward" size="small" severity="secondary" disabled={!winner} loading={busy === 'result'} onClick={() => onResult(match, winner)} />
                    </div>}
            </div>
        </Dialog>
    );
};

/**
 * One tournament: where it stands and what to do next. During the
 * registration the members enter or decline (admins see and change every
 * entry); once it closed the admins hold the draw; then the bracket, with
 * the matches started from it, until the winner.
 */
const TournamentPage = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const toast = useRef(null);
    const { isClubAdmin, activeClub } = useAuth();
    const [tournament, setTournament] = useState(null);
    usePageTitle(tournament?.name);
    const levels = usePlayerLevels();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const [selected, setSelected] = useState(null);
    const [seeding, setSeeding] = useState('seeded');
    // groups + knockout: how large the groups are made and how many of each go on (null: the suggestion)
    const [groupChoice, setGroupChoice] = useState(null);
    const [extendTo, setExtendTo] = useState(null);
    const [members, setMembers] = useState([]);
    const [revealing, setRevealing] = useState(false);

    const load = useCallback(() => TournamentService.loadTournament(id).then(setTournament).catch(err => setError(err.message)), [id]);
    useEffect(() => { load(); }, [load]);
    // the player's own match on a board, while it is called or played
    const myBoard = tournament?.matches?.find(match => match.board && ['ready', 'running'].includes(match.status) && match.players.includes(tournament.myPlayer)) ?? null;
    // the bracket follows running matches; more often while the player's match is on a board
    useEffect(() => {
        if (!['drawn', 'running'].includes(tournament?.status)) return undefined;
        const timer = setInterval(load, (myBoard ? 15 : 30) * 1000);
        return () => clearInterval(timer);
    }, [tournament?.status, load, myBoard]);
    // the number of boards, saved as you go; shown at once
    const [boardCount, setBoardCount] = useState(null);
    const countSave = useAutoSave(async (count) => {
        const result = await BoardService.setTournamentBoards(id, { count, out: (tournament?.boards?.out ?? []).filter(number => number <= count) });
        setTournament(result);
        setBoardCount(null);
    });
    // members who joined after the invitations, for the admins to add
    useEffect(() => {
        if (isClubAdmin && ['registration', 'closed'].includes(tournament?.status)) PlayerService.searchPlayers('').then(setMembers).catch(() => setMembers([]));
    }, [isClubAdmin, tournament?.status]);

    const run = async (key, action, done) => {
        setBusy(key);
        try {
            const result = await action();
            if (result?.id) setTournament(result);
            if (done) toast.current?.show({ severity: 'success', summary: tournament.name, detail: done, life: 3000 });
            return result;
        } catch (err) {
            toast.current?.show({ severity: 'error', summary: tournament.name, detail: err.message, life: 5000 });
            return null;
        } finally {
            setBusy('');
        }
    };

    const entries = useMemo(() => {
        const list = tournament?.entries ?? [];
        const byName = (a, b) => nameOf(tournament, a.player).localeCompare(nameOf(tournament, b.player));
        return { in: list.filter(entry => entry.status === 'in').sort(byName), invited: list.filter(entry => entry.status === 'invited').sort(byName), out: list.filter(entry => entry.status === 'out').sort(byName) };
    }, [tournament]);

    if (!tournament) return <div className="container-fluid p-4">{error ? <Message severity="error" text={error} /> : <Lines count={8} />}</div>;

    const status = STATUS_WORDS[tournament.status];
    // a shared tournament is hosted by one club and played with connected clubs; only the
    // host's admins run it, while a guest club's admin only enters and manages its own players
    const shared = Boolean(tournament.shared);
    const isHostAdmin = isClubAdmin && tournament.club === activeClub?.id;
    const clubOfEntry = (entry) => String(entry.club ?? tournament.club);
    const myClubEntry = (entry) => clubOfEntry(entry) === String(activeClub?.id);
    const clubTag = (playerId) => {
        if (!shared) return null;
        const club = tournament.clubs?.[tournament.players?.[playerId]?.club];
        return club ? <Tag value={club.name} severity={club.host ? 'info' : 'secondary'} className="fs-8" /> : null;
    };
    const registration = tournament.status === 'registration';
    const closed = tournament.status === 'closed';
    const drawn = ['drawn', 'running', 'finished'].includes(tournament.status);
    const over = ['finished', 'cancelled'].includes(tournament.status);
    const notAsked = members.filter(member => !tournament.entries.some(entry => entry.player === member.id) && !member.guest);
    const playing = tournament.rounds.filter(round => !round.skipped);

    const answer = (value) => run('answer', () => TournamentService.answer(tournament.id, value), value === 'in' ? t('You are in.') : t('You are out of this one.'));
    const answerFor = (playerId, value) => run(`entry-${playerId}`, () => TournamentService.answerFor(tournament.id, playerId, value));
    const confirm = (header, message, accept, danger = false) => confirmDialog({
        header, message, icon: danger ? 'pi pi-exclamation-triangle' : 'pi pi-question-circle',
        acceptLabel: header, rejectLabel: t('Cancel'),
        acceptClassName: `${danger ? 'p-button-danger ' : ''}p-button-sm`, rejectClassName: 'p-button-secondary p-button-sm',
        accept,
    });
    const withGroups = tournament.format === 'groups';
    const groupPlan = withGroups ? (groupChoice ?? suggestGroups(tournament.counts.in)) : null;
    const groupProblem = groupPlan && groupSetupError(tournament.counts.in, groupPlan.size, groupPlan.advance);
    const draw = async () => {
        const result = await run('draw', () => TournamentService.holdDraw(tournament.id, seeding, groupPlan ? { groupSize: groupPlan.size, advance: groupPlan.advance } : {}), t('The draw is done.'));
        if (result) setRevealing(true);
    };
    const start = async (match, first) => {
        const result = await run('start', () => TournamentService.startMatch(tournament.id, match.id, first));
        if (result?.game) navigate(matchGamePath(tournament, result.game));
    };
    // the win as a picture: the final's score, the field, the matches and legs won
    const shareWin = () => {
        const champion = tournament.winner;
        const own = tournament.matches.filter(match => match.winner === champion && !match.bye && match.players.includes(champion));
        const scoreOf = (match, side) => match.score?.sets?.[side] ?? match.score?.legs?.[side];
        const final = tournament.matches.find(match => match.size === 2);
        const side = final ? final.players.indexOf(champion) : -1;
        const finalScore = final && side >= 0 && scoreOf(final, side) != null ? `${scoreOf(final, side)}–${scoreOf(final, 1 - side)}` : null;
        const legs = own.reduce((sum, match) => sum + (match.score?.legs?.[match.players.indexOf(champion)] ?? 0), 0);
        const opponent = final && side >= 0 ? nameOf(tournament, final.players[1 - side]) : '';
        shareCard({
            eyebrow: t('Tournament winner'),
            title: nameOf(tournament, champion),
            subtitle: [tournament.name, activeClub?.name].filter(Boolean).join(' · '),
            hero: finalScore ? { value: finalScore, label: t('in the final against {{name}}', { name: opponent }) } : { value: t('Winner'), label: tournament.name },
            figures: [
                { value: String(tournament.counts?.in ?? tournament.entries.filter(entry => entry.status === 'in').length), label: t('players') },
                { value: String(own.length), label: t('matches won') },
                ...(legs ? [{ value: String(legs), label: t('legs won') }] : []),
            ],
        }, { gold: true, filename: `legmate-${tournament.name}.png`, text: t('{{name}} wins {{tournament}}!', { name: nameOf(tournament, champion), tournament: tournament.name }) });
    };
    const decide = async (match, winner) => {
        const result = await run('result', () => TournamentService.setResult(tournament.id, match.id, winner), t('{{name}} goes on.', { name: nameOf(tournament, winner) }));
        if (result) setSelected(null);
    };

    // the boards: the matches as the panel shows them
    const boardView = tournament.boardView;
    const onBoards = drawn && !over && boardView?.count > 0;
    const matchDetail = (match) => (match.group != null ? groupName(match.group) : roundName(match.size));
    const itemOf = (key) => {
        const match = tournament.matches.find(entry => entry.id === key);
        if (!match) return null;
        return {
            key, players: match.players.filter(Boolean), detail: matchDetail(match),
            status: match.status === 'running' ? 'playing' : match.board ? 'called' : 'queued',
            game: match.game ? { kind: 'x01', id: match.game } : null,
        };
    };
    const boardsAction = (key, action) => run(key, action);
    const takeOut = (number, out) => boardsAction(`out-${number}`, () => BoardService.setTournamentBoards(tournament.id, {
        count: boardView.count,
        out: out ? [...boardView.out, number] : boardView.out.filter(entry => entry !== number),
    }));

    // a player of the tournament with their picture, as in the other lists
    const avatarOf = (playerId) => {
        const player = tournament.players?.[playerId];
        return <Avatar label={player?.profileImg ? undefined : resolvePlayerInitials(player?.firstname, player?.lastname)} image={resolvePlayerImg(player?.profileImg)} shape="circle" className="avatar-sm bg-surface-high flex-shrink-0" />;
    };
    const EntryList = ({ list, title, empty }) => (
        <div className="d-flex flex-column gap-2">
            <span className="text-subtle fs-7 fw-semibold">{title} · {list.length}</span>
            {!list.length && <span className="text-faint fs-8">{empty}</span>}
            <ul className="list-unstyled m-0 tournament-entries">
                {list.map(entry => (
                    <li key={entry.player} className={entry.player === tournament.myPlayer ? 'is-mine' : ''}>
                        <span className="d-flex align-items-center gap-2 min-w-0">
                            {avatarOf(entry.player)}
                            <span className="d-flex flex-column min-w-0">
                                <span className="d-flex align-items-center gap-2 min-w-0">
                                    <span className="text-default fs-7 fw-semibold text-truncate">{nameOf(tournament, entry.player)}</span>
                                    {clubTag(entry.player)}
                                </span>
                                {entry.byAdmin && <span className="text-faint fs-8">{t('by an admin')}</span>}
                            </span>
                        </span>
                        {isClubAdmin && (registration || closed) && myClubEntry(entry) &&
                            <span className="d-flex gap-1">
                                {entry.status !== 'in' && <Button icon="pi pi-check" text size="small" aria-label={t('Enter')} title={t('Enter')} loading={busy === `entry-${entry.player}`} onClick={() => answerFor(entry.player, 'in')} />}
                                {entry.status !== 'out' && <Button icon="pi pi-times" text size="small" severity="secondary" aria-label={t('Take out')} title={t('Take out')} loading={busy === `entry-${entry.player}`} onClick={() => answerFor(entry.player, 'out')} />}
                            </span>}
                    </li>
                ))}
            </ul>
        </div>
    );

    return (
        <div className="container-fluid p-4 d-flex flex-column gap-4">
            <UpLink to="/tournaments" label={t('Tournaments')} />
            {/* as the header of every page: the name as its title, the facts under it, the tags in the corner */}
            <header className="dashboard-header hero-header tournament-header rounded-2 p-4 d-flex flex-column gap-3">
                <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
                    <div className="d-flex flex-column gap-1 min-w-0">
                        <h1 className="fs-2 fw-semibold text-default m-0 text-break">{tournament.name}</h1>
                        {tournament.description && <p className="text-subtle m-0 text-break tournament-description" style={{ whiteSpace: 'pre-line' }}>{tournament.description}</p>}
                        {shared &&
                            <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                                <i className="pi pi-link text-faint" aria-hidden="true" />
                                <span className="text-faint fs-8">{t('Shared tournament')}</span>
                                {Object.values(tournament.clubs ?? {}).map(club => (
                                    <Tag key={club.id} value={club.name} severity={club.host ? 'info' : 'secondary'} className="fs-8" />
                                ))}
                            </div>}
                    </div>
                    <Tag value={status.label} severity={status.severity} className="tournament-header-tags" />
                </div>
                <div className="d-flex flex-column gap-3">
                    <dl className="hero-facts d-flex flex-wrap column-gap-5 row-gap-2 m-0">
                        <div><dt className="text-faint fs-8 fw-normal">{t('Registration until')}</dt><dd className="text-default fw-semibold m-0">{formatDateTime(tournament.closesAt)}</dd></div>
                        <div><dt className="text-faint fs-8 fw-normal">{t('Players')}</dt><dd className="text-default fw-semibold m-0">{tournament.counts.in} / {tournament.maxPlayers}</dd></div>
                        {playing[0]?.date && <div><dt className="text-faint fs-8 fw-normal">{t('First round')}</dt><dd className="text-default fw-semibold m-0">{formatDate(playing[0].date)}</dd></div>}
                        {isClubAdmin && !drawn && <div><dt className="text-faint fs-8 fw-normal">{t('Invited')}</dt><dd className="text-default fw-semibold m-0">{INVITE_WORDS[tournament.invite ?? 'mail'].label}</dd></div>}
                    </dl>

                    {registration && tournament.me &&
                        <div className="tournament-answer">
                            <span className="text-default fw-semibold">
                                {tournament.me.status === 'in' ? t('You are in.') : tournament.me.status === 'out' ? t('You are out of this one.') : t('Will you play?')}
                            </span>
                            <span className="d-flex flex-wrap gap-2">
                                {tournament.me.status !== 'in' && <Button label={t('I\'m in')} icon="pi pi-check" size="small" loading={busy === 'answer'} onClick={() => answer('in')} />}
                                {tournament.me.status !== 'out' && <Button label={t('Not this time')} icon="pi pi-times" size="small" severity="secondary" outlined loading={busy === 'answer'} onClick={() => answer('out')} />}
                            </span>
                        </div>}
                    {tournament.status === 'finished' &&
                        <div className="tournament-champion">
                            <FaTrophy className="tournament-champion-icon" aria-hidden="true" />
                            <span className="flex-grow-1">{t('{{name}} wins {{tournament}}!', { name: nameOf(tournament, tournament.winner), tournament: tournament.name })}</span>
                            <Button label={t('Share')} icon="pi pi-share-alt" size="small" severity="secondary" onClick={shareWin} />
                        </div>}

                    {/* the admin's actions, as the bar of a header (see My club); only the host club runs it */}
                    {isHostAdmin && !over &&
                        <div className="filter-panel-bar flex-wrap justify-content-end">
                            <Link to={`/tournaments/${tournament.id}/edit`} className="p-button p-button-sm p-button-secondary text-decoration-none"><i className="pi pi-pencil me-2" aria-hidden="true" />{t('Change')}</Link>
                            {tournament.status === 'draft' &&
                                <Button label={t('Open the registration')} icon="pi pi-send" size="small" loading={busy === 'open'} onClick={() => confirm(t('Open the registration'), INVITE_WORDS[tournament.invite ?? 'mail'].opening, () => run('open', () => TournamentService.openRegistration(tournament.id), t('The members are invited.')))} />}
                            {registration &&
                                <Button label={t('Close the registration now')} icon="pi pi-lock" size="small" loading={busy === 'close'} onClick={() => confirm(t('Close the registration now'), t('Nobody can enter after this; then you hold the draw.'), () => run('close', () => TournamentService.closeRegistration(tournament.id)))} />}
                            <Button label={t('Cancel the tournament')} icon="pi pi-ban" size="small" severity="danger" loading={busy === 'cancel'} onClick={() => confirm(t('Cancel the tournament'), t('Everyone invited or entered hears that it is cancelled. This cannot be undone.'), () => run('cancel', () => TournamentService.cancelTournament(tournament.id)), true)} />
                        </div>}
                    {isHostAdmin && ['draft', 'cancelled'].includes(tournament.status) &&
                        <div className="filter-panel-bar flex-wrap justify-content-end">
                            <Button label={t('Delete')} icon="pi pi-trash" size="small" severity="danger" loading={busy === 'delete'} onClick={() => confirm(t('Delete'), t('The tournament goes for good.'), async () => { if (await run('delete', () => TournamentService.deleteTournament(tournament.id))) navigate('/tournaments'); }, true)} />
                        </div>}
                </div>
            </header>

            {myBoard && onBoards &&
                <MyMatch
                    match={{ board: myBoard.board, status: myBoard.status === 'running' ? 'playing' : 'called', opponent: nameOf(tournament, myBoard.players.find(player => player !== tournament.myPlayer)), detail: matchDetail(myBoard), game: myBoard.game ? { kind: 'x01', id: myBoard.game } : null }}
                    onStart={() => setSelected(myBoard)}
                />}

            {onBoards &&
                <BoardsPanel
                    view={boardCount != null ? { ...boardView, count: boardCount } : boardView}
                    itemOf={itemOf}
                    playerOf={(playerId) => tournament.players?.[playerId]}
                    myPlayer={tournament.myPlayer}
                    canRun={isHostAdmin}
                    canStart={(item) => isClubAdmin || item.players.includes(tournament.myPlayer)}
                    onStart={(item) => setSelected(tournament.matches.find(match => match.id === item.key))}
                    onCount={(count) => { setBoardCount(count); countSave.change(count, { now: true }); }}
                    onOut={takeOut}
                    onMove={(key, board) => boardsAction(key, () => BoardService.moveMatch(tournament.id, key, board))}
                    onHold={(key, held) => boardsAction(key, () => BoardService.holdMatch(tournament.id, key, held))}
                    countSave={countSave}
                    screen={{ create: () => BoardService.tournamentScreen(tournament.id), send: (code) => BoardService.sendTournamentScreen(tournament.id, code) }}
                    busy={busy}
                    hint={t('A match is called to the next free board as soon as both players are known; a finished game frees its board at once.')}
                />}

            {closed && isHostAdmin &&
                <Panel header={t('The draw')}>
                    {tournament.counts.in >= MIN_PLAYERS
                        ? (
                            <div className="d-flex flex-column gap-3">
                                <span className="text-subtle fs-7">{tn(tournament.counts.in, '{{count}} player entered.', '{{count}} players entered.')} {withGroups ? t('The draw places them in groups; the best of each group go on to the knockout rounds.') : t('The draw places them in the bracket; with fewer players than places, the first seeds get a bye.')}</span>
                                {withGroups &&
                                    <div className="tournament-group-plan">
                                        <label className="d-flex flex-column gap-1">
                                            <span className="text-subtle fs-8">{t('Groups of')}</span>
                                            <SelectButton value={groupPlan.size} options={GROUP_SIZES.map(size => ({ label: String(size), value: size }))} onChange={(event) => event.value && setGroupChoice({ ...groupPlan, size: event.value })} className="p-selectbutton-pills pills-inline" aria-label={t('Groups of')} />
                                        </label>
                                        <label className="d-flex flex-column gap-1">
                                            <span className="text-subtle fs-8">{t('Go on from each group')}</span>
                                            <SelectButton value={groupPlan.advance} options={[1, 2, 3, 4].map(count => ({ label: String(count), value: count }))} onChange={(event) => event.value && setGroupChoice({ ...groupPlan, advance: event.value })} className="p-selectbutton-pills pills-inline" aria-label={t('Go on from each group')} />
                                        </label>
                                        {groupProblem
                                            ? <Message severity="warn" className="w-100 justify-content-start" text={t(groupProblem)} />
                                            : <span className="text-default fs-7">{t('{{players}} players: {{groups}}, the top {{advance}} of each go on → {{round}}.', {
                                                players: tournament.counts.in,
                                                groups: groupSizesOf(tournament.counts.in, groupPlan.size).length === 1
                                                    ? t('one group of {{count}}', { count: tournament.counts.in })
                                                    : t('{{count}} groups of {{sizes}}', { count: groupSizesOf(tournament.counts.in, groupPlan.size).length, sizes: [...new Set(groupSizesOf(tournament.counts.in, groupPlan.size))].join(t(' or ')) }),
                                                advance: groupPlan.advance,
                                                round: roundName(knockoutOfGroups(tournament.counts.in, groupPlan.size, groupPlan.advance).size),
                                            })}</span>}
                                    </div>}
                                <SelectButton
                                    value={seeding}
                                    options={[{ label: t('By rating'), value: 'seeded' }, { label: t('At random'), value: 'random' }]}
                                    onChange={(event) => event.value && setSeeding(event.value)}
                                    className="p-selectbutton-pills pills-inline"
                                />
                                <span className="text-faint fs-8">{seeding === 'seeded'
                                    ? (withGroups ? t('The strongest by the club rating are spread over the groups, so they do not meet there.') : t('The best quarter by the club rating are placed apart, so they do not meet early; the others are drawn at random.'))
                                    : t('Everyone is drawn at random.')}</span>
                                <div className="d-flex justify-content-end">
                                    <Button label={t('Hold the draw')} icon="pi pi-sitemap" size="small" loading={busy === 'draw'} disabled={Boolean(groupProblem)} onClick={() => confirm(t('Hold the draw'), withGroups ? t('The groups are final once drawn, and every player hears their group.') : t('The bracket is final once drawn, and every player hears their first match.'), draw)} />
                                </div>
                            </div>
                        )
                        : (
                            <div className="d-flex flex-column gap-3">
                                <Message severity="warn" className="w-100 justify-content-start" text={t('Only {{count}} of at least {{min}} players entered. Extend the registration, enter members yourself, or cancel the tournament.', { count: tournament.counts.in, min: MIN_PLAYERS })} />
                                <div className="d-flex flex-wrap align-items-center gap-2">
                                    <DateTimeField value={extendTo} onChange={setExtendTo} minDate={new Date()} placeholder={t('New end of the registration')} />
                                    <Button label={t('Extend the registration')} icon="pi pi-calendar-plus" size="small" disabled={!extendTo} loading={busy === 'reopen'} onClick={() => run('reopen', () => TournamentService.reopenRegistration(tournament.id, extendTo), t('The registration is open again.'))} />
                                </div>
                            </div>
                        )}
                </Panel>}

            {drawn && withGroups &&
                <Panel header={t('Group stage')}>
                    <TournamentGroups tournament={tournament} onSelect={setSelected} />
                    <p className="text-faint fs-8 mt-3 mb-0">{gameOfEvent(tournament) === 'x01' ? tn(tournament.draw?.advance ?? 2, 'Everyone plays everyone of their group once; the best of each group goes on to the knockout rounds. Ranked by points (2 for a win), then leg difference, legs won and the match between them.', 'Everyone plays everyone of their group once; the best {{count}} of each group go on to the knockout rounds. Ranked by points (2 for a win), then leg difference, legs won and the match between them.') : tn(tournament.draw?.advance ?? 2, 'Everyone plays everyone of their group once; the best of each group goes on to the knockout rounds. Ranked by points (2 for a win), then the match between them.', 'Everyone plays everyone of their group once; the best {{count}} of each group go on to the knockout rounds. Ranked by points (2 for a win), then the match between them.')}</p>
                </Panel>}

            {drawn &&
                <Panel header={t('Bracket')}>
                    <div className={revealing ? 'bracket-reveal' : ''}>
                        <TournamentBracket tournament={tournament} onSelect={setSelected} />
                    </div>
                    <p className="text-faint fs-8 mt-3 mb-0">{over ? t('Tap a played match for its statistics.') : t('Tap a match to start it, follow it or see its statistics. The winner goes on by itself.')}</p>
                </Panel>}

            {(registration || closed) &&
                <Panel header={t('Players')}>
                    <div className="tournament-entry-columns">
                        <EntryList list={entries.in} title={t('Entered')} empty={t('Nobody yet.')} />
                        <EntryList list={entries.invited} title={t('No answer yet')} empty={t('Everyone answered.')} />
                        <EntryList list={entries.out} title={t('Not this time')} empty={t('Nobody declined.')} />
                    </div>
                    {isClubAdmin && notAsked.length > 0 &&
                        <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
                            <Dropdown
                                value={null}
                                options={notAsked.map(member => ({ label: member.nickname, value: member.id, player: member }))}
                                itemTemplate={(option) => <PlayerOption player={option.player} level={levels[option.value]} />}
                                onChange={(event) => answerFor(event.value, 'in')}
                                placeholder={shared ? t('Enter a player of your club') : t('Enter a member who joined later')}
                                filter
                            />
                        </div>}
                </Panel>}

            <Panel header={t('Rounds')}>
                {/* the way to the final: a step a round with an arrow to the next, each with its day and how it is played; the final in gold */}
                <ol className="tournament-path list-unstyled m-0">
                    {(drawn ? playing : tournament.rounds).map((round, index) => (
                        <li key={round.size} className="tournament-path-step">
                            {index > 0 && <i className="pi pi-arrow-right tournament-path-arrow" aria-hidden="true" />}
                            <KpiChip
                                icon={round.size === 2 ? FaTrophy : FaSitemap}
                                value={roundName(round.size)}
                                label={round.date ? formatDateTime(round.date) : t('Day open')}
                                detail={rulesText(round.rules, tournament.game)}
                                color={round.size === 2 ? 'var(--c-game-cricket)' : ACCENT.green}
                            />
                        </li>
                    ))}
                </ol>
                {!drawn && <p className="text-faint fs-8 mt-3 mb-0">{t('With fewer players the first rounds are left out at the draw.')}</p>}
            </Panel>

            <MatchDialog tournament={tournament} match={selected && tournament.matches.find(match => match.id === selected.id)} isAdmin={isClubAdmin} canManage={isHostAdmin} onHide={() => setSelected(null)} onStart={start} onResult={decide} busy={busy} />
            <ConfirmDialog />
            <Toast ref={toast} position="bottom-right" />
        </div>
    );
};

export default TournamentPage;
