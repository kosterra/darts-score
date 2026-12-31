import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Message } from 'primereact/message';
import { MultiSelect } from 'primereact/multiselect';
import { Panel } from 'primereact/panel';
import { SelectButton } from 'primereact/selectbutton';

import LeagueService from '../../services/league.service';
import PlayerService from '../../services/player.service';
import ClubService from '../../services/club.service';
import { useAuth } from '../../utils/auth.context';
import { formatDate } from '../../utils/dates';
import { t, tn } from '../../utils/i18n';
import UpLink from '../elements/up.link';
import { EVERY_DAYS, MAX_LEAGUE_PLAYERS, MIN_LEAGUE_PLAYERS, MEETINGS, leagueSetupError, matchdayCount, matchdayDates } from '../../rules/leagues';
import { DEFAULT_GAME_RULES, rulesError } from '../../rules/tournaments';
import { EventGameChoice, EventGameRules } from '../tournaments/event.game';
import { RoundRules } from '../tournaments/tournament.editor';
import { EVENT_GAME_WORDS, rulesText } from '../tournaments/tournament.words';
import { Lines } from '../elements/skeletons';
import DateTimeField from '../elements/date.time.field';
import SetupBox from '../elements/setup.box';
import PlayerOption from '../elements/player.option';
import usePlayerLevels from '../../utils/use.player.levels';
import { zoneOf } from '../../rules/zones';

// a match of a club league: 501 double out, best of 5 legs
const DEFAULT_RULES = { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 5 };

// the first matchday: a week from today, in the evening
const defaultFirst = () => {
    const day = new Date();
    day.setDate(day.getDate() + 7);
    day.setHours(19, 30, 0, 0);
    return day;
};

/**
 * Setting up a league, or changing it (club admins): its name, the members
 * who play, whether they meet once or twice, the first matchday and how
 * often one follows, and the rules of every match. Saved as a draft, or
 * started at once with the whole schedule. Once it runs only the name and
 * the description change; the dates are moved on the league's page.
 * Between clubs: connected clubs are invited while it is a draft, their
 * admins enter their own players on the league's page; the players chosen
 * here are the club's own.
 */
const LeagueEditor = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { isClubAdmin, activeClub } = useAuth();
    const [stored, setStored] = useState(null);
    const [form, setForm] = useState(null);
    const [members, setMembers] = useState([]);
    // the clubs this club is connected with, to invite into a league between clubs
    const [connected, setConnected] = useState([]);
    const levels = usePlayerLevels();
    const [rulesOpen, setRulesOpen] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');

    useEffect(() => {
        if (isClubAdmin) PlayerService.searchPlayers('').then(list => setMembers(list.filter(member => !member.guest))).catch(() => setMembers([]));
        if (!id) {
            setForm({ name: '', description: '', game: 'x01', players: [], invitedClubs: [], meetings: 1, everyDays: 7, firstDay: defaultFirst(), rules: DEFAULT_RULES });
            return;
        }
        LeagueService.loadLeague(id).then(loaded => {
            setStored(loaded);
            // the club's own players: the invited clubs' are theirs to choose
            const guests = new Set((loaded.entries ?? []).map(entry => entry.player));
            setForm({ name: loaded.name, description: loaded.description ?? '', game: loaded.game ?? 'x01', players: loaded.players.filter(player => !guests.has(player)), invitedClubs: loaded.invitedClubs ?? [], meetings: loaded.meetings, everyDays: loaded.everyDays, firstDay: loaded.firstDay ? new Date(loaded.firstDay) : defaultFirst(), rules: loaded.rules ?? DEFAULT_RULES });
        }).catch(err => setError(err.message));
    }, [id, isClubAdmin]);
    useEffect(() => {
        if (!isClubAdmin || !activeClub?.id) return;
        ClubService.loadConnections(activeClub.id)
            .then(links => setConnected(links.filter(link => link.status === 'accepted').map(link => ({ id: link.club, name: link.clubName }))))
            .catch(() => setConnected([]));
    }, [isClubAdmin, activeClub?.id]);

    if (!isClubAdmin) return <div className="container-fluid p-4"><Message severity="warn" text={t('Only club admins can set up leagues.')} /></div>;
    if (!form) return <div className="container-fluid p-4">{error ? <Message severity="error" text={error} /> : <Lines count={6} />}</div>;

    // a league between clubs is changed by the host's admins only
    if (stored && stored.club !== activeClub?.id) return <div className="container-fluid p-4"><Message severity="warn" text={t('Only the admins of the club hosting the league can change it.')} /></div>;
    const draft = !stored || stored.status === 'draft';
    const set = (changes) => setForm(current => ({ ...current, ...changes }));
    // between clubs: the players the invited clubs entered (while they stay invited) count too
    const shared = form.invitedClubs.length > 0;
    const guestPlayers = (stored?.entries ?? []).filter(entry => form.invitedClubs.includes(entry.club)).map(entry => entry.player);
    const allPlayers = [...form.players, ...guestPlayers];
    // an invited club yet to enter its players: the league waits for it
    const waiting = form.invitedClubs.filter(club => !(stored?.entries ?? []).some(entry => entry.club === club));
    const clubName = (club) => connected.find(entry => entry.id === club)?.name ?? stored?.clubs?.[club]?.name ?? '?';
    const fullProblem = draft ? leagueSetupError({ players: allPlayers, meetings: form.meetings, rules: form.rules, first: form.firstDay, everyDays: form.everyDays, game: form.game }) : null;
    // a draft between clubs may be saved short of players: the invited clubs add theirs
    const problem = shared && fullProblem && allPlayers.length < MIN_LEAGUE_PLAYERS ? null : fullProblem;
    const canStart = !fullProblem && !waiting.length;
    const days = allPlayers.length >= 2 ? matchdayCount(allPlayers.length, form.meetings) : 0;
    const last = days ? matchdayDates(form.firstDay, form.everyDays, days, zoneOf(activeClub))[days - 1] : null;
    const matchesEach = (allPlayers.length - 1) * form.meetings;

    const save = async (start) => {
        setError('');
        setBusy(start ? 'start' : 'save');
        const setup = draft
            ? { name: form.name, description: form.description, game: form.game, players: form.players, invitedClubs: form.invitedClubs, meetings: form.meetings, everyDays: form.everyDays, firstDay: form.firstDay, rules: form.rules }
            : { name: form.name, description: form.description };
        try {
            let saved;
            if (!stored) saved = await LeagueService.createLeague({ ...setup, start });
            else {
                saved = await LeagueService.updateLeague(stored.id, setup);
                if (start && saved.status === 'draft') saved = await LeagueService.startLeague(stored.id);
            }
            navigate(`/leagues/${saved.id}`);
        } catch (err) {
            setError(err.message);
            setBusy('');
        }
    };

    return (
        <div className="container-fluid p-4">
            <div className="page-narrow">
                {stored ? <UpLink to={`/leagues/${stored.id}`} label={stored.name} /> : <UpLink to="/leagues" label={t('Leagues')} />}
            </div>
            <Panel header={stored ? t('Change the league') : t('New league')} className="page-narrow">
                <div className="d-flex flex-column gap-3">
                    <div className="row g-3">
                        <div className="col-12">
                            <SetupBox title={t('Name')}>
                                <InputText id="league-name" value={form.name} onChange={(event) => set({ name: event.target.value })} maxLength={80} placeholder={t('e.g. Winter League')} aria-label={t('Name')} />
                            </SetupBox>
                        </div>
                        <div className="col-12">
                            <SetupBox title={t('Description')}>
                                <InputTextarea id="league-description" value={form.description} onChange={(event) => set({ description: event.target.value })} maxLength={1000} rows={3} autoResize placeholder={t('Optional: where you play, prizes, anything the players should know')} aria-label={t('Description')} />
                            </SetupBox>
                        </div>
                        {draft && <>
                            <div className="col-12">
                                <SetupBox title={t('Players')} hint={shared ? t('The players of your club. The invited clubs\' admins enter theirs on the league page; from 3 to 20 in all.') : t('From 3 to 20 members of the club.')}>
                                    <MultiSelect
                                        value={form.players}
                                        options={members.map(member => ({ label: member.nickname, value: member.id, player: member }))}
                                        itemTemplate={(option) => <PlayerOption player={option.player} level={levels[option.value]} />}
                                        selectedItemTemplate={(id) => (id ? <PlayerOption player={members.find(member => member.id === id)} /> : null)}
                                        onChange={(event) => set({ players: event.value })}
                                        placeholder={t('Choose the members who play')}
                                        filter
                                        display="chip"
                                        selectionLimit={MAX_LEAGUE_PLAYERS - guestPlayers.length}
                                        className="w-100 league-players"
                                        aria-label={t('Players')}
                                    />
                                </SetupBox>
                            </div>
                            {(connected.length > 0 || shared) &&
                                <div className="col-12">
                                    <SetupBox title={t('Play with connected clubs')} hint={waiting.length && stored
                                        ? t('Waiting for {{clubs}} to enter their players.', { clubs: waiting.map(clubName).join(', ') })
                                        : t('Invite a club you are connected with: their admin enters their players, and you play the league together. Each club keeps its own players and statistics.')}>
                                        <MultiSelect
                                            value={form.invitedClubs}
                                            options={[...connected, ...form.invitedClubs.filter(club => !connected.some(entry => entry.id === club)).map(club => ({ id: club, name: clubName(club) }))]}
                                            optionLabel="name"
                                            optionValue="id"
                                            onChange={(event) => set({ invitedClubs: event.value })}
                                            display="chip"
                                            filter={connected.length > 6}
                                            placeholder={t('Only your club')}
                                            aria-label={t('Play with connected clubs')}
                                            className="w-100"
                                        />
                                    </SetupBox>
                                </div>}
                            <div className="col-12 col-md-6">
                                <SetupBox title={t('Everyone plays everyone')} hint={form.meetings === 2 ? t('A second time in the second half of the season, the other one throwing first.') : t('One match against each of the others.')}>
                                    <SelectButton value={form.meetings} options={MEETINGS.map(count => ({ label: count === 1 ? t('Once') : t('Twice'), value: count }))} onChange={(event) => event.value && set({ meetings: event.value })} className="p-selectbutton-pills pills-inline" aria-label={t('Everyone plays everyone')} />
                                </SetupBox>
                            </div>
                            <div className="col-12 col-md-6">
                                <SetupBox title={t('A matchday')} hint={t('A match is played any time up to its matchday. Once the league runs, you can move a matchday or a single match on its page.')}>
                                    <SelectButton value={form.everyDays} options={EVERY_DAYS.map(count => ({ label: count === 7 ? t('Every week') : t('Every two weeks'), value: count }))} onChange={(event) => event.value && set({ everyDays: event.value })} className="p-selectbutton-pills pills-inline" aria-label={t('A matchday')} />
                                </SetupBox>
                            </div>
                            <div className="col-12 col-md-6">
                                <SetupBox title={t('First matchday')}>
                                    <DateTimeField value={form.firstDay} onChange={(value) => value && set({ firstDay: value })} minDate={new Date()} ariaLabel={t('First matchday')} />
                                </SetupBox>
                            </div>
                            <div className="col-12">
                                <SetupBox title={t('Game')} hint={EVENT_GAME_WORDS[form.game].hint}>
                                    <EventGameChoice value={form.game} onChange={(game) => { set({ game, rules: game === 'x01' ? DEFAULT_RULES : { ...DEFAULT_GAME_RULES[game] } }); setRulesOpen(false); }} disabled={!draft} />
                                </SetupBox>
                            </div>
                            <div className="col-12 col-md-6">
                                <SetupBox title={t('Every match')} hint={rulesError(form.rules, form.game) ? <span className="text-danger">{t(rulesError(form.rules, form.game))}</span> : null}>
                                    {form.game === 'x01'
                                        ? <>
                                            <div className="d-flex align-items-center justify-content-center gap-2 w-100">
                                                <span className="text-default fs-7 min-w-0">{rulesText(form.rules)}</span>
                                                <Button label={rulesOpen ? t('Done') : t('Change')} size="small" text onClick={() => setRulesOpen(!rulesOpen)} />
                                            </div>
                                            {rulesOpen && <div className="w-100 text-start"><RoundRules rules={form.rules} onChange={(rules) => set({ rules })} /></div>}
                                        </>
                                        : <EventGameRules game={form.game} rules={form.rules} onChange={(rules) => set({ rules })} disabled={!draft} />}
                                </SetupBox>
                            </div>
                            {allPlayers.length >= 3 &&
                                <div className="col-12">
                                    <span className="text-default fs-7 league-plan">
                                        {t('{{players}} players: {{matches}} matches each, on {{days}} matchdays from {{first}} to {{last}}.', { players: allPlayers.length, matches: matchesEach, days, first: formatDate(form.firstDay), last: formatDate(last) })}
                                        {allPlayers.length % 2 === 1 && ` ${t('With an odd number, one player sits out each matchday.')}`}
                                    </span>
                                </div>}
                        </>}
                    </div>
                    {!draft && <span className="text-faint fs-8">{t('The league runs: the players, the rules and the schedule stay. Move matchdays and matches on its page.')}</span>}

                    {error && <Message severity="error" text={error} className="w-100 justify-content-start" />}
                    {problem && form.players.length > 0 && <span className="text-subtle fs-8">{t(problem)}</span>}
                    {!problem && shared && !canStart && <span className="text-subtle fs-8">{waiting.length ? t('The league starts once every invited club has entered its players.') : t(fullProblem)}</span>}
                    <div className="d-flex flex-wrap justify-content-end gap-2">
                        <Link to={stored ? `/leagues/${stored.id}` : '/leagues'} className="p-button p-button-text p-button-sm text-decoration-none">{t('Cancel')}</Link>
                        {draft
                            ? <>
                                <Button label={t('Save as draft')} icon="pi pi-save" size="small" severity="secondary" loading={busy === 'save'} disabled={!form.name.trim() || Boolean(problem) || Boolean(busy)} onClick={() => save(false)} />
                                <Button label={t('Start the league')} icon="pi pi-play" size="small" loading={busy === 'start'} disabled={!form.name.trim() || !canStart || Boolean(busy)} onClick={() => save(true)} />
                            </>
                            : <Button label={t('Save')} icon="pi pi-save" size="small" loading={busy === 'save'} disabled={!form.name.trim() || Boolean(busy)} onClick={() => save(false)} />}
                    </div>
                    {draft && <span className="text-faint fs-8 text-end">{days ? tn(days, 'Starting makes the schedule and tells every player their first match.', 'Starting makes the schedule of {{count}} matchdays and tells every player their first match.') : t('Starting makes the schedule and tells every player their first match.')}</span>}
                </div>
            </Panel>
        </div>
    );
};

export default LeagueEditor;
